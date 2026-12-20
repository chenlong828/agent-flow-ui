---
layer: design
module: harnesses
status: verified
flow: harness-pool
scenario: SCN-0028
execution: playwright
updated: 2026-12-20
---

# SCN-0028 客户端节点独立详情与 client 绑定

> 状态：verified（2026-12-20）。历史工序与交互设计见 `history/works/2026-12-19-client-workspaces/interaction-design.md`。

## 入口

- `CMP-harnesses/assets/js/pages/harnesses.js#render`
- `CMP-harnesses/pages/harnesses.html#page-body`
- 计划实现后新增：`CMP-harnesses/assets/js/pages/harness-detail.js#init`、`CMP-harnesses/pages/harness-detail.html#page-body`

## 运行序

1. 在客户端节点列表点击节点名称或「详情」，进入独立的节点详情页（`harness-detail.html?id=<harnessId>`），不再打开右侧详情抽屉；页面读取 `GET /harnesses/{id}`，展示名称、状态、健康、最近心跳、类型、接入地址、接入方式、描述、能力标签、并发上限、排队策略、引用工具数、创建/更新时间等既有字段。
2. 详情页显示 client 绑定状态：已绑定时显示 `clientId` 与「凭据已设置」，提供「换绑」「解绑」；未绑定时显示「未绑定 client」与「绑定 client」。绑定/换绑在弹窗中输入 `clientId` 与凭据，`PATCH /harnesses/{id}/client` 成功后用响应刷新详情；解绑要求二次确认，成功后将详情与工作区区块切回未绑定态。
3. 详情页加载工作区列表：已绑定 client 时 `GET /clients/{clientId}/workspaces`，展示名称、绝对路径、登记时间与「浏览」；区块提供「管理工作区」入口，跳到工作区注册页并带当前 client 筛选；工作区列表不展示注册表之外的推导数据。
4. 详情页仍有「编辑」「停用/启用」「删除」。编辑改为居中弹窗，不恢复右侧抽屉；删除/解绑确认中说明工作区记录不会随节点解绑或删除而清理，重新绑定同一 clientId 后仍可见。
5. 失败路径：未绑定 client 时不请求工作区列表，显示「绑定 client 后才能管理该节点的工作区」；`API-63` 失败只在工作区区块显示错误与重试，节点详情其余信息仍可用；绑定/换绑 `409 binding_conflict` 时保留弹窗与已有输入并提示冲突，不回显凭据值；无有效 `If-Match` 或 `404` 按既有错误提示，不把节点页整页置错。

## 不可变引用

- `HarnessListItem` / `HarnessDetail` 字段与 `GET /api/v1/harnesses/{id}` 契约；`clientId` 与 `clientToken` 仅经 `PATCH /api/v1/harnesses/{id}/client`（`API-41`）修改，不能经 `POST` / `PUT` 提交。
- `API-63` 返回 `{items: Workspace[]}`；`Workspace` 为 `{id, clientId, name, path, createdAt, createdBy}`。
- 工作区记录不随 Harness 解绑、换绑或删除迁移、清理；`clientId` 未绑定 Harness 时工作区接口返回 404。
- 现有 SCN-0007 的注册、启停、删除与健康展示断言不变；节点详情改为独立页不改变列表的既有操作语义。
- `DF` 的弹窗、字段、Toast 与外壳约定；不恢复右侧详情抽屉。

## 测试

执行层：Playwright WebKit + fake B1 测试替身；`node tools/verify-client-workspaces.js SCN-0028`。最近一次执行：2026-12-20，5/5 通过。

| ID | 类型 | 断言 | 对应脚本 |
|---|---|---|---|
| SCN-0028-T1 | 正 | 从节点列表进入独立详情页，页面不出现详情抽屉；展示节点信息、client 绑定状态与工作区区块；工作区行可进入目录浏览，`管理工作区` 带当前 client 跳到注册页 | `tools/verify-client-workspaces.js#scn0028T1` |
| SCN-0028-T2 | 正 | 未绑定节点显示「绑定 client」；填写 `clientId` 与凭据后绑定成功，显示 `clientId`、凭据不显示明文，并按新 client 加载工作区 | `tools/verify-client-workspaces.js#scn0028T2` |
| SCN-0028-T3 | 正 | 已绑定节点显示换绑/解绑；换绑弹窗预填 clientId、不预填凭据；解绑确认后工作区区块切到未绑定态；再次绑定同一 client 后原有工作区记录重新列出 | `tools/verify-client-workspaces.js#scn0028T3` |
| SCN-0028-T4 | 反 | 缺少凭据或绑定冲突时弹窗保留、显示错误且不泄漏凭据；`API-63` 失败时只在工作区块显示错误与重试，节点其余信息仍可用 | `tools/verify-client-workspaces.js#scn0028T4` |
| SCN-0028-T5 | 正 | 删除节点与解绑确认都提示「工作区记录不会删除」；取消不改变页面；确认删除后节点被移除而工作区记录仍保留 | `tools/verify-client-workspaces.js#scn0028T5` |
