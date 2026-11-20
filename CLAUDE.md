# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## 行为规则

1. **任务进度更新**：每次完成一个开发任务后，必须用表格实时更新任务进度（含任务编号、名称、状态、变更文件清单），并列出后续剩余开发任务。
2. **语言要求**：开发全程和思考全程必须都用中文显示。所有与用户的沟通、代码注释、文档内容均使用中文。

## 项目概述

物业租赁综合管理系统 — Electron 桌面应用。采用前后端分离架构：Vue3 前端 + Express 后端，Sequelize ORM（默认 SQLite，可选 MySQL），最后打包为 Electron 桌面应用。

## 常用命令

```bash
# 开发环境启动（前后端并行）
npm run dev

# 仅前端 (Vite dev server, port 5173)
npm run dev:frontend

# 仅后端 (Express + tsx watch, port 3001)
npm run dev:backend

# 全局构建（前端→后端→Electron 打包）
npm run build

# 自动化 API 全量测试（69 用例，需先启动 dev 后端；Windows 用 Git Bash）
bash test-api.sh
& 'C:\Program Files\Git\bin\bash.exe' ./test-api.sh

# 全链路回归（25 项串联，需先启动 dev）
npm run test:regression

# 只跑单元测试（vitest：backend/tests + frontend/tests，纯函数，不需服务）
npm run test:unit

# 仅无服务依赖的门禁（静态铁律 + 对比度 + 双端类型检查 + ESM 产物校验，CI 可直接跑）
npm run test:static

# 单跑静态铁律门禁（emoji/颜色字面量/版本号/生产URL/multer/财务中间件）
npm run check:rules

# 后端 TypeScript 类型检查（不生成输出）
cd backend && npx tsc --noEmit

# 前端 TypeScript 类型检查
cd frontend && npx vue-tsc --noEmit

# 单独构建后端
cd backend && npm run build    # tsc 输出到 backend/dist/

# 单独构建前端
cd frontend && npm run build   # vue-tsc + vite build 输出到 frontend/dist/

# 打包 Electron 安装包
npm run build:electron         # 先完成前后端构建，再运行此命令

# 重拍说明书截图 → 再生成说明书 PDF（均需先启动 dev）
node scripts/capture-manual-screenshots.js
node scripts/generate-manual-pdf.js

# 产品方案 Markdown → PDF（版本号取自 package.json；--html 额外落中间产物，便于排查渲染）
node scripts/generate-proposal-pdf.js
```

**默认登录凭据：** `admin / admin123`（数据库首次启动自动创建）

**版本号**：仅根目录 `package.json` 中的 `version` 字段决定打包版本号。发版前先修改此字段，然后执行 `npm run build` 全量构建。构建产物输出到 `release/` 目录（NSIS 安装包 setup exe + blockmap + latest.yml）。

**打包压缩级别必须是 `normal`（踩过的坑）**：`electron-builder.yml` 的 `compression` 一旦设为 `maximum`，7za 会以最高档 + 单线程压整个 `win-unpacked`（约 590MB），实测 zip 目标耗时 28 分钟、NSIS 目标再花 4 分钟（合计 30+ 分钟），期间 CPU 满载却没有任何进度输出，极易被误判为卡死。`maximum` 与 `normal` 的**产物内容完全相同**，只是体积略小，性价比极低——发版一律用 `normal`（耗时降到几分钟）。`win.target` 曾同时配 nsis + zip，electron-builder 会把整包对每个目标各完整压一遍（打包时间翻倍），已按需求移除 zip 目标、只出 NSIS 安装包；另外打包前必须停掉 dev（dev 锁 `backend/node_modules` 与 `runtime/node/node.exe`）。

**文档生成器：版本号禁止硬编码 + 表格转换坑（踩过的坑）**：`scripts/generate-manual-pdf.js` 与 `scripts/generate-proposal-pdf.js` 的**源文件名、输出名、页眉版本号一律从根 `package.json` 的 version 拼接**——产品方案生成器曾把 `v1.0.2` 写死在文件名与页眉里，改版本时漏改就会产出旧版本号的文档。产品方案的 Markdown→HTML 表格转换曾用两次正则分别插 `<table>`/`</table>`：**3 行以上的表格会插出多个 `<table>`，剩下的裸 `<tr>` 会被浏览器解析器直接丢弃**，整张表塌成一段连在一起的文字（「数据库设计」表就这么丢的，肉眼很难发现），已改为整块一次性包裹并让首行输出 `<th>`；表格首列与表头加 `white-space: nowrap`，否则自动列宽会把中文挤成「租 赁 与 合 同」竖排。**重生成任何文档 PDF 后，都要用 `pdf-parse` 抽一次文本核对**（页数 + 关键短语/数字），别只看脚本打印的「生成成功」。

**前端 dev 与 build 不要并行（踩过的坑）**：dev server 运行中若在同目录跑 `npm run build:frontend`，Dart Sass 会在源文件旁写 `.xxx.scss.<pid>.<uuid>.tmpdir/` 临时目录，而 Vite 的 FSWatcher 又去 watch 它 → `EBUSY: resource busy or locked` → watcher 抛错未捕获，**dev 进程直接退出（exit 1）**。改动 `variables.scss` 时最容易触发。**同类坑还有 `npx vue-tsc --noEmit`**：它同样会在源文件旁写 `.Xxx.vue.<pid>.<uuid>.tmpdir/`（实测改完 `PrintSettings.vue` 后在 dev 运行期间跑 vue-tsc → `.PrintSettings.vue.<pid>.<uuid>.tmpdir\PrintSettings.vue.tmp` watch 失败 → `npm run dev:frontend` 直接 exit 1，concurrently 连带把后端一起 SIGTERM）。**结论：dev 运行期间不要跑任何会往 `frontend/src` 写临时文件的命令（`build:frontend`、`vue-tsc`）；要跑先停 dev。**

## 技术栈

| 层 | 技术 | 关键版本 |
|---|------|---------|
| 前端框架 | Vue 3 Composition API (`<script setup lang="ts">`) | 3.5 |
| UI 库 | Element Plus + @element-plus/icons-vue | 2.5 |
| 图表 | ECharts 6 + vue-echarts 8 | - |
| PDF 导出 | Electron printToPDF（文字PDF，主路径）+ html2canvas/jspdf（截图回退） | 打印/导出 |
| 文档解析 | mammoth (.docx) + word-extractor (.doc) + pdf-parse v2 (.pdf) | 条款文本提取 |
| Excel 读写 | **exceljs**（前后端统一，已彻底移除 xlsx；仅支持 .xlsx） | 导入/导出 |
| Word 导出 | **jszip** 手工拼标准 OOXML(.docx)：`frontend/src/utils/docx.ts`（打印 HTML → Word），字体显式声明宋体/Times New Roman | 3.10 |
| 状态管理 | Pinia | 2.1 |
| 路由 | Vue Router 4 (hash 模式) | 4.3 |
| HTTP 客户端 | Axios (拦截器自动附加 Bearer token + 401 自动刷新) | - |
| 后端框架 | Express | 4.22 |
| ORM | Sequelize 6 (SQLite 默认 / MySQL 可选) | 6.37 |
| 认证 | JWT (access 4h + refresh 7d，**时长可用 .env 覆盖**) | - |
| 定时任务 | node-cron (账单生成/催缴升级/合同到期/月度折旧/物业自动化/月度简报/门锁清理，共 7 个，**时刻可在系统运维页自定义**) | - |
| 实时通信 | WebSocket (ws) — 路径 `/ws` | - |
| 打包 | electron-builder (NSIS 安装包, x64, compression: normal) | - |

## 项目结构

```
├── frontend/                  # Vue3 前端
│   └── src/
│       ├── api/               # Axios 请求模块（每个业务域一个文件）
│       ├── components/
│       │   ├── layout/        # AppLayout.vue — 主布局（侧边栏+顶栏）
│       │   └── print/         # 打印 HTML 模板（6套：合同/租客/账单/收据/批量汇总/月度简报）
│       ├── router/            # 路由定义（hash 模式，token 导航守卫）
│       ├── composables/       # Vue3 组合式函数（useWebSocket / useIdCardReader）
│       ├── utils/             # 工具模块（打印服务/头像/凭证存储）
│       ├── views/             # 页面组件（87 个）：dashboard / rent / property / finance / contract / fire / system
│       └── api/request.ts     # Axios 实例（baseURL=/api，拦截器处理 token/401）
├── backend/                   # Express 后端（ESM 模块）
│   └── src/
│       ├── index.ts           # 入口：连接DB→迁移→同步表→种子数据→启动HTTP+WS
│       ├── app.ts             # Express 应用（helmet/cors/morgan/json/路由/错误处理）
│       ├── config/            # 配置（数据库/JWT/Redis/上传）
│       ├── models/            # Sequelize 模型（74 个 + index/BaseModel）
│       ├── routes/            # Express 路由（70 个模块 + index，统一挂载 /api 前缀）
│       ├── middleware/        # auth / rbac / requireRole / requirePermission / requireConfirmPassword / audit-log / validate / rate-limiter / error-handler
│       ├── services/          # 业务服务层（51 个）
│       ├── jobs/scheduler.ts  # 7 个 cron 定时任务（任务注册表）
│       └── websocket/         # WebSocket 广播
├── electron/                  # Electron 主进程 + preload
├── runtime/                   # 运行时资源（打包时复制到安装目录）
├── electron-builder.yml       # electron-builder 打包配置
└── data/                      # SQLite 数据库文件（运行时生成）
```

## 核心架构约定

### 模型层 — BaseModel 模式

所有 Sequelize 模型继承 `BaseModel`（非 `Model`），`BaseModel` 提供 `[key: string]: any` 索引签名，让 TypeScript 识别 `init()` 定义的属性：

```typescript
import { BaseModel } from './BaseModel.js';
class MyModel extends BaseModel<Attrs, CreationAttrs> {}
```

模型关联集中在 `models/index.ts` 中定义。路由文件通过 `import '../models/index.js'` 触发关联注册。

### 路由层 — 模式一致性

- 所有业务路由文件在 `routes/index.ts` 中挂载到 `/api` 前缀
- 需登录的路由 `router.use('/xxx', authMiddleware, xxxRoutes)`
- 无需登录的：`/auth`（认证）、`/callbacks`（支付回调）
- 每个路由 Handler 使用 `try/catch` 包装，返回 `{ code: 200, data: ... }` 或 `{ code: 500, message: ... }`

### 前端 API 调用 — 响应拦截器处理

`request.ts` 的响应拦截器（第 25 行 `return response.data`）返回的是 Axios 响应的完整 body 对象 `{ code, data, message }`。因此业务层通过 `res.data.xxx` 访问实际数据：

```typescript
// 后端返回 { code: 200, data: { list: [...], total: 10 }, message: "ok" }
const res = await request.get('/bills', { params });
// res = { code: 200, data: { list: [...], total: 10 }, message: "ok" }
tableData.value = res.data.list;   // ✓ 正确
total.value = res.data.total;      // ✓ 正确
```

非 200 的 code 会被拦截器自动弹出 `ElMessage.error` 并 reject Promise，业务层只需 `catch` 空处理或自定义错误提示。

**API baseURL 策略**：开发模式 Vite proxy 转发 `/api` → `localhost:3001`，生产模式（Electron 打包）直连 `http://localhost:3001/api`。`request.ts` 中导出 `apiBaseURL`，供所有需要手动构造 URL 的场景使用。401 响应触发自动 token 刷新，刷新失败清空登录态跳转 `/login`。登录/刷新接口的 401 直接透传（避免死循环）。

**生产环境 URL 硬编码陷阱（重要）**：Electron 打包后前端通过 `file://` 协议加载，**所有相对路径 URL（如 `/api/...`）会解析为 `file:///api/...` 而失败**。任何原生 `fetch` 调用必须使用动态 `apiBaseURL`：

```typescript
import request, { apiBaseURL } from '@/api/request';

// ✓ 正确：使用 apiBaseURL（dev=/api, prod=http://localhost:3001/api）
const resp = await fetch(`${apiBaseURL}/contracts/extract-clause-text`, { ... });

// ✗ 错误：硬编码相对路径在生产环境失败
const resp = await fetch('/api/contracts/extract-clause-text', { ... });
```

影响的调用方式：原生 `fetch`、`el-upload` 的 `:action` prop、`new WebSocket()` URL。Axios 实例（`request.post/get/...`）不受影响——其 `baseURL` 已配置为 `apiBaseURL`。

此项已由静态门禁 R4 自动检查（`scripts/check-static-rules.cjs`），不再维护人工清单。

**Axios FormData 上传注意**：axios 1.6+ 检测到 FormData 时会自动覆盖默认 `Content-Type`。但如果遇到 multer 收不到文件（返回"请上传文件"），**改用原生 fetch**：

```typescript
// 推荐：原生 fetch（避免 axios Content-Type 冲突）
import { apiBaseURL } from '@/api/request';
const fd = new FormData(); fd.append('file', file);
const token = localStorage.getItem('accessToken');
const resp = await fetch(`${apiBaseURL}/contracts/extract-clause-text`, {
  method: 'POST',
  headers: token ? { Authorization: 'Bearer ' + token } : {},
  body: fd,
});
const data = await resp.json();

// 备选：axios（通常可用）
const res = await request.post('/endpoint', fd);
```

### 前端请求 API 模块位置

所有后端 API 调用封装在 `frontend/src/api/` 目录下，按域拆分（bills.ts / dunning.ts / contracts.ts 等），但多数页面直接 `import request from '@/api/request'` 调用，不完全经过封装。

### 数据库 — SQLite 优先

默认使用 SQLite（零配置），`.env` 中设置 `DB_DIALECT=mysql` 可切换到 MySQL。启动时自动建库、建表、创建管理员和标准会计科目（26个科目）。不依赖 Sequelize migrations。

**Sequelize JSON 字段更新陷阱**：SQLite 上 Sequelize 的 `instance.update()` 无法检测 JSON 字段变更（内部引用比较失败）。更新 JSON 字段必须用以下模式：

```typescript
(instance as any).jsonField = newValue;
(instance as any).changed('jsonField', true);
await instance.save();
```

项目中 `contracts.ts` 的 `clauses` 字段已使用此模式（`.changed('clauses', true)` + `.save()`），是参考范例。`instance.update({ jsonField })` 在 SQLite 上静默失败——数据不报错但不持久化。

### 启动初始化流程

`index.ts` 分 4 个阶段启动，核心原则：**HTTP 尽早可用**（Phase 2 即监听端口），种子数据和 Redis 在后台异步初始化，失败不中断服务。

```
Phase 0: setupStartupLogging() + setupGlobalErrorHandlers()
Phase 1: connectDatabase() → runAllMigrations() → sequelize.sync() → initAdminUser()
         迁移在 sync 前执行——先补旧表缺失列，再建新表
Phase 2: HTTP + WebSocket 启动（端口 3001，登录立即可用）
Phase 3: 后台种子数据（seedChartOfAccounts → seedAllDemoData → seedDoorLocks → seedContractTemplates → seedIdCardReaders → seedFireSafety）
         幂等执行，失败仅告警不中断，下次重启重试。seedDataReady 标志在 finally 中设为 true
Phase 4: connectRedis()（可选，失败自动退化）
```

Phase 3.5：`scheduler.start()` 在种子数据之后挂载 7 个定时任务（`CRON_ENABLED=false` 可关闭）。

### 定时任务调度器

`backend/src/jobs/scheduler.ts` 用**任务注册表**组织 7 个 cron 任务，**定时触发与手动触发共用同一份 `run()`**，避免两条路径行为分叉：

| key | 任务 | 调度 | 幂等性 |
|---|---|---|---|
| `bill-generation` | 账单生成 | 每日 02:00 | 同合同同期间已存在则跳过 |
| `dunning` | 催缴升级 | 每日 08:00 | 按逾期状态重算 |
| `contract-expiry` | 合同到期检查 | 每日 07:00 | 状态幂等 |
| `depreciation` | 固定资产折旧 | 每月 1 日 02:00 | **期间水位线**（见下） |
| `property-automation` | 物业自动化 | 每日 09:00 | 会重复发站内信 |
| `monthly-briefing` | 月度经营简报 | 每月 1 日 09:30 | 覆盖同月 PDF |
| `door-lock-cleanup` | 门锁密码清理 | 每日 08:30 | 幂等 |

