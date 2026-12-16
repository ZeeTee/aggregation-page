# aggregation-page · 在线工具箱

把日常用得到的小工具集中放在一个页面上的**自托管工具箱**。

- 门户页(`/`)自动列出全部工具,支持搜索与标签过滤
- 每个工具是 `tools/<slug>/` 下的一个页面,**新增工具不用改门户**
- 构建产物是纯静态文件(`dist/`),同一个 Node 进程还提供 `/api/*`(少数工具需要后端能力)
- 通过 **Cloudflare 隧道**发布到 `https://www.zeetng.cloud`,无需开放公网端口、无需 ICP 备案

> 当前状态:**TypeScript 版已全量上线**。线上由 Node 单进程(静态 + `/api/*`)提供服务;
> Python 实现已停用,仅保留作回滚(见文末「迁移状态」)。设计与决策过程见 `docs/ts-rewrite-plan.md`。

## 技术栈

| 层 | 选型 |
| --- | --- |
| 语言 | TypeScript(strict,`noUncheckedIndexedAccess`) |
| 前端 | 原生 DOM(无 UI 框架) |
| 构建 | Vite 8(多页应用 MPA) |
| 服务端 | Node 22 单进程:`node:http` 手写静态托管 + `/api`(esbuild 打成单文件,零运行时依赖) |
| 测试 | Vitest + happy-dom |
| 包管理 | npm(registry 已指向 npmmirror) |

## 目录结构

```
aggregation-page/
├── package.json / tsconfig.json / vite.config.ts / .env.example
├── index.html                    # 门户页入口
├── src/
│   ├── hub/                      # 门户:卡片渲染、搜索、标签过滤
│   ├── shared/                   # 前后端共享:types / api 信封 / dom / toast / clipboard / base.css
│   └── build/                    # 构建期:扫描 tools/、virtual:tools、tools.json
├── server/                       # Node 服务端(零运行时依赖)
│   ├── index.ts                  #   入口:环境、校验 dist、监听、信号
│   ├── app.ts                    #   HTTP 组装(便于单测)
│   ├── static.ts                 #   静态托管:路径穿越防护 / ETag / 分级缓存
│   ├── proxy.ts                  #   子路径反代:/tools/sequoia-x/app、/deai
│   ├── api.ts                    #   /api 分发:信封、体积上限、超时
│   ├── security.ts               #   安全头、限流、真实 IP
│   ├── log.ts                    #   JSON lines 日志
│   └── routes/                   #   接口注册表(显式列出,便于审查)
├── scripts/                      # dev(双进程)/ build-server(esbuild)/ smoke
├── tools/                        # 一个目录一个工具
│   ├── dsh-url/                  #   TS 工具(需后端):🔑 DSH 登录地址,含自己的 README
│   ├── dsh-restart/              #   TS 工具(需后端):🔄 重启 DSH,含自己的 README
│   ├── manual-news/              #   TS 工具(需后端):📰 手工新闻,含自己的 README
│   ├── dsh-update/               #   TS 工具(需后端):🤖 DSH 更新,含自己的 README
│   ├── xhs-cards/                #   TS 工具(需后端):📕 小红书卡片,含 zip.ts
│   ├── timestamp/                #   TS 工具:index.html + main.ts + style.css
│   └── json-format/              #   vanilla 工具(未迁移,整目录原样拷贝)
├── tests/                        # Vitest:12 个文件 / 172 个用例
├── dist/  dist-server/           # 构建产物(gitignore)
├── public/                       # Python 版旧产物(gitignore,回滚期保留)
├── deploy/                       # systemd 单元(Node 版 + Python 回滚版)
├── docs/ts-rewrite-plan.md       # 架构方案与分阶段实施记录
└── templates/tool/               # 新工具模板(复制即用)
```

## 常用命令

