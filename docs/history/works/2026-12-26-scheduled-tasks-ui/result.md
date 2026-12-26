---
layer: history
module: schedules
status: frozen
updated: 2026-12-26
procedure: 2026-12-26-scheduled-tasks-ui
---

# 工序结果：计划任务与定时触发器 UI

## 1 结论

`REQ-0047` 已交付：新增「触发器」「计划任务」两个独立一级入口与计划任务独立详情页；完成五种周期触发器表单、计划任务绑定表单与工作区选择器、intent 原文模板与宏说明、自动执行记录四态与轮询、立即执行（可选 macroTime）以及 `scheduled_task` 引用冲突展示。`SCN-0032` 7/7、`SCN-0033` 8/8、`SCN-0034` 6/6 通过；`npm test` 全量通过。

## 2 实现与文件

- 新页面：`pages/triggers.html`、`pages/scheduled-tasks.html`、`pages/scheduled-task-detail.html`；页面脚本 `assets/js/pages/{triggers,scheduled-tasks,scheduled-task-detail}.js`。
- 新组件 `CMP-schedules`：`assets/js/schedule/model.js`（五周期摘要、时区格式化、`taskNextFireText`、路径/字节/宏时间校验、intent 预览）、`schedule/task-form.js`（列表与详情共用计划任务表单）、`schedule/execute.js`（立即执行确认与「打开运行」提示）。
- 新数据服务 `CMP-schedule-data`：`assets/js/schedule/data.js` 封装 API-71–API-84，补 `If-Match`、查询编码、`fieldError` 与错误文案。
- 共享抽取：`assets/js/shared/workspace-picker.js`（发起运行与计划任务表单共用，DOM id 与发起运行行为不变）；`assets/js/shared/reference-text.js` / `reference-dialog.js`（409 referenced 的 `scheduled_task` 文案与可跳转引用弹层）。
- 导航：`assets/js/ui.js` 的 NAV 在「运行与运营」下新增「计划任务」「触发器」，并加两个图标。
- 跨页改动：`assets/js/api.js`、`workflow/data.js` 的 409 文案识别 `scheduled_task`；`workflow-list.js`、`harnesses.js` 在删除冲突时打开引用弹层并更新确认文案。
- 测试：`tools/fake-schedule.js`（API-71–84 内存夹具、请求日志、失败注入）；`tools/verify-scheduled-tasks.js`（SCN-0032–0034 共 21 条，Playwright WebKit）；`tests/shared/schedule-{data,model}.test.js`（18 条纯逻辑）；`package.json` 增补 `test:scheduled-tasks` 与 check:syntax glob；`tools/verify-mock-pages.js` 的导航断言改为 9/11 项。
- 文档：`REQ-0047`、`SCN-0032`–`SCN-0034`、`CMP-schedules` / `CMP-schedule-data` 规格、`architecture.md`、`ui-shell/spec.md`、`product.md`、README、`docs/README.md`、`dev-environment.md`、`roadmap.md` 与场景索引同步。

- 后续修正（2026-12-26）：`agent-flow-ui` 的 BFF 默认 `API_BASE` 与相关文档/helper 默认端口由 3100 改为 3101（统一 dev 环境 orchaster 端口）；`tests/bff/bff.test.js` 增默认值断言，BFF 20/20。

## 3 验收对照

| 验收 | 结果 |
|---|---|
| 触发器列表与五种周期表单；时区/星期/锚点/月末语义正确；保存后显示服务端 nextFireAt | SCN-0032 T1–T4 通过 |
| 触发器编辑只传变化字段并带 If-Match；启停独立端点；过期 once 与一次性状态有反馈 | SCN-0032 T4/T5 通过 |
| 计划任务列表联查名称、缺失显示 ID；下次自动触发只在双方启用时显示时间；筛选分页无搜索框 | SCN-0033 T1–T3 通过 |
| 计划任务创建/编辑/启停/删除；编辑先 GET 详情回填模板；PATCH 不带 enabled；工作区选择器复用 | SCN-0033 T4–T6 通过 |
| 计划任务详情显示原文模板与宏说明；执行记录四态、attempts、error、start_unknown、运行链接 | SCN-0034 T1/T2 通过 |
| pending/starting 每 3 秒轮询，状态推进后停止 | SCN-0034 T3 通过 |
| 立即执行确认可选宏时间、不延迟、不写入记录；停用任务仍可执行；失败不造记录 | SCN-0034 T4/T5 通过 |
| 删除保护与 `scheduled_task` 引用展示可跳转（触发器、工作流、Harness）；任务删除不取消已有运行 | SCN-0032 T7、SCN-0033 T6/T8 通过 |
| 错误处理：400 字段、409 name_conflict/revision_conflict/invalid_state/referenced 保留输入不覆盖 | SCN-0032 T5/T6、SCN-0033 T7、SCN-0034 T5/T6 通过 |
| 不引入运行时依赖、不回落 MOCK、不改 `run.start`/运行队列语义 | `npm test` 全量通过（含 118 场景、66 shared、BFF 20/20） |

## 4 验证记录

| 项 | 结果 |
|---|---|
| `node tools/verify-scheduled-tasks.js` | 21 passed / 0 failed（SCN-0032 7、SCN-0033 8、SCN-0034 6，2026-12-26） |
| `node --test tests/shared/schedule-data.test.js` | 9/9 |
| `node --test tests/shared/schedule-model.test.js` | 10/10 |
| `npm run test:smoke` | 20/20 页面 |
| `npm run test:mock-pages` | 22 通过 / 0 失败 |
| `npm run test:client-workspaces` | 20/20 |
| `npm run test:scenarios` | 118 passed / 0 failed |
| `npm run test:workflow` | 通过（SCN-0018 15/15、SCN-0019 28/28 等） |
| `npm test` | 全量通过（test:shared 66/66、contract 8/8、BFF 20/20，含新增 21 条） |
| 真实后端 | 2026-12-26 复核：统一 dev 环境 orchaster 3101 / UI 3001 在运行；经 3001 BFF 只读请求 `/api/v1/triggers`、`/api/v1/scheduled-tasks` 为 200（空列表）；把默认 API_BASE 改为 3101 后经本地临时服务器 `/healthz` 与这两个列表均 200。完整读写走查未做，人工 Safari 未做 |

## 5 边界与残留

- 没有真实 dev 环境的后端读写走查；`api-handoff` 语义由 fake B1 与单测覆盖，不宣称人工 Safari 验收。2026-12-26 复核发现此前“3100 未启动即无 dev 环境”的判断不成立：统一 dev 环境 orchaster 在 3101、UI 在 3001；本轮只做了只读探测，已把默认 API_BASE 修正为 3101，写走查需另行确认后补做。
- 列表只使用后端支持的过滤（`enabled` / `triggerId` / `workflowId`）；无搜索 `q`、无排序参数，关联列表最多取 200，查不到名称显示原始 ID。
- 触发器的绑定任务数不展示；执行记录不能按状态筛选（无后端参数）、不能重试/取消记录；`started` 只表示运行已创建。
- 一次性触发自动停用只显示「已停用 · 无下一次触发」，不新增「已完成」派生状态。
- `macroTime` 输入用 RFC 3339 文本（带 Z 或偏移），不延迟启动；本地 intent 预览只是文字预览，最终以后端渲染为准。
- 共享工作区选择器抽取后，`SCN-0004`/`SCN-0028`–`SCN-0031` 与 client-workspaces 回归通过；未改发起运行默认值行为。
