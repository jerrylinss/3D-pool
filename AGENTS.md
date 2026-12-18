# 菜鸟桌球协作约定

以下约定适用于本仓库的所有目录。

## 新会话必读

开始开发前，依次读取本文件 `AGENTS.md`、[PROJECT_CONTEXT.md](./PROJECT_CONTEXT.md)、[PROGRESS.md](./PROGRESS.md)、[TODO.md](./TODO.md)、[CHANGELOG.md](./CHANGELOG.md)。上下文丢失后也按此顺序恢复。

随后用 `git status --short --branch` 和 `git log -5 --oneline` 核对工作区与进度基线，保留用户未提交的改动。按任务查阅相关源码和测试。需求以用户最新确认内容为准，实现以代码为准，有差异时记录缺口。详细验收标准见 [PLAN.md](./PLAN.md)，操作和规则出处见 [README.md](./README.md)。

## 重要任务完成时自动更新

每次完成重要功能、修复、技术决策或环境变更后，Agent 须在同一任务内主动更新下列相关文件，再提交或交付，无需用户提醒。

| 文件 | 更新条件与写法 |
| --- | --- |
| `AGENTS.md` | 工具链、启动方式、目录或协作规范改变时修订 |
| `PROJECT_CONTEXT.md` | 已确认需求、架构或关键参数改变时，保留决策及原因 |
| `PROGRESS.md` | 替换当前快照，写明日期、完成项、验证结果和遗留问题。任务中断时留下断点与下一步 |
| `TODO.md` | 移除已完成项，调整剩余任务的优先级和验收条件，区分建议与已确认范围 |
| `CHANGELOG.md` | 重要代码变更按日期倒序追加，简述行为变化和影响。仅在已有提交时引用真实提交号 |

只改受影响的条目。跨文件用链接，不复制聊天记录和日志，严禁写入密码、令牌、密钥等凭证。交付前检查 `git status --short`、`git diff --check` 和新增文件，核对已完成与待办是否一致。未验证的结果明确标注。

## 本机开发环境

Windows 下实测 Node.js `v22.12.0` 和 npm `10.9.0`。当前安装在 `E:\codeTool\nvm\v22.12.0`，使用 `package-lock.json`。`.nvmrc` 和 CI 指定 22.12.0，`package.json` 要求 `>=22.12.0`。不要依赖终端默认版本或改动全局 NVM 设置。

在项目根目录用 PowerShell 启动，仅对当前进程及其子进程选用该版本。

```powershell
$env:Path = (Join-Path $env:NVM_HOME 'v22.12.0') + ';' + $env:Path
node -p "process.version + ' ' + process.execPath"
npm.cmd --version
# 首次安装或需按锁文件重装时，先执行 npm.cmd ci
npm.cmd run dev -- --host 127.0.0.1 --port 5186 --strictPort
```

默认用 npm 启动项目供用户试玩，验证页面可访问后保留服务运行。访问 [http://127.0.0.1:5186/](http://127.0.0.1:5186/)。已安装依赖时也可运行 `.\start.cmd`，脚本优先使用 `%NVM_HOME%\v22.12.0` 并打开浏览器。脚本未设严格端口，端口冲突时以 Vite 输出为准。

## 代码与验证

- 联机本机试玩使用 `npm.cmd run dev:online`，构建 `dist-online/` 后启动 [127.0.0.1:5188](http://127.0.0.1:5188/)。已构建时用 `npm.cmd run start:online`。Node 22.12 通过脚本开启实验性 SQLite，安装依赖需包含开发依赖 tsx。联机代码在 `server/`、`shared/`、`src/online.ts` 和 `src/RoomPanel.vue`。不要提交数据库、`data/`、邀请链接、座位凭证或 `dist-online/`。
- 联机改动另运行 `npm.cmd run test:online` 和 `npm.cmd run test:rooms`，后者使用 4188 端口。单机版的 Pages 和离线导出不依赖后端。

- Vue 3、Pinia、TypeScript 严格模式、Three.js、Vite。入口和界面在 `src/main.ts`、`src/*.vue`、`src/style.css`，玩法和人机策略在 `src/*.ts`，渲染在 `src/scene/`，内联台球录音在 `src/audio/`，其他静态资源在 `public/`，测试在 `tests/`。
- 沿用 Vue `<script setup lang="ts">` 和 ES 模块。遵循 Prettier 配置，单引号、无行尾分号、行宽 100。物理和规则应能独立于 DOM 测试，勿在界面中重复实现。
- 逻辑改动补相应 Vitest 用例，运行 `npm.cmd test` 和 `npm.cmd run build`。交互或渲染改动按端运行 `npm.cmd run test:browser`、`npm.cmd run test:mobile`。两者会重新构建，使用本机 Chrome 或设置 `BROWSER_CHANNEL=msedge` 使用 Edge。桌面、手机测试分别使用 4186、4187 临时端口预览网页构建。
- 常规构建只生成 `dist/`。仅在用户明确需要更新离线版时运行 `npm.cmd run build:offline`，它会重写受 Git 跟踪的 `菜鸟桌球.html`，勿手改。仅改文档时无需构建。勿提交 `dist/`、`.qa/` 或 `node_modules/`。

## Git 提交说明

- 提交标题使用中文，简明概括本次改动。
- 如需补充正文，也使用中文说明改动原因和影响。代码标识符、文件路径和技术名称可保留原文。

提交标题示例为 `调整中式台球桌中袋圆角，保持袋口净宽不变`。