```bash
npm install            # 首次
npm run dev            # 开发模式:Vite(5173)+ Node API(8090),/api 走代理
npm run build          # 构建前端(dist/)+ 服务端(dist-server/)
npm start              # 启动服务端(需先 build;默认 127.0.0.1:8080)
npm run preview        # 只看前端产物 http://127.0.0.1:8081
npm run typecheck      # tsc 全量类型检查
npm test               # Vitest(172 个用例 / 12 个文件)
npm run smoke          # 冒烟:31 项状态码断言(--port 8080 打本机,--public 打线上)
```

实测:构建 **约 1 秒**,172 个测试约 **20 秒**,冒烟 31 项约 1 秒。

端口约定:线上服务监听 **8080**;开发模式把 API 起在 **8090**,这样 `npm run dev` 不会打扰正在运行的服务。

## 新增一个工具

### 方式一:TypeScript 工具(推荐)

```bash
mkdir tools/my-tool
```

`tools/my-tool/tool.json`:

```json
{ "name": "我的工具", "description": "一句话说明", "tags": ["开发"], "icon": "🧰" }
```

`tools/my-tool/index.html`(只写结构,样式与逻辑在 TS 里):

```html
<!DOCTYPE html>
<html lang="zh-CN">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>我的工具 · 在线工具箱</title></head>
<body>
<header class="site-head"><div class="inner">
  <a class="brand" href="/">← 在线工具箱</a>
  <p class="tagline">🧰 我的工具</p>
</div></header>
<main class="wrap"><section class="card"><h2>功能</h2><div id="app"></div></section></main>
<script type="module" src="./main.ts"></script>
</body>
</html>
```

`tools/my-tool/main.ts`:

```ts
import '../../src/shared/base.css';
import { must } from '../../src/shared/dom';
import { toast } from '../../src/shared/toast';

must('#app').textContent = 'Hello';
toast('工具已加载');
```

### 方式二:沿用旧写法(vanilla)

只放 `tool.json` + 自包含的 `index.html`(不建 `main.ts`)。构建时会**整目录原样拷贝**,
可选择性引入 `/assets/base.css` 复用站点配色。

> 目录名必须是 ASCII 小写字母/数字/连字符(URL 片段就是它);中文名写在 `name` 字段。
> 元数据不合法会**直接让构建失败**,避免上线坏卡片。

## 后端接口

单进程同时托管静态文件与 `/api/*`,响应统一信封(类型见 `src/shared/types.ts`):

```jsonc
// 成功
{ "ok": true,  "data": { ... } }
// 失败
{ "ok": false, "error": { "code": "rate_limited", "message": "请求过于频繁,请稍后再试" } }
```

