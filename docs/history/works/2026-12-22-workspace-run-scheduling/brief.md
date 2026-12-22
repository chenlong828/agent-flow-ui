---
layer: history
module: instances
status: frozen
updated: 2026-12-22
procedure: 2026-12-22-workspace-run-scheduling
level: P2
---

# 工序：同工作区多运行排队与人工等待调度（UI）

## 需求

- `REQ-0042`：UI 接入 `RunState.queued`——列表与详情显示「排队中」并纳入活动态，详情显示排队横幅并继续轮询；确认/续跑响应 `queued` 时不再误报已派发；修正 `waiting_resume` 过期文案；移除旧 `409 run_conflict` 映射。
- 前置：后端已在 `agent-flow-orchaster` 实现并验证 `queued` 与人工等待调度；本工序只改 `agent-flow-ui`，不改后端与 client。来源提案：`agent-flow-orchaster/docs/works/2026-12-21-workspace-run-scheduling/ui-proposal.md`。

## 背景

后端允许同一工作区存在多个未结束运行，同一时刻最多一个 `running`，其余运行在 `queued` 等待工作区执行位；`waiting_confirm` / `waiting_resume` 不再占用执行位。旧 UI 的 `RUN_STATE` 与 `ACTIVE_STATES` 缺少 `queued`，未知状态会显示原始值、详情停止轮询且列表不显示终止；人工确认/续跑后的提示固定为「等待客户端执行」，`waiting_resume` 横幅仍声称占用工作区；启动接口已不再返回 `409 run_conflict`，旧错误映射会误导用户。

## 验收标准

1. `queued` 运行出现在列表「进行中」Tab，标签「排队中」（中性灰），有终止入口，不出现去确认/去继续；同工作区多条未结束运行不去重，不展示队列位置或预计时间。
2. 打开 `queued` 详情显示排队横幅（标题/正文/底部三句），无确认/继续入口，有终止按钮；页面按现有节奏继续轮询，工作区释放后自动切到运行中且横幅消失。
3. 人工确认/超时续跑响应 `state=queued` 时显示排队横幅并提示「已提交，排队等待执行位」，不出现「已提交，等待客户端执行」；续跑仅响应 `running` 且节点 `dispatched` 时保留旧提示。
4. `waiting_resume` 横幅与节点继续卡改用「不占用工作区执行位」「继续后节点进入待执行，取得执行位后再变为运行中」。
5. 终止确认说明只结束本次运行、不影响同工作区其他运行；取消排队运行只结束目标运行，同工作区运行继续。
6. 启动成功提示「已提交运行；工作区忙时会自动排队」；旧 `409 run_conflict` 映射移除，其他 409 沿用现有处理。
7. `SCN-0004` 新增 T27–T32 并通过；`tests/shared` 的 queued 活动态与旧文案移除断言通过；`npm run test:gate` 通过。
8. 文档同步：`REQ-0042`、`SCN-0004`、`CMP-instances` / `CMP-run-data` 规格、`architecture.md`、`roadmap.md`、README 与本工序结果。

## 任务表

| ID | 类型 | 组件 | 状态 | 装载清单 |
|---|---|---|---|---|
| T-0042-01 | design | 无（跨仓交接核对） | 已完成（2026-12-22） | 后端 `ui-proposal.md`、`CMP-instances` / `CMP-run-data` 规格、`assets/js/run/data.js`、运行两页与 `node-view.js` |
| T-0042-02 | change | `CMP-run-data` | 已完成（2026-12-22） | `RUN_STATE.queued`、`ACTIVE_STATES`、移除 `run_conflict` 文案分支 |
| T-0042-03 | change | `CMP-instances` | 已完成（2026-12-22） | 列表 Tab/终止确认/启动提示、详情排队横幅与轮询、确认/续跑队列提示、`waiting_resume` 文案、节点继续卡文案、排队横幅样式 |
| T-0042-04 | verify | 场景 + 单测 | 已完成（2026-12-22；SCN-0004 32/32） | `tools/fake-b1.js`、`tools/verify-m1-scenarios.js`、`tests/shared/run-data.test.js` |
| T-0042-05 | docs | 文档同步 | 已完成（2026-12-22） | `REQ-0042`、`SCN-0004`、组件规格、架构、路线图、README、本工序结果 |

## 装载清单（必读）

- `agent-flow-orchaster/docs/works/2026-12-21-workspace-run-scheduling/ui-proposal.md`
- `docs/design/scenarios/operations/instances/control-instance/scenario.md`
- `docs/design/components/instances/spec.md`、`run-data/spec.md`、`architecture.md`
- `assets/js/run/data.js`、`assets/js/run/node-view.js`
- `assets/js/pages/instances.js`、`assets/js/pages/instance-detail.js`、`pages/instance-detail.html`
- `tools/fake-b1.js`、`tools/verify-m1-scenarios.js`、`tests/shared/run-data.test.js`

## 待决与风险

- 队列位置、预计等待时间、手动调序、优先级与分段耗时均无公开接口，本工序不展示也不推算；等待期间不设失败阈值。
- 启动接口只返回 `{runId}`，UI 不预判运行进入 `queued` 还是已推进首节点；页面跳转后由详情按状态展示。
- 同工作区多条未结束运行是正常数据；列表排序仍完全依赖后端 `created_at desc`，不做按状态重排。
- `queued` 节点 `taskId` 可能为空或保留旧任务，按钮显隐只使用 run/node 的 `state`，不按 `taskId` 推断。

## 验证结果

- `node tools/verify-m1-scenarios.js SCN-0004`：32 passed / 0 failed（2026-12-22）。
- `npm run test:gate`：PASS（syntax/style/docs/index/deps/architecture/scenario-trace；`tests/shared` 44/44、contract 8/8、BFF 17/17）。
- `npm run test:scenarios`：112 passed / 0 failed（2026-12-22）；`npm run test:smoke` 16/16；`npm run test:observability` 15/15；`npm run test:workflow` 通过。
- 详见 [result.md](result.md)。