**折旧必须幂等（踩过的坑）**：`runMonthlyDepreciation()` 是**累加**操作，同月跑两次会重复计提。`FixedAsset.lastDepreciationPeriod`（YYYY-MM，已在迁移清单）作为水位线，本期已计提的资产跳过；累计折旧另有「原值−残值」封顶。新增累加型定时任务必须照此设计。

**接口**：`GET /system-ops/cron`（真实 `started` + 每任务 `lastRun`）、`POST /system-ops/cron/run/:key`（手动触发，带审计）、`POST /system-ops/cron/toggle`（启停，二次确认）。前端「系统运维」页可查看状态并逐个「立即执行」。

**历史坑**：`started` 曾用 `typeof scheduler.start === 'function'` 判断，永远为 true——页面显示"在跑"而调度器根本没启动。状态字段必须取真实运行态。

### Redis 可选/退化机制

`config.redis.enabled` 默认为 `true`。`connectRedis()` 失败时打印警告并继续运行，不影响核心业务。生产打包版本在 `spawn-backend.ts` 中设置 `REDIS_ENABLED=false`。

### 文件上传配置

- 上传目录：`backend/uploads/`（`UPLOAD_DIR` 可覆盖）；`upload.allowedTypes` 为历史遗留
- multer 实例按路由独立定义，**每个都必须有 fileFilter**（R5 强制），当前限制：

| 入口 | 扩展名 | 体积上限 |
|---|---|---|
| 头像 `users.ts` | 图片 | 2MB |
| 房源导入 `properties.ts` | **仅 .xlsx** | 10MB |
| 条款导入 `contracts.ts` | **.xlsx** / Word / PDF | 20MB |
| 银行对账 `bankReconciliation.ts` | **.xlsx** / .csv | 5MB |
| 合同附件 / 消防附件 | 文档+图片 | 无上限 |

**旧版 .xls 一律拒绝**（exceljs 不支持 BIFF），提示用户「另存为 .xlsx」。
- **重要**：前端 `el-upload` 必须通过 `name` prop 指定字段名，必须与后端 multer `.array('xxx')` / `.single('xxx')` 的字段名完全一致，否则 multer 返回 `Unexpected field`。后端当前使用：`files`（合同/消防附件）、`avatar`（头像）、`file`（房源导入/条款导入/文本提取）

**中文文件名编码修复**：multer/busboy 解析 `Content-Disposition` 头的非 ASCII 文件名时可能按 Latin-1 解码，导致 UTF-8 中文变成乱码。修复方法：

```typescript
function decodeFilename(name: string): string {
  const buf = Buffer.from(name, 'latin1');
  const decoded = buf.toString('utf8');
  return decoded.includes('�') ? name : decoded;
}
// 使用: name: decodeFilename(f.originalname)
```

所有使用 `f.originalname` 存储文件名的地方都需要此修复（当前已修复：`contracts.ts` 和 `fireSafety.ts` 的附件上传端点）。纯 ASCII 文件名无损通过。

**el-upload 组件注意事项**：
- `before-upload` 中设置的 `uploading` ref 必须在 `on-success` 和 `on-error` 回调中都复位 `false`，否则按钮一直转圈
- `on-success` 收到的 `res` 是原始 HTTP 响应 body（不经 Axios 拦截器），直接是 `{ code, data, message }` 对象
- 文件上传 URL 使用完整路径（如 `` :action="apiBaseURL + '/contracts/' + id + '/upload'" ``），需手动传递 `Authorization` header

### Electron 主进程生命周期

`electron/main.ts`：

1. `app.whenReady()` → `buildMenu()`（中文菜单栏，macOS/Windows 自适应）→ `spawnBackend()` → `createWindow()`
2. `spawn-backend.ts`：生产模式使用便携 Node.js（`runtime/node/node.exe`），SQLite 数据存储在 `%APPDATA%/property-rental-system/data/`（`getPath('userData')` 取 package.json 的 **name** 而非 productName，文档别写成中文名），三通道并行检测后端就绪（stdout 多关键字 + 5s 兜底 + HTTP 健康检查轮询 `/api/health`，**60s 安全超时**，适应首次安装建库+迁移+种子数据）
3. IPC 通道：`get-app-version`、`get-backend-status`、`get-backend-url`、`export-pdf`、`print-html`、`save-file-dialog`、`open-file-dialog`、`read-id-card`
4. 开发模式窗口加载 `http://localhost:5173`，生产模式加载 `file://` 协议
5. 生产模式禁止开发者工具（拦截 `devtools-opened` 事件）
6. **两个真实生产坑（发版必记）**：① 版本号不能运行时读 package.json（在 app.asar 里读不到）——改为构建期 `scripts/gen-build-version.cjs` 注入 `BUILD_VERSION`；② 终端一关，主进程 `console.log` 后端 stdout 抛 **EPIPE 崩主进程**——stdout/stderr 写入包 try/catch，且 `main.ts` 对 `process.stdout/stderr` 加全局 `stream.on('error')`
7. **单实例锁 + 后端日志必须同步落盘（踩过的坑）**：`main.ts` 的启动流程整体包在 `app.requestSingleInstanceLock()` 的 else 分支里——不加锁时重复启动（连点图标 / 安装器自启 + 手动点）会产生两个实例，各自拉起一个后端抢 3001 端口，**后启动者 `listen EADDRINUSE` 退出（exit 1）→ 弹「服务启动失败」，而先启动的后端仍在服务，于是出现「能正常登录却报启动失败」的自相矛盾弹窗**（实测复现：第二个进程的启动日志停在 `[DB] Admin user ready`，且该日志与第一个进程同秒写出、混在同一个 `startup-*.log` 里）。配套保险：① `spawnBackend()` 先探 `/api/health`，已有健康后端直接复用不重复拉起；② 子进程 `close` 时再探一次，占用者健康则 resolve 而非 reject；③ `before-quit` 调 `stopBackend()`，避免残留进程继续占端口；④ 弹窗诊断必须**同时**带启动日志与 stderr——原来的 `logContent || stderrBuffer` 只要日志非空就把真正的死因丢掉。后端 `index.ts` 的启动日志改为 `fs.openSync` + `fs.writeSync` **同步写**：`WriteStream` 异步缓冲，致命路径上 `process.exit(1)` 紧跟 `logStream.end()` 会把 `[ERR]/[FATAL]` 行整段丢掉，这正是那条弹窗「日志里看不出问题」的原因。

### RBAC 权限体系（双层防护 + 可配置化 + 二次确认）

**后端层** — 三个中间件配合使用：

```typescript
// requireRole — 路由级粗粒度隔离（routes/index.ts 中挂载）
router.use('/properties', authMiddleware, requireRole('管理员', '收租主管', '收租员', '总经理'), propertyRoutes);

// requirePermission — 操作级细粒度控制（routes/*.ts 路由 Handler 中）
router.post('/', requirePermission('rent', 'create'), async (req, res) => { ... });

// requireConfirmPassword — 不可逆操作二次确认（操作者重新输入本人密码）
router.delete('/:id', requirePermission('finance','delete'), requireConfirmPassword('删除发票'), handler);
```

**角色与权限（12 角色，定义见 `middleware/rbac.ts`）**：管理员 / 总经理 / 收租主管 / 收租员 / 财务主管 / 会计 / 出纳 / 合同主管 / 法务 / 物业经理 / 维修工 / 安全主管。

**角色 × 模块 × 6 操作**（create/read/update/delete/approve/export）。管理员拥有全部；总经理只读+审批+导出；财务角色（财务主管/会计/出纳）权限分级（如出纳仅 read/update，禁 create/delete/approve）。

**权限可配置化（重要）**：
- `services/permission-service.ts` 的 `getRolePerms(role)` 读取的是**生效权限**：以 `rbac.ts` 默认为基底，用 `role_permissions` 表（DB 定制）逐模块覆盖——未覆盖模块保留默认与 `'*'` 全局兜底。
- `requirePermission` 已改为**异步读 DB 定制**（不再静态读 `rolePermissions`）；precedence 为**模块优先**（`perms[module] ?? perms['*']`），与权限矩阵页面的 `effBaseline` 一致。
- 权限矩阵页面 `/system/permissions`（`views/system/PermissionMatrix.vue`）支持**可搜索 + 批量** + 保存/回退前**管理员密码二次确认**；后端 `/api/permissions`（`routes/permissionConfig.ts`）PUT/DELETE/reset 均要求 `confirmPassword`。
- 权限变更使用 `auditLog('权限配置', ...)`，越权尝试（`requirePermission` 拒绝）会额外写入 `越权尝试` 审计。

**审计（enhanced `middleware/audit-log.ts`）**：拦截 `res.json`，记录**所有到达的响应**——2xx=成功（action 原名）、4xx/5xx=失败（action 追加 `(失败)` 标记）。配合 `requirePermission` 的 `越权尝试` 记录，敏感操作的成功/失败/越权均可追查。

**前端层** — 路由守卫 + 菜单过滤：

- `router/index.ts` 的 `routeRoleMap` 按路径前缀（rent/property/finance/contract/fire/system）限制角色访问
- `Sidebar.vue` 从 JWT 解析 userRole，隐藏无权模块的菜单项
- JWT 过期检测（`isTokenExpired`）：解析 exp 字段，不依赖后端 401

### 前端路由 — hash 模式 + 导航守卫

使用 `createWebHashHistory()`（Electron 兼容），路由守卫自动检查 `localStorage.accessToken`，无 token 跳转 `/login`。路由守卫同时执行角色模块权限检查（`routeRoleMap`），无权限跳转 `/dashboard`。

### JWT Token 结构

Access Token payload 包含用户身份信息，前后端均可直接解析使用：

```typescript
// JWT Payload
{
  userId: number;
  username: string;
  displayName: string;
  role: string;          // 12 种角色之一（见 middleware/rbac.ts）
  permissions: object;   // 保留字段
  iat: number;
  exp: number;           // 默认 4h 过期（JWT_ACCESS_EXPIRES_SECONDS 可覆盖）
}
```

前端 `stores/auth.ts` 的 `parseUserFromToken()` 从 JWT 解码用户信息（使用 `TextDecoder` 支持中文），无需额外 API 调用。前端角色判断统一从 JWT 解析，不依赖 `localStorage.userRole`（可能存在编码问题）。

### TypeScript 注意事项

- 后端是 ESM 模块（`"type": "module"`），所有 import 路径需带 `.js` 后缀
- Sequelize 模型的属性通过 `BaseModel` 的索引签名访问，不使用 `declare` 声明
- 前端使用 `<script setup lang="ts">` 语法
- 模型和路由中的 `create()` / `update()` 调用可能需要 `as any` 类型断言（Sequelize 泛型限制）

### Express 路由顺序陷阱（重要）

Express 按定义顺序匹配路由，`/:id` 会吞噬所有单段路径。**必须**将固定路径放在参数路径前面：

```
// ✓ 正确顺序
router.get('/execution', ...)       // 固定路径在前
router.get('/:id', ...)             // 参数路径在后

// ✗ 错误顺序 — /execution 永远匹配不到
router.get('/:id', ...)
router.get('/execution', ...)       // 被 /:id 吞噬

// 类似地，/:id/status 必须在 /:id 之前
router.put('/:id/status', ...)      // 具体子路径在前
router.put('/:id', ...)             // 通配路径在后
```

### SQLite 模式变更注意

Sequelize `sync()` 只创建新表，不修改已有表的列。**当添加/修改模型字段时，必须删除 SQLite 数据库文件后重启服务**，否则会报 `SQLITE_ERROR: no such column`。

数据库文件位置：`backend/data/database.sqlite`

### 查询参数约定

- **逗号分隔多值**：bills 和 contracts 路由的 `status` 参数支持逗号分隔，如 `status=未缴,部分缴`，后端自动解析为 `Op.in` 查询。
- **日期范围**：contracts 路由支持 `endDateStart` / `endDateEnd` 参数，后端使用 `Op.between` 查询。
- **关键字搜索**：accounts 路由支持 `keyword`（LIKE 匹配 code/name）和 `ids`（逗号分隔 ID 列表）参数。

### 关键模型字段名

前后端字段名必须一致，注意以下容易出错的映射：

| 模型 | 字段名 | 常见误写 |
|------|--------|---------|
| Property | `type`（枚举：公寓/厂房/商铺） | ~~propertyType~~ |
| Budget | `actualAmount`（实际金额） | ~~usedAmount~~ |
| Budget | `status`（枚举：编制中/待审核/已批准） | ~~已审批~~ |
| Expense | `bookId`（必填，关联账套） | 创建费用时必须传入 |
| Bill | `lateFee`（违约金） | 模型已定义字段 |
| Contract | `endDate`, `rentAmount` | 续约时前端传 `newEndDate`/`newRent`，后端映射 |
| Contract | `performancePenalty`（履约违约金） / `firstPeriodRent`（首期应交租金，0=自动） | 真实列（非 billingConfig）；续约沿用原值 |
| Tenant | `legalPerson` / `signAddress` / `postcode` / `bankName` / `bankAccount`（合同底部乙方签约信息） | 用户自填，**不要**用 `contactPerson`/`idAddress` 顶替 |
| Bill | `periodMonths`（本账期覆盖月数） + `items`（`bill_items` 明细） | 明细由 `services/bill-items.ts` 折算 |

### 项目完成度

| 维度 | 状态 |
|------|------|
| 后端模型 | 74 个 Sequelize 模型（+ index/BaseModel） |
| 后端路由模块 | 全部实现（70 个路由模块） |
| 后端服务 | 全部完整（51 个业务服务） |
| 前端页面 | 全部功能完整（87 个页面） |
| 前端 TypeScript | 0 错误 |
| 后端 TypeScript | 0 错误 |
| 后端单元测试 | 69 条通过（vitest，纯函数） |
| 前端单元测试 | 71 条通过（vitest，含打印模板/附件工具/单据渲染/附件正文/条款合并/合同页脚） |
| 无服务门禁 | `npm run test:static` 6/6 铁律 + 对比度 + 双端类型检查 + ESM 产物校验 |

**已完成的完整新模块**：消防综合管理（4 模型 + 22 端点 + 6 页面）、条款批量导入（3 格式）、合同消防约定、**合同附件便捷化（3 模型 + 3 路由模块；13 项能力：模板库一键生成单据、自定义占位符模板、系统记录导出、引用型附件、待补清单、拖拽/粘贴上传、拍照与扫描仪直传、手机上传、常用附件组、跨合同继承、分组排序+打印附件目录、电子签回传归档、租户自助上传+审核）**。

**v1.0.5 新增的可配置能力（默认值＝旧版写死值）**：税务 6 项费率（税务管理页「税率参数」）、催缴策略（智能催缴页「催缴策略配置」，渠道真实外发）、7 个定时任务执行时刻（系统运维页「改时刻」）、工单 SLA `wo_sla_days`、信用评分规则 `credit_rule`、登录态时长（`.env`）、合同附件清单（签名之后，只列用户上传的附件、系统不自动添加含消防，标题可自定义）。以上均带审计，敏感项保存需密码二次确认。

**物业租赁/物业管理增强模块（新增）**：租客征信风控（credit-scorer）、押金全生命周期台账（Deposit）、退租-交接-押金流程（Checkout）、固定资产折旧管理（FixedAsset）、报修工单（WorkOrder）、设施设备维保（Facility + FacilityMaintenance）、抄表计费（Meter + MeterReading）、停车管理（ParkingSpace + ParkingRecord）、投诉建议（Complaint）、住户/业主档案（Resident）、公告发布（Announcement）、公共收益（CommonRevenue）、外包供应商（Vendor）、仓库物料（Material + InventoryRecord）、物业管理运营看板（PropertyOpsDashboard）。

**外部服务已全部完成真实实现（零第三方依赖）**，只需在 `.env` 填入账号密钥即可启用，留空则自动降级 Mock：

