---
layer: history
module: global
status: frozen
updated: 2026-12-26
procedure: 2026-12-26-workspace-run-queue-entry
---

# 工序结果：运行与运营下的工作区与运行队列入口

## 1 结论

`REQ-0048` 已交付：`CMP-ui-shell` 把「工作区」移到「运行与运营」并新增「运行队列」一级入口；工作区页与运行队列页缺省默认选中第一个可用客户端节点（已绑定 client、已启用且在线），运行队列同时默认选中该节点第一个已登记工作区并加载队列；显式 URL 参数优先，无可用节点时保持选择提示且不请求工作区/队列。`SCN-0035` 4/4 通过，`SCN-0029` 11/11、`SCN-0031` 7/7 更新后通过。

## 2 实现与文件

- 导航：`assets/js/ui.js` 的 `NAV` 在「运行与运营」下依次加入 `run-queue`（新增 `queue` 图标）与移入的 `client-workspaces`；移除「基础配置」中的 `client-workspaces`。
- 共享判定：`assets/js/shared/client-nodes.js` 提供 `isAvailableClientNode` / `firstAvailableClientNode`；可用 = `clientId && enabled && health==='online'`，按 API 返回顺序取第一个。
- 工作区页：`assets/js/pages/client-workspaces.js` 无 `clientId` 时默认选中可用客户端并加载工作区、同步 URL；显式 `clientId` 优先；手动清空/无可用节点保持原提示。面包屑分组改为「运行与运营」。
- 运行队列页：`assets/js/pages/run-queue.js` 无 `clientId` 时默认可用客户端；工作区列表就绪后无 `workspacePath` 时默认选第一条并加载队列；显式参数优先；`loadWorkspaces` 统一负责后续队列加载，刷新路径不再重复请求；`active` 改为 `run-queue`。
- 目录浏览：`client-workspace-explorer.js` 的面包屑分组改为「运行与运营」。
- 测试：新增 `tests/shared/client-nodes.test.js`；`tools/verify-m1-scenarios.js` 新增 `SCN-0035` T1–T4 与 `SCN-0031-T7`；`tools/verify-client-workspaces.js` 更新 `SCN-0029-T1`；`tools/verify-mock-pages.js` 更新导航项数（10/12）。
- 文档：新增 `REQ-0048`、`SCN-0035`；更新 `SCN-0029`、`SCN-0031`、`SCN-0020`、`CMP-ui-shell`、`CMP-client-workspaces`、`CMP-instances`、`architecture.md`、`product.md`、`README.md`、`roadmap.md` 与场景索引。

## 3 验收对照

| 验收 | 落点与结果 |
|---|---|
| 工作区移入运行与运营；运行队列为一级入口 | `SCN-0035-T1`：导航分组、顺序、链接、当前项高亮与面包屑 |
| 工作区页默认选可用客户端并加载工作区 | `SCN-0029-T1`、`SCN-0035-T3`：跳过停用/离线/高负载/未绑定节点，URL 同步，显式 `clientId` 优先 |
| 运行队列默认选可用客户端与首个已登记工作区并加载队列 | `SCN-0035-T2`、`SCN-0031-T7`：默认值、只加载该工作区队列、显式 `workspacePath` 不被覆盖 |
| 无可用节点保持提示且不请求工作区/队列 | `SCN-0035-T4`：捕获 fetch，`API-63` 与 `/runs` 均未发出 |

## 4 验证记录

| 项 | 结果 |
|---|---|
| `node tools/verify-m1-scenarios.js SCN-0035` | 4 passed / 0 failed |
| `node tools/verify-m1-scenarios.js SCN-0031` | 7 passed / 0 failed |
| `node tools/verify-client-workspaces.js SCN-0029` | 11/11 |
| `node tools/verify-mock-pages.js` | 22/22 |
| `npm test` | EXIT 0（smoke 20/20、client-workspaces 20/20、scenarios 123/123、scheduled-tasks 21/21） |

## 5 边界与残留

- 默认选择只影响初始选中；离线/停用/高负载节点仍可手动选择，工作区登记与手动登记不依赖节点在线。
- 显式 `clientId`/`workspacePath` 始终优先；显式参数指向未登记路径时仍按「未登记路径」展示。
- 不新增端点、DTO 字段、依赖或本地偏好；「可用」复用 `CMP-harnesses` 在线口径，不做额外健康探测。
- 运行队列排序、编号、轮询与终止语义不变，由 `SCN-0031` 继续覆盖。
