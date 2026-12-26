---
layer: history
module: global
status: frozen
updated: 2026-12-26
procedure: 2026-12-26-predefined-task-binding-ui
level: P1
---

# 工序：预定义任务与触发器任务绑定 UI 重做

## 需求

- [`REQ-0047`](../../../requirements/REQ-0047-scheduled-tasks.md)（按 2026-12-26 新版交接重写）：后端把「计划任务」拆成**预定义任务**与**触发器任务绑定**，UI 由旧模型重做为预定义任务 + 触发器 + 绑定三层入口。
- 场景：[`SCN-0032`](../../../design/scenarios/operations/scheduled-tasks/manage-triggers/scenario.md)、[`SCN-0033`](../../../design/scenarios/operations/scheduled-tasks/manage-scheduled-tasks/scenario.md)、[`SCN-0034`](../../../design/scenarios/operations/scheduled-tasks/run-scheduled-task/scenario.md)。
- 新版交接：[`ui-handoff.md`](../../../../../agent-flow-orchaster/docs/works/2026-12-23-scheduled-tasks/ui-handoff.md)；后端修正提交：`agent-flow-orchaster` `9c9d630`（API-71–87，旧 `/scheduled-tasks` 移除）。

## 背景

2026-12-26 后端按用户纠正把模型改为：预定义任务只保存 name/workflowId/harnessId/workspacePath/intentTemplate（无 `triggerId` / `enabled`）；一个触发器可绑定多个预定义任务，一个预定义任务也可被多个触发器绑定，绑定只保存引用与启停；立即执行与自动执行记录都从绑定发起。旧 `scheduled-tasks` 接口整体移除，旧 UI 的页面、表单、执行记录和 `scheduled_task` 引用全部失效。

## 确认记录

2026-12-26 用户确认：绑定执行记录放**独立绑定详情页**；预定义任务用**独立详情页**。沿用第一轮确认：预定义任务与触发器是两个独立一级入口、两行条目、立即执行确认框带可选宏时间。

## 验收标准

1. 预定义任务可独立创建/查询/更新/删除；无触发器选择、无启停/`enabled`、无执行记录；列表只按工作流/Harness 筛选与分页；详情显示完整 intent 原文与宏说明；编辑先 GET 详情并提示影响所有仍绑定它的触发器；同一任务可绑定两个不同触发器。
2. 触发器列表/表单保持五种周期、时区与下次触发；触发器详情显示已绑定任务，可从 API-78 列表多选未绑定任务逐个建绑定（请求只带 `predefinedTaskId`），已绑定禁用；重复绑定 400 展示。
3. 绑定独立启停/解绑用绑定 revision 和 If-Match；停用不影响其他绑定、不取消已有运行；解绑确认会删除该绑定执行历史并级联删除记录；触发器与预定义任务被绑定时均不能删除。
4. 独立绑定详情页显示绑定信息、归属、下次触发与自动执行记录四态、attempts、error、run 链接；有 pending/starting 3 秒轮询并停止。
5. 立即执行从绑定发起，可选 macroTime（只影响宏、不延迟启动、不写执行记录）；绑定或触发器停用仍可执行；失败展示后端 message、不造记录。
6. 引用标签支持 `predefined_task` / `trigger` 并可跳转；工作流/Harness 删除保护含预定义任务引用；不再调用旧 `/scheduled-tasks`。
7. `node tools/verify-scheduled-tasks.js` 覆盖 25 条得到 25/25；单测、smoke 22/22、`npm test` 全绿；文档与架构同步。

## 任务表

| ID | 类型 | 组件 | 状态 | 装载清单 |
|---|---|---|---|---|
| T-0047-09 | design | 无（按新交接重做 REQ/SCN/组件规格） | 已完成 | `REQ-0047`、`SCN-0032`–`SCN-0034`、`design.md`、新版交接 |
| T-0047-10 | change | `CMP-schedule-data` | 已完成 | API-71–87 数据层、单测、错误映射 |
| T-0047-11 | change | `CMP-schedules`（预定义任务页/详情/表单） | 已完成 | `predefined-tasks` 两页、`predefined-task-form`、`timezones` |
| T-0047-12 | change | `CMP-schedules`（触发器列表/详情/绑定弹窗） | 已完成 | `triggers`、`trigger-detail`、`trigger-form`、`trigger-actions`、`trigger-bind-modal` |
| T-0047-13 | change | `CMP-schedules`（绑定详情/执行记录/立即执行） | 已完成 | `trigger-task-detail`、`execute`、`model` |
| T-0047-14 | change | 引用类型与跨页删除保护 | 已完成 | `reference-text`、`reference-dialog`、`api.js`、`workflow/data.js`、`workflow-list.js`、`harnesses.js` |
| T-0047-15 | verify | 场景/回归 | 已完成 | `tools/verify-scheduled-tasks.js`、`tools/fake-schedule.js`、`tests/shared/schedule-*.test.js`、`verify-m1-scenarios.js`、`verify-mock-pages.js` |
| T-0047-16 | docs | 架构/产品/README/索引收口 | 已完成 | `architecture.md`、`product.md`、`ui-shell/spec.md`、`README`、场景索引、`result.md` |

## 装载清单（必读）

- 新版 `ui-handoff.md`（2026-12-26）、`docs/works/2026-12-26-predefined-task-binding-ui/design.md`、`REQ-0047`、`SCN-0032`–`SCN-0034`。
- `docs/design/components/{schedules,schedule-data}/spec.md`、`architecture.md`。
- `assets/js/schedule/{data,model,execute,trigger-form,predefined-task-form,trigger-actions,trigger-bind-modal,timezones}.js`、`pages/{predefined-tasks,predefined-task-detail,triggers,trigger-detail,trigger-task-detail}.js`。
- `tools/fake-schedule.js`、`tools/verify-scheduled-tasks.js`、`tests/shared/schedule-*.test.js`。

## 验证记录

- `node tools/verify-scheduled-tasks.js`：25 passed / 0 failed（SCN-0032 7、SCN-0033 9、SCN-0034 9）。
- `node --test tests/shared/schedule-data.test.js`：11/11；`node --test tests/shared/schedule-model.test.js`：10/10。
- `npm run test:smoke`：22/22；`npm test`：全量通过。