| 服务 | 实现文件 | 技术要点 |
|------|----------|---------|
| 短信 | `services/sms-service.ts` | 阿里云 V1 签名（HMAC-SHA1）+ 腾讯云 TC3-HMAC-SHA256，原生 fetch，无 SDK |
| 电子签章 | `services/e-signature.ts` | e签宝开放平台 v3（token 缓存 + 并发去重 + 状态映射） |
| 邮件 | `services/mailer.ts` | 内置 SMTP 客户端（node:tls/net，AUTH LOGIN + STARTTLS + RFC 2047 中文主题），无 nodemailer |
| 微信 | `services/wechat-provider.ts` | 公众号模板消息（access_token 缓存 + 40001 自动重试） |

**降级契约**：未配置密钥时 `isSmsConfigured()` / `isESignConfigured()` / `isMailerConfigured()` / `isWechatConfigured()` 均为 false，调用返回失败对象或走 Mock 写日志（`backend/logs/*.jsonl`），**绝不抛异常中断业务流程**（通知/催缴不是主流程）。配置说明见 `.env.example` 与 `docs/外部服务接入指南.md`；算法自检 `cd backend && npx tsx ../scripts/verify-external-providers.ts`（21 用例，无需真实账号）。

### 消防综合管理模块

**数据模型（4 张新表）**：`FireInspection`（消防检查记录，含 6 项检查维度和综合评分）、`FireEquipment`（消防器材台账，含状态跟踪和过期告警）、`FireViolation`（消防违规记录，含整改流程和罚款管理）、`FireDrill`（消防演练记录，含评分和改进措施）。

所有模型通过 `Property.hasMany()` 关联到房源，关联定义在 `models/index.ts` 中。

**路由**：`/api/fire-safety`（22 个端点），挂载于消防管理角色组（管理员/收租主管/收租员/合同主管/总经理），RBAC 中新增 `fire` 模块权限。

**前端**：`views/fire/` 6 个页面 — 看板（KPI+器材/检查/违规统计）、检查记录（CRUD，6 项检查 checkbox）、检查详情（关联违规）、器材台账（过期行高亮）、违规记录（标记整改）、演练记录。

**侧边栏**：新增"消防管理"菜单组（在合同管理和系统设置之间），`Sidebar.vue` 中 `canAccessFire` 控制可见性。

**种子数据**：`seedFireSafety()` — 30+ 件器材、18 条检查记录、3 条违规、2 场演练，已在 `index.ts` Phase 3 中调用。

### 合同消防约定（billingConfig.fireSafety）

`billingConfig` JSON 中新增 `fireSafety` 动态结构：

```typescript
fireSafety: {
  clauses: { title: string; content: string }[],  // 动态列表
  restrictions: string[],                          // 动态列表
  equipment: string[],                             // 动态列表
  responsibilityParty: string,                    // 甲方/乙方/双方
  inspectionFrequency: string,                    // 检查频率
  violationPenalty: string,                       // 自由文本
}
```

**同步位置**：ContractDraft.vue（表单+`buildBillingConfig`+编辑回填+模板加载）、ContractDetail.vue（展示+`handlePrint` 传参）、ContractPrint.ts（`buildFireSafetyHTML` 渲染）。

**打印裁剪（用户 2026-10-10 要求）**：`buildFireSafetyHTML` **只打印合同约定性质的文字**——消防条款、禁止事项、配备器材、违规处罚；**`responsibilityParty`（消防责任方）与 `inspectionFrequency`（检查频率）属于内部管理口径，不再上纸**。若一份合同只配了这两项（没有任何条款/限制/器材/处罚），该区块**整段不输出**，避免合同上留一个空标题。起草页与合同详情页仍照常显示这两个字段（内部可见），只是不进打印模板。改这里别把 `frontend/tests/unit.test.ts` 的「合同消防安全约定区块」2 条用例改红。

### 业务规则可配置（审计第 3/4/5/6/7 项）

**背景**：税务费率（第 1 项）与催缴阶梯（第 2 项）修完后，同一批审计还发现：工单 SLA 写死 2 天、信用评分权重/等级线/初始分写死、7 个定时任务时刻写死（界面只能"立即执行/启停"）、默认公司名散落 4 个文件、JWT 时长写死 4h/7d。

**实现**：
- **第 3 项 工单 SLA**：`services/business-config.ts` 的 `WO_SLA_KEY='wo_sla_days'` + `parseSlaDays()`（纯函数，1~365，非法回退 2）+ `getWorkOrderSlaDays()`；`services/property-automation.ts` 由常量改为读取（升级判定与通知文案都用生效值）。
- **第 4 项 信用评分**：`credit_rule`（JSON）+ `CREDIT_RULE_DEFAULTS`（paymentWeight 40 / activeContractScore 25 / inactiveContractScore 15 / cooperationBase 10 / perContract 2 / max 20 / latePenaltyWeight 15 / initScore 60 / **initGrade 'C'** / gradeA 80 / gradeB 60 / gradeC 40）+ 纯函数 `parseCreditRule()`、`computeCreditScore(input, rule)`；`services/credit-scorer.ts` 改为取规则后调用纯函数。**注意 `initGrade` 单独可配**：原实现在"无合同/无账单"时固定返回 60 分 + C 等级，而正常路径 60 分按 80/60/40 会算 B —— 为保持零变化才拆出这个字段；该分支**不写回租客档案**（与原实现一致）。
- **第 5 项 定时任务时刻**：`jobs/scheduler.ts` 新增 `isValidCronExpr()`（纯函数，必须 5 段、字符限于 `0-9 * , - /`）、覆盖读取 `system_configs.cron_<key>`、`effectiveExprs` 记忆生效表达式、`start()` 改为 **async**（逐个读覆盖后再 `cron.schedule`）、`setSchedule(key, expr)`（校验→落库→**重新挂载使新时刻立即生效**）；`list()` 增加 `expr/builtinExpr/custom` 并让 `schedule` 显示「自定义：…」。路由新增 `PUT /system-ops/cron/:key/schedule`（`requireAdmin` + `auditLog('系统运维','修改定时任务时刻')` + `requireConfirmPassword`）；前端系统运维页 cron 行新增「改时刻」（`ElMessageBox.prompt` 预填当前表达式 → 密码二次确认 → PUT → 刷新）。`index.ts` 与 `/cron/toggle` 的调用点改为 `await scheduler.start()`。
- **第 6 项 默认公司名**：新增 `frontend/src/utils/print-defaults.ts` 导出 `DEFAULT_COMPANY_NAME`，`utils/bill-print.ts`、`ContractList.vue`、`ContractDetail.vue`、`PrintSettings.vue` 共 **7 处字面量全部替换**（真实抬头仍以打印设置的 `company_name_for_print` 为准，该常量仅兜底）；后端 `routes/systemOps.ts` 的 `APP_NAME` 支持 `.env` 的 `APP_NAME` 覆盖。
- **第 7 项 JWT 时长**：`config/index.ts` 的 `accessExpiry/refreshExpiry` 改为读 `JWT_ACCESS_EXPIRES_SECONDS` / `JWT_REFRESH_EXPIRES_SECONDS`（默认 14400 / 604800，即 4 小时 / 7 天，行为不变），`.env.example` 补说明。
- 启动：`index.ts` Phase 3 调 `ensureBusinessConfigs()`（幂等补齐 `wo_sla_days`、`credit_rule`）。
- **验证**：后端单测 41→46 条（SLA 解析与回退、信用评分默认规则复现旧算法 69/B 与 60/C、改规则后重算、规则解析回退、cron 表达式校验）；端到端实测（临时后端 3002）：登录 token 的 `exp-iat=14400` 秒；`wo_sla_days=2`、`credit_rule` 六项默认值均在库；催缴任务默认 `0 8 * * *`（custom=false）→ 改为 `30 6 * * *` 返回 200 且回读 `custom=true`、文案「自定义：30 6 * * *」→ 非法表达式 400（中文提示）、错误密码 403 → 还原为 `0 8 * * *`。
### 催缴策略可配置（审计第 2 项；原实现的策略弹窗是空壳）

**背景（两个问题）**：① 催缴节奏写死在 `dunning-engine.ts`（到期前 3 天；逾期 7 天站内信 / 30 天短信 / 60 天书面）；② 更严重——前端 `DunningCenter.vue` 的「催缴策略配置」弹窗调用的 `PUT /dunning/strategy` **只是把 body 原样回显**（既不落库也不生效），UI 默认值（提醒 7 天、一级 15 天）与引擎实际（3 天、7 天）还对不上；文档里"策略可独立配置""可通过短信/邮件发出"也是过度声明。

**实现**：
- `services/dunning-config.ts`（新）：`DunningStrategy`（autoDunning / remindBefore / levels[{days, channels[]}] / maxDailySends）+ `DUNNING_DEFAULTS`（**＝原写死节奏，老库行为零变化**）+ `DUNNING_CHANNELS`（站内信/短信/邮件/微信/书面）+ 纯函数 `parseDunningStrategy()`（坏 JSON/空阶梯/非法渠道一律回退）、`buildDunningLevels()`（策略→可执行阶梯：第 1 级为到期前提醒，逾期级标题固定从 `DUNNING_TITLES[1]`「租金催缴通知」起，**没有提醒级时第一级逾期也不会叫"到期提醒"**）、`validateDunningStrategy()`（区间与渠道校验、中文报错）+ `getDunningStrategy()`（读库回退默认）+ `ensureDunningConfig()`（幂等补 `system_configs.dunning_strategy`，`configGroup=催缴`）。
- `services/dunning-engine.ts` 重写为**按策略循环执行**：`autoDunning=false` 直接返回 0；按 level 匹配（`daysBefore` 精确到期日 / `daysAfter` 用 `Op.lte`），`maxDailySends` 为 0 时不限制；**同一账单同一级别去重**（原实现的"到期前提醒"没有去重、会每天重复推送，已修正）；逾期则把账单标记为「逾期」。
- **渠道真正外发**：站内信 → `broadcastNotification` + `notification:new`；短信 → `sendDunningSms(tenant.phone…)`（需 `isSmsConfigured()`）；邮件 → `sendMail(tenant.email…)`（需 `isMailerConfigured()`）；微信/书面仅记录渠道。**每个渠道独立 try/catch，发送失败只打日志，绝不中断催缴**（通知不是主流程）。催缴任务 `channel` 存所选渠道拼接，`dunning:new` 广播带 `channels`。
- 路由 `routes/dunning.ts`：新增 `GET /dunning/strategy`（strategy/defaults/channels），**把原来的空壳 `PUT /dunning/strategy` 换成真实保存**（`validateDunningStrategy` 校验 → upsert `system_configs` → `auditLog('催缴','修改催缴策略')` + `requireConfirmPassword('修改催缴策略')`）。
- 前端 `views/rent/DunningCenter.vue`：弹窗打开时从接口回填当前策略（原先不加载）、三级都补上渠道多选（新增「邮件」，并补上原先缺失的三级渠道）、`maxDailySends` 允许 0（不限）、保存走 `confirmWithPassword`；`api/dunning.ts` 增加 `getDunningStrategy()`。
- 启动：`index.ts` Phase 3 调 `ensureDunningConfig()`。
- **验证**：后端单测 4 条（默认＝原节奏、解析回退、阶梯构建与标题规则、校验报错）；端到端实测（临时后端 3002）：默认策略 = `3 / 7站内信 / 30短信 / 60书面 / 上限0`；保存新策略后**回读一致**（证明真落库，而非原来的回显）；非法阶梯 400、错误密码 403；**`autoDunning=false` 时手动跑 `POST /system-ops/cron/run/dunning` 派发 0 条且催缴任务总数 19→19 不变**（证明引擎真的按配置执行、且不产生副作用）；最后还原默认策略。
### 合同条款修订比对（用户 2026-10-11 要求）

**需求**：租户把改过的合同回传后，用户上传即可自动导入并提示「改了哪些内容」，方便逐条查看与采纳。

**实现**：
- 纯函数服务 `services/clause-diff.ts`：`splitClausesFromText()` 四级拆条（第X条 → 中文数字 → 阿拉伯数字 → 自然段），**且只取「合同条款」章节范围**（否则整份合同里的当事人表/金额表/签章区会被当成条款正文）；`diffClauseLists()` 先按「去编号后的标题」配对，再按正文句子重合度 ≥50% 配对，剩下的判为新增/删除；正文差异走 LCS 句子级 `diffFragments()`，产出 same/add/remove 片段供前端高亮。
- 模型 `models/ContractClauseRevision.ts`（新表 `contract_clause_revisions`，由 `sync()` 直接创建，**不需要迁移条目**）：文件名/类型/条款数/增删改计数/摘要/逐条提示/完整 diff/解析出的条款/状态（待处理·已应用·已忽略）/上传人/应用人/应用时间。
- 路由 `routes/contracts.ts`：`POST /:id/clause-diff`（上传即解析+比对+建「待处理」记录；multer 实例 `revisionUpload` 只收 .docx/.doc/.pdf 且带 fileFilter，满足 R5）、`GET /:id/clause-revisions`（列表，`attributes.exclude` 掉 diff/parsedClauses 大字段）、`GET /:id/clause-revisions/:revId`（详情含差异）、`POST …/apply`、`POST …/ignore`；三个写操作均挂 `auditLog('合同', …)`。
- **JSON 字段更新必须走 `.changed('clauses', true)` 再 save**（SQLite 上 `update()` 检测不到 JSON 变更，见上文陷阱），应用修订时即用此模式写回合同条款。
- 文本提取统一走 `extractUploadText()`（mammoth / word-extractor / pdf-parse），与既有 `extract-clause-text` 端点共用同一份实现。
- 前端 `components/modules/contract/ClauseRevisionPanel.vue`（挂在合同详情页「合同条款」卡片下方）：el-upload 直传（`apiBaseURL` + Bearer 头）→ 黄色告警提示待确认修订与摘要 → 差异对话框（新增绿色/删除红色删除线，颜色取 `--el-color-*` 令牌，符合 R2）→ 应用/忽略；应用后 emit `applied` 触发详情页刷新。
- **验证手法**：后端单测 9 条（拆条、标题归一化、新增/修改/删除、标题改动仍能配对、片段差异、章节作用域）；端到端实测（临时后端 3002 + 真实接口）：上传修订版 docx → 返回「新增 1 条、修改 1 条」与片段 `same:仅用于居住。 add:可自住。` → 应用后合同条款变为 3 条 → 复原并清理 `contract_clause_revisions`（表归零，演示库不留痕）。
### 条款批量导入

**后端端点**：
- `POST /api/contracts/extract-clause-text` — 上传 .docx/.doc/.pdf，用 `mammoth`（.docx）、`word-extractor`（.doc）、`pdf-parse` v2（.pdf）提取纯文本。三种格式均有 try/catch 保护，解析失败返回友好提示而非 500 错误。**重要**：此端点使用原生 `fetch` 而非 axios（axios 默认 `Content-Type: application/json` 会与 FormData multipart 冲突导致 multer 收不到文件）。

**pdf-parse v2 API 注意**：当前安装版本 2.4.5（mehmet-kozan），与 v1（modesty）API 完全不同：
```typescript
// v2 正确用法（contracts.ts 当前实现）
const { PDFParse } = await import('pdf-parse');
const buf = new Uint8Array(dataBuffer.buffer, dataBuffer.byteOffset, dataBuffer.byteLength); // 必须 Uint8Array
const parser = new PDFParse(buf);
const result = await parser.getText();  // 返回 { pages, text, total }
text = result.text || '';

// v2 返回的 text 包含页面分隔符（"-- 1 of 5 --"），需过滤后再判断是否为扫描件
const contentText = text.replace(/^\s*--\s*\d+\s+of\s+\d+\s*--\s*$/gm, '').trim();
if (contentText.length < 50) { /* 扫描件提示 */ }
```
- `POST /api/contracts/import-clauses` — 两种模式：Excel 文件上传或 JSON body。支持 `templateId` / `propertyType` 参数，导入后自动同步条款到模板。

**智能拆分**：`ClauseImport.vue` 的 `smartSplit()` 采用四级回退匹配：第X条/款/章/节 → 中文数字编号（一、二、）→ 阿拉伯数字编号（1. / (1)）→ 空行段落拆分 → 单行拆分。

