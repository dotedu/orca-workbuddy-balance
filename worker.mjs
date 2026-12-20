import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'

const exec = promisify(execFile)

const isMac = process.platform === 'darwin'
const isWindows = process.platform === 'win32'
const cliName = isWindows ? 'orca.exe' : 'orca'

// Locate the Orca CLI shipped with the running app. Electron exposes
// process.resourcesPath; the extra candidates cover macOS app bundles and
// common Windows install layouts. ORCA_CLI lets a user override everything.
function resolveOrcaCli() {
  if (process.env.ORCA_CLI) return process.env.ORCA_CLI
  const candidates = []
  const addResources = dir => { if (dir) candidates.push(join(dir, 'bin', cliName)) }
  addResources(process.resourcesPath)
  if (isMac) {
    addResources(join(homedir(), 'Applications/Orca.app/Contents/Resources'))
    addResources('/Applications/Orca.app/Contents/Resources')
  }
  if (isWindows) {
    const local = process.env.LOCALAPPDATA
    const programFiles = process.env.ProgramFiles ?? process.env['ProgramFiles(x86)']
    if (local) {
      addResources(join(local, 'Programs', 'Orca', 'resources'))
      addResources(join(local, 'Orca', 'resources'))
    }
    if (programFiles) addResources(join(programFiles, 'Orca', 'resources'))
  }
  return candidates.find(existsSync) ?? cliName
}

const orcaCli = resolveOrcaCli()

const label = '总剩余积分'
const defaultBillingPage = 'https://www.workbuddy.cn/profile/plans-usage'
const defaultProfileName = 'WorkBuddy 积分'
const defaultRefreshSeconds = 60
const minRefreshSeconds = 15
const maxRefreshSeconds = 3600
const numberFormat = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 8 })
const desktopCooldown = 5 * 60_000
let stopped = false
let timer
let desktopApp = null
let desktopRetryAt = 0

// Settings are declared in orca-plugin.json under contributes.settings.
// Values arrive from `settings.get`; sanitize again here so a bad value can
// never break the refresh loop.
export function normalizeSettings(raw = {}) {
  const profileName = typeof raw.profileName === 'string' && raw.profileName.trim()
    ? raw.profileName.trim()
    : defaultProfileName
  let billingUrl = defaultBillingPage
  if (typeof raw.billingUrl === 'string' && raw.billingUrl.trim()) {
    try {
      const parsed = new URL(raw.billingUrl.trim())
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') billingUrl = raw.billingUrl.trim()
    } catch {}
  }
  const refresh = Number(raw.refreshIntervalSeconds)
  const refreshSeconds = Number.isFinite(refresh)
    ? Math.min(maxRefreshSeconds, Math.max(minRefreshSeconds, Math.round(refresh)))
    : defaultRefreshSeconds
  const desktopFallback = raw.desktopFallback !== false
  return { profileName, billingUrl, refreshSeconds, desktopFallback }
}

async function runOrca(args, timeout = 5000) {
  try {
    const { stdout } = await exec(orcaCli, [
      ...args, '--environment', 'local', '--json'
    ], { timeout, windowsHide: true, encoding: 'utf8', maxBuffer: 4 * 1024 * 1024 })
    return JSON.parse(stdout).result ?? {}
  } catch {
    return {}
  }
}

function computer(app, ...args) {
  return runOrca(['computer', ...args, '--app', app])
}

// Runs inside the logged-in WorkBuddy tab. Must stay self-contained: it is
// serialised with toString() and handed to `orca eval --expression`.
// This path is OS-independent and is the primary balance source on every OS.
export async function balanceInPage() {
  const response = await fetch('/billing/meter/get-user-resource-summary', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{}',
    credentials: 'same-origin',
    redirect: 'error',
    cache: 'no-store',
    signal: AbortSignal.timeout(6000)
  })
  if (!response.ok) return null
  const { code, data } = await response.json()
  if (code !== 0 || !Array.isArray(data?.Packages)) return null
  const credits = data.Packages.filter(item => item?.CapacityUnit === 'credits')
  if (!credits.length) return null
  let total = 0
  for (const { CycleRemainCapacity } of credits) {
    if (!/^(?:\d+)(?:\.\d+)?$/.test(String(CycleRemainCapacity))) return null
    total += Number(CycleRemainCapacity)
  }
  return Number.isFinite(total) ? total : null
}

export async function readWebBalance(config = {}) {
  const { profileName = defaultProfileName, billingUrl = defaultBillingPage } = config
  const { tabs = [] } = await runOrca(['tab', 'list', '--worktree', 'all', '--show-profile'])
  const matches = tabs.filter(tab => tab.profileLabel === profileName && tab.url === billingUrl)
  if (matches.length !== 1) return null
  const { result } = await runOrca([
    'eval', '--page', matches[0].browserPageId, '--expect-url', billingUrl,
    '--expression', `(${balanceInPage.toString()})().catch(() => null)`
  ], 18_000)
  if (typeof result === 'number' && Number.isFinite(result) && result >= 0) return result
  if (typeof result !== 'string' || !/^\d+(?:\.\d+)?$/.test(result)) return null
  const balance = Number(result)
  return Number.isFinite(balance) ? balance : null
}

