---
layer: works
module: instances
status: active
updated: 2026-12-23
procedure: 2026-12-23-workspace-run-queue
level: P2
---

# 工序：工作区运行队列页

## 需求

- [`REQ-0045`](../../requirements/REQ-0045-workspace-run-queue-page.md)：新建「运行队列」页，按当前工作区查看 `queued` 运行，支持勾选批量终止与行内终止。
- 场景：[`SCN-0031`](../../design/scenarios/operations/instances/workspace-run-queue/scenario.md)（draft）。
- 后端依赖：编排侧 `API-44` 增加 `clientId` 与 `workspacePath` 过滤；提案见 [`proposal.md`](proposal.md)。本工序等待 `agent-flow-orchaster` 实现后继续 UI 实现与验收。

## 背景

同工作区多运行排队后，运行列表是全局的，没有按工作区查看 `queued` 运行并批量终止的入口。现有 `GET /runs` 只能按 `workflowId`/`state`/`hidden` 过滤，`RunSummary` 不含 `workspacePath`；若 UI 逐条查详情过滤会产生 N+1。用户 2026-12-23 确认：新建独立页面、后端补工作区过滤、终止支持勾选多条 + 单行终止。

## 验收标准

1. 页面从工作区列表/目录浏览页携带 `clientId` + `workspacePath` 进入，可切换客户端与已登记工作区；未选择时显示提示，不发队列请求。
2. 队列列表只显示当前工作区的 `queued` 运行；不展示队列位置/预计时间，不去重，错误/空态/加载态明确。
3. 勾选多条后可批量终止，行内可单条终止；确认文案明确只影响所选运行；逐条取消结果汇总，部分失败保留失败项选择并刷新。
4. 队列继续轮询，离开队列的运行消失，仍存在的选择保持；切换工作区清空选择并停止旧请求写回。
5. 工作区列表与目录浏览页有「运行队列」入口；后端过滤未完成前不把入口作为用户能力发布。
6. 后端能力完成后 `SCN-0031` 的 3 正 1 反通过；`npm run test:gate` 通过；组件规格与场景文档同步。

## 任务表

| ID | 类型 | 组件 | 状态 | 装载清单 |
|---|---|---|---|---|
| T-0045-01 | design | 无（跨仓契约提案） | 已完成（2026-12-23） | `REQ-0045`、`SCN-0031`、本 brief、`proposal.md`、`CMP-instances` / `CMP-run-data` 规格、后端 `API-44` 与 `RunSummary` |
| T-0045-02 | change | 外部：`agent-flow-orchaster` 编排侧 run-orchestrator（`src/components/run`） + 编排侧 http-gateway（`src/components/http-gateway`） | 等待后端实现 | `proposal.md` §3；完成后回传接口与验证结果 |
| T-0045-03 | change | `CMP-instances` | 待开始（依赖 T-0045-02） | `pages/run-queue.html`、`assets/js/pages/run-queue.js`、`assets/js/pages/client-workspaces.js`、`assets/js/pages/client-workspace-explorer.js`、`tools/fake-b1.js`、`tools/verify-m1-scenarios.js` |
| T-0045-04 | verify | `CMP-instances` | 待开始 | `node tools/verify-m1-scenarios.js SCN-0031`、`npm run test:gate` |
| T-0045-05 | docs | 文档同步 | 待开始 | `REQ-0045`、`SCN-0031`、组件规格、架构、README、场景索引与本工序结果 |

## 装载清单（必读）

- `docs/requirements/REQ-0045-workspace-run-queue-page.md`
- `docs/works/2026-12-23-workspace-run-queue/proposal.md`
- `docs/design/scenarios/operations/instances/workspace-run-queue/scenario.md`
- `docs/design/components/instances/spec.md`、`run-data/spec.md`、`architecture.md`
- `assets/js/pages/client-workspaces.js`、`client-workspace-explorer.js`、`assets/js/run/data.js`
- `tools/verify-m1-scenarios.js`、`tools/fake-b1.js`、`tests/shared/run-data.test.js`
- 后端只读：`agent-flow-orchaster/src/components/run/{types,store-types,queries,store-run-read}.ts`、`src/components/http-gateway/routes/run.ts`、`openapi.yaml`

## 待决与风险

- 后端过滤契约验收后再开始 UI；在接口未发布前入口不暴露为用户可用能力。
- 勾选批次可能跨多个运行；页面按顺序逐条取消，失败项保留以便重试。取消请求发出后若目标已开始执行，仍由后端按目标运行取消；页面不预判状态。
- 队列位置、预计时间与调序仍无接口，页面不展示也不推算。

## 验证结果

- 阶段：提案已提交，等待编排侧实现。