**待处理条款桥接机制（pendingClauses）**：导入条款时**无论租客是否已有合同**，都同时存入 `tenant.pendingClauses`（确保新建合同时也能自动加载）。ContractDraft.vue 的 `loadPendingClausesForCurrentTenant()` 在编辑初始化、租客切换、模板加载后三个时机调用。**注意**：API 返回 `pendingClauses` 可能是 JSON 字符串，前端需 `JSON.parse` 处理。

**条款模板同步（syncToTemplate）**：按业态自动建 `常用条款模板-{公寓/厂房/商铺}`（`content.isAuto: true`，模板列表显示「自动」标签）；ContractDraft 选房源时匹配优先级：默认模板 > 该业态常用模板 > 同类型模板。入口在侧边栏「合同管理→条款导入」。

### 种子数据就绪机制

**演示数据开关（重要）**：services/seed-status.ts 用两个 system_configs 内置布尔项控制——`demo_enabled`（是否生成演示数据，系统参数中心可改开关）与 `demo_seeded`（一次性标记）。状态：demo_enabled=0→disabled；demo_seeded=1→already；老库(有 CT-2024-001/演示房源无标记)→legacy 补标跳过；否则 run。seedAllDemoData() 各步按 contractNo/(contractId,period)/(billId,level)/(bookId,category,period) 幂等，删任意演示合同、重启都不再重建；demo_enabled=0 时连同门锁/消防/读卡器一并跳过，**完全不生成演示内容**。科目/合同模板/字典/审批流是功能性基线，始终幂等执行不受该开关影响。

`backend/src/index.ts` 导出 `seedDataReady` 标志，Phase 3 种子数据完成后设为 `true`。`/api/health` 端点返回 `seedReady` 字段，Electron IPC `get-backend-status` 返回 `{ ok, seedReady }`，Login.vue 轮询等待种子数据就绪后才允许登录（避免首次安装时空表查询导致"后端异常"）。

### Axios 静默模式

`request.ts` 的 `silent: true` 可跳过 `ElMessage.error` toast；内置 3 秒相同错误去重。

### PDF 导出引擎（print-service.ts）

PDF 导出采用双层策略，Electron 环境优先走原生文字引擎：

**主路径 — printToPDF 文字引擎**（`exportTextPDF()`）：
```
buildContractHTML() → Electron IPC 'export-pdf' → BrowserWindow 渲染
→ webContents.printToPDF({ preferCSSPageSize: true }) → 保存对话框 → 文字 PDF
```
- 输出真正的文字 PDF（可选中、可搜索、体积小）
- 页面尺寸由 HTML 内 `@page` CSS 决定（A4/A4-landscape/80mm），`preferCSSPageSize: true` 自动适配
- `printDocument({ mode: 'pdf' })` 在 `isElectron()` 时自动走此路径
- 非 Electron 环境（浏览器 dev 模式）回退到截图 PDF

**回退路径 — html2canvas 截图**（`printPDF()`，内部函数）：
- 仅当 `electronAPI.exportPDF` 不可用时触发（浏览器 dev 模式）
- `extractBlocksHTML()` 按 `.section`/`.header-row`/`.sign-area` 边界拆分 HTML 为独立 block
- 每个 block 独立 `html2canvas` 渲染（scale 1.5），超长 block 按页均分切片
- `printNative()`（原生打印）也走 Electron IPC `print-html` → `webContents.print()` 弹出系统对话框

**IPC 通道**（`electron/main.ts`）：`export-pdf` 与 `print-html` 都是「临时文件 → 隐藏 BrowserWindow → printToPDF()/print()」。

**前端 API**（`preload.ts` → `env.d.ts`）：
```typescript
window.electronAPI.exportPDF(html: string, title: string): Promise<{ success: boolean; filePath?: string | null; error?: string }>
window.electronAPI.printHTML(html: string, title: string): Promise<{ success: boolean; failureReason?: string }>
```

**ContractPrint.ts**（合同打印模板）采用正式法律合同排版：双横线装饰标题、双方当事人两列表格对比、统一表格边框 `#999` 实线、底部**甲乙双方签约信息栏**（两列字段表：甲方 名称/签约代表人/地址/电话/邮编/开户银行/帐户名/帐号，乙方 名称/法定代表人/（授权代表）/身份证号码/地址/电话/邮编/开户银行/帐号，各自带签署日期；有值带出、无值留空划线）、章节中文数字编号（一~七）。**抬头只印合同编号、不打印合同状态**（用户 2026-10-10 要求：给租户正式签署的合同上不能出现「起草中」这类状态提示，已由 `frontend/tests/unit.test.ts` 锁定；`status` 字段仍传入但不再上纸）。**最底部那行「合同编号 ｜ 签订日期」页脚已整体删除**（用户 2026-10-19 要求：合同纸面上不要这行装饰性脚注；合同编号抬头已印，删除不丢信息，两条用例锁定在「合同打印页脚」）。`billingConfig.fireSafety` 消防约定通过 `buildFireSafetyHTML()` 渲染为独立区块。

**条款排版规则（用户 2026-10-11 要求：不写死、不兜底）**：① **删除了原先"条款为空时自动补 5 条通用条款"的兜底**——条款为空则整个条款章节不出（`uniqueClauses.length > 0` 才渲染，注意因此 `sn()` 章节号会顺延，不要把它挪到模板外提前求值，否则章节编号会错位）；② `clauseHeading()` 决定条款标题：只要**任一条**标题自带编号（第一条 / 一、 / 1. /（一）…，正则 `CLAUSE_NUM_RE`）就整体沿用用户编号、**系统不再叠加「第N条」**；标题留空只打印正文段落；用户没编号时才补「第N条」。改这里别把 `frontend/tests/unit.test.ts` 的「合同条款排版」4 条用例改红。

**Word 导出（用户 2026-10-11 要求：除 PDF 外要 Word 版，字必须清晰、不能模糊或乱字符）**：`frontend/src/utils/docx.ts` 的 `buildDocxBlob(html)` 把**打印模板产出的 HTML**（唯一数据源，保证 Word 与 PDF 内容一致）用 DOMParser 走成 OOXML：`[Content_Types].xml` / `_rels/.rels` / `word/document.xml` / `word/styles.xml` / `word/settings.xml` / `word/document.xml.rels` / `docProps/*`，再用 **jszip** 打包成真正的 .docx（**不是 HTML 改扩展名**，不会触发 Word「文件格式与扩展名不符」）。要点：① 字体**显式声明** `w:eastAsia="宋体"`（h1 用黑体）+ `w:ascii/w:hAnsi="Times New Roman"`，避免 Word 字体替换导致中文变方框/乱码；② 正文全部是文字（**不嵌 Logo/签章图片**，避免位图放大发虚，`w:drawing` 计数为 0）；③ 文本经 `esc()` 做 XML 转义并剔除 XML 1.0 非法控制字符；④ `.sign-area` 特判成两列表格，左右不串行；⑤ px→半点按 `px*1.5` 换算。**验证手法**：`backend/package.json` 已有 mammoth（Word 解析器）与 @xmldom/xmldom，用 `mammoth.extractRawText({buffer})` 读回导出的 docx 检查中文是否完整、`U+FFFD` 乱码字符数为 0、解析告警 0，再用 xmldom 严格解析 `word/document.xml` 确认 XML 合法（合法 Word 才不会提示修复）。前端保存走 `utils/download.ts` 的 `saveBlob()`（Electron 与浏览器同一套 <a download> 逻辑，落默认下载目录）。

**打印模板多行文本处理（重要）**：HTML 中 `\n` 换行符会被折叠为空格，导致多段落文本挤在一起。`ContractPrint.ts` 提供了两个工具函数：

```typescript
// 统一换行符处理（兼容 \r\n / \r / \n），返回非空行数组
function normLines(text: string): string[] {
  return text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n').filter(p => p.trim());
}
// 将多行文本渲染为独立 <p> 段落，带 text-indent:2em 和 margin:2px 0
function wrapTextAsParagraphs(text: string, extraStyle = ''): string {
  const lines = normLines(text);
  if (lines.length === 0) return '';
  return lines.map(p => `<p style="text-indent:2em;margin:2px 0;${extraStyle}">${p}</p>`).join('');
}
```

- **段落文本**（条款 content、备注、消防违规处罚等）：用 `wrapTextAsParagraphs(text, extraStyle)` 拆分+段落化
- **表格单元格**：`td()` 内置 `normLines(value).join('<br>')`；**屏幕端**用 `white-space:pre-wrap`

已覆盖 6 套打印模板 + 各详情/报表页的多行字段。

**80mm 热敏小票必须按「二值设备」写模板（踩过的坑）**：热敏机每个点只有黑/白，浏览器给的是带抗锯齿的 8 位灰度位图，驱动必须再二值化一次 → 模板里任何浅色都被拆成稀疏网点：小字糊版，彩色金额被打成空心点阵甚至整片消失（实测 `#E6A23C` 亮度 170/255，阈值法直接整片变白）。`ReceiptPrint.ts` 因此定下五条硬规则：① 只用纯黑 `#000`，**层级只用字号表达、不加粗**；② 正文 13px + `font-weight:400`（**用户 2026-09-13 实机要求不加粗**：粗体在热敏纸上笔画互相挤压更容易糊成一片，去掉加粗反而清爽。笔画宽度只靠字号保证——13px 在 203dpi 下字高约 27 个点、正常字重横画约 2 个点，二值化后仍不断笔；某台机器显淡就**调大字号，不要加回粗体**）；③ **抬头不打印甲方（出租方）公司名**（用户 2026-09-13 要求，票面只留 Logo + 「收款凭证」标题，故 `ReceiptPrintData` 已删掉 `companyName` 字段），④ 内容宽 **60mm**（**不许调宽**，见下文裁字坑）+ `@page { margin: 0 }`（不写 size，纸张交给驱动，避免强制 297mm 长页走纸）；原生打印还必须显式传 `margins: { marginType: 'none' }`；PDF 纸张由 `print-service.ts` 的 `withPaperSize()` 注入——Chromium 的 `preferCSSPageSize` **只认「宽 高」两个长度值**，`size:80mm auto` 被静默忽略而退回 Letter（215.9×279.4mm，实测），单值 `size:80mm` 则是正方形，两条 `@page` 规则（size / margin）会正常合并；**合同模板过去只写 `@page{margin}` 没写 size，导出 PDF 一直是 Letter 而非 A4，已一并修正**；⑤ 分隔线用 1px 实线（虚线二值化后碎成一行断点）。以上 ②③ 已由 `frontend/tests/unit.test.ts` 的「收款凭证打印模板（80mm 热敏小票）」3 条用例锁住（票面无甲方名 / 无加粗 / 60mm 宽仍在），改模板时别把它们改红。复现手法：按 `deviceScaleFactor = 203/96` 渲染截图后再做阈值/Floyd–Steinberg 抖动，即得热敏机实际输出，不必真机试错；对比见 `docs/小票打印-二值化前后对比.png`。

**68mm 太宽会右侧裁字（2026-09-13 用户实机复现，踩过的坑）**：用户 80mm 热敏机打出来的小票，**内容右边缘正好压在纸边上、尾字符被切**（收据号/日期/交易号各缺 1~2 字），左侧却还有 3~4mm 留白——即内容相对纸面被整体右推了约 6mm：Chromium 的页面盒原点与纸边不重合，或驱动的「默认页边距」盖掉了模板的 `@page{margin:0}`。68mm 居中在 80mm 纸上只剩 6mm 余量，扣掉这 6mm 位移正好顶到纸边。两条修复缺一不可：**① 内容宽 68mm → 60mm**；`electron/main.ts` 的 `print-html` 增加 `margins: { marginType: 'none' }`，且**只对 80mm 小票启用**（`print-service.ts` 按 `paperSize` 传，A4 仍走 default，否则账单/合同的页边距会被清零）。**② 收据号/日期/交易号改成整行可折行**（`.no` + `colspan=2`）：放进右对齐的窄列时，长单号会折出「-09-」这种孤零零的尾巴，而右对齐行的尾巴永远贴着容器右边缘，最容易被裁掉。复现与验证手法：`/system/print-settings` 页的 `iframe.receipt-preview` 就是真实模板（视口 302px = 80mm），用 Playwright 量 `getBoundingClientRect()` 的最右子元素——60mm 版实测 69.68mm，按 +6mm 位移折算 75.68mm，仍在 80mm 纸的可打印窗（6~78mm）内；68mm 版折算正好 80.0mm，必裁。改完记得重跑 `npm run test:regression`。

**打印模板有两种形态**：`ContractPrint`/`BriefingPrint`/`ReceiptPrint` 返回**完整文档**（自带 `<!DOCTYPE>` + `@page`），`BillPrint`/`TenantInfoPrint`/`ContractBatchPrint` 返回**纯片段**。`electron/main.ts` 的 `print-html` 以 `/<!DOCTYPE|<html[\s>]/` 判定，完整文档原样写盘——再包一层会让 `@page` 失效，且 16px 的 `body` padding 会把 80mm 小票顶到 80.8mm 而被裁边；`print-service.ts` 的截图回退路径用 `normalizePrintable()` 把它拆成「样式 + body 内容」。新增模板二选一并保持一致。

### 门锁管理架构

**数据模型（4 个）**：`DoorLock`（门锁设备，`category` 字段区分 `智能门锁`/`传统门锁`，双品类字段共存于同一张表）、`DoorLockPassword`（智能锁密码，含有效期/次数限制）、`DoorLockKey`（传统锁钥匙，借出/归还/挂失/作废流转）、`DoorLockLog`（统一操作日志，智能锁自动记录+传统锁手动登记）。

**服务层**：`door-lock-service.ts`（密码生成/钥匙借还校验/日志记录）→ `door-lock-provider.ts`（IoT 平台抽象接口 + Mock 实现，写 `backend/logs/door-lock-provider.jsonl`）。

**路由**：`/api/door-locks`（17 个端点），挂载于收租管理角色组（管理员/收租主管/收租员/总经理），无独立 RBAC 模块权限（复用 `rent` 模块权限）。

**前端**：`DoorLockList.vue`（统计卡片 + 品类筛选 + 动态操作按钮，智能锁显示远程开锁/临时密码、传统锁显示钥匙借出）、`DoorLockDetail.vue`（根据 `category` 动态切换标签页：基本信息/密码管理or钥匙管理/操作日志）。

**种子数据**：独立函数 `seedDoorLocks()`（4 套演示门锁：2 智能 + 2 传统），在 `seedAllDemoData()` 之后调用，已有数据时自动跳过。

### 房态流转系统

**数据模型**：`RoomStatusLog` 记录每次房态变更的审计轨迹——`propertyId`/`oldStatus`/`newStatus`/`action`(manual|contract_link|batch|system)/`operatorId`/`notes`/`linkedContractId`/`linkedTenantId`；`updatedAt: false`，**仅追加不可修改**。

**状态机规则**：`backend/src/services/room-status-workflow.ts` — 9 种房源状态，定义了严格的流转规则：

```
空置   → 已锁定、已预订、已出租、维修中、已冻结
已锁定  → 空置、已预订
已预订  → 空置、已出租
已出租  → 退租中、已冻结
退租中  → 待保洁、已出租、已冻结
待保洁  → 待验收、维修中
待验收  → 空置、待保洁、维修中
维修中  → 空置、待保洁、已出租
已冻结  → 空置、维修中
```

**核心函数**：
- `getValidTransitions(status)` — 查询某状态允许流转到的目标状态列表
- `transitionRoomStatus(propertyId, newStatus, operatorId, options?)` — 执行状态变更，自动完成：合法性校验 → 更新 Property.status → 写入 RoomStatusLog → WebSocket 广播 `room:status-changed`

**调用方式**：
- 前端单独操作：`PATCH /api/properties/:id/status`（body: `{ status, notes }`）
- 前端批量操作：`PATCH /api/properties/rooms/batch-status`（body: `{ ids, newStatus, notes }`）
- 路由 `PUT /api/properties/:id` 中如果 body 含 `status` 变更，也会自动走状态机

**路由端点**（均在 `/api/properties` 下）：

