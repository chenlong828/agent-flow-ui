---
layer: history
module: experts
status: frozen
updated: 2026-12-08
---

# 工序结果：专家管理按工作流整体导入/导出

## 1 交付

- `CMP-experts`：页头新增「导入整体包」「导出整体包」。导出弹窗单工作流选择（已有唯一流程筛选时预选），走 `GET /workflows/{id}/bundle`，按 `Content-Disposition` 命名并下载 zip；导入隐藏文件选择，校验 `.zip` 与 ≤512 MiB，`FormData` 字段 `file`，成功弹结果（工作流名、新建专家/Skill 数、warnings、「打开工作流」），失败弹错误（`message` + `details.issues`）；成功与失败都刷新专家与流程列表。
- `CMP-workflow-data`：新增 `exportBundle(id)` / `importBundle(file)`；`shared/http` 新增 `requestBlob`（二进制 + 错误体归一）；`DF.download` 直接复用传入的 Blob，避免大 zip 二次复制。
- `CMP-bff`：仅 `POST /api/v1/workflows/import-bundle` 把请求体上限放宽到 513 MiB（512 MiB 文件 + multipart 余量），其他路径仍按 `BFF_MAX_BODY`。
- 测试：`tests/workflow/data.test.js` 新增 4 条（bundle blob/文件名/错误 issues/multipart 不手设 Content-Type）；`tests/bff/bff.test.js` 新增 1 条（单路径放宽、他路径仍 413）；`fake-b1` 新增 bundle 导出/导入夹具与失败/部分写入注入；`tools/verify-m1-scenarios.js` 新增 `SCN-0027` 5 条。
- 文档：`REQ-0033`、`SCN-0027`、`CMP-experts` / `CMP-workflow-data` / `CMP-bff` 规格、roadmap M25。

## 2 验证

| 项 | 结果 |
|---|---|
| `npm run test:gate` | 通过（语法/风格/文档/索引/依赖/架构/追溯 + shared 27 + contract 8 + bff 17） |
| `node --test tests/workflow/data.test.js` | 9/9（新增 4 条） |
| `node tools/verify-m1-scenarios.js SCN-0027` | 5/5 |
| `node tools/verify-m1-scenarios.js SCN-0026` | 5/5（筛选回归） |
| `node tools/verify-m1-scenarios.js` | 93/96；3 条失败均为 `SCN-0024`（T2/T5/T6），已在干净 HEAD worktree 复现，属本次改动前的基线问题（ENV-8 相关上传/跳转测试），非回归 |
| `npm run test:smoke` | 13/13 页面 |
| `npm run test:mock-pages` | 22/22 |
| `npm run test:observability` | 8/8 |
| `npm run test:workflow` | 纯逻辑 38/38 + SCN-0018 15/15 + SCN-0019 24/24 |
| 真实 B1 导出联调 | 2026-12-08：`PORT=3002 API_BASE=127.0.0.1:3101` 临时 BFF + 真实 WebKit，专家页导出「故障修复流程」→ 38,041 字节 zip，文件名 `workflow-fec3f253-bfd3-70ac-9e52-90be34798879.zip`，无页面错误，toast/关闭弹窗正常 |
| 视觉 | 1440×900 WebKit 截图：页头三按钮（导入/导出/新建）与导出弹窗布局正常，无溢出/遮挡 |

## 3 收口记录

- 全量 M1 场景 93/96：`SCN-0004` 16/16、`SCN-0022` 8/8、`SCN-0023` 4/4、`SCN-0005` 6/6、`SCN-0006` 5/5、`SCN-0025` 4/4、`SCN-0026` 5/5、`SCN-0027` 5/5、`SCN-0007` 4/4、`SCN-0008` 4/4、`SCN-0009` 4/4、`SCN-0010` 4/4、`SCN-0011` 4/4、`SCN-0014` 5/5、`SCN-0015` 4/4、`SCN-0016` 4/4、`SCN-0017` 4/4；`SCN-0024` 3/6。
- `SCN-0024` 的 3 条失败在 `git worktree` 的 HEAD 干净副本上同样失败（T2 等待跳转超时、T5/T6 等错误 toast 超时），判定为存量基线问题，本工序未改动该组件。
- 真实后端 3101 的 bundle 端点 200；常驻 3100 进程仍是旧路由（导出 404），需重启后端后 UI 才能对 3100 生效——属部署状态，不是前端缺陷。真实导入会写库，未执行（需用户确认）。

## 4 决策与偏差

- 导出一次一条工作流：后端一个工作流一个 zip；多工作流连续下载会被 Safari 拦截，且用户已确认单条。
- 导入成功留在专家管理页：用户已确认；工作流链接以「打开工作流」按钮提供，不自动跳转。
- 导入失败不回滚：按后端契约刷新专家与流程列表，并以错误弹窗说明可能已有资产落库。
- BFF 上限按「文件 512 MiB + multipart 余量」设为 513 MiB；文件本身的 512 MiB 仍由后端判定。
- Playwright WebKit 的 route 拦截会剥掉 multipart 文件字节（见 `history/pitfalls.md` ENV-8），`fake-b1` 只校验 `file` 字段存在；传输字节与 Content-Type 由 `tests/workflow/data.test.js` 锁。
- 导出响应仍由 BFF 完整缓冲（与页面 `response.blob()` 同口径），未做流式；大包内存压力由后端限额兜底。

## 5 结论落点

- 组件：`CMP-experts` `active`（新增 `#export-bundle` / `#import-bundle`）；`CMP-workflow-data` `active`（新增两个 bundle 操作）；`CMP-bff` `active`（单路径请求体上限）。
- 场景：`SCN-0027` `verified`；需求：`REQ-0033` `delivered`。
- 代码：`assets/js/pages/experts.js`、`assets/js/workflow/data.js`、`assets/js/shared/http.js`、`assets/js/ui.js`、`bff/index.js`、`tools/fake-b1.js`、`tools/verify-m1-scenarios.js`、`tests/workflow/data.test.js`、`tests/bff/bff.test.js`。
- 待办（未做）：大包流式上传/进度条；多工作流批量导出；真实导入联调（写库，需用户确认后执行）；常驻 3100 后端需重启以加载 `API-59/60`。
