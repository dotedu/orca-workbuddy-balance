# WorkBuddy 积分余额

简体中文 · [English](README.en.md)

在 Orca **右下角状态栏**显示 WorkBuddy 的总剩余积分。网页版登录后，约每分钟刷新一次，可以退出 WorkBuddy 桌面端。

本项目由社区维护，与腾讯 WorkBuddy 和 Orca 官方无隶属关系。

## 安装

需要 **Orca 1.4.291 或更新版本**，支持 **macOS、Windows、Linux**（与 Orca 桌面端支持的平台一致）。在 Orca 的「设置 → 插件」中搜索 **WorkBuddy 积分余额**，也可以在终端运行：

```sh
orca plugin install chengzi0103/orca-workbuddy-balance
```

Orca 会显示安装权限，确认后即可启用。

## 开启后台刷新

这一步在所有平台上都一样，也是本插件的**主数据源**：它走 Orca 内置浏览器标签页里的同源请求，不依赖任何操作系统 API。

1. 在 Orca 浏览器中创建一个独立的浏览器配置文件，名称设为 **WorkBuddy 积分**（可在插件设置中修改）。
2. 使用该配置文件打开 [WorkBuddy 套餐与用量](https://www.workbuddy.cn/profile/plans-usage)，登录自己的 WorkBuddy 账号。
3. 保留这一个用量标签页。可以切回聊天，也可以退出 WorkBuddy 桌面端。

也可以用 Orca CLI 和 `jq` 完成前两步。运行 `orca worktree list` 获取工作区选择器，把示例中的 `<工作区选择器>` 换成实际值。

```sh
profile_id=$(orca tab profile create --label 'WorkBuddy 积分' --scope isolated --json | jq -er '.result.profile.id')
orca tab create --profile "$profile_id" --worktree '<工作区选择器>' \
  --url 'https://www.workbuddy.cn/profile/plans-usage' --focus
```

Windows 的 PowerShell 通常没有 `jq`，可用内置的 `ConvertFrom-Json` 代替：

```powershell
$profileId = (orca tab profile create --label 'WorkBuddy 积分' --scope isolated --json | ConvertFrom-Json).result.profile.id
orca tab create --profile $profileId --worktree '<工作区选择器>' `
  --url 'https://www.workbuddy.cn/profile/plans-usage' --focus
```

如果网页不可用，插件也可以读取 WorkBuddy 桌面端「设置 → 套餐与积分」上显示的余额。两个来源都不可用时，状态栏将保留的余额标为「上次」。网页会话过期时，在同一标签页重新登录即可。

## 配置项

在 Orca「设置 → 插件 → WorkBuddy 积分」中可以修改：

| 配置项 | 默认值 | 说明 |
| --- | --- | --- |
| 浏览器配置文件 | `WorkBuddy 积分` | Orca 中已登录官网的独立浏览器配置文件名称，需完全一致 |
| 用量页面地址 | `https://www.workbuddy.cn/profile/plans-usage` | 该配置文件下保持打开的 WorkBuddy 套餐与用量页面 |
| 刷新间隔（秒） | `60` | 后台刷新间隔，范围 15–3600 秒；下一次刷新时生效 |
| 读取 WorkBuddy 桌面端 | 开启 | 官网标签页不可用时，是否尝试读取桌面端「设置 → 套餐与积分」页面 |

## 平台差异

| 能力 | macOS | Windows / Linux |
| --- | --- | --- |
| 官网标签页后台刷新（主） | ✅ | ✅ 完全一致 |
| 桌面端「总剩余积分」读取（备用） | ✅ 通过 `com.tencent.workbuddy.mac` + 辅助功能树 | ⚠️ 尽力而为 |
| 状态栏显示、本地缓存 | ✅ | ✅ |

插件不再按 `process.platform` 提前退出。桌面端备用读取会先用 `orca computer list-apps` 自动查找 WorkBuddy 应用，再尝试用名称匹配；解析辅助功能树时同时兼容 macOS 的 `credits-usage` 容器格式和 Windows UI Automation 的通用文本格式。

需要注意：

- Windows 上 `orca computer` 走 **UI Automation**，需要授予 Orca Computer Use 无障碍权限；Electron 应用的 UIA 树常常比 macOS 的 AX 树更浅，`credits-usage` 这类 AXIdentifier 一般不存在，所以备用源**不保证成功**。
- 原版写死的 `--app com.tencent.workbuddy.mac` 是 macOS bundle ID，在 Windows 上无效，现已改为自动发现 + 候选名称回退。
- 原版写死的 `Orca.app/Contents/Resources` CLI 路径在 Windows 上无效，现改为 `process.resourcesPath` + `%LOCALAPPDATA%` / `%ProgramFiles%` 候选，并支持用环境变量 `ORCA_CLI` 手动指定 CLI 路径。找不到内置 CLI 时回退到 PATH 中的 `orca.exe`（Windows）或 `orca`。
- 桌面端读取不可用时会自动冷却 5 分钟，不会每分钟反复重试拖慢刷新。**只要配置好「开启后台刷新」的官网标签页，Windows 上的功能与 macOS 没有区别。**

## 在 Orca 聊天中使用 CodeBuddy（可选）

Orca 内置了 CodeBuddy 聊天接入。CLI 登录用于聊天，前面的网页登录用于积分刷新。[Orca 支持的 Agent](https://orca.dev/docs/agents/supported)

1. 在运行 Orca 的电脑上安装腾讯官方 CLI。使用 npm 安装需要 Node.js 18.20 或更新版本。[WorkBuddy Code CLI 安装指南](https://www.codebuddy.cn/docs/cli/installation)

   ```sh
   npm install -g @tencent-ai/codebuddy-code
   codebuddy --version
   ```

2. 在自己的 Orca 工作区终端运行 `codebuddy`，按提示用自己的 WorkBuddy 账号登录。若已经进入 CLI 会话，可输入 `/login`。
3. 在 Orca 新建聊天时选择 **CodeBuddy**。可用模型取决于账号和地区。若模型列表显示 **Hy4 flash free**（`hy4flash-free`），即可选择它。也可以在 CodeBuddy CLI 用 `/model` 查看账号可用的模型。

如果 Orca 没有检测到 CodeBuddy，先在 Orca 工作区终端确认 `codebuddy --version` 能运行，再重启 Orca。

## 权限和数据

Orca 将运行独立 Node.js 进程的插件标为「Full access」。本插件使用 Orca CLI 向指定的 WorkBuddy 标签页发起同源只读余额请求，或通过辅助功能读取桌面端的积分页面。登录会话保留在浏览器中。插件只在本机保存最近一次的余额数值和读取时间。官网用量接口没有公开版本承诺，页面或接口变更可能影响刷新。

许可证为 [MIT](LICENSE)。
