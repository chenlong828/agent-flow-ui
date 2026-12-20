---
layer: history
module: global
status: frozen
updated: 2026-12-20
procedure: 2026-12-19-client-workspaces
level: P1
---

# 工序：客户端节点绑定与工作区管理

## 需求

- `REQ-0040`：客户端节点绑定与工作区管理——Harness 详情从右侧抽屉改为独立页；节点详情绑定 client 并展示本节点工作区；新增 live 工作区注册页与目录/文件浏览页。
- `REQ-0041`：发起运行时从已登记工作区选择路径；保留手输与本机最近历史。

前置：后端已交付 `API-41`（绑定 client）、`API-63`–`API-68`（工作区登记、目录浏览、读文本、建一级目录）；client 已实现 `workspace-files` 文件面。本工序只改 `agent-flow-ui`，不再改后端与 client。

交互设计已于 2026-12-19 评审确认并冻结；本工序已完成实现、自动化验证与真实 dev 环境走查，测试数据已清理，现已归档。

## 背景

现有 UI 没有独立的 client 节点管理页，Harness 是执行设施的注册入口，详情在右侧抽屉中，且界面没有 clientId 绑定入口。后端已经把「工作区」建模为按 client 归属的目录元数据，支持从 client 运行用户的 home 浏览目录、读文本、新建一级目录、登记与解除登记；UI 尚未接入。

用户要求：

1. 节点详情不要右侧抽屉，改为独立页面，并包含该节点的 workspaces 列表且可跳转。
2. workspaces 作为独立的注册管理页，可以展开并探索。
3. 探索态可以查看文件，交互与现有运行文件视图一致。
4. 本轮一并覆盖 client 绑定与发起运行时的已登记工作区选择。

## 验收标准

1. 交互设计评审稿覆盖：导航与页面地图、节点独立详情、client 绑定、工作区注册列表、目录浏览与文件查看、发起运行选择器、状态/错误文案、布局候选与取舍、数据/接口映射、组件边界与评审待决项。
2. 交互设计已确认并冻结（2026-12-19）；实现任务按 P1 拆分。
3. 实现完成后：`SCN-0028`、`SCN-0029`、`SCN-0030` 通过；`npm run test:gate` 通过；真实 B1 环境完成绑定、登记、目录浏览、读文本、建目录、解除登记与发起选择的走查。
4. 文档同步：组件规格（`CMP-harnesses`、`CMP-client-workspaces`、`CMP-instances`、`CMP-run-files`）、UI 外壳导航、场景索引、架构地图、`README.md` 与工序 `result.md`。

## 任务表

| ID | 类型 | 组件 | 状态 | 装载清单 |
|---|---|---|---|---|
| T-0040-01 | design | 无（跨组件交互与架构设计） | 已完成（2026-12-19 评审确认冻结） | `interaction-design.md`、`REQ-0040`、`REQ-0041`、`SCN-0028`–`SCN-0030`、组件规格、编排侧 UI 交接 |
| T-0040-02 | design | 无（实现/验证设计） | 已完成（2026-12-20） | 本 brief、评审结论、后端 OpenAPI 的 `Workspace*` DTO 与 `API-41` |
| T-0040-03 | change | `CMP-ui-shell` | 已完成（2026-12-20） | `assets/js/ui.js`；导航改为客户端节点 + live 工作区；旧 MOCK 工作区入口移除；SCN-0020 断言同步 |
| T-0040-04 | change | `CMP-harnesses` | 已完成（2026-12-20） | `assets/js/pages/harnesses.js`、`assets/js/pages/harness-detail.js`、`pages/harnesses.html`、`pages/harness-detail.html`、`assets/js/api.js`（`API-41`）、`client-workspaces/data`（工作区只读列表）；SCN-0028 |
| T-0040-05 | change | `CMP-client-workspaces` | 已完成（2026-12-20） | `assets/js/client-workspaces/*`、`assets/js/pages/client-workspaces.js`、`assets/js/pages/client-workspace-explorer.js`、两个页面 HTML；SCN-0029 |
| T-0040-06 | change | `CMP-instances` | 已完成（2026-12-20，REQ-0041） | `assets/js/pages/instances.js` 发起运行工作区选择器；SCN-0030 |
| T-0040-07 | change | `CMP-run-files` + `shared/file-preview` | 已完成（2026-12-20） | `assets/js/run/views/files.js`、`assets/js/shared/file-preview.js`、全局文件预览 CSS；SCN-0021 回归 |
| T-0040-08 | verify | 新场景 + 回归 | 已完成（2026-12-20；真实 dev 环境写入走查通过并清理） | `tools/verify-client-workspaces.js`、`tools/verify-mock-pages.js`、`tools/verify-m1-scenarios.js`、`tools/verify-user-menu.js` |

