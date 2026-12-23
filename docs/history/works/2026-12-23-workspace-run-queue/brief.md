---
layer: history
module: instances
status: frozen
updated: 2026-12-23
procedure: 2026-12-23-workspace-run-queue
level: P2
---

# 工序：工作区运行队列页

## 需求

- [`REQ-0045`](../../../requirements/REQ-0045-workspace-run-queue-page.md)：新建「运行队列」页，按当前工作区查看 `running + queued` 的真实调度顺序，支持勾选批量终止与行内终止。
- 场景：[`SCN-0031`](../../../design/scenarios/operations/instances/workspace-run-queue/scenario.md)（verified，6/6）。
- 后端依赖：编排侧 `REQ-0014` 已交付 `API-44` 的 `clientId`/`workspacePath` 过滤与 `sort=queue`；交付记录见 `agent-flow-orchaster/docs/works/2026-12-23-run-list-queue-order/result.md`，UI 交接见同目录 `ui-handoff.md`。

## 背景

同工作区多运行排队后，运行列表是全局的，没有按工作区查看运行与排队并批量终止的入口。原提案只列 `queued` 且不展示顺序；用户 2026-12-23 确认已完成的后端范围为 `running + queued` 与真实执行顺序（`sort=queue`），二者均可取消。UI 按交接实现：`running` 置顶标注「正在执行」，`queued` 按返回顺序从 1 编号。

## 验收标准

1. 页面从工作区列表/目录浏览页携带 `clientId` + `workspacePath` 进入，可切换客户端与已登记工作区；未选择时显示提示，不发队列请求。
2. 队列列表请求带 `state=running&state=queued&clientId&workspacePath&sort=queue&limit=200`，按后端返回顺序展示 `running` 置顶与 `queued` 编号；只展示 `running`/`queued`，不重排、不展示预计等待时间、不去重。
3. 勾选多条（含 `running` 与 `queued`）可批量终止，行内可单条终止；确认文案说明所选数量、正在执行数量及只影响所选运行；逐条取消汇总成功/失败，部分失败保留失败项选择并刷新。
4. 队列继续 5 秒轮询，离开队列的运行消失，仍存在的选择保持；切换工作区清空选择并重写 URL；空态、错误和重试明确。
5. 工作区列表与目录浏览页有「运行队列」入口。
6. `SCN-0031` 的 4 正 2 反通过；`npm run test:gate` 通过；组件规格与场景文档同步。

## 任务表

| ID | 类型 | 组件 | 状态 | 装载清单 |
|---|---|---|---|---|
| T-0045-01 | design | 无（跨仓契约提案与交接核对） | 已完成（2026-12-23） | `REQ-0045`、`SCN-0031`、本 brief、`proposal.md`、后端 `ui-handoff.md` |
| T-0045-02 | change | 外部：`agent-flow-orchaster` 编排侧 | 已完成（2026-12-23；`REQ-0014`、`sort=queue`） | `proposal.md`、后端 `result.md` / `ui-handoff.md` |
| T-0045-03 | change | `CMP-instances` | 已完成（2026-12-23） | `pages/run-queue.html`、`assets/js/pages/run-queue.js`、`assets/js/run/data.js`、`assets/js/pages/client-workspaces.js`、`assets/js/pages/client-workspace-explorer.js` |
| T-0045-04 | verify | `CMP-instances` + 入口 | 已完成（2026-12-23；SCN-0031 6/6） | `tools/fake-b1.js`、`tools/verify-m1-scenarios.js`、`tests/shared/run-data.test.js` |
| T-0045-05 | docs | 文档同步 | 已完成（2026-12-23） | `REQ-0045`、`SCN-0031`、组件规格、架构、README、场景索引与本工序结果 |

## 装载清单（必读）

- `docs/requirements/REQ-0045-workspace-run-queue-page.md`
- `docs/history/works/2026-12-23-workspace-run-queue/proposal.md`
- `docs/design/scenarios/operations/instances/workspace-run-queue/scenario.md`
- `docs/design/components/instances/spec.md`、`run-data/spec.md`、`client-workspaces/spec.md`、`architecture.md`
- `assets/js/pages/client-workspaces.js`、`client-workspace-explorer.js`、`assets/js/run/data.js`
- `tools/verify-m1-scenarios.js`、`tools/fake-b1.js`、`tests/shared/run-data.test.js`
- 后端只读：`agent-flow-orchaster/docs/works/2026-12-23-run-list-queue-order/ui-handoff.md`、`result.md`

## 待决与风险

- 队列位置由后端 `sort=queue` 返回顺序决定，页面不自行重排；`queued` 编号按当前返回页（`offset=0`、`limit=200`）从 1 计算，不展示预计等待时间。
- 取消勾选批次按顺序逐条发起；若请求发出后目标已开始执行，仍由后端按目标运行取消；页面不预判状态。
- 部分取消失败保留失败项勾选供重试；不自动重试。

## 验证结果

- `node tools/verify-m1-scenarios.js SCN-0031`：6 passed / 0 failed。
- `node tools/verify-m1-scenarios.js SCN-0004`：32 passed / 0 failed。
- `npm run test:client-workspaces`：20/20；`npm run test:smoke`：17/17 页面。
- `npm run test:gate`：PASS（`tests/shared` 47/47、contract 8/8、BFF 19/19）；`npm run test:scenarios`：118/118。
