---
layer: history
module: global
status: frozen
updated: 2026-12-26
procedure: 2026-12-26-workspace-run-queue-entry
level: P2
---

# 工序：运行与运营下的工作区与运行队列入口

## 需求

- [`REQ-0048`](../../../requirements/REQ-0048-workspace-run-queue-entry.md)：把「工作区」移入「运行与运营」，把「运行队列」提升为同组一级入口；工作区页与运行队列页缺省默认选第一个可用客户端节点；运行队列同时默认选该节点第一个已登记工作区。
- 影响场景：[`SCN-0035`](../../../design/scenarios/operations/instances/workspace-run-queue-entry/scenario.md) 新建；`SCN-0029`（T1 更新）与 `SCN-0031`（新增 T7）。

## 背景

工作区入口原在「基础配置」，运行队列只能从工作区列表/目录浏览页带参进入；工作区页还要先手选客户端节点。用户 2026-12-26 确认：工作区移入现有「运行与运营」组（不改组名），同组新增运行队列一级入口；「可用」= 已绑定 client、已启用且 `health=online`；运行队列缺省进入默认同时选第一个可用客户端与首个已登记工作区；显式 URL 参数优先。

## 验收标准

1. 默认导航的运行与运营组依次出现 运行实例 / 运行队列 / 工作区 / 计划任务 / 触发器；基础配置默认不显示；两页的当前项高亮与面包屑归到「运行与运营」。
2. 工作区页 URL 无 `clientId` 时默认选 `/harnesses` 返回顺序第一个可用客户端并加载其已登记工作区，URL 同步 `clientId`；跳过停用/离线/高负载/未绑定；无可用节点保持选择提示、不请求 `API-63`；显式 `clientId` 优先。
3. 运行队列页无参数或只带 `clientId` 时默认选可用客户端与首个已登记工作区并加载队列、同步 URL；显式 `workspacePath` 不被默认值覆盖；无可用节点不请求队列。
4. `SCN-0029` 11/11、`SCN-0031` 7/7、`SCN-0035` 4/4、`verify-mock-pages.js` 22/22；`npm run test:gate` 与相关场景回归通过。

## 任务表

| ID | 类型 | 组件 | 状态 | 装载清单 |
|---|---|---|---|---|
| T-0048-01 | design | 无（需求/场景澄清） | 已完成（2026-12-26） | `REQ-0048`、`SCN-0035`、`SCN-0029`、`SCN-0031` |
| T-0048-02 | change | `CMP-ui-shell` | 已完成（2026-12-26） | `assets/js/ui.js`、本 brief |
| T-0048-03 | change | `CMP-client-workspaces` | 已完成（2026-12-26） | `client-workspaces.js`、`client-workspaces/spec.md` |
| T-0048-04 | change | `CMP-instances` | 已完成（2026-12-26） | `run-queue.js`、`instances/spec.md` |
| T-0048-05 | verify | 跨组件 | 已完成（2026-12-26） | `tests/shared/client-nodes.test.js`、`tools/verify-m1-scenarios.js`、`tools/verify-client-workspaces.js`、`tools/verify-mock-pages.js` |
| T-0048-06 | docs | 文档同步 | 已完成（2026-12-26） | 需求/场景/组件规格/架构/产品/README/roadmap/场景索引/本工序 |

## 装载清单（必读）

- `docs/requirements/REQ-0048-workspace-run-queue-entry.md`
- `docs/design/scenarios/operations/instances/workspace-run-queue-entry/scenario.md`
- `docs/design/components/ui-shell/spec.md`、`client-workspaces/spec.md`、`instances/spec.md`
- `assets/js/ui.js`、`assets/js/pages/client-workspaces.js`、`assets/js/pages/run-queue.js`
- `assets/js/shared/client-nodes.js`
- `tools/verify-m1-scenarios.js`、`tools/verify-client-workspaces.js`、`tools/verify-mock-pages.js`

## 澄清结论

- 2026-12-26 用户确认：① 移入现有「运行与运营」组，不改组名；② 可用 = 已绑定 client、已启用且 `health=online`；③ 运行队列默认同时选第一个可用客户端与首个已登记工作区；④ 工作区页同样默认选可用客户端；URL 已有 `clientId` 时保留。

## 验证结果

- `node tools/verify-m1-scenarios.js SCN-0035`：4 passed / 0 failed。
- `node tools/verify-m1-scenarios.js SCN-0031`：7 passed / 0 failed。
- `node tools/verify-client-workspaces.js SCN-0029`：11/11。
- `node tools/verify-mock-pages.js`：22/22。
- `npm test`：EXIT 0（smoke 20/20、client-workspaces 20/20、scenarios 123/123、scheduled-tasks 21/21、observability 21/21、workflow 15/15 + 28/28）。
