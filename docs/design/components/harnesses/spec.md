---
layer: design
module: harnesses
component: CMP-harnesses
requirement: REQ-0040
scenario: SCN-0028
status: active
updated: 2026-12-20
---

# 客户端节点（Harness 管理）

> 导航：资产与注册 / 客户端节点　|　形态：列表 + 独立详情页 + 编辑/绑定弹窗　|　前置：`design/components/ui-shell/spec.md`、`design/components/client-workspaces/spec.md`

## 0 模块卡

> 追溯：`REQ-0007` / `SCN-0007`（列表、注册、启停、删除）；`REQ-0040` / `SCN-0028`（独立详情、client 绑定、工作区入口）。

- 状态：active
- 单元 / 层：组件 / L2 页面组件（列表 + 节点详情两个页面入口）
- 业务价值：为平台运维者提供执行设施的注册、健康与配额管理，以及执行节点（client）的绑定和本节点工作区入口；没有它，节点无法登记，工作区也没有客户机归属与入口。
- 负责 / 不负责：负责 Harness 列表（统计卡、表格、client 归属提示）、独立节点详情页、client 绑定/换绑/解绑、本节点已登记工作区列表与跳转、注册弹窗、编辑弹窗、启停与删除；不负责节点图的 Harness 选择与标签匹配（`CMP-workflow-editor`）、运行调度（`CMP-instances`）、工作区登记与文件浏览的具体页面（`CMP-client-workspaces`）、工具绑定（`CMP-tools`）、密钥绑定（`CMP-keys`）、外壳与公共组件（`CMP-ui-shell`）。
- 内部逻辑：在线=`enabled && health==='online'`、离线=`health==='offline'`、停用=`!enabled`；列表名称下显示 `client clientId` 或「未绑定 client」；详情异步加载 `GET /harnesses/{id}` 后展示节点信息；已绑定 client 时读取 `API-63` 展示本节点工作区，未绑定则不请求；`API-63` 失败只影响工作区块；绑定/换绑调用 `API-41`（`clientId + token`），解绑用 `clientId:null`；凭据只作为密码输入提交，不在页面回显；换绑弹窗预填 `clientId`、不预填凭据；编辑使用居中弹窗，更新不提交 `enabled`，启停单独走 `PATCH /enabled`，删除后回列表；工作区块「管理工作区」带 `clientId` 跳到工作区注册页，行「浏览」跳到目录浏览页；解绑/删除确认提示工作区记录不会删除。
- 数据所有权：页面状态直接保存 B1 `HarnessListItem` / `HarnessDetail` DTO；列表 `GET /harnesses`、详情 `GET /harnesses/{id}`、创建 `POST`、更新 `PUT`、启停 `PATCH /enabled`、绑定/解绑 `PATCH /client`（`API-41`）、删除 `DELETE` 均经 `API`；工作区列表经 `client-workspaces/data` 读取 `API-63`，只读展示、不写工作区记录；不读 `MOCK`，不建第二套视图模型，不写 localStorage。`If-Match` 由 API 层从 revision 派生。
- 公开契约：入口 `pages/harnesses.html`、`pages/harness-detail.html?id=<harnessId>`；操作 `CMP-harnesses#list`、`#register`、`#detail`、`#edit`、`#bind-client`、`#unbind-client`、`#workspaces`、`#toggle`、`#delete`；不变量 ①详情不得再使用右侧抽屉；②统计卡与表格行同源：在线=`enabled && health==='online'`，离线=`health==='offline'`，停用=`!enabled`，总数取 `page.total`；③创建必填 `name/kind/address/accessMode/concurrencyMax/queuePolicy`，并发上限为正整数；④更新 `PUT` 全量字段但不提交 `enabled`，绑定的 `clientId`/`clientToken` 只经 `API-41` 修改；⑤凭据不回显；⑥工作区记录不随解绑/删除删除；⑦工作区请求失败不拖垮节点详情；⑧删除被引用设施由 B1 返回 409 并提示。
- 依赖：`DF`（`renderShell`、`modal`、`table/empty/statRow/statCard`、`tag/dot/icon/esc`、`relTime`、`toast`）、`API`、`client-workspaces/data`（只读工作区列表）；不依赖 `MOCK` 或其他页面组件。
- 冷热属性：冷（管理面；健康状态由 B1 返回，不做本地探测；工作区只读加载一次，无轮询）。
- 变化轴：B1 健康/心跳字段与引用规则；client 绑定与工作区归属关系（`clientId` 的唯一性、换绑/解绑、工作区按 client 隔离）。
- 验证入口：`npm start` + `/pages/harnesses.html`、`/pages/harness-detail.html?id=h-build01`；`node tools/verify-m1-scenarios.js SCN-0007`；`node tools/verify-client-workspaces.js SCN-0028`；`npm run test:smoke`；真实 B1 读写由 `BASE_URL=... node tools/verify-b1-pages.js` / `verify-b1-writes.js` 覆盖。
- 验证计划：列表统计/注册/启停/删除→SCN-0007 T1–T4；独立详情/绑定/工作区入口/删除提示→SCN-0028 T1–T5；结构→`smoke-test`；真实 B1→`test:b1-pages/writes`。
- 预算：`harnesses.js` 约 23 KB + `harness-detail.js` 约 23 KB + 两个 HTML 约 5 KB + 本规格约 8 KB；上限 120k token，远低于上限。
- 单独运行：`npm start` → `/pages/harnesses.html`；`node tools/verify-client-workspaces.js SCN-0028`。
- 删除测试：删除后执行设施无法注册、查看、绑定 client、启停与删除，调度池失去管理入口，故保留为独立组件。
- 已知偏差：B1 不提供当前任务数/任务列表/心跳历史，页面不展示这些字段；`health`/`lastHeartbeatAt` 由 B1 返回，未做本地探测；B1 返回的 `clientToken` 只用于判断「凭据已设置」，页面不回显/不提供复制；绑定弹窗的 `clientId` 与凭据仍由 operator 手输，B1 不提供生成凭据端点；工作区列表不在节点详情内解除登记，写操作统一在工作区页；旧 MOCK 工作区页不参与本组件。