| 方法 | 路径 | 说明 |
|------|------|------|
| `GET` | `/rooms/kanban` | 房态看板数据（按楼栋+楼层分组，含门锁/租客关联） |
| `GET` | `/rooms/stats` | 房态统计（总数、各状态计数、入住率、楼栋统计） |
| `GET` | `/rooms/analytics` | 可视化分析数据（楼栋对比、楼层热力图、桑基图原始数据） |
| `POST` | `/rooms/batch-generate` | 批量生成房间（按楼栋+楼层范围+每层房间数） |
| `PATCH` | `/rooms/batch-status` | 批量更新房间状态（逐个调用状态机） |
| `GET` | `/rooms/export` | 导出房态报表（`?format=xlsx` 或 `?format=pdf`） |
| `GET` | `/:id/status-logs` | 某房源的状态变更历史（最近 50 条） |
| `PATCH` | `/:id/status` | 单个房源状态变更（走状态机） |

**注意**：以上固定路径路由（`/rooms/kanban`、`/rooms/stats` 等）全部定义在 `/:id` 参数路由之前，避免被 `/:id` 吞噬。

### 数据库迁移系统

`backend/src/config/migration.ts` — 轻量级 Schema 迁移方案，解决 Sequelize `sync()` 只建新表不修改已有列的限制。

**设计思路**：`MIGRATION_DEFINITIONS` 声明「表 + 待补列（名称/SQLite 类型/默认值）」，在 `sync()` **之前**执行——新表由 sync 建、旧表由迁移补列；`addColumnIfNotExists()` 在 SQLite 用 `PRAGMA table_info()` 检查、MySQL 靠捕获 `Duplicate column`；之后 `backfillPropertyRoomInfo()` 从房源 `name` 回填 `buildingName`/`roomNumber`（兼容 `XF-YY` 与纯数字结尾两种命名）。

**当前迁移清单**：

| 表 | 新增列 | 类型 |
|------|--------|------|
| `bills` | `periodMonths` | INTEGER (默认1) |
| `contracts` | `clauses` | TEXT (默认'[]') |
| `contracts` | `performancePenalty`（履约违约金） / `firstPeriodRent`（首期应交租金） | DECIMAL(12,2) (默认0) |
| `properties` | `buildingName` / `roomNumber` / `buildingOrder` / `floorOrder` | VARCHAR/INTEGER |
| `properties` | `projectId` | INTEGER (默认 NULL) |
| `fixed_assets` | `lastDepreciationPeriod` | VARCHAR(7) |
| `work_orders` | `facilityId` | INTEGER (默认 NULL) |
| `tenants` | `gender` / `birthDate` / `ethnicity` / `idAddress` / `idIssuingAuthority` / `idValidFrom` / `idValidTo` / `idPhoto` | VARCHAR/TEXT (8列) |
| `tenants` | `pendingClauses` / `loginPin` | TEXT (默认'[]') / VARCHAR(6) |
| `tenants` | `legalPerson` / `signAddress` / `postcode` / `bankName` / `bankAccount`（合同底部乙方签约信息，用户自填） | VARCHAR (5列) |
| `users` | `projectIds` | TEXT (默认'[]') |
| `system_configs` | `configGroup` / `valueType` / `isSensitive` / `builtIn` / `extra` | VARCHAR/INTEGER/TEXT (5列) |

**新增迁移步骤**：在 `MIGRATION_DEFINITIONS` 数组中添加新条目即可，重启后自动应用。

### WebSocket 实时通信

**后端广播**：`backend/src/websocket/index.ts` — 基于 `ws` 库，挂载在 HTTP Server 的 `/ws` 路径上。

```typescript
// 广播消息到所有已连接的客户端
broadcast(event: string, data: any): void
// 消息格式: { event, data, timestamp }
```

**前端 Composable**：`frontend/src/composables/useWebSocket.ts` — 单例 WebSocket 连接，自动重连。

```typescript
const { on, off, isConnected } = useWebSocket();

// 订阅事件（返回取消订阅函数）
const unsubscribe = on('room:status-changed', (data) => {
  // data: { propertyId, propertyName, oldStatus, newStatus, action, timestamp }
});

// 取消订阅
off('room:status-changed', callback);
// 或直接调用 on() 返回的取消函数: unsubscribe()
```

**关键行为**：
- 连接断开后 3 秒自动重连
- `isConnected` 是 `Ref<boolean>`，组件可 watch 展示连接状态
- 生产模式（Electron `file://` 协议）下自动回退到 `ws://localhost:3001/ws`
- 消息解析失败静默忽略（容错设计）

**当前事件**：`room:status-changed` / `room:batch-status-changed` / `contract:created|deleted|renewed|status-changed` / `id-card:read-success|read-failure`。

### 房态看板前端架构

**3 个页面**：

| 页面 | 路由 | 说明 |
|------|------|------|
| `RoomStatusKanban.vue` | `/rent/room-kanban` | 房态看板主页面：楼栋/楼层筛选 + 卡片/表格视图切换（同一份数据）+ 快捷操作抽屉 + 批量状态对话框 |
| `RoomDashboard.vue` | `/rent/room-kanban/dashboard` | 数据大屏：**唯一使用 `$d-*` 暗色面阶的页面**（见 UI 主题体系 1.5），KPI 卡片 + ECharts（玫瑰饼图/柱图/仪表盘/热力图/趋势线/桑基图 + 告警跑马灯），空数据出占位 |
| `RoomBatchGenerate.vue` | `/rent/room-kanban/batch-gen` | 批量生成房间表单：配置楼栋名称、起止楼层、每层房间数、命名规则、默认面积 |

**7 个组件**（`frontend/src/components/`）：`RoomCard`（净表面 + 房态阶 chip + 门锁图标 + 租客/到期）、`RoomGrid`（Grid 容器）、`RoomTableView`（表格视图，`DataTable` 实现，**已接入看板的卡片/表格切换**，内置批量条「批量改状态」）、`RoomStatsPanel`（KPI）、`BuildingFloorSelector`（楼栋+楼层联动）、`RoomQuickActionDrawer`（快捷操作+时间线）、`BatchStatusDialog`（批量改状态）。

**数据流**：
1. `RoomStatusKanban` 调用 `GET /properties/rooms/kanban` 获取完整数据（含楼栋分组、楼层分组、门锁、租客关联）
2. 楼栋/楼层筛选在**前端**完成（后端始终返回全量数据，保证 BuildingFloorSelector 的选项完整）
3. 通过 `useWebSocket()` 的 `on('room:status-changed')` 和 `on('room:batch-status-changed')` 监听变更，自动刷新看板数据
4. `RoomDashboard` 使用 `vue-echarts` 渲染图表，单独调用 `GET /properties/rooms/stats` 和 `GET /properties/rooms/analytics`

**状态颜色映射**：统一走房态阶 `.room-chip--*`（`global.scss`）+ 映射源 `components/modules/room/room-status.ts`，见「UI 主题体系 1.4」；`RoomCard` 只负责组装，不再自己定义颜色。

### 打印功能架构

（打印服务三种模式见上文「PDF 导出引擎」，此处只记模板与入口）

**打印模板**：`frontend/src/components/print/` 下 6 个纯函数（数据→HTML 字符串，内联 CSS）：`ContractPrint`（合同，法律格式+Logo+底部甲乙双方签约信息栏）、`TenantInfoPrint`（租客信息表+合同列表）、`BillPrint`（账单，含金额大写）、`ReceiptPrint`（80mm 热敏收据）、`ContractBatchPrint`（批量汇总表）、`BriefingPrint`（月度经营简报）。

**打印入口**：合同详情页（头部打印下拉：直接打印 / 导出PDF / **导出Word**）、租客详情页（头部打印按钮）、收租管理列表（每行操作列，已缴→收据、未缴→账单）、合同管理列表（批量操作栏，勾选后一键批量打印）。

**打印设置**：`PrintSettings.vue`（`/system/print-settings`）— 配置公司全称/Logo/电子签章/证件类型/证件号码/联系电话 + **公司地址/公司邮编/签约代表人**（共 9 个 system_configs key，后三项用于合同底部**甲方**签约信息栏），右侧实时预览合同抬头与签章区字段表。Base64 存储图片。

**合同附件清单（用户 2026-10-16 要求，当日二次修订）**：打印件结构为「主合同正文 → 甲乙双方签名（签章区）→ **附件清单**」——签名必须在所有附件之前。附件清单**只列用户自己上传的附件**（`ContractPrintData.attachments`，来自 `GET /contracts/:id/files`，`ContractDetail.buildPrintData()` 透传），**优先显示用户设置的标题/备注**（`title` 字段，为空才回退去掉扩展名的文件名），并经 `escAttr()` 转义；**系统不自动添加任何附件**（用户 2026-10-16 二次要求：消防也不要自动跟随主合同，需要就自己上传——消防条款本身仍印在合同正文的「消防安全约定」区块，`buildFireSafetyHTML()` 不进附件清单）；没有任何上传附件时整个「附件清单」章节不输出。已由 `frontend/tests/unit.test.ts` 的「合同附件清单」6 条用例锁定（签名在附件之前、只配消防时清单不出现且正文消防仍在、都没有时不出现、上传项去扩展名且编号从附件1 起且清单内无消防、无消防时从附件1 起、标题优先与转义）。
**合同附件便捷化（用户 2026-10-16 追加 13 项方案，分 7 批交付）**：批次 A = 常用附件组 ⑨ + 待补清单 ⑤ + 从其他合同继承 ⑩ + 拖拽/批量/粘贴上传 ⑥；批次 B = 附件单据模板库 ① + 系统记录导出 ③。
- **批次 A**：新表 `attachment_groups`（内置 4 套：公寓/厂房仓库/商铺标准包 + 续约补充包，可改不可删）+ 路由 `/api/attachment-groups`（组 CRUD、`GET /checklist/:contractId` 按已上传附件的**标题或文件名自动判定已有/还缺**并返回 `missing`/`missingRequired`、`POST /checklist/:contractId/apply` 按标题去重合并写入 `billingConfig.attachmentChecklist`、`DELETE …/item` 移除要求、`POST /inherit/:contractId` 按 `fromContractId` 或 `fromTenantId`（同租客最近一份）继承附件与要求）。前端把起草页/详情页的附件区合并为共享组件 `frontend/src/components/modules/contract/AttachmentPanel.vue`（两页各删 40+ 行旧逻辑）：拖拽区支持**整个文件夹**（`webkitGetAsEntry` 递归）、`Ctrl+V` 粘贴截图、批量选择、按材料名自动命名标题、待补清单逐项上传；纯函数 `frontend/src/utils/attachment-upload.ts`（与后端 multer fileFilter 同源的类型白名单、`splitAllowed`、`attachmentLabel`、`checklistSummary`）。
- **批次 B**：新表 `attachment_templates` + 路由 `/api/attachment-templates`（内置 8 张：房屋交接单/消防安全责任书/押金收据/钥匙交接单/水电燃气表底数确认单 5 张标准单据 + 消防器材台账/合同账单明细/合同条款全文 3 张系统记录导出；内置可改不可删，`GET /placeholders` 返回 18 个占位符白名单）。渲染引擎 `frontend/src/utils/attachment-docs.ts`（纯函数：`renderPlaceholders` 支持 `${key}` 与 `{{key}}`、`buildDocContext` 组装合同/租客/房源/甲方上下文、`buildRows` 映射三类系统记录、`buildDocHTML` 生成可交 `docx.ts` 转 Word 的 HTML、`docxFileName`）→ 生成 .docx 后走**现有上传接口**作为附件（标题自动取模板名）。
- **踩过的坑（重要）**：Vue 模板里**不能**用 `{{ '${' }}` 这种拼接来显示占位符示例——Vue 编译器会当成插值表达式并在 `{{ '}' }}` 处提前结束，报 `Error parsing JavaScript expression: Unterminated string constant`，**Vite dev 直接 500、动态 import 失败、整个路由白屏，而 `vue-tsc` 检查不出来**（本次实测：dev 因此退出 exit 1）。正确做法是把这段文案放进 `const genHint = '…${tenantName}…'`（**单引号字符串**里的 `${}` 是字面量）再由模板 `{{ genHint }}` 输出。**改完 .vue 模板后务必用 `node` 直接 fetch 一下 `http://localhost:5173/src/…vue` 看是否 200**，比只看类型检查可靠。
- **验证手法**：后端真接口（临时后端 3002 与 dev）——附件组 5 项/2 项、应用得清单 5 项缺 5（必选 4）、上传命名「房屋交接单」后 `done=true`、127→119 继承 1 附件 + 5 要求、移除一项剩 4；模板库 8 张（标准单据 5 + 系统记录 3）、占位符 18、内置删除被拒 400、自建增/改/删 200。UI 冒烟（真实登录 + Playwright，见下文登录态注意事项）——面板与三按钮可见、附件组弹窗含 4 套内置组与新建表单、应用后「待补材料」表格渲染、**生成单据弹窗预览含标题/合同编号/字段表/条款/签署区**、点击生成后回读附件 = `房屋交接单_HT-1791625795298.docx`（4568 字节，标题=房屋交接单）；测试后合同 `billingConfig` 与磁盘文件全部复原/删除。
- **Playwright 冒烟两个坑**：① 纯 `page.goto('#/xxx')` 的 hash 变化**不会**触发 Vue Router，要 `page.evaluate(() => location.hash = …)`；② 本应用启动会写 `appVersion` 并清掉注入的 localStorage，**必须走真实登录表单**（在密码框按 Enter 提交才生效，点按钮容易点到别的元素）。
**合同附件便捷化 批次 C–G 与验证边界（用户 2026-10-16，13 项全部落地）**
- ⑪ 分组+排序+附件目录：PUT /contracts/:id/files/group 与 /files/order（只传部分顺序时未列出的自动补末尾、绝不丢附件）；纯函数 groupAttachments（具名分组按预设顺序、自定义居中、未分组最后）；打印把签名后区块升级为「附件目录」——分组小标题 + 跨组连续编号 + page-break-before 独立成页 + 附件共 N 件 + 签章位。
- ② 自定义模板编辑器：生成单据弹窗内可改 名称/分类/业态/排序/标题/说明/字段表/条款/签署栏/数据源与表格列；占位符标签点一下即复制；新建/复制（重名自动加副本 2/3）/删除（内置禁删）；预览渲染正在编辑的草稿，生成仍用已保存模板。纯助手 cloneTemplate（深拷贝不污染原对象）与 duplicateName。
- ⑧ 手机上传：新表 attachment_upload_sessions + POST /contracts/:id/upload-session（一次性 token、局域网地址、5~120 分钟）+ 公开路由 /api/public/upload/:token（不挂 authMiddleware，页面含 capture 可直接拍照）；上传后直接入册或进待审核箱；中文文件名必须 decodeFilename（否则乱码，实测踩过）。
- ⑦ 拍照与扫描仪：getUserMedia 拍照 → canvas → JPEG 入册（失败给中文提示并回退上传文件）；扫描仪走 Windows WIA（PowerShell COM：WIA.DeviceManager + Transfer 到 JPEG），失败分「未检测到扫描仪 / 驱动异常 / 结果为空」给不同提示。
- ⑬ 租户自助上传+审核：会话 mode=review → 进 billingConfig.attachmentInbox（待审核箱），GET/POST /contracts/:id/attachment-inbox[/approve|/reject]；通过后移入正式附件并记 reviewedAt/reviewedBy，驳回删除磁盘文件。mode 列已登记迁移清单（老库自动补列——这是「给已有表加列必须写迁移」的又一实例）。
- ④ 引用型附件：GET /contracts/:id/ref-candidates + POST /contracts/:id/files/attach-ref——引用租客 idPhoto 与 attachments 为附件条目（path 空、size 0、refKind、source 引用），不复制文件；重复 409、不存在 404。房源模型没有照片字段，故未做验收照片引用（不臆造）。
- ⑫ 电子签回传：POST /contracts/:id/esign/pull-signed——未配置 e签宝 时 400 明确报未启用、不伪造归档；已配置时查状态 → 下载签署 PDF → 归档为附件。
- 未在真机验证的两条成功路径（必须如实告知用户）：⑦ 扫描仪出图入册（本机无扫描仪，只验了调用链与失败路径）；⑫ 下载归档（无 e签宝账号与已签合同，只验了未配置路径）。
- 本轮踩过的坑汇总：① ESM 后端里写 require(...) 类型检查能过、运行时必崩（已改 import { execFile } from node:child_process）；② Vue 模板里用 mustache 拼接占位符示例会让 Vite 500 且 vue-tsc 查不出，文案要放进单引号常量；③ 给已有表加列必须写迁移条目；④ 公开上传路由不能挂鉴权，靠一次性 token 与有效期；⑤ R2 颜色字面量门禁对「独立 HTML / 打印模板」性质的文件需按行加 ci-allow:R2 并说明原因。
- 收尾验证：test:static 每批均通过（6/6 铁律 + 双端类型检查 + 双端单测 61 条 + ESM）；vite build 作为模板编译检查固定执行（比只看 vue-tsc 可靠）。