## 装载清单（必读）

- `docs/requirements/REQ-0040-client-node-workspaces.md`
- `docs/requirements/REQ-0041-launch-select-workspace.md`
- `docs/history/works/2026-12-19-client-workspaces/interaction-design.md`
- `docs/design/scenarios/assets/harness-pool/inspect-client-node/scenario.md`
- `docs/design/scenarios/workspace/client-workspace/manage-client-workspaces/scenario.md`
- `docs/design/scenarios/operations/instances/start-run-from-registered-workspace/scenario.md`
- `docs/design/components/harnesses/spec.md`
- `docs/design/components/instances/spec.md`
- `docs/design/components/run-files/spec.md`
- `docs/design/components/client-workspaces/spec.md`
- `docs/design/components/ui-shell/spec.md`
- 后端只读：`agent-flow-orchaster` 的 `docs/works/2026-12-17-client-workspace-management/ui-handoff.md`、`docs/design/components/http-gateway/spec.md` §5.10、`src/components/client-workspace/*`；`agent-flow-client` 的 `docs/design/contracts/client-workspace-files-v1.md`

## 已确认（2026-12-19 交互评审，已冻结）

- 升级现有 Harness 管理为客户端节点入口；不新增独立 client 实体。导航与页面标题使用「客户端节点」。
- 新增「基础配置 / 工作区」注册页；客户端节点详情内保留本节点工作区列表，列表行可跳到浏览态，区块可跳到注册页。
- 布局采用方案 B：注册列表 + 独立的全宽目录浏览页。
- 工作区页只按 client 查看：必须先选择客户端节点，不提供「全部客户端」，不做跨 client 汇总。
- 探索态必须能阅读文件，行为与现有运行文件视图一致（Markdown、代码/文本、二进制、截断、全屏阅读）。
- 本轮一并设计 client 绑定与发起运行时的已登记工作区选择。
- 详情与编辑都不使用右侧抽屉；节点详情为独立页。
- 旧 MOCK 工作区页面不删除，新的 live 工作区入口取代其可见导航位置。
- 节点详情工作区行只做「浏览」跳转；解除登记只在工作区注册页。
- 节点详情编辑使用居中弹窗；发起运行在无本机历史时不自动用已登记工作区预填。

## 实现结果（2026-12-20）

- 共享边界：`shared/file-preview.js` 承载运行文件与客户端目录浏览共用的文件头、Markdown/文本/二进制/截断渲染；运行文件的全窗口仍由弹层宿主切换，客户端目录浏览由页面宿主切换固定阅读层。`SCN-0021` 15/15 回归通过。
- `npm run test:client-workspaces`：14/14（SCN-0028 5/5、SCN-0029 5/5、SCN-0030 4/4）。
- `npm run test:scenarios`：106/106；`npm run test:mock-pages`：22/22；`npm run test:smoke`：16/16；`npm run test:observability`：15/15。
- `tools/verify-user-menu.js`（本地应用 + 测试 fake B1/B3）：16 页 shell + 用户区交互 53/53。
- `SCN-0024` 的图片发起 setup 补填必填工作区路径（该断言自默认路径取消后未同步），6/6 通过；未改变业务实现或断言目标。
- 测试资源竞争下曾出现 SCN-0004 模态按钮点击超时；单场景与无并行全量重跑通过，最终 106/106。
- 真实 dev 环境走查（2026-12-20）：临时 Harness 绑定/换绑/解绑/删除；真实 client 临时目录新建、Markdown 阅读、全屏阅读、一级子目录、登记/浏览/解除；真实发起运行选择器读取并选中临时登记路径。临时数据均已清理，原 `chenlong-mac-01` 绑定未改动。

## 真实 dev 环境走查（2026-12-20，已完成）

1. 临时 Harness：真实 UI 注册 → 绑定 client A → 换绑 client B → 解绑 → 删除；凭据不回显，换绑弹窗预填 id、不预填凭据。临时记录已删除。
2. 真实 client `chenlong-mac-01`：真实 UI 在 `/tmp` 新建临时目录、读取 Markdown、进入/退出全屏、新建一级子目录、登记为临时工作区、从注册页进入浏览、解除登记；临时工作区与目录已清理。当前 dev 仅保留原 Harness `chenlong-mac-01`，工作区 0 条。
3. 真实发起运行选择器：通过 UI 临时登记 `/tmp`，真实发起运行弹窗的「已登记工作区」读到并选中；取消弹窗不提交，运行总数不变；已解除登记。真实运行提交的开销与副作用不在本轮展开，提交体与 `workspacePath` 由 SCN-0030 场景守。
4. 清理：临时 Harness、临时 clientId/token、临时工作区记录、临时目录与测试运行均未保留；原 Harness 绑定未改动。