## 1 页面定位

执行节点与执行设施的注册入口（PPT P5 四类 Harness）：承载能力标签、健康状态与并发配额，也是 client 节点与工作区归属的入口。一个已绑定的 client 才能查看和管理该节点的 client 工作区。

## 2 列表页

- 统计卡：总数/在线/离线/停用，由 DTO 的 `enabled` 与 `health` 计算。
- 表格名称列：状态点 + Harness 名称；下方显示 `client clientId` 或「未绑定 client」。
- 表格其余列：类型、接入地址、接入方式、能力标签、健康、最近心跳、并发上限、操作（详情/编辑/启用或停用/删除）。
- 点击名称或「详情」跳到独立详情页；「编辑」打开居中弹窗；注册弹窗保留「注册 Harness」。

## 3 节点详情页

- 页头：节点名称、类型与接入地址、「编辑」「停用/启用」「删除」；页面顶部有返回客户端节点列表的入口。
- client 绑定卡：已绑定时显示 `clientId`、凭据状态与「换绑」「解绑」；未绑定时显示说明与「绑定 client」。
- 工作区卡：标题显示工作区数量（加载成功后），右侧「管理工作区」；已绑定 client 时列出名称、绝对路径、登记时间与「浏览」；未绑定、加载中、失败、空列表分别展示对应状态；`API-63` 失败只在卡内展示错误与重试。
- 基本信息与能力标签/配额卡：字段来自 Harness DTO；不显示 B1 没有的任务数/心跳历史。
- 跳转：工作区块「管理工作区」→ `client-workspaces.html?clientId=<clientId>`；行「浏览」→ `client-workspace-explorer.html?clientId=<clientId>&path=<绝对路径>`。

## 4 弹窗

| 弹窗 | 字段 | 规则 |
|---|---|---|
| 编辑 | 名称、类型、接入地址、接入方式、描述、能力标签、并发上限、排队策略 | 保存走 `PUT` + `If-Match`；不提交 `enabled`、`clientId`、`clientToken` |
| 绑定/换绑 client | `clientId`、凭据（密码） | `clientId` 1–64 字符、凭据 1–128 字符，均不得含空白/控制字符；一次提交 `clientId` 与凭据；409 `binding_conflict` 保留弹窗并提示；换绑预填 `clientId`、不预填凭据 |
| 解绑 | 二次确认 | 提示不再接收任务、工作区列表不可见、记录不会删除、重新绑定同一 clientId 后可继续访问 |
| 删除节点 | 二次确认 | 保留原有引用/未结束运行提示；已绑定 client 时补充「工作区记录不会随节点删除」 |

## 5 状态与空态

- 无节点：空态「注册第一台 Harness，Agent 将在此执行任务」。
- 列表加载中/失败（重试）、离线设施行置灰。
- 详情加载中/不存在（返回列表）；工作区块未绑定、加载中、失败（重试）、空状态。
- 删除确认被工具或未结束运行引用时，按 409 `referenced` 提示并保留数据，不自动取消运行。

## 6 B1 数据契约

- `HarnessListItem` / `HarnessDetail`：`id,name,kind,address,accessMode,description,concurrencyMax,queuePolicy,tags,enabled,clientId,clientToken,health,lastHeartbeatAt,toolCount,revision,createdAt,updatedAt`；`clientToken` 仅在详情返回。
- 创建/更新 body 不提交 `enabled`、`clientId`、`clientToken`；启停与删除必须带 `If-Match`；绑定/解绑只走 `PATCH /harnesses/{id}/client`（`API-41`）。
- 工作区列表只读 `GET /api/v1/clients/{clientId}/workspaces`（`API-63`），不依赖 client 在线。
