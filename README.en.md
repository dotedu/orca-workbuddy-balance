# WorkBuddy Credit Balance

[简体中文](README.md) · English

Shows your total remaining WorkBuddy credits in the **bottom-right status bar** in Orca. Once you sign in on the website, the balance refreshes about once a minute, even after you quit the WorkBuddy desktop app.

This is a community project and is unaffiliated with Tencent WorkBuddy or Orca.

## Install

Requires **Orca 1.4.291 or later** on **macOS, Windows, or Linux** (the same platforms Orca supports). Search for **WorkBuddy 积分余额** under **Settings → Plugins** in Orca, or run the following command.

```sh
orca plugin install chengzi0103/orca-workbuddy-balance
```

Review the permissions in Orca and confirm to enable the plugin.

## Enable background refresh

This step is identical on every platform and is the plugin's **primary source**: a same-origin request inside Orca's built-in browser tab, with no OS-specific APIs involved.

1. Create an isolated browser profile in Orca named **WorkBuddy 积分**. Use this exact name (configurable in the plugin settings).
2. In that profile, open [WorkBuddy Plans & Usage](https://www.workbuddy.cn/profile/plans-usage) and sign in to your WorkBuddy account.
3. Keep that one usage tab open. You can switch back to chat and quit the WorkBuddy desktop app.

You can also use the Orca CLI and `jq` for the first two steps. Run `orca worktree list` to find your workspace selector and replace `<workspace-selector>` below.

```sh
profile_id=$(orca tab profile create --label 'WorkBuddy 积分' --scope isolated --json | jq -er '.result.profile.id')
orca tab create --profile "$profile_id" --worktree '<workspace-selector>' \
  --url 'https://www.workbuddy.cn/profile/plans-usage' --focus
```

`jq` is usually absent on Windows PowerShell; use the built-in `ConvertFrom-Json` instead:

```powershell
$profileId = (orca tab profile create --label 'WorkBuddy 积分' --scope isolated --json | ConvertFrom-Json).result.profile.id
orca tab create --profile $profileId --worktree '<workspace-selector>' `
  --url 'https://www.workbuddy.cn/profile/plans-usage' --focus
```

If the website is unavailable, the plugin can read the balance shown under **Settings → Plans & Credits** in the WorkBuddy desktop app. If both sources are unavailable, the status bar marks the saved balance with **上次** (last read). If the website session expires, sign in again in the same tab.

## Settings

Under **Orca Settings → Plugins → WorkBuddy 积分** you can change:

| Setting | Default | Description |
| --- | --- | --- |
| Browser profile | `WorkBuddy 积分` | Isolated Orca browser profile signed in to the website; must match exactly |
| Billing page URL | `https://www.workbuddy.cn/profile/plans-usage` | WorkBuddy Plans & Usage page to keep open in that profile |
| Refresh interval (seconds) | `60` | Background refresh interval, 15–3600 seconds; applies on the next refresh |
| Read WorkBuddy desktop app | On | Try reading the desktop **Settings → Plans & Credits** page when the website tab is unavailable |

## Platform notes

| Capability | macOS | Windows / Linux |
| --- | --- | --- |
| Website tab refresh (primary) | ✅ | ✅ Identical |
| Desktop "总剩余积分" reading (fallback) | ✅ via `com.tencent.workbuddy.mac` + accessibility tree | ⚠️ Best effort |
| Status bar and local cache | ✅ | ✅ |

The plugin no longer exits early based on `process.platform`. The desktop fallback first discovers the WorkBuddy app via `orca computer list-apps`, then tries name-based selectors; tree parsing accepts both the macOS `credits-usage` container format and generic Windows UI Automation text.

Caveats:

- On Windows, `orca computer` uses **UI Automation** and needs Accessibility permission for Orca Computer Use. Electron apps often expose a shallower UIA tree than macOS AX, and AXIdentifiers such as `credits-usage` usually do not exist, so the fallback is **not guaranteed** to work.
- The original hardcoded `--app com.tencent.workbuddy.mac` is a macOS bundle ID, invalid on Windows. It is now auto-discovered with candidate-name fallbacks.
- The original hardcoded `Orca.app/Contents/Resources` CLI path is macOS-only. It now uses `process.resourcesPath` plus `%LOCALAPPDATA%` / `%ProgramFiles%` candidates, and honors an `ORCA_CLI` environment variable to override the CLI path. When no bundled CLI is found it falls back to `orca.exe` (Windows) or `orca` on PATH.
- A failed desktop lookup is cooled down for 5 minutes instead of retrying every minute. **With the website tab configured, behaviour on Windows is identical to macOS.**

## Use CodeBuddy in Orca chat (optional)

Orca has a built-in CodeBuddy integration. The CLI sign-in enables chat, and the website sign-in above enables balance refresh. [Supported Orca agents](https://orca.dev/docs/agents/supported)

1. Install Tencent's official CLI on the computer running Orca. Installation via npm requires Node.js 18.20 or later. [CodeBuddy CLI installation guide](https://www.codebuddy.ai/docs/cli/installation)

   ```sh
   npm install -g @tencent-ai/codebuddy-code
   codebuddy --version
   ```

2. Run `codebuddy` in your Orca workspace terminal and sign in to your WorkBuddy account when prompted. If you already have the CLI open, enter `/login`.
3. Choose **CodeBuddy** when creating a chat in Orca. Available models depend on your account and region. If **Hy4 flash free** (`hy4flash-free`) appears in the model picker, you can select it. You can also use `/model` in the CodeBuddy CLI to see the models available to your account.

If Orca does not detect CodeBuddy, check that `codebuddy --version` works from your Orca workspace terminal, then restart Orca.

## Permissions and data

Orca labels plugins that run a separate Node.js process as **Full access**. This plugin uses the Orca CLI to make a read-only, same-origin balance request from the designated WorkBuddy tab or to read the desktop usage screen through accessibility. The sign-in session stays in the browser. The plugin saves the last balance and the time it was read on your computer. Changes to the website or its unversioned usage endpoint may affect refresh.

Licensed under the [MIT License](LICENSE).
