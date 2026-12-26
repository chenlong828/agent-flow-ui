---
layer: history
module: schedules
status: frozen
updated: 2026-12-26
procedure: 2026-12-26-predefined-task-binding-ui
---

# 工序结果：预定义任务与触发器任务绑定 UI 重做

## 1 结论

`REQ-0047` 已按 2026-12-26 新版交接完成重做：**预定义任务**（可复用定义，无 triggerId/enabled）、**触发器**（周期/时区/nextFireAt）、**触发器任务绑定**（只引用与启停）三层模型落地；触发器详情有「已绑定任务」绑定区，独立绑定详情页承载执行记录与立即执行，独立预定义任务详情页承载 intent 原文。旧 `/scheduled-tasks` 页面/数据层/引用类型全部移除。

`SCN-0032` 7/7、`SCN-0033` 9/9、`SCN-0034` 9/9（共 25/25）；`schedule-data` 11/11、`schedule-model` 10/10；`npm test` 全量通过（smoke 22/22）。

## 2 实现与文件

- 新页面：`pages/predefined-tasks.html`、`pages/predefined-task-detail.html`、`pages/trigger-detail.html`、`pages/trigger-task-detail.html`；保留并更新 `pages/triggers.html`；同目录的 `predefined-tasks.js`、`predefined-task-detail.js`、`trigger-detail.js`、`trigger-task-detail.js`、`triggers.js`。
- 新数据层：`assets/js/schedule/data.js` 改为 API-71–87 17 个操作 + `listAllPredefinedTasks` / `listAllTriggerTasks` 分页 helper；`schedule/model.js` 用 `bindingNextFireText` 取代旧 `taskNextFireText`；新增 `timezones.js`。
- 表单/弹窗：`predefined-task-form.js`（无 trigger/enabled，含修改影响提示）、`trigger-form.js`（从触发器页抽出供列表/详情共用）、`trigger-actions.js`、`trigger-bind-modal.js`（多选绑定）、`execute.js`（绑定立即执行）。
- 引用：`shared/reference-text.js` / `reference-dialog.js` 改为 `predefined_task` / `trigger` 标签与详情链接；`api.js`、`workflow/data.js` 的 409 文案同步；`workflow-list.js`、`harnesses.js` 的删除确认/冲突弹层同步。
- 删除旧模型文件：`pages/scheduled-tasks.html`、`pages/scheduled-task-detail.html`、`assets/js/pages/scheduled-{tasks,task-detail}.js`、`assets/js/schedule/task-form.js`。
- 测试：`tools/fake-schedule.js` 重写为 API-71–87；`tools/verify-scheduled-tasks.js` 25 条；`tests/shared/schedule-{data,model}.test.js` 21 条；`verify-m1-scenarios.js` / `verify-mock-pages.js` 更新导航与标签断言。
- 文档：`REQ-0047`、`SCN-0032`–`SCN-0034`、`CMP-schedules` / `CMP-schedule-data`、`architecture.md`、`product.md`、`ui-shell/spec.md`、README、`docs/README.md`、`dev-environment.md`、`roadmap.md`、场景索引同步。

## 3 验收对照

| 验收 | 结果 |
|---|---|
| 预定义任务独立 CRUD；无 triggerId/enabled/执行记录；列表按工作流/Harness 筛选与分页 | SCN-0033 T1–T6 通过 |
| 预定义任务详情原文模板、宏说明、修改影响提示；编辑先 GET 详情、PATCH 变化字段并带 If-Match | SCN-0033 T4/T5 通过 |
| 触发器详情绑定列表、从 API-78 多选未绑定任务、POST 仅 `{predefinedTaskId}`、重复绑定 400 | SCN-0034 T1/T2 通过 |
| 绑定启停/解绑用绑定 revision、If-Match、级联删执行记录；同一预定义任务可绑定两个触发器 | SCN-0034 T3/T9 通过 |
| 绑定详情四态执行记录、attempts/error/run 链接、start_unknown、pending/starting 3 秒轮询 | SCN-0034 T4/T5 通过 |
| 从绑定立即执行，可选 macroTime、空 body、停用仍可执行、不写记录、失败不造记录 | SCN-0034 T6/T7 通过 |
| 删除保护：触发器被绑定引用 `predefined_task`、预定义任务被引用 `trigger`、工作流/Harness 被预定义任务引用 `predefined_task` | SCN-0032 T7、SCN-0033 T8/T9 通过 |
| 触发器五种周期/时区/nextFire/If-Match/过期一次性/字段校验不变 | SCN-0032 T1–T6 通过 |
| 不调用旧 `/scheduled-tasks`，不新增依赖/不回落 MOCK | `verify-scheduled-tasks.js` 与全量 `npm test` 通过 |

## 4 验证记录

| 项 | 结果 |
|---|---|
| `node tools/verify-scheduled-tasks.js` | 25 passed / 0 failed（SCN-0032 7、SCN-0033 9、SCN-0034 9，2026-12-26） |
| `node --test tests/shared/schedule-data.test.js` | 11/11 |
| `node --test tests/shared/schedule-model.test.js` | 10/10 |
| `npm run test:smoke` | 22/22 页面 |
| `npm run test:mock-pages` | 22 通过 / 0 失败 |
| `npm run test:client-workspaces` | 20 通过 / 0 失败 |
| `npm run test:scenarios` | 123 passed / 0 failed |
| `npm run test:workflow` | 通过（SCN-0018 15/15、SCN-0019 28/28 等） |
| `npm test` | 退出 0，全绿；`test:shared` 70/70、BFF 20/20 |
| 真实 dev 环境 | 本轮未做真实 dev 环境读写走查；以 fake B1/B3 场景与全量门禁为准，人工 Safari 未做 |

## 5 边界与残留

- 没有真实 dev 环境读写走查；当前统一 dev 环境 orchaster 3101、UI 3001 可用，但本轮按新模型只跑了 fake 场景。后续可按约定补真实读写走查。
- 没有单条绑定 GET 端点，绑定详情从 `GET /triggers/{triggerId}/tasks` 按 ID 查找；预定义任务名称通过 `GET /predefined-tasks` 分页全量联查；缺失显示 ID。
- 绑定列表无按名称筛选/搜索；预定义任务列表只按 workflowId/harnessId 过滤；不显示绑定数（无可靠字段）。
- 预定义任务详情的时间戳按 ISO UTC 前 16 字符显示，不规定时区；intent 预览用独立预览时区示意，最终以后端渲染为准；宏只识别四个。
- 绑定没有通用 PATCH、没有字段覆盖；没有执行记录按状态筛选、重试/取消按钮；`started` 只表示运行已创建。
- 旧模型历史件保留在 `history/works/2026-12-26-scheduled-tasks-ui/`（已被本工序取代）。