### 合同附件打印与维护（用户 2026-10-17 追加，务必读）

- **打印顺序**：合同正文 → 甲乙双方签约信息 → 另起一页「附件目录」（按分组、连续编号、标「附件共 N 件」+ 签章位）→ **每份附件正文**（每份另起一页）。
- **附件正文渲染**（frontend/src/utils/attachment-print.ts）：图片（jpg/png/gif/bmp/webp）转 dataURL 直接嵌入；PDF 用 **pdf.js（pdfjs-dist）逐页渲染成 JPEG** 嵌入（每页带「附件N：标题（第 x 页 / 共 y 页）」）；Word/Excel 走后端 GET /contracts/:id/files/:index/render 转 HTML（.docx→mammoth 保留段落/表格/文档内图片；.doc→word-extractor 纯文本；.xlsx→exceljs 逐表转表格）；转换失败/原件缺失给提示页，不静默丢页。**不引入 PDF 合并库、不装 LibreOffice**。
- **附件原文件读取**：GET /contracts/:id/files/:index/raw（带鉴权）。**附件在磁盘上是哈希文件名、没有扩展名**，res.sendFile 默认给 application/octet-stream → 图片 dataURL 无法渲染；必须按附件名扩展名显式 res.type(...)（实测踩过）。
- **附件删除**：DELETE /contracts/:id/files（requirePermission + 审计）；纯函数 services/attachment-list.ts 的 removeAttachment 定位条目；记录与磁盘文件一起删，引用型条目按 index 删。前端附件行操作为 编辑标题 / 上移 / 下移 / 删除（二次确认）。
- **保存不得清空附件（重要根因）**：合同 PUT 曾把请求里的 billingConfig 整段覆盖；起草页保存/提交审批时前端只回表单字段，于是「上传附件 → 保存」把附件列表清空，表现为「上传成功但打印里没有附件目录」。修复：services/billing-config-merge.ts 的 mergeBillingConfig —— 服务端托管键（attachments / attachmentInbox / eSignFlowId）请求未携带时保留库里的值。**以后任何「只由专用端点维护」的 billingConfig 键，都要加进 SERVER_MANAGED_BILLING_KEYS**。
- **打印分页坑**：`.sign-area` 曾是 flex，Chromium 打印引擎**不支持对 flex 容器应用 page-break-inside: avoid**，会把甲乙双方签名拦腰截断到两页（用户实机截图）；已改为 table / table-cell + page-break-inside: avoid，放不下时整块推到下一页。
- **pdf.js 首次加载坑**：Vite dev 下首次动态 import pdfjs-dist 会触发依赖预构建并整页重载（调用上下文被销毁）；已在 vite.config 的 optimizeDeps.include 预构建。
- **条款模板多选**：起草页可多选模板，条款合并去重后追加、不覆盖已编辑内容（utils/clause-merge.ts 的 mergeClauses，纯函数 + 单测）。
- **边界**：Word 导出（docx.ts）按设计只输出文字不嵌图片，故 Word 版只有附件目录与正文转出的文字；.doc 老格式只提纯文本；Excel 只印数据表格（不含图表/批注）。
- **验证**：后端单测 56 条、前端单测 69 条；真接口 E2E：真实图片/PDF/docx/xlsx 上传后打印 HTML 分别含 data:image/png、data:image/jpeg、docx 文本、xlsx 表格，合同 PDF 由 3 页增至 7 页；删除实测「附件 2→1 且磁盘文件已删」；新包本体（CDP 驱动真实 exe）同样验证通过。

**附件标题/备注（用户 2026-10-16 追加）**：附件条目新增可选 `title` 字段——上传时默认空串，界面上点「编辑标题」（`ElMessageBox.prompt`）可改成合同化的名字。后端 `PUT /api/contracts/:id/files/title`（body `{ path, title }`，按 `path` 定位更稳、找不到回退 `index`）写回 `billingConfig.attachments`，**必须走 `.changed('billingConfig', true)` 再 save**（SQLite JSON 陷阱），标题上限 60 字（超长 400、附件不存在 404），并挂 `auditLog('合同','修改附件标题')`；起草页与详情页的附件表都新增「附件标题/备注」列（未设置显示灰字「未设置（打印用文件名）」）与「编辑标题」动作。打印时 `ContractPrint` **优先用 `title`**，为空才回退去掉扩展名的文件名，标题经 `escAttr()` 转义（`& < >` 不会破坏排版）。已由 `frontend/tests/unit.test.ts` 的 2 条用例锁定（标题优先于文件名、标题转义）。
**合同底部签约信息栏（用户 2026-10-10 要求）**：`ContractPrint` 的 `signField()` 渲染甲乙两列字段表。**甲方**取打印设置的公司全称/电话/地址/邮编/签约代表人（后三项选填，未配置则留空划线）与合同收款信息里的开户银行/帐户名/帐号；**乙方**取租客档案里**用户自行填写**的 5 个字段（`legalPerson` 签约代表人 / `signAddress` 签约地址 / `postcode` 邮编 / `bankName` 开户银行 / `bankAccount` 银行账号，均为 `tenants` 新列，迁移清单自动补列）——**不做任何"用联系人顶法定代表人、用证件地址顶签约地址"的映射**（用户明确要求让用户自定义填写）。乙方栏的名称/身份证号码/电话仍受合同起草页「乙方证件信息」开关控制（关闭时同名栏位留空），字段标签始终打印、供手写。改这 3 处模板时别把 `frontend/tests/unit.test.ts` 的「合同底部签章区」3 条用例改红。

**后端 API**：`/api/system-configs`（admin 权限）— `GET /keys?keys=k1,k2` 批量查询配置、`PUT /:key` 保存单个配置（upsert 模式）。

**Electron IPC**：`main.ts` 注册 8 个 handler（见上文生命周期章节），`preload.ts` 用 `contextBridge.exposeInMainWorld('electronAPI', {...})` 暴露到渲染进程。

### 身份证读卡器模块

**Provider 模式**：参照 `door-lock-provider.ts` 架构，`backend/src/services/id-card-provider.ts` 定义 `IdCardReaderProvider` 抽象接口 + `MockIdCardProvider` 实现（日志写入 `backend/logs/id-card-provider.jsonl`）。通过工厂函数 `getIdCardProvider()` 获取单例 Provider。

**数据模型（3 个）**：
- `IdCardReader` — 设备注册表（品牌枚举：华视/新中新/普天/精伦/中控/其他，接口类型：USB/串口/蓝牙/WiFi，状态：在线/离线/故障/未激活）
- `IdCardReadLog` — 读卡审计日志（仅追加，`updatedAt: false`，身份证号脱敏存储，关联读卡器+操作人+租客）
- `Tenant` 扩展 8 字段 — `gender`/`birthDate`/`ethnicity`/`idAddress`/`idIssuingAuthority`/`idValidFrom`/`idValidTo`/`idPhoto`

**服务层**：`id-card-service.ts` — ISO 7064:1983 MOD 11-2 校验位算法、身份证重复检测、年龄/有效期校验、脱敏工具、读卡流程（含 WebSocket 广播 `id-card:read-success`/`id-card:read-failure`）。

**路由**：`/api/id-card-readers`（8 个端点），挂载于管理员角色。`/api/tenants` POST 创建时自动检测重复身份证号（409 冲突）。

**前端**：`useIdCardReader`（设备列表/读卡触发/自动选在线设备）、`IdCardReadButton.vue`（Props `readerId?`/`mode`，Emit `@success`/`@error`）、`IdCardReaderSettings.vue`（`/system/id-card-readers`）。

**读卡 Provider 模式**：system_configs.id_card_provider（内置，默认 mock）——mock=演示（返回内置数据，带 mock:true），real=真实读卡（RealIdCardProvider 为厂商 SDK 接入点，未接 SDK 报错不伪成功）。

**身份证号 NUL 陷阱（真实踩过的坑，务必遵守）**：华视 SDK 的 `GetPeopleIDCode` 缓冲区**结尾带 `\0`（NUL）**，桥接后若不剔除，身份证号会多出一个 `\0`（19 字符）。Sequelize 的 sqlite 方言把 `WHERE` 值**内联**进 SQL 字符串（非绑定参数），而 SQLite 的 tokenizer 把 **NUL 当作字符串结束** → SQL 提前截断、收尾引号丢失 → 报 `SQLITE_ERROR: unrecognized token: "'4405…"`。**修复（纵深防御）**：① `card_bridge.py` 的 `call_str_getter` 用 `rstrip(b'\x00')` + 解码后 `replace('\x00','')`；② `id-card-service.ts` 导出 `sanitizeIdNumber()`（剔 `[\u0000-\u001f\u007f]` + trim），在 `checkDuplicateIdNumber()` 与 `readCard()` 中调用；③ `id-card-provider.ts` 源头剔除；④ `tenants.ts` POST 创建前清理。**通用约定：凡把设备/用户提供的字符串内联进 SQL 前，先剔控制字符。**

**读卡日期规范化**：桥返回的 8 位日期（`20000204`）在 `id-card-provider.ts` 统一规范化为 `YYYY-MM-DD`；`validFrom`/`validTo` 优先取 `GetStartDate`/`GetEndDate`，仅缺省时回退 `dateRange` 拆分（历史 bug：三元优先级把 `2020-02-04` 截成 `2020`）。

**读卡失败诊断**：`readCard()` 的 catch 把**完整 `err.message` + `err.sql` + `err.stack`** 写入 `logs/id-card-error.log` 并 `console.error`（进启动日志）；读卡日志「失败原因」存完整 SQL。

### 合同 billingConfig — 可扩展 JSON 字段

`Contract.billingConfig`（JSON 类型）是合同的元数据容器，**新增可选配置项时不需修改模型列**，只需在表单、打印模板、详情页三处同步即可。当前字段：

费用 `feeItems[]{name,amount,unit}`；收款 `paymentMethod`/`bankName`/`bankAccountNumber`/`bankAccountName`；税务 `taxType`/`taxRate`/`invoiceType`；细则 `depositTerms`/`maintenanceParty`/`terminationNotice`/`renewalNotice`/`subletAllowed`；附件 `attachments[]{name,path,size,uploadedAt}`。

**押金与履约违约金（用户 2026-10-10 要求）**：原「违约金比例」（billingConfig.lateFeeRate）已从起草页**移除**，改为基本信息里的**履约违约金**——它是 `contracts` 表的真实列 `performancePenalty`（DECIMAL，已在迁移清单，老库自动补列），与 `depositAmount`（押金）并列。两者都**不写死**：金额自由填写，另有「＝ N 个月租金」快捷换算（**月数 N 由用户自定义**，默认 1 个月，支持 0.5/1.5 等小数）；打印合同**只写金额、不再注明「相当于 N 个月租金」**（用户 2026-10-16 要求：押金常取整收，注明月数会与实际不符）；起草页的「＝ N 个月租金」快捷填入保留，仅作输入辅助、金额始终可手改（详情页与打印页的对应提示已移除，`frontend/tests/unit.test.ts` 改为锁定「押金/履约违约金行内不得出现『相当于』与『个月租金』」）。历史合同里遗留的 `lateFeeRate` 仅作只读兼容——只有在没有履约违约金时才继续打印那条比例行。

**首期应交租金可自定义（用户 2026-10-10 要求）**：`contracts.firstPeriodRent`（DECIMAL，已在迁移清单，老库自动补列）——`0`＝自动沿用「月租金 × 付款周期月数」（原行为，老合同零影响），`>0`＝按实际一次性收取的租金出票（**几年一起交**：两年 24、三年 36、四年 48…）。起草页同样有「＝ N 个月租金」快捷填入（月数自定义，默认取付款周期月数）；打印与详情会注明「相当于 N 个月租金（月租金 ¥X）」，且**按月计的费用项与税额都按实际首期月数（金额 ÷ 月租金）缩放**，不再固定用付款周期月数。**账单已跟随自定义首期（同日实现）**：`bill-generator.ts` 抽出纯函数 `nextBillPeriod()` / `firstPeriodMonths()`（5 条后端单测锁定）——首个账期取合同起始月并覆盖自定义首期月数（108000 ÷ 3000 = 36 个月），账单写入 `periodMonths`；**后续账期按上一期实际覆盖的月数推进**（首期 36 个月后面直接跳到三年后），老账单没有 `periodMonths` 时回退付款周期月数；费用项按该账期实际月数缩放。`generateBills({ contractId })` 支持只重算单份合同（默认仍是全部执行中合同，调度器行为不变）。**账单费用明细（同日落地，方案 B）**：新增 `bill_items` 表（`models/BillItem.ts`：name/unit/unitPrice/quantity/months/amount/source/remark/sortOrder，关联 `Bill.hasMany(BillItem, { as: 'items' })`；新表由 `sequelize.sync()` 直接创建，**不需要迁移条目**），合同费用项**逐条落成账单明细**。折算规则集中在 `services/bill-items.ts` 的纯函数里（6 条后端单测锁定）：`元/㎡/月` 取**费用项上的自定义计费面积、缺省回退房源建筑面积**（起草页「计费面积」可改，不写死）→ 金额 = 单价 × 面积 × 月数；`元/月` 数量 = 月数；`元/季`/`元/年` 换算期数；`一次性` 只在首期；**`元/吨`/`元/度` 是计量项，交给抄表出账**（`meters.ts` 出账时同样落一条 `source='抄表'` 的明细行，带用量与单价）。明细再经 `summarizeItems()` 汇总回账单的固定费用列（名称含租/水/电/物业分别进对应列，其余进 `otherAmount`），**老报表/凭证/账单列表逻辑不受影响**；老合同没有 `feeItems` 时用 `buildManualBillItems()` 按扁平字段补明细。`PUT /api/bills/:id` 传 `items` 即整表替换明细并**按明细重算固定列与合计**，`GET /bills/:id` 返回 `items`——前端账单详情可增删改明细，「编辑明细」还能给老账单按现有金额补出明细行，账单打印/导出按明细出票（项目/单价/数量/金额四列）。

**注意**：新增 billingConfig 字段时，必须同步修改 3 个位置：ContractDraft.vue（表单+变量+`buildBillingConfig`+编辑回填）、ContractPrint.ts（`ContractPrintData` 接口+打印内容）、ContractDetail.vue（展示+`handlePrint` 传参）。

### 合同审批页（ContractApproval.vue）

审批列表支持**展开行**查看合同详情：点击展开图标 → `onExpandChange` 懒加载合同数据（`GET /contracts/:id`）→ 展示合同基本信息、全部条款（卡片式布局，兼容 JSON 字符串自动解析）、消防安全约定。

`GET /api/approvals` 返回的合同数据现在包含 `clauses`、`billingConfig` 和 Tenant 关联（`include: [{ model: Tenant, as: 'tenant' }]`），使审批页可直接显示租客名称。

### 税务费率可配置（用户 2026-10-11 要求：税率不能写死）

**背景**：原先 4 个税种费率与 2 个导出税率全部写死在代码里（增值税 1%、房产税 12%、城镇土地使用税 1.5 元/㎡、印花税 0.1%、销项 9%、进项 6%），与实际纳税人身份/地区口径不符——这是全项目审计出的第 1 号"写死的业务功能"。