内置接口:

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/health` | 存活探针:版本、运行时长、工具数量 |
| GET | `/api/tools` | 工具清单(读 `dist/tools.json`,带 mtime 缓存) |
| POST | `/api/echo` | 回显请求体(用于验证 JSON/体积/方法/超时各分支) |
| GET | `/api/dsh/login-url` | 🔑 **需要 `X-Api-Key`**:返回本机 DSH Web UI 的登录地址(含进程 token) |
| POST | `/api/dsh/restart` | 🔑⚠️ **需要 `X-Api-Key`**:重启 dsh(pm2 托管)。有副作用,带 60 秒冷却 |
| GET | `/api/news/manual` | 🔑 **需要 `X-Api-Key`**:手工新闻队列(读 ai-news-daily 的数据) |
| POST | `/api/news/manual` | 🔑⚠️ **需要 `X-Api-Key`**:添加一条手工新闻(进下一次日报),带 3 秒冷却 |
| GET | `/api/dsh/update` | 🔑 **需要 `X-Api-Key`**:DSH 版本检测与更新任务进度 |
| POST | `/api/dsh/update` | 🔑⚠️ **需要 `X-Api-Key`**:更新/回滚 DSH 并重启(**后台任务**),带 60 秒冷却 |
| POST | `/api/xhs/cards` | 🔑⚠️ **需要 `X-Api-Key`**:**强制重新生成**某天的卡片(调 ai-news-daily 的 `make_cards --force`),带 3 秒冷却。日常不需要 —— cron 每天 07:00 已自动生成 |
| GET | `/api/xhs/dates` | **公开**:哪些日期已生成卡片(新的在前,带张数) |
| GET | `/api/xhs/cards` | **公开**:读某天已生成的卡片清单(`?date=`),**只读、不生成**。没有则 404 |
| GET | `/api/xhs/card` | **公开**(`<img>` 带不了请求头):取一张卡片 PNG。`date` 须为 `YYYY-MM-DD`、`name` 须为 `card-NN.png`,越界一律 400 |

新增接口:在 `server/routes/` 建文件导出工厂函数 → 在 `server/routes/index.ts` **显式注册**
(需要凭据的标 `auth: true`)→ 共享类型补到 `src/shared/types.ts`。

接口层统一行为:`/api/*` 每 IP 60 次/分钟(超限 429 + `Retry-After`)、请求体上限 64KB(超限 413)、
单请求 10 秒超时(504)、响应 `Cache-Control: no-store`。

### 需要密钥的接口(fail-closed)

```bash
# .env(600 权限,不入库)
TOOLBOX_API_KEY=<你的密钥>

AUTH_RATE_LIMIT=30       # 这类接口独立限流(普通接口 60/分钟)
                        # ⚠️ 别调太低:「重启 DSH」靠轮询 login-url 等新令牌,
                        #    dsh 启动到打印 token 实测约 8.6 秒;5/分钟时轮询会在 token
                        #    出现前就被 429 挡住(见过这个故障)。爆破由失败预算兜底。
AUTH_FAILURE_BUDGET=10   # 全局失败预算:10 分钟内累计失败 10 次 → 整体冷却 10 分钟
```

行为约定:

- **未配置密钥 → 503**(不是放行)
- 密钥用 `X-Api-Key` 头传递,**绝不放进 URL**;比较用 `timingSafeEqual`
- 失败响应固定文案,不泄漏任何 token 片段;服务端日志只记 token 前 8 位
- 前端**每次获取都要重新输入密钥,不做任何保存**(不写 localStorage / sessionStorage / cookie),
  请求结束即清空输入框;密钥只通过 `X-Api-Key` 头发送

**有副作用的接口**(`POST /api/dsh/restart`、`POST /api/news/manual`、`POST /api/dsh/update`、`POST /api/xhs/cards`)额外要求:

- 命令与参数必须是**常量**,用 `execFile`(不经 shell)执行,调用方输入不得进入命令
- 必须能被**反复调用也不至于造成危害**:本接口有 `DSH_RESTART_COOLDOWN`(默认 60 秒)冷却
- 前端必须有**二次确认**;失败不得进入冷却(便于立即重试)
- 失败详情只写服务端日志,不回给公网调用方

### 🔑 DSH 登录地址工具(`tools/dsh-url/`)

一键取到本机 DSH Web UI 的登录地址。实现要点(实测结论见 `docs/ts-rewrite-plan.md` §12):

- token 是 `dsh web` 的**进程级令牌**,不落盘,只在 pm2 启动日志里出现一次
- 取法:读 `<DSH_LOG_DIR>/<DSH_LOG_PREFIX>*` 里最后一条 `token=...` → 带 `Host: <DSH_PUBLIC_HOST>`
  请求 `/?token=…`,**必须返回 303 才算有效**(直连 `127.0.0.1` 会 401,这是最容易踩的坑)
- 响应里的 `valid: false` 表示 dsh 重启过、token 已失效,界面会红字提示 `pm2 restart dsh`
- ⚠️ 该 URL 里的 token 等同于 **root 级入口**,页面默认打码显示,并提示勿分享

> 密钥强度提醒:如果密钥是短数字串(例如 6 位 PIN),即使有"独立限流 + 全局失败预算",
> 面对大量 IP 的分布式猜测仍然偏弱。建议 `openssl rand -hex 32` 生成随机密钥,
> 换密钥只需改 `.env` 并 `systemctl restart aggregation-page`。

## 部署

```
访客 → Cloudflare 边缘(自动 HTTPS)→ cloudflared 隧道 → 本机 127.0.0.1:8080(Node:静态 + /api)
                                                             ├─ /tools/sequoia-x/app/* → 127.0.0.1:8787 (A 股看板)
                                                             └─ /deai/*               → 127.0.0.1:8000 (wxcloud-django-tools)
```

```bash
# 构建 + 重启服务
npm run build
sudo systemctl restart aggregation-page

# 冒烟(本机或线上)
npm run smoke -- --port 8080
npm run smoke -- --public

# 隧道配置在 /etc/cloudflared/config.yml,无需开端口/备案
```

### /deai 子路径(wxcloud-django-tools)

`https://www.zeetng.cloud/deai/*` 由本服务反代到本机 Django(`127.0.0.1:8000`),
转发时去掉 `/deai` 前缀,所以项目原有接口不变:

- `GET  /deai/api/health` → 项目 `GET /api/health`
- `POST /deai/api/rewrite` → 项目 `POST /api/rewrite`
- 其余 `/api/*` 同理

目标地址可用 `DEAI_API_URL` 覆盖(默认 `http://127.0.0.1:8000`)。Django 由
`wxcloud-django-tools.service`(gunicorn,监听 `127.0.0.1:8000`)托管:

```bash
sudo systemctl status wxcloud-django-tools
sudo systemctl restart wxcloud-django-tools
```

项目自身要求调用方带 `X-WX-OPENID`(由微信云托管注入);当前按项目配置
`DEAI_ALLOW_ANONYMOUS=false`,因此从公网直接请求业务接口会返回 401,这是
项目的身份策略而不是反代故障。探活接口 `/deai/api/health` 不需要身份。

生产服务只依赖 Node 内置模块:`dist-server/index.js` 是 esbuild 打出的单文件,无 `node_modules`。
单元文件见 `deploy/aggregation-page.service`(`MemoryMax=384M`,`Restart=always`,
可选读取项目根目录的 `.env`)。

## 安全约定(后端工具必读)

站点经隧道对公网开放,因此 `/api/*` 一律按公网可达设计:

- 密钥只放 `.env`(600 权限,不入库),**不得**进入前端 bundle
- 需要凭据的接口用共享密钥(`X-Api-Key`),**未配置密钥时返回 503 而不是放行**
- 不接受任意文件路径、不执行 shell、外部请求域名写死白名单(防 SSRF)
- 所有 `/api/*` 限流(默认 60 次/分钟/IP);静态资源不受影响
- 安全响应头:`nosniff` / `Referrer-Policy: no-referrer` / `X-Frame-Options: DENY` / CSP
  (CSP 目前保留 `'unsafe-inline'`,因为 vanilla 工具还有内联脚本;全部迁移为 TS 后应移除)
- 路径穿越双重防护:URL 归一化 + `resolveWithin` 前缀校验(含 `%00` 解码后再查一次)

## 视觉设计

暗色玻璃拟态 + 极光背景,全部是 CSS(无动画库、无 UI 框架):

| 元素 | 做法 |
| --- | --- |
| 背景 | `body::before` 三团径向渐变做缓慢漂移的极光(`@keyframes aurora`);`body::after` 叠加网格并向下淡出 |
| 卡片 | 半透明 + `backdrop-filter` 玻璃;悬停上浮、图标微旋、用 mask 抠出 1px 渐变描边 |
| 入场 | 卡片逐个淡入上移,`--i` 由 JS 写入,`animation-delay: calc(var(--i) * 45ms)` |
| 主按钮 | 青→紫渐变 + 投影;次要按钮玻璃底 + 悬停描边 |
| 首页顶部 | **不再单独显示站点名**(避免与浏览器标签重复);改为英雄区:渐变副标题 + 内嵌搜索框 |
| 无障碍 | `prefers-reduced-motion: reduce` 时全部动效关闭 |

设计 token 集中在 `src/shared/base.css` 的 `:root`(配色、圆角、玻璃与模糊强度),
换主题只改这一处。当前为**暗色单主题**(`color-scheme: dark`)。

## 迁移状态(与 Python 版的关系)

| 部分 | Python 版(已停用) | TypeScript 版(线上) |
| --- | --- | --- |
| 门户页 | `build.py` + `aggregation_page/render.py` | ✅ `src/hub` + Vite |
| 工具构建 | 整目录拷贝 | ✅ TS 工具编译 + vanilla 拷贝 |
| 工具元数据 | `registry.py` | ✅ `src/build/tools.ts`(构建期强校验) |
| 静态服务 | `serve.py` | ✅ `server/`(Node,已在 8080 运行) |
| 后端接口 | 无 | ✅ `/api/health`、`/api/tools`、`/api/echo`、`/api/dsh/login-url`、`/api/dsh/restart`、`/api/news/manual`、`/api/xhs/dates`、`/api/xhs/cards`、`/api/xhs/card` |
| systemd | `aggregation-page-python.service`(disabled) | ✅ `aggregation-page.service`(enabled) |

**回滚方式**(Python 单元保留一周):

```bash
sudo systemctl stop aggregation-page
sudo systemctl start aggregation-page-python
```

稳定运行一周后可清理:删除 `aggregation-page-python.service`,以及 Python 实现
(`build.py`、`serve.py`、`aggregation_page/`、`public/`)。届时 `registry.py` 里那条
"跳过带 `main.ts` 的工具"的迁移守卫也可以一并删除。

## 文档

| 文件 | 内容 |
| --- | --- |
| `README.md`(本文) | 当前怎么用:命令、新增工具、接口与安全约定、部署、视觉设计 |
| `docs/ts-rewrite-plan.md` | **为什么这么设计**:架构方案(§1–§11)+ 分阶段实施记录与踩坑(§12–§19) |
| `tools/dsh-url/README.md` | 🔑 DSH 登录地址工具:工作原理、密钥策略、排障清单 |
| `tools/dsh-restart/README.md` | 🔄 重启 DSH 工具:流程、三道护栏、排障清单 |
| `tools/manual-news/README.md` | 📰 手工新闻工具:与日报系统(Python)如何打通、安全约束、排障清单 |
| `tools/dsh-update/README.md` | 🤖 DSH 更新工具:为什么回滚放在工具站、版本通道的坑、安全约束 |
| `.env.example` | 所有服务端环境变量及含义 |

## 给 AI 助手的 skill

`.dsh/skills/add-tool/SKILL.md` 把「新增一个工具」的全套约定固化成了 DSH 的 skill:
目录结构与 `tool.json` 校验规则、TS / vanilla 两种写法、共享模块、后端接口注册步骤、
密钥与安全约束、以及 typecheck → test → build → restart → smoke → 提交推送的验证流程。

这样换个新会话也不用重新交代规矩,说一句"加个 XX 工具"即可自动按标准流程执行。

### 发现机制与本地挂载(换机器时需要重建)

DSH 从**当前工作目录向上找第一个 `.git`** 作为项目根,再读 `<项目根>/.dsh/skills/`。
本机的工作目录是 `/root/dshworkspace`(它本身不是 git 仓库),所以项目内的 skill
**不会自动被发现** —— 需要在工作目录一侧挂一个软链(已在本地建好,**不在 git 里**):

```bash
mkdir -p /root/dshworkspace/.dsh/skills
ln -sfn /root/dshworkspace/aggregation-page/.dsh/skills/add-tool \
        /root/dshworkspace/.dsh/skills/add-tool
```

真实文件只有一份(仓库内这个),上面是软链 —— 单一来源,不会漂移。建好后 DSH 会
热加载,无需重启。若哪天从 `aggregation-page/` 目录内部启动会话,项目根就是它自己,
软链反而用不上,skill 直接生效。
