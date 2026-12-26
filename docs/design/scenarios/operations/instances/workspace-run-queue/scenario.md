---
layer: design
module: instances
status: verified
flow: workspace-run-queue
scenario: SCN-0031
updated: 2026-12-26
---

# SCN-0031 工作区运行队列查看与终止

> 需求：`REQ-0045` / `REQ-0048`。后端 API-44 已提供 `clientId`/`workspacePath` 过滤与 `sort=queue`（`running + queued` 的真实调度顺序）；UI 按交接实现。入口与默认选择见 `SCN-0035`。

## 入口

- `CMP-instances/pages/run-queue.html`
- `CMP-instances/assets/js/pages/run-queue.js#init`

## 运行序

1. 从左侧「运行与运营 → 运行队列」一级入口、工作区列表的「运行队列」或目录浏览页的「运行队列」进入。URL 未带 `clientId` 时默认选中按 `/harnesses` 返回顺序第一个可用客户端节点（已绑定 client、`enabled=true` 且 `health='online'`）；未带 `workspacePath` 时默认选中该节点的第一个已登记工作区，同步 URL 后发起队列请求。URL 显式 `clientId`/`workspacePath` 优先，不被默认值覆盖；页面允许切换客户端/工作区。无可用节点或无已登记工作区时显示选择提示，不发起队列请求。
2. 选中工作区后调用 `GET /runs?state=running&state=queued&clientId=<clientId>&workspacePath=<absolutePath>&sort=queue&limit=200`；按后端返回顺序展示 `running` 与 `queued`。`running` 行置顶并标注「正在执行」；`queued` 行从 1 开始按返回顺序编号并显示「排队中」。不按工作区路径或 instance 去重，不展示 `waiting_confirm`/`waiting_resume`/`done`，不展示预计等待时间，不在前端重排。
3. 勾选一条或多条（含 `running` 或 `queued`）后，工具栏显示「终止所选（N）」；点击后二次确认，确认文案说明所选数量、其中正在执行的数量（将取消其当前节点任务），并明确不会影响同工作区其他运行。确认后逐条调用 `POST /runs/{id}/cancel`，记录成功与失败数量；全部成功时提示成功数，部分失败时提示成功/失败数并保留失败项选中，全部失败时提示错误；随后刷新队列。行内「终止」只提交当前运行。
4. 队列按现有 5 秒节奏刷新：`running` 或 `queued` 运行离开队列（已取消、结束或删除）后从列表消失，仍存在的运行保留勾选状态，queued 编号随返回顺序更新；刷新失败显示错误与重试。切换客户端/工作区清空选择、重写 URL 并忽略旧请求返回；关闭或切换后停止旧轮询写回。

失败路径：未选择客户端或工作区（含没有可用节点、该节点没有已登记工作区）时不请求队列；`GET /runs` 失败显示错误与重试；取消 404 表示运行已不存在，取消 409/503 按错误文案提示且不伪造成功；部分取消失败不得将成功项重新显示为排队中，也不得取消未被选中的运行；客户端节点已删除但 URL 仍带 `clientId` 时不阻塞历史队列查询，选择器给出可理解的缺失提示。

## 不可变引用

- `CMP-instances` 的列表状态词表、运行终止语义与 `CMP-run-data` 的错误文案。
- 编排侧 `API-44` 的既有 `state`/`hidden`/`workflowId`/分页/排序契约；本场景依赖 `clientId`、`workspacePath` 与 `sort=queue` 的返回顺序（`running` 置顶，`queued` 按真实调度顺序），不使用 `queuePosition` 字段或等待时间。
- 编排侧 `API-45` 取消运行契约：只取消目标运行，幂等，不影响同工作区其他运行。

## 测试

执行层：Playwright WebKit + fake B1/B3（队列夹具由 `addRunFixture` 注入，fake 的 `sort=queue` 与后端同序）。可执行：`node tools/verify-m1-scenarios.js SCN-0031`。最近一次执行：2026-12-26，7/7 通过。

| ID | 类型 | 断言 | 对应脚本 |
|---|---|---|---|
| SCN-0031-T1 | 正 | 从工作区列表进入当前工作区队列；请求带 `state=running&state=queued&sort=queue&clientId&workspacePath`；running 置顶标注「正在执行」，queued 按真实顺序编号 1/2；不出现其他工作区或非 running/queued 运行，不展示预计时间 | `tools/verify-m1-scenarios.js#scn0031T1` |
| SCN-0031-T2 | 正 | 勾选 running 与 queued 两条终止：确认提示「其中 1 条正在执行」且说明不影响同工作区其他运行；两次取消只针对目标，成功后列表刷新、其他 queued 仍在 | `tools/verify-m1-scenarios.js#scn0031T2` |
| SCN-0031-T3 | 正 | 从目录浏览页「运行队列」进入；行内终止只取消目标；切换工作区后 URL 更新、列表切换且勾选清空 | `tools/verify-m1-scenarios.js#scn0031T3` |
| SCN-0031-T4 | 正 | 5 秒轮询发现运行离开队列后自动移除该行，仍存在的运行保留勾选，queued 编号更新 | `tools/verify-m1-scenarios.js#scn0031T4` |
| SCN-0031-T5 | 反 | 批量取消部分失败：成功项消失、失败项保留勾选并提示成功 1 条/失败 1 条，不伪造全部成功 | `tools/verify-m1-scenarios.js#scn0031T5` |
| SCN-0031-T6 | 反 | 队列加载失败显示错误与重试；重试成功后重新展示队列 | `tools/verify-m1-scenarios.js#scn0031T6` |
| SCN-0031-T7 | 正 | 缺省进入默认选可用客户端与首个已登记工作区并加载队列；只给 `clientId` 时补默认工作区；显式 `clientId`/`workspacePath` 不被覆盖 | `tools/verify-m1-scenarios.js#scn0031T7` |
