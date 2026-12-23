---
layer: design
module: instances
status: draft
flow: workspace-run-queue
scenario: SCN-0031
updated: 2026-12-23
---

# SCN-0031 工作区运行队列查看与终止

> 需求：`REQ-0045`。本场景依赖编排侧 `API-44` 增加 `clientId`/`workspacePath` 过滤；接口契约见工序 [`2026-12-23-workspace-run-queue`](../../../../../works/2026-12-23-workspace-run-queue/proposal.md)。后端能力完成后再实现 UI 并冻结验证。

## 入口

- `CMP-instances/pages/run-queue.html`
- `CMP-instances/assets/js/pages/run-queue.js#init`

## 运行序

1. 从工作区列表的「队列」或目录浏览页的「运行队列」进入 `run-queue.html?clientId=<clientId>&workspacePath=<absolutePath>`；页面读取客户端节点列表与该 client 的已登记工作区，允许切换客户端/工作区。客户端或工作区缺省时显示选择提示，不发起队列请求。
2. 选中工作区后调用 `GET /runs?state=queued&clientId=<clientId>&workspacePath=<absolutePath>&limit=200`；只展示该工作区的 `queued` 运行，使用中性「排队中」标签，展示运行 ID、工作流、当前节点、提交内容摘要、创建时间与操作。不按工作区路径或 instance 去重，不展示队列位置、预计等待时间或按等待时长判失败。
3. 勾选一条或多条后，工具栏显示「终止所选（N）」；点击后二次确认，确认文案说明只结束所选运行、不会影响同工作区正在执行或其他排队的运行。确认后逐条调用 `POST /runs/{id}/cancel`，记录成功与失败数量；全部成功时提示成功数，部分失败时提示成功/失败数并保留失败项选中，全部失败时提示错误；随后刷新队列。行内「终止」只提交当前运行。
4. 队列继续按现有 5 秒节奏刷新：`queued` 运行离开队列（已开始执行、被取消或删除）后从列表消失；仍存在的运行保留勾选状态；刷新失败显示错误与重试，不清空已有队列内容直到下一次请求结果明确返回。关闭或切换工作区后停止旧请求的写回。

失败路径：未选择客户端或工作区时不请求队列；`GET /runs` 失败显示错误与重试；取消 404 表示运行已不存在，取消 409/503 按错误文案提示且不伪造成功；部分取消失败不得将成功项重新显示为排队中，也不得取消未被选中的运行；客户端节点已删除但 URL 仍带 `clientId` 时不阻塞历史队列查询，选择器给出可理解的缺失提示。

## 不可变引用

- `CMP-instances` 的列表状态词表、排队运行终止语义与 `CMP-run-data` 的错误文案。
- 编排侧 `API-44` 的既有 `state`/`hidden`/`workflowId`/分页/排序契约；本场景新增依赖 `clientId` 与 `workspacePath` 过滤。
- 编排侧 `API-45` 取消运行契约：只取消目标运行，幂等，不影响同工作区其他运行。

## 测试

执行层：Playwright WebKit + fake B1/B3（队列夹具由 `addRunFixture` 注入）。可执行：`node tools/verify-m1-scenarios.js SCN-0031`。状态：待后端过滤能力完成后实现。

| ID | 类型 | 断言 | 对应脚本 |
|---|---|---|---|
| SCN-0031-T1 | 正 | 进入带当前工作区参数页面，只展示该工作区的 `queued` 运行；同工作区多条运行不去重，状态为「排队中」，不展示队列位置/预计时间 | `tools/verify-m1-scenarios.js#scn0031T1` |
| SCN-0031-T2 | 正 | 勾选两条排队运行并确认终止：逐条调用取消接口，成功后列表刷新，勾选清空，同工作区运行中的运行不受影响 | `tools/verify-m1-scenarios.js#scn0031T2` |
| SCN-0031-T3 | 正 | 行内终止只取消目标运行；切换客户端/工作区后 URL、队列与勾选同步重置 | `tools/verify-m1-scenarios.js#scn0031T3` |
| SCN-0031-T4 | 反 | 批量取消部分失败：成功项消失、失败项保留选中并提示成功/失败数量；`GET /runs` 失败时显示错误与重试，不伪造空队列 | `tools/verify-m1-scenarios.js#scn0031T4` |
