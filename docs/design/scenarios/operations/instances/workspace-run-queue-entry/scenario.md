---
layer: design
module: instances
status: verified
flow: workspace-run-queue-entry
scenario: SCN-0035
updated: 2026-12-26
---

# SCN-0035 运行与运营下的工作区与运行队列入口

> 需求：`REQ-0048`。工作区与运行队列都归属「运行与运营」，缺省进入不再要求先手选客户端节点。

## 入口

- `CMP-ui-shell/assets/js/ui.js#renderShell`（`NAV` 分组与导航项）
- `CMP-instances/assets/js/pages/run-queue.js#init`
- `CMP-client-workspaces/assets/js/pages/client-workspaces.js#init`

## 运行序

1. 默认导航把「工作区」放在「运行与运营」组，并在同组依次提供「运行实例」「运行队列」「工作区」「预定义任务」「触发器」；「基础配置」默认只剩演示 Key，不显示分组。运行队列链接 `run-queue.html`，工作区链接 `client-workspaces.html`；两页的当前项高亮与面包屑分组都显示「运行与运营」。
2. 点击「运行队列」一级入口或直接打开 `run-queue.html` 且 URL 未带 `clientId`：读取 `/harnesses?limit=200`，按返回顺序选第一个可用客户端节点（已绑定 client、`enabled=true` 且 `health='online'`），加载该 client 的已登记工作区；URL 未带 `workspacePath` 时默认选第一条已登记工作区，用 `replaceState` 同步 `clientId` 与 `workspacePath`，再请求该工作区队列。URL 显式 `clientId`/`workspacePath` 优先，不被默认值覆盖。
3. 点击「工作区」一级入口或直接打开 `client-workspaces.html` 且 URL 未带 `clientId`：同样默认选第一个可用客户端节点，加载其已登记工作区并同步 `clientId`；URL 显式 `clientId` 优先（即使节点离线/停用）。可继续切换任一已绑定 client（含离线、停用）；只加载当前 client，不加载其他 client、不提供「全部客户端」。
4. 失败路径：没有可用节点时不自动选择，不请求 `API-63` 或 `/runs`，工作区与运行队列都保持选择提示；可用节点没有已登记工作区时不选默认工作区、不请求队列，并保留「暂无已登记工作区」提示。`/harnesses` 加载失败仍显示错误与重试。

## 不可变引用

- `API-63`–`API-68`、`/runs?state=running&state=queued&clientId&workspacePath&sort=queue` 与既有 DTO 不变；默认选择只在页面层读取已加载的 Harness DTO，不新增探测请求。
- 工作区页同一时刻只查看一个 client，不提供跨 client 汇总；离线/停用/高负载节点仍可以手动选择，工作区登记与手动登记不依赖节点在线。
- 运行队列的排序、编号、5s 轮询、勾选与终止语义沿用 `SCN-0031`；工作区页的文件浏览、登记与解除沿用 `SCN-0029`。

## 测试

执行层：Playwright WebKit + fake B1（`node tools/verify-m1-scenarios.js SCN-0035`）；`SCN-0029-T1` 与 `SCN-0031-T7` 同步覆盖默认选择。最近一次执行：2026-12-26，4/4 通过。

| ID | 类型 | 断言 | 对应脚本 |
|---|---|---|---|
| SCN-0035-T1 | 正 | 默认导航把「运行队列」与「工作区」放在「运行与运营」下、顺序与链接正确；基础配置分组默认不显示；两页当前项高亮与面包屑分组为「运行与运营」 | `tools/verify-m1-scenarios.js#scn0035T1` |
| SCN-0035-T2 | 正 | 从侧栏点击「运行队列」一级入口：默认选中第一个可用客户端节点与第一个已登记工作区，URL 同步且加载该工作区队列，不出现其他工作区运行 | `tools/verify-m1-scenarios.js#scn0035T2` |
| SCN-0035-T3 | 正 | 从侧栏点击「工作区」一级入口：默认选中第一个可用客户端节点，加载其已登记工作区并同步 URL，手动登记可用 | `tools/verify-m1-scenarios.js#scn0035T3` |
| SCN-0035-T4 | 反 | 没有可用节点时不自动选择、不请求工作区或运行队列；URL 显式 `clientId` 仍优先 | `tools/verify-m1-scenarios.js#scn0035T4` |