**实现**：
- `services/tax-rates.ts`（新）：`TaxRates` 接口 + `TAX_RATE_DEFAULTS`（**默认值＝改造前写死的数值，老库升级后计算结果零变化**）+ `TAX_RATE_META`（6 个 `system_configs` 键的标签/单位/说明/取值区间）+ `parseTaxRates()`（纯函数：空值/非法值回退默认）+ `getTaxRates()`（读库，失败不抛异常）+ `ensureTaxRateConfigs()`（幂等补齐 6 个内置配置项，`configGroup='税务'`、`builtIn=1`）+ `validateTaxRates()`（区间校验、中文报错）+ `computeTaxAmounts(revenue, area, rates)`（**纯函数**，单测直接覆盖）。
- `services/tax-calculator.ts` 改用 `getTaxRates()` + `computeTaxAmounts()`；`services/tax-exporter.ts` 的销项/进项税额分别改用 `rates.outputRate` / `rates.inputRate`（原先 0.09 / 0.06 也写死）。
- 路由 `routes/tax.ts`：`GET /tax/rates`（返回 rates/defaults/meta，页面据此渲染表单）、`PUT /tax/rates`（`requirePermission('finance','update')` + `auditLog('税务','修改税率参数')` + `requireConfirmPassword('修改税务费率')`，校验后 upsert，并 **`invalidateTaxCache()`**——不失效的话 5 分钟 TTL 缓存会让人误判"改了不生效"）。
- 前端 `views/finance/TaxManagement.vue` 新增「税率参数」卡片：按 `meta` 动态渲染 6 个输入（百分比字段界面按 % 填、存库存小数）、「保存税率」走密码二次确认、「恢复默认」只回填表单不落库。
- 启动：`index.ts` Phase 3 调 `ensureTaxRateConfigs()`（与 `ensureMeterPlatformConfig()` 相邻的动态 import 写法）。
- **验证**：后端单测 5 条（默认费率复现旧公式、改费率按新值、空/非法值回退、区间校验、导出税率默认值）；端到端实测：土地使用税 1.5→3 元/㎡ 后**立刻** 4406.25 → 8812.5（同时证明缓存失效）；借一张已缴账单（8860 元）把房产税 12%→4%，1063.2 → 354.4（= 8860 × 4%），还原回 1063.2；错误密码 403、越界值 400 均有中文提示；审计留痕「税务/修改税率参数」。
### 账单查重与删除规则（用户 2026-11-20 反馈：装机版账单列表出现重复账单、且无法删除）

**背景（两个真实问题）**：
1. **重复账单的来路**：自动生成（`services/bill-generator.ts`）按「合同 + 账期」查重、本身幂等；但「手动创建账单」`POST /api/bills` **没有查重**——同合同同账期点两次就建两张（手动账单编号还带 `-M` 后缀，与自动生成的那张并存），列表里就是两条重复账单。
2. **删不掉的原因**：`DELETE /api/bills/:id` 原先只允许「未缴」状态。重复账单一旦被催缴任务标成「逾期」，按钮怎么点都是 400「仅允许删除未缴状态的账单」；而前端批量删除只显示笼统的「删除失败」，连原因都看不到（截图里「成功删除 0 条，跳过 1 条 … 删除失败」就是这条路径）。

**实现**：
- `services/bill-duplicates.ts`（新，纯函数）：`isMeterBill()`（`MB-` 前缀是抄表账单，与租金账单同账期共存**不算**重复）、`billDeleteBlockedReason({status,paymentCount,invoiceCount})`（**以有没有收过钱为准**：未缴/逾期且无收款、无开票 → 可删；已缴/部分缴/有收款/已开票 → 拦下并给出中文原因）、`findDuplicateBillGroups()`（按「合同 + 账期」聚合，组内按创建时间升序）、`planDuplicateCleanup()`（每组保留一张：优先有收款记录的，其次最早创建的；同组多张都有收款 → 整组跳过给人工原因）、`describeCleanupPlan()`。
- `services/bill-cleanup.ts`（新，DB 操作）：`deleteBillCascade()` 在同一事务里删 `bill_items`、`dunning_tasks` 后再删账单；`meterReadingIdFromBillNo()` 解析 `MB-{合同编号}-{账期}-{抄表id}`，删抄表账单时把 `meter_readings.billed` 退回「未生成」以便重新出账。**发票不删**——已开票的账单在规则层就被拦下。
- 路由 `routes/bills.ts`：① `POST /` 增加同合同同账期查重（排除 `MB-%`），重复时 400 并带上已有账单编号；② `DELETE /:id` 改为按 `billDeleteBlockedReason` 判定 + 级联删除，并挂 `auditLog('账单','删除账单')`；③ 新增 `GET /api/bills/duplicates`（须定义在 `GET /:id` 之前，否则被参数路由吞掉）与 `POST /api/bills/duplicates/cleanup`（`requirePermission('rent','delete')` + `auditLog('账单','清理重复账单')`，支持 `{contractId?, period?}` 限定范围，返回 `{groups, deleted, skipped}`）；数据范围仍走 `getScopedContractIds`。
- 前端 `views/rent/BillList.vue`：筛选栏新增「清理重复账单」（对话框列出合同/租客/账期/保留账单/将删除/说明，确认后一键清理），行内新增「删除」按钮；批量删除失败时显示后端真实原因（如「该账单已有收款记录……」）而不是「删除失败」，并在删除后刷新列表。

**验证**：后端单测 13 条（抄表账单判定、删除规则 6 种状态组合、重复组聚合、清理计划：无收款保留最早/一张有收款保留它/多张有收款整组跳过、说明文本、抄表编号解析）；临时库（3002 端口 + 演示库副本）端到端实测：同合同同账期连续两次手动创建 → 第二次 **400**「该合同 2099-01 账期已有账单（BL-CT-2024-001-2099-01-M），未重复创建」；注入两张历史重复账单（挂明细+催缴）→ `GET /duplicates` 返回 1 组、`removeCount=2`，`POST /cleanup` 删除 2 张且 `bill_items`/`dunning_tasks` 归零、被保留的账单仍在；「逾期」未收款账单删除成功、「已缴」账单删除返回 400 并提示「该账单已收款，不能删除」；删抄表账单后 `meter_readings.billed` 由「已生成」退回「未生成」。

**边界**：抄表账单（`MB-`）不参与查重也不参与一键清理；同一组里若确实有多张账单都收过款（钱在账上），系统不自动删，只报「需人工核对」——自动清理绝不碰已收款数据。

### 财务模块安全加固（权限/审计/审批/状态机）

1. **写操作统一防护**：财务全部路由（vouchers/expenses/budgets/accounts/accountBooks/tax/fixedAssets/invoices/bankReconciliation/costAllocation）的每个 POST/PUT/DELETE 都必须同时挂 `requirePermission('finance', 动作)` + `auditLog(模块, 动作)`（已 100% 覆盖）。动作映射：POST=create、PUT=update、DELETE=delete、审批/作废/红冲/折旧=approve、导出=export。
2. **不可逆操作二次确认**：发票作废/红冲/删除、资产删除/折旧、凭证作废、账套修改、费用审批、权限变更，均需操作者重新输入本人密码。后端 `middleware/confirm-password.ts` 的 `requireConfirmPassword(label)`（读 body/query 的 `confirmPassword` + bcrypt 校验）；前端 `utils/confirm-password.ts` 的 `confirmWithPassword(msg)`（DELETE 用 `{ data: { confirmPassword } }`）。
3. **权限可配置化**：`role_permissions` 表 + `services/permission-service.ts`；`requirePermission` 异步读 DB 定制，precedence **模块优先**（`perms[module] ?? perms['*']`）。`/api/permissions` 的 PUT/DELETE/reset 均要求 `confirmPassword`。
4. **审计增强**（`middleware/audit-log.ts`）：记录所有到达的 `res.json`——2xx=成功、4xx/5xx=失败（action 加 `(失败)`）；越权拒绝额外写 `越权尝试`。
5. **凭证状态机**（`services/voucher-status-machine.ts`）：`草稿→待复核→待审核→已过账→已作废`（终态）；已过账只能→已作废，**禁止回退**。非法流转返回 400。
6. **报表角色矩阵**：`reportAuthz` 以 `services/report-registry.ts` 每报表声明的 `roles` 为唯一权威，未登记报表一律 403。
7. **审批引擎**（`services/approval-bridge.ts`）：`submitApproval(opts, userId)` 按 `bizType` 匹配 `FlowDefinition`，无流程则静默跳过。默认流程：合同（合同主管→总经理）、预算/费用（财务主管→总经理）。终审通过联动业务状态，驳回回滚。
8. **内控细则**：大额费用（`amount >= LARGE_EXPENSE_THRESHOLD`，默认 5000）自动进审批；已批准预算禁改金额（400）；invoices/fixedAssets/vouchers/accountBooks 的 PUT 均字段白名单化，状态只能走审批端点。
9. **其他**：tax 计算 5 分钟 TTL 缓存（`ttl-cache.ts`）；分页钳制 `page≥1`、`1≤pageSize≤200`；发票号冲突自动重试≤3 次；发票状态机 issue 仅待开票、void 拒已作废/已红冲、redflush 仅已开票。

### 系统设置模块安全加固

1. **打印配置只读放行**：`/system-configs` 路由级仅挂 `authMiddleware`（不再是 requireAdmin），因 `GET /keys` 需供**非管理员角色**在打印/导出场景读取公司抬头/Logo/签章，且返回**完整值不脱敏**；写操作在路由文件内部挂 `requireAdmin` + `requireConfirmPassword` + `auditLog`。
2. **系统参数中心**（`SystemParams.vue`）：`SystemConfig` 新增 `configGroup`/`valueType`/`isSensitive`/`builtIn`/`extra` 五列（已在迁移清单）。分组筛选 + 增删改（均二次确认）+ 内置项禁删；`POST /batch` 批量保存；敏感值由前端打码。
3. **审计日志筛选 + 导出**：`buildWhere()` 支持 module/userId/action/keyword/status(success|fail)/日期范围；`GET /export` 返回带 BOM 的 CSV。
4. **用户安全**（`users.ts`）：角色枚举校验（`VALID_ROLES = ALL_ROLES`）、字段白名单 `pickUserFields`（剔除 id/passwordHash/username）、**最后管理员保护**（删除或降权最后一名管理员返回 400，且不能删自己）、删除/重置密码需二次确认。
5. **审计开关**：`isAuditEnabled()`（5 秒 TTL 读 `system_configs.audit_enabled`），关闭时跳过落库；`GET/POST /system-ops/audit-toggle` 切换（二次确认）。
6. **系统运维页**（`/system-ops`，requireAdmin）：`GET /info`（版本/Node/平台/内存/DB/用户数/时长）、`GET /cron`、审计开关、`GET /backup`（SQLite 备份下载，二次确认）。**独立挂载**避免被参数路由吞噬。
7. **数据字典**（`/dicts`，requireAdmin）：`GET /types`、**`GET /types/:code`（返回类型 + 其下 items，按 sortOrder 排序）**、POST/PUT/DELETE；两个 DELETE 均带 `requireConfirmPassword` + `auditLog`（级联破坏性操作）。

### 首页概览模块增强

1. **口径修正**：`/dashboard/overview` 提供 `occupiedProperties`/`totalContracts`/`occupancyRate`（已出租房源÷总房源）；「在租合同」进度用 `activeContracts/totalContracts`。**收缴率统一为金额口径**（已缴金额÷应收金额，不是份数比）。
2. **预警统一**：逾期账单 + 即将到期合同统一复用 `/dashboard/alerts`（`overdueBills`/`overdueCount`/`expiringContracts`），不再单独请求 `/contracts/expiry-calendar`。
3. **今日待办**（`/dashboard/todo-summary`）：汇总 9 类待办计数，按 severity(high/mid/low)→count 降序、过滤 count>0；每项带 `module`（rent/property/finance/contract/fire），**前端按 JWT 角色 + roleModuleMap 过滤**，避免低权限角色看到高权限模块计数。
4. **多模块看板**：三个 tab 复用既有接口——`/properties/rooms/stats`、`/property-analytics/dashboard`、`/fire-safety/dashboard`（**裸路径 `/fire-safety` 是 404，必须用子路径**）。基础组 `Promise.all` 并发，**P2 组按 tab 懒加载**（无权限角色不白跑 403），所有 ref 有空结构兜底。
5. **自动刷新**：60s 弱轮询 + WS 事件静默刷新（300ms 防抖，不闪加载态），`onUnmounted` 清理定时器与订阅。
6. **系统信息条**：`version` 取自根 package.json（缓存一次），`uptimeSeconds` 取 `process.uptime()`。回归脚本 `scripts/verify-dashboard.js`（16 用例）。

### UI 主题体系 — 冷调中性（令牌 v2）

全站视觉统一为「冷调中性 · 现代极简」，完整规范见 `docs/UI设计准则.md`（唯一权威）。要点：

**1. 设计令牌 v2 集中在 `frontend/src/styles/variables.scss`**（oklch）：中性阶 `$n-0…$n-900`（唯一色相 250）、品牌 `$brand-100/300/600/700`（唯一强调色）、语义 `$ok/warn/bad/info-100|600`、房态阶 `$st-vacant/locked/booked/rented`、非颜色令牌 `$sh-0/1/2`、`$glass`、`$scrim`、字号 `$fs-page/section/body/meta`、圆角 `$r-ctl/box/panel`。
**1.1 JS 侧镜像 `styles/tokens.ts`**：由 `node scripts/gen-tokens-ts.cjs` 从 variables.scss 派生（oklch→sRGB），供 ECharts 等需要真实色值的 JS 场景使用。
**1.2 规则：本文件之外不得出现任何颜色字面量**——由门禁 **R2** 以白名单方式强制（豁免 variables.scss / global.scss / tokens.ts / `components/print/**`）。
**1.3 `<style>` 块必须写 `lang="scss"`（踩过的坑）**：令牌靠 vite 的 scss `additionalData` 注入，只有声明 `lang="scss"` 的块才走 SCSS。漏写时块按**纯 CSS** 编译——`$令牌` 原样进产物、被浏览器静默丢弃（**曾致 16 个文件 95 处声明失效**，`DataTable` / `PageHeader` / `MoneyText` / `RoomCard` 等都在内），且块内 `//` 注释会直接构建失败。**新增组件务必带上**，由门禁 **P6** 强制（0 违规）。
**1.4 房态阶的落地**：`.room-chip--*`（`global.scss`）是唯一业务流程色阶的实现；9 种房态 → 色调的映射唯一来源是 `components/modules/room/room-status.ts`（`ROOM_STATUS_MAP` / `roomStatusClass()`），**房态词汇只允许出现在这里**。`StatusTag` 收到 `className` 时渲染 `<span>` 做令牌着色，否则仍走 EP 标签。

**1.5 暗色面阶（唯一例外：房态大屏）**：`$d-bg/$d-surface/$d-raised/$d-line/$d-text/$d-text-2/$d-text-3`，以及语义「暗底专用档」`$ok/warn/bad/info-300`。为什么单列：亮色阶 `$n-*` 是单向的（`$n-0` 最亮=面 → `$n-900` 最深=字），倒过来当暗色用只剩 2–3:1（大屏此前数字发灰的根因）；暗底前景用 300 档、亮底前景用 600 档。**仅 `RoomDashboard.vue` 可用**，其它页面不得使用——是单一页面例外，不是第二主题。

**2. Element Plus 覆盖在 `global.scss` 的 `html:root`**（`main.ts` 中该文件在 element-plus 样式之后引入，覆盖生效）：`--el-color-primary: $brand-600`、`--el-fill-color-blank: $n-0`（取消半透明填充）、`--el-border-color: $n-400`（控件边界 ≥3:1）、`--el-border-radius-base: $r-box`；同时输出 `--n-*`/`--brand-*`/`--glass`/`--sh-*` 的 CSS 变量镜像，供内联样式与 JS 使用。

