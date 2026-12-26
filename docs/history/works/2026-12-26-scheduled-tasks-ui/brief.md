---
layer: history
module: global
status: frozen
updated: 2026-12-26
procedure: 2026-12-26-scheduled-tasks-ui
level: P1
---

# 工序：计划任务与定时触发器 UI

## 需求

- [`REQ-0047`](../../../requirements/REQ-0047-scheduled-tasks.md)：为后端已交付的定时触发能力补 UI —— 两个一级入口管理触发器与计划任务，计划任务详情看执行记录，并能立即执行。
- 场景：[`SCN-0032`](../../../design/scenarios/operations/scheduled-tasks/manage-triggers/scenario.md)（触发器）、[`SCN-0033`](../../../design/scenarios/operations/scheduled-tasks/manage-scheduled-tasks/scenario.md)（计划任务）、[`SCN-0034`](../../../design/scenarios/operations/scheduled-tasks/run-scheduled-task/scenario.md)（执行与记录）。
- 后端已交付：`agent-flow-orchaster` 的 `REQ-0013` / `20a36b4`，API-71–API-84；UI 交接见 [`ui-handoff.md`](../../../../../agent-flow-orchaster/docs/works/2026-12-23-scheduled-tasks/ui-handoff.md)。

## 背景

后端已有定时触发器与计划任务、自动执行记录和手动执行；UI 没有入口。需要按交接补两个管理面（触发器 = 何时，计划任务 = 做什么），不合并成混合表单，不复制运行状态与结果，不做自动确认或补跑。

## 确认记录

2026-12-26 与用户完成一轮界面讨论，用户选择：

1. 「计划任务」与「触发器」各自一个一级导航入口（运行与运营下），计划任务详情仍为独立页。
2. 两个列表均用两行条目（与运行列表一致）。
3. 「立即执行」确认框带可选的「指定宏时间」（只影响日期时间宏，不延迟启动）。

讨论稿的其余默认项未提异议并按此实现：时间按触发器时区显示、不在前端推算 `nextFireAt`、不展示绑定任务数、触发器不设详情页、不出现 autoConfirm、工作区复用发起运行选择器、引用冲突新增 `scheduled_task` 展示。方案取舍与组件切分见 [`design.md`](design.md)。

## 验收标准

1. `triggers.html` 可新建五种周期的触发器、编辑/启停/删除；时区、星期编号、起始周锚点、月末缺日语义正确；保存后显示服务端 `nextFireAt`；一次性到期自动停用与过期启用 409 有可理解反馈。
2. `scheduled-tasks.html` 可按触发器/工作流/启停筛选并分页；列表联查名称，缺失显示 ID；下一次自动触发只在任务与触发器都启用时显示时间，否则显示原因；可创建/编辑/启停/删除任务，编辑从详情回填 intent；没有搜索框。
3. 计划任务详情显示完整 intent 模板（原始宏）与宏说明，自动执行记录展示 `pending/starting/started/failed`、`attempts`、`runId`、`error`，`started` 不等于完成；有 pending/starting 时轮询并停止；`start_unknown` 有不确定提示。
4. 「立即执行」确认框写清不写执行记录；可选宏时间；任务/触发器停用也可执行；成功后给「打开运行」入口且不写执行记录；失败展示 `run.start` 错误、不造记录。
5. 删除任务不取消已有运行；删除被计划任务引用的触发器、工作流、Harness 时展示 `scheduled_task` 引用并可跳转计划任务详情；停用任务仍算引用。
6. 写操作带 `If-Match`（除创建与 execute）、写后重新 GET；400/404/409/428 按契约处理；409 revision_conflict 不静默覆盖、保留输入。
7. 新增 `CMP-schedules` 与 `CMP-schedule-data` 组件卡/场景/架构/README 同步；`node tools/verify-scheduled-tasks.js` 覆盖 SCN-0032–0034 的 3 正 1 反；`npm run test:gate` 与相关 Playwright 回归通过。
8. 不引入运行时依赖、不回落 MOCK、不修改 `run.start`/运行队列/人工等待语义。