function toAmount(text) {
  const match = text.match(/(?:^|[=:\s])((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?)\s*$/)
  if (!match) return null
  const value = Number(match[1].replaceAll(',', ''))
  return Number.isFinite(value) && value >= 0 ? value : null
}

// macOS exposes AXIdentifier `credits-usage` and a `N text <value>` tree.
// Windows uses UI Automation, whose tree text differs, so fall back to a
// tolerant scan around the "总剩余积分" line.
export function parseBalance(tree) {
  if (typeof tree !== 'string' || !tree) return null
  const strict = tree.match(/^([\t ]+)\d+ text (\d{1,3}(?:,\d{3})+|\d+)(\.\d+)?\r?\n\1\d+ text 总剩余积分\r?$/m)
  if (strict) {
    const value = Number(strict[2].replaceAll(',', '') + (strict[3] ?? ''))
    return Number.isFinite(value) ? value : null
  }
  const lines = tree.split(/\r?\n/)
  const index = lines.findIndex(line => line.includes(label))
  if (index === -1) return null
  for (let i = Math.max(0, index - 4); i <= Math.min(lines.length - 1, index + 4); i++) {
    if (i === index) continue
    const amount = toAmount(lines[i])
    if (amount !== null) return amount
  }
  return null
}

// Resolve the desktop app selector once. `list-apps` returns the platform's
// native identifier (bundle ID on macOS, app name/pid on Windows/Linux).
async function resolveDesktopApp() {
  if (desktopApp) return desktopApp
  if (Date.now() < desktopRetryAt) return null
  const result = await runOrca(['computer', 'list-apps'])
  const apps = Array.isArray(result) ? result : (Array.isArray(result.apps) ? result.apps : [])
  const hit = apps.find(app => [app?.id, app?.bundleId, app?.identifier, app?.name, app?.appName]
    .some(field => typeof field === 'string' && /workbuddy/i.test(field)))
  if (hit) {
    desktopApp = hit.id ?? hit.bundleId ?? hit.identifier ?? hit.name ?? hit.appName
    return desktopApp
  }
  const fallbacks = isMac
    ? ['com.tencent.workbuddy.mac', 'WorkBuddy']
    : ['WorkBuddy', 'WorkBuddy-app', 'WorkBuddy.exe', 'WorkBuddy Desktop']
  for (const candidate of fallbacks) {
    const { windows } = await computer(candidate, 'list-windows')
    if (Array.isArray(windows) && windows.length) {
      desktopApp = candidate
      return desktopApp
    }
  }
  desktopRetryAt = Date.now() + desktopCooldown
  return null
}

export async function readBalance() {
  const app = await resolveDesktopApp()
  if (!app) return null
  const { windows = [] } = await computer(app, 'list-windows')
  if (!Array.isArray(windows)) return null
  for (const window of windows.toReversed()) {
    const windowId = window?.id ?? window?.windowId
    const winArgs = windowId && windowId !== 'none' ? ['--window-id', String(windowId)] : []
    const base = ['get-app-state', ...winArgs,
      '--session', 'workbuddy-balance', '--no-screenshot']
    const queried = await computer(app, ...base, '--query', label)
    const tree = queried.snapshot?.treeText ?? ''
    const direct = parseBalance(tree)
    if (direct !== null) return direct
    const container = tree.match(/^[\t ]+(\d+)\s+container\b[^\n]*credits-usage/m)
      ?? tree.match(/^[\t ]+(\d+)\s+container\s*$/m)
    if (!container) continue
    const section = await computer(app, ...base, '--element-index', container[1])
    const balance = parseBalance(section.snapshot?.treeText ?? '')
    if (balance !== null) return balance
  }
  return null
}

function setupHint(config) {
  return isMac
    ? `在 Orca 中创建名为「${config.profileName}」的独立浏览器配置文件并登录官网，或打开桌面端的套餐与积分页面。`
    : `在 Orca 中创建名为「${config.profileName}」的独立浏览器配置文件，打开 ${config.billingUrl} 并登录。`
}

export default async function activate(orca) {
  stopped = false
  const host = orca.host
  const { value } = await host.call('storage.get', { key: 'balance' })
  let last = Number.isFinite(value?.balance) && Number.isFinite(value?.readAt) ? value : null

  async function refresh() {
    let delay = defaultRefreshSeconds * 1000
    try {
      const { settings } = await host.call('settings.get')
      const config = normalizeSettings(settings)
      delay = config.refreshSeconds * 1000
      const hint = setupHint(config)
      let source = 'web'
      const webBalance = await readWebBalance(config)
      let balance = webBalance
      if (balance === null && config.desktopFallback) {
        source = 'desktop'
        balance = await readBalance()
      }
      if (stopped) return
      if (balance !== null) {
        last = { balance, readAt: Date.now() }
        await host.call('storage.set', { key: 'balance', value: last })
      }
      if (!last) {
        await host.call('statusBar.update', {
          id: 'balance',
          text: 'WorkBuddy 积分待读取',
          tooltip: hint
        })
        return
      }
      const isCached = balance === null
      const readAt = new Date(last.readAt).toLocaleString('zh-CN')
      await host.call('statusBar.update', {
        id: 'balance',
        text: `WorkBuddy ${isCached ? '上次 ' : ''}${numberFormat.format(last.balance)} 积分`,
        tooltip: isCached
          ? `上次读取于 ${readAt}。${hint}`
          : `来自 WorkBuddy ${source === 'desktop' ? '桌面端「总剩余积分」' : '官网'}，读取于 ${readAt}。`
      })
    } finally {
      if (!stopped) timer = setTimeout(() => refresh().catch(() => {}), delay)
    }
  }

  await refresh()
}

export function deactivate() {
  stopped = true
  clearTimeout(timer)
}