**3. 材质：玻璃只留给侧栏 / 抽屉 / 弹层；顶栏为品牌实色**（`$brand-600` + 白字，实测 7.22:1；这是**唯一允许大面积使用品牌色的位置**），内容卡片一律**净表面**（`$n-0` + 1px `$n-200` + 无模糊无阴影），统一由 `global.scss` 的 `.surface` 定义，**禁止逐页复制**。门禁要求全站 `backdrop-filter` 模糊区 ≤4（当前 2 处：侧栏 + 浮层）。**浮层玻璃必须半透明底与 blur 成对**：`.el-dialog` / `.el-drawer` / `.el-popper` / `.el-message-box` 的底色改为 `$glass`（分别走 `--el-dialog-bg-color` / `--el-drawer-bg-color` / `--el-bg-color-overlay` / 直接 background），否则不透明面板上的 `blur(14px)` 是空转（曾如此存在过）。

**4. ANTI-EMOJI（铁律）**：UI 与代码中禁用 emoji，一律用 `@element-plus/icons-vue` 线性图标。
- `utils/avatars.ts` 为图标方案：`avatarIcons` + `roleAvatars` + `presetAvatars` + **`resolveAvatarIcon(key)`**（内置 legacy emoji→键名映射，兼容库里已存的 emoji 头像）。
- 首页 `HomeDashboard.vue` 的 `iconMap` 已语义化（`home/users/money/trend/bell/doc/chart/coin/check/alert/warn/list`），`icon` 字段存语义键而非 emoji。

**5. 版本号注入**：`frontend/vite.config.ts` 读取根 `package.json` 并 `define: { __APP_VERSION__ }`，`env.d.ts` 中声明；`Login.vue` 使用 `__APP_VERSION__`。**禁止在页面里写死版本字符串**。

**6. 组件中间层（新增页面的默认动作 = 组装组件）**：
- `components/base/`（无业务词汇）：`DataTable`（**内置 money/status/date/mono 列类型** + 批量 + 骨架 + 空态 + 分页 + 三档密度，`prop` 支持嵌套路径）、`FilterBar`、`StatusTag`、`MoneyText`、`DateText`、`FormDialog`、`PageHeader`、`types.ts`。
- **页面级工具栏 = `FilterBar` / `PageHeader`，禁止再自写 `.toolbar` / `.search-group` 样式**：筛选控件放 `FilterBar` 默认插槽、批量/导出等操作放 `#actions`；只有标题/面包屑 + 操作的页头用 `PageHeader`。`FilterBar` 内置的「查询/重置」只在传了 `keyword` 或 `fields` 时才渲染，纯自定义布局只给默认插槽即可（不会多出空按钮）。门禁 **P4** 基线 = 0，扫描 `frontend/src` 全量。
- `components/surfaces/`（只切密度）：`ListShell`/`DashboardShell`/`FormShell`/`DocumentShell`/`PortalShell`，差异来自 `data-surface` 密度变量。
- `components/modules/`（允许业务语义）：`rent/TenantFormDialog`、`rent/BillLifecycle`、`finance/VoucherAutoGenerate`、`finance/VoucherEntryRows`、`contract/ClausePreview`。
- `components/common/`：`EmptyState` / `TableSkeleton`（全局自动注册，**不要重写**）。
- 依赖方向硬约束：`modules/` → `base/`/`surfaces/` 单向；反向禁止。复用件：`composables/useBatchDelete`、`composables/useDensity`、`utils/bill-print`。

**7. 无障碍（WCAG 2.1 AA）**：v2 的 **600 档即文字安全档**（`$brand-600` 白字 7.22:1、`$n-600` 次要文字 5.23:1、语义 600 档 5.94–7.37:1），v1 的独立 `-text` 变体体系已被吸收，不再单列。控件边界用 `$n-400`（3.21:1，满足 SC 1.4.11）；`$n-200` 仅作分割线（装饰性豁免）。

自检门禁：`node scripts/check-contrast.cjs`（62 条清单，62/62 + 3 条装饰性豁免，脚本直接解析 variables.scss 的 oklch，与令牌自动同步；含 `$st-*` 房态四档、5 条 chip 例外配对，以及玻璃浮层「页面底→遮罩→玻璃」三层合成）；三档密度验收 `node scripts/verify-table-density.cjs`（14 用例）。存量色值迁移用 `node scripts/theme-migrate-v2.cjs --dry` 预演。**内联表格已 100% 迁移到 `DataTable`**（87 视图 / 95 张表；门禁 P5 基线 = 0 且统计 `frontend/src` 全量，新增页面/组件不得再写 `<el-table>`，豁免仅 `base/DataTable.vue` 与 `modules/finance/VoucherEntryRows.vue`），迁移工具 `node scripts/migrate-tables-to-datatable.cjs`（`--dry` 预演，扫描范围仅 `views/`）。

### 依赖漏洞治理（当前状态与决策）

生产依赖漏洞（`npm audit --omit=dev`）**23 → 0**（前后端均为 0）。处置分三类：

1. **无痛升级**：`npm audit fix` 修掉 15 个（含唯一 critical `tar` 与多个 high），只动 lockfile。
2. **根因替代升级**：
   - `uuid<11.1.1` 一条告警把 `node-cron`/`sequelize`/`exceljs` 三个库一起标红。后端 `uuid` 是**未被引用的直接依赖**，已删除；再用 `overrides: { "uuid": "^11.1.1" }` 抬高传递依赖版本，三个库**无需大版本升级**即消除告警。
   - `echarts` XSS（<6.1.0）：升级到 `echarts@6` + `vue-echarts@8`。5 个图表页用模块化 `use([...])` API，无需改代码。
   - **禁止 `npm audit fix --force`**：npm 给 `sequelize` 的"修复"是 3.30.0、`exceljs` 是 3.4.0——**都是降级**，执行会把项目打回上古版本。
3. **上游无补丁 → 换库（xlsx 已彻底移除）**：SheetJS 的 npm 包停更在 0.18.5，两条 high 在 npm 渠道永远修不掉。已全量迁到 `exceljs`：后端 `utils/excel.ts`、前端 `utils/excel.ts` 提供同语义的 `readSheetAsObjects` / `buildWorkbook*`，8 处调用点改写完毕，前后端 `xlsx` 依赖均已卸载。
   **代价（必须知道）**：exceljs **不支持旧版 .xls（BIFF 二进制）**，所有上传入口已收紧为 `.xlsx`，并给出「请另存为 .xlsx」提示（房源导入 / 条款导入 / 银行对账）。回归脚本 `verify-excel-import.js` 覆盖导入解析、.xls 拒绝、多表导出。

### 全链路回归（发版前必跑）

**一条命令**：`npm run test:regression`（先启动 `npm run dev`）。串联 **25 项**、分三段执行，全通过退出码 0：

- **A 段 静态门禁**（无需服务）：`check-static-rules` → `check-contrast` → `check-deps-audit`（生产依赖漏洞，需 registry，离线自动跳过；上游无补丁项走 ALLOWLIST 豁免且有复审期限）
- **B 段 类型/单测/构建门禁**（无需服务）：`vue-tsc` → `tsc` → **backend vitest（12 用例）** → **frontend vitest（11 用例）** → `verify-esm-build`（仅当 `backend/dist` 存在，否则显式跳过、不计失败）
- **C 段 运行时回归**（需 dev）：见下方顺序

`npm run test:static` 只跑 A+B 段——**这是唯一能在纯 CI 环境（checkout + install）跑通的部分**，C 段依赖本地 dev 服务。

**GitHub Actions**：`.github/workflows/ci.yml` 在 push / PR 时跑 `npm run test:static`。两个必须记住的环境约束（都是踩出来的）：
- **Node 22**（不能用 20）：Node 20 上 jsdom 报 `webidl.util.markAsUncloneable is not a function`，frontend vitest 起不了 worker。
- **用 `npm install` 而非 `npm ci`，且前后端不加 `--ignore-scripts`**：npm 12 的 lockfile 只记录当前平台的 esbuild 等可选原生包，Linux runner 上 `npm ci` 报 "Missing @esbuild/... from lock file"；跳过脚本则 better-sqlite3 拿不到原生绑定。根依赖仍带 `--ignore-scripts`（Electron/Playwright 二进制走环境变量跳过）。

C 段运行时回归不在流水线内，发版前须本地跑 `npm run test:regression`。

**本地钩子**：`.githooks/`（`npm run hooks:install` 设 `core.hooksPath`，postinstall 自动执行）。pre-commit 跑秒级静态铁律+对比度，pre-push 跑 `npm run test:static`。钩子扫的是**工作区**而非暂存区，紧急用 `--no-verify` 绕过，但 CI 仍会拦。`.gitattributes` 强制 `.githooks/**` 用 LF——CRLF 会让 Git Bash 报 bad interpreter 导致钩子静默失效。

**注意**：CI 与钩子都只是**检查**，真正的"不通过就合不进去"要靠仓库 ruleset 的 required status checks（见 `protect-main`）。

C 段顺序：`full-e2e-test` → `e2e-newmodules-regression` → `e2e-new-modules` → `e2e-uncovered-pages` → `verify-excel-import` → `verify-websocket` → `verify-dashboard` → `verify-system-settings` → `verify-uncovered-api` → `verify-ux-states` → `permission-regression` → `e2e-permission-matrix` → `e2e-confirm-password` → `verify-external-providers`（tsx 运行） → `test-api.sh`（自动探测 Git Bash，找不到则显式跳过、不计失败）。

**顺序约束**：`permission-regression` 必须在 `e2e-permission-matrix` 之前——后者会写入角色权限定制（结束时通过 `/api/permissions/reset` 还原），顺序颠倒会污染前者的基线断言。

**测试数据卫生（踩过的坑，务必遵守）**：
1. **唯一化**：租客 `idNumber` 有唯一校验（重复返回 409），房源/合同编号也应带时间戳，否则脚本**第二次运行必挂**。
2. **清理顺序**：先删合同 → 再删租客/房源。租客存在关联合同时后端拒绝删除，残留租客会让下次运行的整条合同链路失败。
3. **中文编码**：Windows bash 下 `curl -d` 直传中文会编码损坏并写入脏数据（曾导致页面乱码检测失败），中文 body 一律用 `--data-binary "@临时文件"`。
4. **清理脏数据时禁止用宽泛通配**：`contractNo like 'CT-%'` 会连同种子合同一起删掉。注意演示数据现为**一次性初始化**（见上文 demo_seeded），删除后不再自动重建

**系统触发场景的外键约束（重要）**：支付回调、定时任务等没有登录用户，写库时**不能用 `userId = 0`**——`users` 表外键会拒绝，导致整个请求 500。`voucher-generator.ts` 的 `normalizeOperator()` 统一把 0/空转为 `null`（`Voucher.createdBy` 允许为空）。

**后置副作用必须隔离**：`payment-reconciler.ts` 中凭证生成与信用评分都包在 try/catch 里仅告警——收款记录已落库时若让副作用抛错，支付平台收到 5xx 会**重复回调造成重复收款**。同类原则适用于所有通知/回调路径。

### scripts 脚本目录

| 脚本 | 用途 |
|------|------|
| `fix-esm-imports.js` | 修复 ESM 编译产物的 `.js` 后缀缺失 |
| `verify-esm-build.js` | 验证后端编译产物中所有 ESM import 路径有效 |
| `full-e2e-test.js` | 全量 E2E 测试（37 项 + 250+ 断言 + 全局乱码检查） |
| `generate-icon.js` | 从 build/icon.png 生成各尺寸图标 |
| `capture-manual-screenshots.js` | 说明书截图采集（登录后批量拍 44 张写入 `docs/screenshots/`，可传 key 补拍）；需 dev |
| `generate-manual-pdf.js` | 从 `docs/使用说明书.md` 生成说明书 PDF（版本取根 package.json，截图 base64 内嵌，`--html` 排查） |
| `generate-proposal-pdf.js` | 从 Markdown 生成产品方案 PDF |
| `kill-dev.ps1` | 清理占用开发端口的残留进程（`dev:clean` 调用） |
| `installer.nsi` | NSIS 安装包脚本 |
| `7za-wrapper.bat` | 7-Zip 便携版压缩包装器 |
| `permission-regression.js` | 权限回归（12 角色 × 端点断言，33 用例）；需先启动 dev 后端 |
| `e2e-permission-matrix.js` | 权限矩阵页面 E2E（角色选择/搜索/批量/二次确认弹窗，8 用例） |
| `e2e-confirm-password.js` | 不可逆操作二次确认 E2E（发票作废：弹窗/密码/取消/成功，5 用例） |
| `verify-system-settings.js` | 系统设置运行时回归（登录/配置只读/二次确认/非管理员/审计/字典/运维，9 用例）；需 dev |
| `e2e-newmodules-regression.js` | 新增模块回归（34 页面渲染） |
| `e2e-new-modules.js` | 新增模块 E2E |
| `run-all-regression.js` | **全链路回归入口**：串联 25 项，分 A 静态 / B 类型+单测+构建 / C 运行时 三段；`--static` 只跑 A+B |
| `verify-uncovered-api.js` | 零覆盖模块 API 回归（door-locks + 读卡器/通知/审批/简报/导出/租户登录/OCR/智能问数/物业自动化，50 用例）；对种子门锁净零操作 |
| `e2e-uncovered-pages.js` | 零覆盖页面渲染回归（消防 5 + 房态看板 3 + 门锁/起草/条款导入/打印设置/读卡器/参数/运维/门户，18 页 80 用例） |
| `verify-excel-import.js` | Excel 链路回归（房源/条款导入解析、.xls 拒绝、服务端多表导出，12 用例）；迁 exceljs 后的守护 |
| `verify-websocket.js` | WebSocket 广播回归（房态变更/批量变更事件、载荷结构、断开后服务健康，11 用例）；对种子房源做净零流转 |
| `check-deps-audit.cjs` | **依赖漏洞门禁**（`npm audit --omit=dev`，high/critical 阻断；xlsx 等上游无补丁项在 ALLOWLIST 豁免并带复审期限） |
| `check-static-rules.cjs` | **静态铁律门禁**（6 条：ANTI-EMOJI / 颜色字面量 / 版本号硬编码 / 生产 URL 硬编码 / multer fileFilter / 财务写端点中间件），无需服务，行尾 `ci-allow:<规则号>` 可豁免 |
| `verify-external-providers.ts` | 短信/电子签算法自检（编码规则/签名确定性/TC3 派生链/未配置降级，21 用例）；用 `cd backend && npx tsx ../scripts/xxx` 运行 |
| `theme-migrate-v2.cjs` | 令牌 v2 存量色值迁移（`--dry` 预演；按上下文产出 $令牌 / var() / tokens.x） |
| `apply-loading-states.cjs` | 批量为列表页注入骨架屏 + 统一空态（`--dry` 预演） |
| `verify-table-density.cjs` | 第 5 周门槛：三档密度布局验收（14 用例） |
| `verify-page-conventions.cjs` | 页面约定门禁（组件采用率 + 禁止复制玻璃/工具栏样式）；棘轮统计 **`frontend/src` 全量**（不只 views/，防止挪进 components/ 重生），基线 toolbarViews=0、**inlineTableView=0**；豁免仅 `base/DataTable.vue`（封装层自身）与 `modules/finance/VoucherEntryRows.vue`（可编辑录入网格） |
| `migrate-toolbar-to-filterbar.cjs` | 页面级工具栏 → `FilterBar`（筛选+操作）或 `PageHeader` 批量迁移（`--dry` 预演 / `--only=X` 单页；按行缩进匹配标签，避开 CRLF 模板嵌套陷阱） |
| `migrate-tables-to-datatable.cjs` | 内联 `<el-table>` → `DataTable` 批量迁移（`--dry` 预演 / `--only=X` 单页；一页多表多轮处理；动态列 `v-for`/`:label`/`:prop` 自动跳过需手工迁移） |
| `gen-tokens-ts.cjs` | 从 variables.scss 生成 JS 令牌镜像（oklch→sRGB） |
| `check-contrast.cjs` | WCAG 2.1 AA 对比度自检（62 条清单 + 3 装饰性豁免，可作 CI 门禁）；`--md` 重新生成 `docs/对比度检查报告.md`（自动生成，勿手改） |
| `verify-ux-states.cjs` | 交互态验收（骨架/空态/头像图标化，10 用例）；需先启动 dev |