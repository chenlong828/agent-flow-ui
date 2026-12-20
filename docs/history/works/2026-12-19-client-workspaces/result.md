---
layer: history
module: global
status: frozen
updated: 2026-12-20
procedure: 2026-12-19-client-workspaces
---

# 工序结果：客户端节点绑定与工作区管理

## 1 结论

`REQ-0040` / `REQ-0041` 已交付：客户端节点详情改独立页并接入 client 绑定；新增按 client 查看的 live 工作区注册页与目录/文件浏览页；发起运行工作区路径选择器增加「已登记工作区」分组。自动化验证与真实 dev 环境走查均通过，测试数据已清理。代码提交：`c1255f5`（实现与测试）、`86e8147`（设计与文档同步）、`e0aac78`（clientId 文案统一）。

## 2 实现与文件

- 客户端节点：`pages/harness-detail.html`、`assets/js/pages/harness-detail.js`；`assets/js/pages/harnesses.js`、`assets/js/api.js`、`assets/js/ui.js`、相关 CSS。
- 工作区：`assets/js/client-workspaces/{data,paths,file-view}.js`、`pages/client-workspaces.html`、`pages/client-workspace-explorer.html` 及页面 JS。
- 发起运行：`assets/js/pages/instances.js` 的已登记工作区分组。
- 共享预览：`assets/js/shared/file-preview.js`，`assets/js/run/views/files.js` 改为复用；运行文件全屏宿主行为不变。
- 测试与夹具：`tools/verify-client-workspaces.js`、`tools/fake-client-workspaces.js`、`tools/fake-b1.js`、`tests/shared/client-workspaces.test.js`、`tools/verify-mock-pages.js`、`tools/verify-user-menu.js`、`tools/check-architecture.js`。

## 3 验收对照

- `SCN-0028`：5/5（独立详情、client 绑定/换绑/解绑、工作区入口、冲突与删除提示）。
- `SCN-0029`：5/5（工作区注册列表、目录浏览、Markdown/文本/二进制/截断、全屏阅读、新建目录、登记/解除、错误态）。
- `SCN-0030`：4/4（已登记工作区选择、历史隔离、不自动登记、API-63 失败/空态/无可用 Harness）。
- 组件规格、架构地图、场景文档、UI 外壳导航、README 与需求状态已同步；`REQ-0040` / `REQ-0041` 为 `delivered`，三个场景为 `verified`。

## 4 验证记录

- `npm test` 全量通过：新增场景 14/14、既有业务场景 106/106、页面冒烟 16/16、MOCK 门禁 22/22、观测回归 15/15；随后仅统一 `clientId` 文案，复跑新增场景与全页冒烟通过。
- `tools/verify-user-menu.js`（本地应用 + 测试 fake B1/B3）：16 页 shell + 用户区交互 53/53。
- `SCN-0024` 图片发起用例补填必填工作区路径后 6/6；未改变业务实现或断言目标。
- 测试资源竞争下曾出现 SCN-0004 模态按钮点击超时；单场景与无并行全量重跑通过。

## 5 真实 dev 环境走查（2026-12-20）

真实环境：PG、orchaster `:3101`、UI `:3001`、client 观测面 `:17891`；原 Harness `chenlong-mac-01` 绑定 clientId `chenlong-mac-01` 且在线。

- 临时 Harness：真实 UI 注册、绑定 client A、换绑 client B、解绑、删除；凭据不回显，换绑预填 clientId、不预填凭据。
- 真实 client 文件面：在 `/tmp` 新建临时目录、写入/读取 Markdown、全屏阅读并退出、新建一级子目录、登记为临时工作区、注册页「浏览」进入、解除登记。
- 发起运行选择器：临时登记 `/tmp` 后，真实发起运行弹窗的已登记工作区读到并选中；取消不提交，运行总数不变。
- 清理结果：临时 Harness 删除；临时工作区解除登记；`/tmp` 临时目录删除；未创建测试运行；dev 当前只剩原 Harness（1 个，工作区 0 条）；原 client 绑定未改动。

## 6 残留与边界

- 未在真实环境提交运行，以避免执行真实节点与产生运行记录；真实运行提交体、`workspacePath` 与历史行为由 `SCN-0030` 自动化覆盖。
- 真实 dev 使用 `EXECUTOR_AUTH=off` 自动登记，因此原 Harness 的凭据为空；凭据写入/轮换写入路径通过临时 Harness 的 API-41 走查验证。
- 未对第二台物理 client 做走查；client 目录浏览/读取/建目录均已通过真实 client 验证。
- Safari 人工走查仍为既有发布门禁，不在本工序范围。
