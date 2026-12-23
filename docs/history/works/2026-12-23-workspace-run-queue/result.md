---
layer: history
module: instances
status: frozen
updated: 2026-12-23
procedure: 2026-12-23-workspace-run-queue
---

# 工序结果：工作区运行队列页

## 1 结论

`REQ-0045` 已交付：新增「运行队列」页，按当前 `clientId` + `workspacePath` 请求 `running + queued` 的真实执行顺序（`sort=queue`），`running` 置顶标注「正在执行」、`queued` 按后端返回顺序从 1 编号；运行与排队行都可勾选批量终止或行内终止，支持轮询、局部失败保留勾选、切换工作区重置与加载失败重试。工作区列表与目录浏览页提供入口。

## 2 实现与文件

- 新页面：`pages/run-queue.html`、`assets/js/pages/run-queue.js`（客户端/工作区选择、队列表格、全选/批量终止/行内终止、5s 轮询、空态/错误/重试）。
- 数据层：`assets/js/run/data.js` 的查询串支持重复 `state` 数组参数，向 API-44 透传 `state=running&state=queued&clientId&workspacePath&sort=queue`。
- 入口：`assets/js/pages/client-workspaces.js` 工作区行增加「运行队列」；`assets/js/pages/client-workspace-explorer.js` 工具条增加「运行队列」。
- 测试：`tools/fake-b1.js` 支持队列过滤/`sort=queue` 排序、取消错误注入与队列列表失败注入；`tools/verify-m1-scenarios.js` 实现 SCN-0031 T1–T6；`tests/shared/run-data.test.js` 断言重复 `state` 与工作区参数编码。
- 后端：`agent-flow-orchaster` 的 `REQ-0014` 已交付 `clientId`/`workspacePath` 过滤与 `sort=queue`；交付记录 `docs/works/2026-12-23-run-list-queue-order/result.md`，UI 交接 `ui-handoff.md`。
- 文档：`REQ-0045`、`SCN-0031`、`CMP-instances` / `CMP-run-data` / `CMP-client-workspaces` / `CMP-ui-shell` 规格、`architecture.md`、README、产品文档、`roadmap.md` 与场景索引同步。

## 3 验收对照

| 验收 | 落点与结果 |
|---|---|
| 按当前工作区请求 running+queued 真实顺序 | `SCN-0031-T1`：请求含重复 `state`、`clientId`、`workspacePath`、`sort=queue`；running 置顶、queued 编号 1/2；其他工作区不出现 |
| 勾选 running+queued 批量终止、确认提示执行中任务 | `SCN-0031-T2` 通过 |
| 工作区列表/目录浏览入口、行内终止、切换工作区重置 | `SCN-0031-T1`/`T3` 通过 |
| 5s 轮询保留仍存在的勾选 | `SCN-0031-T4` 通过 |
| 局部取消失败保留失败项并提示 | `SCN-0031-T5` 通过 |
| 队列加载失败与重试 | `SCN-0031-T6` 通过 |
| 不破坏既有运行列表/详情与工作区管理 | `SCN-0004` 32/32、`npm run test:client-workspaces` 20/20、`npm run test:smoke` 17/17 |

## 4 验证记录

| 项 | 结果 |
|---|---|
| `node tools/verify-m1-scenarios.js SCN-0031` | 6 passed / 0 failed（2026-12-23） |
| `node tools/verify-m1-scenarios.js SCN-0004` | 32 passed / 0 failed |
| `npm run test:client-workspaces` | 20/20 |
| `npm run test:smoke` | 17/17 页面通过 |
| `npm run test:gate` | PASS（`tests/shared` 47/47、contract 8/8、BFF 19/19） |
| `npm run test:scenarios` | 118 passed / 0 failed（2026-12-23） |

## 5 边界与残留

- 队列位置按后端返回顺序展示；页面固定 `offset=0`、`limit=200`，`queued` 编号按当前返回页从 1 计算，不展示预计等待时间。
- 批量取消按顺序逐条调用 API-45；失败项保留勾选，不自动重试；取消 running 目标由后端取消其当前节点任务。
- 队列页不新增导航入口，只从工作区列表/目录浏览页进入；`run-queue.html` 无参数时显示选择提示，不发队列请求。
- 真实 dev 环境走查已于 2026-12-23 晚补做并通过，见 [`2026-12-23-workspace-run-queue-walkthrough/result.md`](../2026-12-23-workspace-run-queue-walkthrough/result.md)；功能与契约同时由 fake B1/B3 场景测试和 `npm run test:gate` 覆盖。