## 任务表

| ID | 类型 | 组件 | 状态 | 装载清单 |
|---|---|---|---|---|
| T-0047-01 | design | 无（需求/场景/组件规格/方案） | 已完成 | `REQ-0047`、`SCN-0032..0034`、`design.md`、交接文档、`architecture.md` |
| T-0047-02 | change | `CMP-schedule-data` | 已完成（2026-12-26） | `docs/design/components/schedule-data/spec.md`、`shared/http.js`、`run/data.js`、`workflow/data.js`、`tests/shared/run-data.test.js` |
| T-0047-03 | change | 共享：工作区选择器 | 已完成（2026-12-26） | `assets/js/pages/instances.js` 的 picker、`run/launch-prefs.js`、`client-workspaces/data.js`、`verify-client-workspaces.js`、`verify-m1-scenarios.js` |
| T-0047-04 | change | `CMP-schedules`（触发器页） | 已完成（2026-12-26） | `triggers` 场景、触发器表单与列表、`DF.field/modal` 用法、`ui-shell` 规格 |
| T-0047-05 | change | `CMP-schedules`（计划任务列表/详情/表单） | 已完成（2026-12-26） | `scheduled-tasks` / `run-scheduled-task` 场景、`instances` 两行条目、`workspace-picker` 契约 |
| T-0047-06 | change | 导航/引用冲突跨页 | 已完成（2026-12-26） | `ui.js` NAV、`api.js`、`workflow/data.js`、`workflow-list.js`、`harnesses.js` |
| T-0047-07 | verify | `CMP-schedules` + 回归 | 已完成（2026-12-26） | `tools/verify-scheduled-tasks.js`、`tools/fake-b1.js`、`package.json`、`smoke-test.js`、`verify-mock-pages.js` |
| T-0047-08 | docs | 文档同步/收口 | 已完成（2026-12-26） | `architecture.md`、`product.md`、`ui-shell/spec.md`、`roadmap.md`、README、`_index.md`、`result.md` |

## 装载清单（必读）

- 交接文档 `agent-flow-orchaster/docs/works/2026-12-23-scheduled-tasks/ui-handoff.md`、`design.md`、`REQ-0047`、`SCN-0032`–`SCN-0034`。
- `docs/design/components/{schedules,schedule-data,ui-shell,instances}/spec.md`、`design/architecture.md`。
- `assets/js/ui.js`、`api.js`、`shared/http.js`、`workflow/data.js`、`run/data.js`、`run/launch-prefs.js`、`client-workspaces/data.js`。
- `assets/js/pages/instances.js`（发起运行 picker 与两行条目）、`instances.html`（行样式）、`workflow-list.js`（删除/条目）、`harnesses.js`（删除）。
- `tools/fake-b1.js`、`tools/test-harness.js`、`tools/verify-client-workspaces.js`、`tools/verify-m1-scenarios.js`、`tools/smoke-test.js`、`verify-mock-pages.js`、`package.json`。

## 待决与风险

- P1 结构确认已通过讨论完成；若实现中出现与讨论结论冲突的取舍，先停下更新方案再继续。
- 共享工作区选择器抽取会影响发起运行（`SCN-0004`/`SCN-0028`–`0031`）：必须保持原 DOM id 与行为，复用后跑回归。
- 时间按触发时区展示、不能用浏览器时区替代；`nextFireAt` 永远是服务端字段，不推算。
- 场景测试以真实 Playwright WebKit + fake B1/B3 执行；人工 Safari 走查未做不宣称浏览器兼容。
- 工作量主要在 3 个新页面、共享表单与 3 个场景的 Playwright 断言，避免碰其他页面的无关代码。

## 验证结果

- `node tools/verify-scheduled-tasks.js`：21 passed / 0 failed（SCN-0032 7、SCN-0033 8、SCN-0034 6）。
- `node --test tests/shared/schedule-*.test.js`：19/19；`npm test` 全量通过；`npm run test:smoke`：20/20。
- 详细对照见 [`result.md`](result.md)。
