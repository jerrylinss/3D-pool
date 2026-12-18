# 菜鸟桌球好友联机与自建服务器部署计划书

> **实施进度**　三种玩法已支持[本机好友对战](./README.md#好友对战)，包括辅助锁定、实时动作、快捷弹幕、出杆计时和总局数。下文保留立项时的方案与部署目标。目前使用 Node HTTP、Socket.IO 仅 WebSocket 传输及 SQLite 单表快照。尚未交付生产部署包，请勿直接运行第七至十节的部署命令或用轮询请求检查本机服务。

2026 年 12 月 18 日，基于 [游戏版本 f36f6d4](https://github.com/jerrylinss/3D-pool/commit/f36f6d4be0b1f3c5202e68c47ac2413b98465443)

**建议先在本机验证双人对局，再租服务器。** 如果已有服务器，现在只需确认配置、域名和管理权限。第一局的目标是你用电脑建房，好友用手机流量打开邀请链接，两人轮流出杆、断线后能回到原局、看到相同的比分并能再来一局。

当前代码是单机版。把现有 `dist/` 上传到自己的服务器，两人都能打开游戏，但各自的浏览器仍各算一局。好友房需要新增后端、房间界面、同步协议和存档。本文是实施计划，联机功能和生产配置尚未交付。

## 一、你需要准备什么

| 事项 | 建议做法 | 负责人 |
| --- | --- | --- |
| 服务器 | 先用现有电脑开发。准备外网联测时再租一台 Linux 云服务器，或复用符合条件的现有主机。 | 你 |
| 域名 | 可复用已有域名下的子域名，如 `pool.example.com`。你需要能添加 DNS 记录。 | 你 |
| 后端 | 在原仓库增加可独立启动的 `server/` 服务，沿用 TypeScript 和根目录 npm 锁文件。无需再建 GitHub 仓库。 | 开发者 |
| 数据库 | 首版用服务器本机 SQLite 文件，程序自动建表和升级。无需购买云数据库、安装 MySQL 或准备 Redis。 | 开发者 |
| 发布 | 开发者交付通过测试的版本、部署文件和恢复步骤。你管理云账号、域名、密钥和备份。 | 共同 |
| 试玩 | 准备两台设备和两个网络，邀请一位好友，完成第九节的联机验收。 | 你和好友 |

**首版范围建议**　先做中式八球、两人私密房、访客昵称、断线重连和再来一局。九球和追分按同一架构接入，分别验证推杆和计分。保留同机、人机和练习。不要求好友注册，也暂不做大厅、排位、聊天、充值或跨设备账号。

## 二、选择服务器和接入方式

下文主流程按一台空闲的 Ubuntu 24.04 LTS 云服务器编写。配置是几位好友试用的起点，尚未做线上压测。先按月开通，实测两地延迟和流量后再决定是否续费。

| 项目 | 选择与检查 |
| --- | --- |
| 计算和磁盘 | 建议 x86-64、2 核、4 GB 内存、40 GB SSD，本地磁盘持久保存数据库。3D 画面由玩家设备渲染，服务器不需要显卡。 |
| 网络 | 建议固定公网 IPv4，起步可试 5 Mbps 出网带宽。选双方访问稳定的机房，比较晚间延迟、丢包、出网流量包和超额单价。 |
| 预算 | 向云厂商核对主机、公网 IP、带宽或流量、快照与异地备份费用，再加域名年费。已有合适主机和域名时可直接复用。 |
| 访问权限 | 准备一名有 sudo 权限的管理员、SSH 公钥、域名解析权和云防火墙管理权。保留云控制台救援通道。 |

### 已有服务器时怎么选

- **已有宝塔、1Panel 或 Nginx。** 先备份站点和反向代理配置。保留现有 80/443 入口，采用第八节的已有站点方案。不要同时启动第二个公网入口。
- **家用电脑或 NAS。** 先向运营商核实公网入站、端口限制和地址是否变化。若处在运营商共享地址后，简单端口映射可能不可用。可改用云主机，或让双方加入受控私网后再测试。不要暴露 NAS 管理页。
- **只有静态网站空间。** 需要能持续运行 Node.js、支持 WebSocket 且有持久磁盘的主机。当前 GitHub Pages 可继续提供单机版。

### 在开通公网服务前确认

若使用中国内地节点，购机前请向实际接入商核实主体、域名、备案资格、ICP备案及公安备案流程，可参照[接入商备案说明](https://help.aliyun.com/zh/icp-filing/basic-icp-service/user-guide/icp-filing-application-overview)。如涉及面向公众的网络游戏出版或运营，另向主管部门核实[《网络出版服务管理规定》第二十七条](https://www.nppa.gov.cn/xxgk/fdzdgknr/zcfg_210/bmgz_213/202112/t20211209_442163.html)等要求。仅凭“免费”或“好友房”不能判断是否豁免。适用要求未确认前先在本机或受控测试环境验证。

## 三、如何让两台设备打同一局

**由服务器判定球权、球位和胜负。** 两端各自控制视角、画质和瞄准，出杆后只向服务器提交操作。两台设备即使帧率不同，也以服务器给出的同一份结果继续下一杆。

| 组件 | 本项目中的改动 |
| --- | --- |
| 网页客户端 | 在 `src/Lobby.vue` 增加「好友对战」「创建房间」「加入房间」。在 `src/App.vue` 显示双方在线状态、当前球权、重连和离开确认。 |
| 游戏核心 | 将 `game.ts`、`physics.ts`、`model.ts`、`cue.ts` 的无界面逻辑整理到 `shared/`。分离 `stroke.ts` 对相机常量的依赖，后端不加载 Vue、Three.js 或音频。 |
| 对局服务 | 新增 `server/`，建议 Node.js 24 LTS、TypeScript、Fastify、Socket.IO。一个服务提供静态网页、HTTP 接口和实时连接。上线前按 [Node.js 发布表](https://nodejs.org/en/about/previous-releases)锁定受支持的补丁版本，同步验证本机、CI 和镜像。 |
| 公网入口 | 两台设备访问同一个 HTTPS 域名。Caddy 将网页、`/api/` 和 `/socket.io/` 转发至 `app:3000`，使用[反向代理的 WebSocket 支持](https://caddyserver.com/docs/caddyfile/directives/reverse_proxy)。 |

### 一杆如何同步

1. 房主建房，好友加入并确认准备。服务端只生成一次随机球阵，发给双方同一份初始快照。客户端不自行随机摆球。
2. 瞄准、拉杆和自由球预览留在本机。按「确认摆放」才提交坐标。出杆提交方向、归一化力度、打点、仰角、局号、版本和唯一操作号。服务器校验身份、球权、阶段、数值和范围，并统一执行摆球、力度换算与避让。
3. 服务器按现有 240 Hz 物理步长推进。首版可在工作线程预计算一杆，按约 20 帧每秒抽取球位，带时间戳和碰撞、进袋事件发给双方。网页插值播放，音效和星光按事件编号只播一次。
4. 服务端调用现有规则结算，落库后广播最终球位、分组、球权、犯规、比分与胜负。播放结束前禁止下一杆。前端回到菜单或手机切后台时，另一端的对局仍由服务端管理。

## 四、数据库、重连与房间权限

**首版只运行一个对局服务实例。** 服务器内存保存活跃房间，SQLite 保存能恢复对局的关键记录。按杆和规则决定写入，不逐帧写库。[SQLite 的并发说明](https://www.sqlite.org/whentouse.html)指出同一数据库同时只有一个写入者。若出现持续写锁等待或需要多台应用服务器，再评估 PostgreSQL 和跨实例房间调度。

| 建议数据表 | 保存什么 | 约束或用途 |
| --- | --- | --- |
| rooms | 房间 ID、模式、状态、邀请摘要、失效时间 | 一次性邀请，满员拒绝第三人 |
| seats | 房间、座位、昵称、重连凭据摘要、最后在线时间 | 房间与座位组合唯一，双方凭据独立 |
| games | 局号、规则版本、初始球阵、最新快照、版本号、比分 | 保存分组、自由球、待选判罚、开球方和犯规状态 |
| actions | 操作号、座位、前置版本、参数、处理状态、结果 | 局号与操作号组合唯一，重复请求返回原结果 |

### 防止重复出杆和掉线丢局

1. 每个房间串行处理命令。先核对会话和座位，再按玩家与局号查重，校验版本和阶段。有效命令持久化为待处理，再确认收到。落袋、得分、局面更新与操作完成状态在同一事务提交。
2. 网络重发使用原操作号。已完成的命令直接返回结果，待处理的命令等待原任务。服务重启时从上一稳定快照和原参数重算未完成的一杆，使用同一规则版本。[Socket.IO 默认交付语义](https://socket.io/docs/v4/delivery-guarantees/)需要应用自行处理漏收和重复。
3. 断线时让已出手的一杆结算，暂停下一杆，建议保座 120 秒。重连时校验原座位并下发最新快照，过期可由对手结束房间。首版掉线超时按中止处理，不自动判胜。[连接恢复也可能失败](https://socket.io/docs/v4/connection-state-recovery/)。

### 房间只给受邀好友

房主用私有建房码换取会话。好友只收到含随机一次性邀请的链接，建议 10 分钟有效。邀请放在 URL 片段中，兑换后清除。座位会话用 Secure、HttpOnly、SameSite Cookie。重连使用同一浏览器。按 [OWASP 指南](https://cheatsheetseries.owasp.org/cheatsheets/WebSocket_Security_Cheat_Sheet.html)校验来源、逐条授权、限频并限制消息长度。日志不记录邀请、Cookie 或建房码。

## 五、开发顺序和交付条件

建议先完成下表前三步，再购买用于试运行的主机。工期是单名熟悉项目的开发者的初估，按工作日计，不含域名、备案、服务商审批和九球、追分扩展。

| 阶段 | 主要交付 | 通过条件 | 估时 |
| --- | --- | --- | --- |
| 1　整理核心 | 共用规则、物理、快照读写和输入校验 | 现有 99 项回归通过，Node 可独立完成一杆 | 1–2 天 |
| 2　建立房间 | 访客、建房、邀请、准备、座位和退出 | 两个独立浏览器加入同房，第三人被拒 | 2–3 天 |
| 3　中八联机 | 同步球阵、出杆、自由球、判罚选择和下一局 | 两端打完一局，每杆状态一致，不能越权操作 | 3–5 天 |
| 4　恢复与保护 | SQLite 迁移、幂等、重连、服务重启、限流 | 模拟断网、刷新和重复消息，比分只更新一次 | 2–3 天 |
| 5　外网试用 | 发布包、证书、健康检查、备份和回滚 | 双网络实战通过，并成功演练一次恢复 | 1–2 天 |

**预计合计 9–15 个工作日。** 首版通过后再接九球推杆、三次犯规和追分自定义计分。先复用同一房间协议，按玩法增加测试。

### 开发者交付清单

- 在原仓库增加 `shared/`、`server/`、`src/online/`、迁移脚本和联机测试。把现由 `App.vue` 直接修改的重开、交还球权等操作改为服务端命令。保留原来的本地模式。
- 增加 `npm run dev:online`、`npm run test:online` 和 `npm run build:online`。本地启动网页及后端，由 Vite 代理 API 与实时连接。用两个独立浏览器配置文件验证，避免共用同一 Cookie。
- 交付 `Dockerfile`、`.dockerignore`、`compose.yaml`、`compose.panel.yaml`、`Caddyfile`、无凭据配置样例、健康检查和备份恢复说明。CI 应构建并测试联机镜像，同时保持 Pages 只发布单机版。
- 提供已测试的发布标签和完整提交号。部署前实测全新安装、旧库升级和恢复。**目前仓库没有这些联机命令或部署文件。第七节起的操作须等交付后再执行。**

### 本机验收先于上云

拿到联机代码后，在项目根目录依次运行 `npm ci`、`npm test`、`npm run test:online`、`npm run build:online`。全部通过后执行 `npm run dev:online`，在两个浏览器中轮流打一局。开发配置必须提供本机测试用的建房方式，生产密钥不可用于联调。

## 六、你可以先做的服务器准备

只对全新的 Ubuntu 24.04 主机执行本节安装步骤。已有网站先做主机快照并检查占用。示例中的 `pool.example.com`、`203.0.113.10` 和 `ubuntu` 要换成你的域名、公网 IP 和实际登录用户。

### 1. 从 Windows 安全登录

如已有可用的 SSH 密钥，直接使用。否则在 PowerShell 下创建专用密钥，文件已存在时勿覆盖。设置口令，将 .pub 公钥导入云主机控制台，首次连接时用控制台核对主机指纹。可参见 [Ubuntu 密钥认证说明](https://ubuntu.com/server/docs/how-to/security/openssh-server/)。

```powershell
New-Item -ItemType Directory -Force "$HOME/.ssh"
ssh-keygen -t ed25519 -f "$HOME/.ssh/cnpool"
Get-Content "$HOME/.ssh/cnpool.pub"
ssh -i "$HOME/.ssh/cnpool" ubuntu@203.0.113.10
```

云安全组只允许你的管理 IP 或管理 VPN 访问 SSH 端口。公网网站开放 TCP 80 和 443，若启用 IPv6 同步检查规则。不要开放 3000、5186、数据库或面板管理端口。Docker 发布端口可能绕过部分 [UFW 规则](https://docs.docker.com/engine/network/packet-filtering-firewalls/)，需要同时检查云安全组和容器端口映射。

### 2. 配置域名，检查主机

向 DNS 添加主机记录 `pool`，类型 A，值为服务器公网 IPv4。只有 IPv6 已能到达同一主机时才加 AAAA。首次验证先用纯 DNS 解析。Windows 运行 `Resolve-DnsName pool.example.com` 核对地址。

登录服务器后运行下列命令。核对系统、磁盘余量和 80/443 占用。需要重启时先安排维护时间。不要在已有主机上直接卸载运行中的组件。

```bash
cat /etc/os-release
df -h /
sudo ss -lntp
sudo apt update
sudo apt install -y git ca-certificates curl openssl sqlite3 nano
```

### 3. 安装 Docker

若未安装，按 [Docker 官方 Ubuntu 安装页](https://docs.docker.com/engine/install/ubuntu/)的 “Install using the apt repository” 配置签名密钥和软件源，再安装 Docker Engine、Buildx 与 Compose 插件。已有 Docker 的面板主机跳过安装。用 `sudo docker version` 和 `sudo docker compose version` 确认均能返回版本，检查云主机能访问 GitHub 和所用镜像仓库。

## 七、联机版交付后怎样首次部署

**以下是未来的发布约定。** 当前单机版没有这些文件。收到开发者给出的联机版本标签及完整提交号后，在服务器的 Bash 终端操作。每步确认成功再继续。正式上公网前完成第二节的检查。

### 1. 取回固定版本

```bash
read -r -p '输入已验收的联机版本标签 ' TAG
git clone --branch "$TAG" --depth 1 \
  https://github.com/jerrylinss/3D-pool.git "$HOME/cnpool-$TAG"
cd "$HOME/cnpool-$TAG"
git rev-parse HEAD
ls Dockerfile compose.yaml compose.panel.yaml Caddyfile
```

核对完整提交号和文件清单。版本或文件不符就停下。仓库若改为私有，使用只读部署密钥。不要把凭据拼入仓库地址。

### 2. 准备数据目录与配置

以下命令约定应用容器使用 UID/GID 10001，数据目录挂载到 `/data`。首次安装执行一次。已有数据或配置时应先备份并复用。先把示例域名换成你自己的域名。

```bash
sudo install -d -m 750 -o 10001 -g 10001 /srv/cnpool/data
umask 077
mkdir -p "$HOME/.config/cnpool"
ENVFILE="$HOME/.config/cnpool/online.env"
HOST=pool.example.com
if [ ! -e "$ENVFILE" ]; then
  printf 'PUBLIC_HOST=%s\nPUBLIC_ORIGIN=https://%s\n' \
    "$HOST" "$HOST" > "$ENVFILE"
  printf 'HOST_CODE=%s\n' "$(openssl rand -hex 24)" >> "$ENVFILE"
fi
chmod 600 "$ENVFILE"
```

请核对发布包的挂载约定。应用服务 app 需将宿主机 `/srv/cnpool/data` 映射到容器 `/data`，以非 root 用户运行。镜像内的迁移脚本必须能在空目录初始化数据库，重复执行时跳过已应用的版本。

房主在私密终端用 `nano "$ENVFILE"` 核对域名，妥善保存随机建房码。建房码为空时服务必须拒绝启动。不要将配置、数据库、备份、私钥或建房码发给好友、放入网页构建或提交到 Git。

## 八、启动服务并检查公网入口

开发者应将配置写入发布包。下面两种入口选一种。应用镜像内含前端产物和后端，监听容器内 `0.0.0.0:3000`，数据保存在 `/data/pool.sqlite`。Compose 仅向后端注入 PUBLIC_ORIGIN 和 HOST_CODE，入口只读取 PUBLIC_HOST。服务应设置重启策略和健康检查。

| 服务器情况 | 配置方式 |
| --- | --- |
| 空闲新主机 | 用 `compose.yaml` 启动 app 和 caddy。只映射 Caddy 的 80/443，在[内部网络](https://docs.docker.com/compose/how-tos/networking/)转发到 app。持久化 [Caddy 的 /data 和 /config](https://caddyserver.com/docs/running)，以便续证和重启。 |
| 已有站点或面板 | 改用 `compose.panel.yaml`，只启动 app。宿主机上的代理转发至 `127.0.0.1:3000`，应用只绑定宿主机回环端口。若代理也在容器内，两者加入专用共享网络，代理改用 `app:3000`。 |

面板中为子域名单独建站，打开 HTTPS 和 WebSocket 转发，传递 Host、Upgrade、Connection 及原始协议，转发全部路径并关闭 API、实时通道缓存。新主机的 Caddyfile 由开发者提供，如下所示。域名和端口正确时由 [Caddy 自动申请和续期证书](https://caddyserver.com/docs/automatic-https)。

```caddyfile
{$PUBLIC_HOST} {
    reverse_proxy app:3000
}
```

### 启动和验证

在第七节的版本目录中逐条运行。已有站点时将 FILE 改为 `compose.panel.yaml`。换终端后需重新进入版本目录、设置 HOST、FILE 并定义 pool 函数。配置文件使用 [Compose 的 --env-file 参数](https://docs.docker.com/compose/how-tos/environment-variables/variable-interpolation/)读取。

```bash
FILE=compose.yaml
pool() {
  sudo docker compose -p cnpool -f "$FILE" \
    --env-file "$HOME/.config/cnpool/online.env" "$@"
}
pool config --quiet
pool build app
pool run --rm --no-deps app npm run db:migrate
pool up -d --wait
pool ps
curl -fsS "https://$HOST/api/health"
```

## 九、从打开网址到打完第一局

### 邀请好友前

1. `pool ps` 显示服务运行且健康。健康接口通过数据库读写检查后返回 HTTP 200 和版本号，故障返回 503。不要输出配置和密钥。首次申请证书可能需要等待。
2. 用手机关闭 Wi-Fi，浏览器访问你的 HTTPS 域名，核对证书、页面和「好友对战」入口。切勿把 localhost、开发端口或单机版 Pages 地址发给好友。
3. 使用默认 Socket.IO 传输配置时，在服务器运行下列命令，响应应以 `0{` 开始并包含 sid。该测试只验证初始握手。再用电脑浏览器开发者工具检查 WebSocket 升级是否返回 101，参考 [Socket.IO 连接排查](https://socket.io/docs/v4/troubleshooting-connection-issues/)。

```bash
curl -fsS -H "Origin: https://$HOST" \
  "https://$HOST/socket.io/?EIO=4&transport=polling"
```

### 两个独立网络的实战验收

| 谁来做 | 操作 | 合格标准 |
| --- | --- | --- |
| 房主 | 电脑打开网页，选好友对战、中八，输入建房码，复制邀请链接 | 显示等待好友。链接中不含建房码 |
| 好友 | 手机流量打开链接，填昵称、准备 | 双方看到相同的球阵、玩家次序和开球权 |
| 双方 | 轮流击球，故意打空一杆，重选并确认自由球 | 球位、犯规、球权和比分一致。非当前玩家不能出杆 |
| 好友 | 一杆已发出时刷新，或短暂断网再用原浏览器返回 | 恢复原座位，球局继续。没有重复出杆或重复得分 |
| 房主 | 用第三个浏览器打开已用链接，试一次中途离开再回来 | 第三人不能占座，原玩家能重连 |
| 双方 | 打完黑八，核对胜负，再共同确认下一局 | 比分相同，开球方轮换，双方可继续打 |

**完成标准**　实际用两个网络打完一局并开始下一局，记录版本、设备、延迟和异常。开发者另在测试环境验证服务重启恢复、重复提交不重复执行、备份可还原。只看到首页或健康接口成功还不能验收。

## 十、维护、备份与故障恢复

### 备份和升级

每天和每次升级前运行备份。示例使用 [SQLite 在线备份命令](https://www.sqlite.org/cli.html)，备份文件名含 UTC 时间。检查输出为 [ok](https://www.sqlite.org/pragma.html#pragma_integrity_check)，再加密复制到另一台设备。保留最近 7 天和最近 4 周的备份，配置文件另行加密保存。请让开发者把这一步写成定时任务并接入失败提醒。

```bash
sudo install -d -m 700 /srv/cnpool/backups
DB=/srv/cnpool/data/pool.sqlite
B=/srv/cnpool/backups/$(date -u +%Y%m%dT%H%M%SZ).sqlite
sudo test -s "$DB" && sudo sqlite3 -readonly "$DB" ".backup '$B'"
sudo sqlite3 -readonly "$B" 'PRAGMA integrity_check'
```

1. 提前通知好友，停止创建新房，等待当前一局结束。按第七节取回新标签到新目录并核对版本，先构建新镜像。保留旧目录、旧镜像标签和升级前的备份。
2. 在旧目录用第八节定义的 `pool stop app` 停写，做好最终备份。切换新目录，继续使用同一项目名、配置和数据目录。运行迁移、启动、健康检查并复测双人建房。
3. 升级失败先停新版。若数据库兼容，在旧目录重建旧版并启动。若迁移不兼容，先保留故障数据目录全副本，在空目录恢复升级前的 SQLite 文件和属主 10001，避免混入新版 WAL 文件。经确认可接受回退窗口的数据损失后再切换。不要清空数据卷。

### 常见问题先查哪里

| 现象 | 第一步 |
| --- | --- |
| 好友打不开 | 查域名 A/AAAA、云安全组、主机入站和运营商限制。核对外网 80/443 到达正确入口。 |
| 网页能开但建不了房 | 确认是联机版域名，查健康接口、PUBLIC_ORIGIN、建房码及实时连接握手。 |
| 502 或反复掉线 | 运行 `pool ps` 和 `pool logs --tail=80 app`，核对上游地址、WebSocket 转发与代理超时。 |
| 重启后房间消失 | 核对数据库挂载、目录属主、磁盘余量、迁移版本和座位有效期。先保护现有文件。 |

**你下一步只需确认**　是否已有服务器、机房地区和系统、是否装了面板或已有网站、是否有域名解析权。无需发送密码、私钥或验证码。开发者可以先在本机做双人原型。
