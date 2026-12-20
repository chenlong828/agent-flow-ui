---
layer: design
module: instances
status: verified
flow: instances
scenario: SCN-0030
execution: playwright
updated: 2026-12-20
---

# SCN-0030 发起运行选择已登记工作区

> 状态：verified（2026-12-20）。历史工序与交互设计见 `history/works/2026-12-19-client-workspaces/interaction-design.md`。

## 入口

- `CMP-instances/assets/js/pages/instances.js#mountLaunchForm`
- `CMP-instances/assets/js/pages/instances.js#mountWorkspacePicker`
- `CMP-instances/pages/instances.html#page-body`（发起运行弹窗的工作区路径字段）

## 运行序

1. 打开「发起运行」，选择已绑定 `clientId` 且启用的 Harness；工作区路径选择器按该 Harness 的 `clientId` 读取 `GET /clients/{clientId}/workspaces`，同时读取该 `clientId` 的本机最近路径历史。
2. 路径选择器分两组：上组「已登记工作区」列出名称与绝对路径；下组「最近使用」列出本机历史，历史项保留单条删除。点选任一项只填入输入框，不提交；仍可手输绝对路径。
3. 切换 Harness 时重新读取对应 client 的已登记工作区，并沿用现有「把输入框改写为该节点最近一条历史路径、无历史则清空」的行为；不得把上一个 client 的已登记工作区或历史混入当前列表。
4. 提交仍调用既有启动接口，请求体只带 `workspacePath`，不新增 `workspaceId`；成功后仍把路径记入当前 `clientId` 的本机最近历史，不把未登记路径自动写入工作区注册表。
5. 失败路径：`API-63` 失败时在路径选择器内显示错误与重试，历史、手输和提交仍可用；该 client 没有已登记工作区时显示空态并给出「去管理工作区」入口；没有可用 client 时沿用现有「未绑定 client」提示；不因为列表加载失败而阻止发起运行。

## 不可变引用

- 现有 `POST /api/v1/workflows/{id}/runs` 请求体的 `workspacePath` 字段与启动校验；不改变启动接口。
- `GET /api/v1/clients/{clientId}/workspaces` 的只读语义；不写入、不登记、不修改工作区记录。
- `CMP-instances` 的现有发起运行表单、本机历史偏好键与成功后写入行为（`REQ-0035` / `SCN-0004` T17/T18）；工作流按最近成功发起排序、默认带出最近路径、历史每节点最多 10 条、单条删除只改历史不改输入框。
- Harness 下拉只列 `enabled && clientId`；路径字段仍为绝对路径输入，不改成工作区 ID 下拉。

## 测试

执行层：Playwright WebKit + fake B1/B3 测试替身；`node tools/verify-client-workspaces.js SCN-0030`。最近一次执行：2026-12-20，4/4 通过。

| ID | 类型 | 断言 | 对应脚本 |
|---|---|---|---|
| SCN-0030-T1 | 正 | 选择已绑定 Harness 后，路径选择器出现该 `clientId` 的已登记工作区；点选一条后输入框填入其 `path`，提交体中的 `workspacePath` 等于该路径 | `tools/verify-client-workspaces.js#scn0030T1` |
| SCN-0030-T2 | 正 | 选择器同时展示已登记工作区与本机最近路径；删除历史只影响历史；仍可手输绝对路径；切换 Harness 后列表与历史按新 `clientId` 隔离 | `tools/verify-client-workspaces.js#scn0030T2` |
| SCN-0030-T3 | 正 | 提交未登记的路径不被写入工作区注册表；成功后只在对应 `clientId` 的本机历史中置顶记录，既有历史键行为不变 | `tools/verify-client-workspaces.js#scn0030T3` |
| SCN-0030-T4 | 反 | `API-63` 失败时选择器显示错误与重试，本机历史与手输仍可用且可提交；无已登记工作区时显示空态与管理工作区入口；无可用 Harness 时提交不可用 | `tools/verify-client-workspaces.js#scn0030T4` |
