---
layer: design
module: client-workspaces
component: CMP-client-workspaces
requirement: REQ-0040
scenario: SCN-0029
status: planned
updated: 2026-12-19
---

# 客户端工作区（注册与目录浏览）

> 导航：基础配置 / 工作区　|　形态：注册列表 + 目录浏览两个页面入口（计划）　|　前置：`design/components/harnesses/spec.md`、`design/components/run-files/spec.md`
>
> 状态：planned（2026-12-19 交互设计评审稿；尚无源码与测试，入口、契约与布局以评审确认后为准）。

## 0 模块卡

- 状态：planned
- 单元 / 层：组件 / L2 页面组件（注册列表 + 目录浏览两个页面入口）
- 业务价值：为研发人员提供 client 上可执行目录的登记、发现与只读探索；没有它，发起运行只能手填绝对路径，登记的工作区也没有维护入口。
- 负责 / 不负责：负责按 client 列出、登记、解除已登记工作区；进入 client 可读目录逐层浏览；只读预览文本/Markdown 文件；新建一级空目录；把当前目录登记为工作区；目录与文件视图的加载、空态、错误态与全屏阅读。不负责 client 绑定与节点详情（`CMP-harnesses`）、运行启动与路径选择器（`CMP-instances`）、client HTTP 传输与错误映射（编排侧 client-workspace 组件 / BFF）、文件写入/删除/上传/下载、git 与容器布局校验、目录索引与搜索。
- 内部逻辑：工作区页只按 client 查看，未选择客户端节点时不请求 `API-63`，不加载其他 client；选择后才加载当前 client。登记只提交 `{name, path}`，不检查目录是否存在；路径为绝对 POSIX 路径；同一 client 下名称与路径各唯一；目录浏览按绝对路径逐层加载，路径输入框接受绝对路径；文件面板只读，文本最多展示 client 返回的 1 MiB 窗口，二进制只展示元数据，列表超过 2000 条或文本被截断时展示提示；新建目录只创建当前目录下的一级空目录；解除登记二次确认且明确「只解除登记，不删除目录」；目录内容与工作区列表只在页面内存中存在。
- 数据所有权：业务数据由编排侧拥有——工作区记录经 `API-63`–`API-65` 读写，目录/文本/建目录经 `API-66`–`API-68` 读取或创建；本组件不落盘文件内容、不缓存目录条目、不写 localStorage/sessionStorage、不写 `MOCK`；页面仅持有当前 client、当前路径、选中文件与加载错误等内存态。
- 公开契约：计划入口 `pages/client-workspaces.html`（注册列表，`clientId` 可缺省，缺省时先选择客户端节点）与 `pages/client-workspace-explorer.html?clientId=&path=`（目录浏览）；操作 `CMP-client-workspaces#list`、`#browse`、`#open-directory`、`#read-file`、`#create-directory`、`#register`、`#unregister`、`#fullscreen-read`；不变量：同一时刻只查看一个 client，不提供「全部客户端」汇总；空目录与不可用（client 未连接/无能力/权限不足）必须区分；目录和文本只读；解除登记不删除 client 目录；登记不依赖 client 在线；文件预览与全屏阅读的行为与 `CMP-run-files` 保持一致。
- 依赖：`DF`（外壳、表格、弹层、字段、Toast、空态等）、`shared/markdown`（Markdown 预览）、客户端工作区数据入口（实现阶段确定，页面不直接 `fetch`）、按需复用 `CMP-run-files` 的预览与全屏阅读约定；不 import 其他页面组件。
- 冷热属性：冷（管理面与单个用户的交互式浏览）；不轮询、不后台刷新；失败快速显示原因并提供重试。
- 变化轴：client 文件协议的路径/限额与可浏览范围；工作区身份、归属与唯一性规则；注册列表和浏览视图的布局；文件预览类型与全屏阅读入口。
- 验证入口：计划 `npm start` + `/pages/client-workspaces.html`、`/pages/client-workspaces.html?clientId=<clientId>`、`/pages/client-workspace-explorer.html?clientId=<clientId>&path=<绝对路径>`；场景 `SCN-0029`；实现阶段接入 Playwright 场景验证。
- 验证计划：先选择 client 才加载工作区、未选择时无工作区请求与列表、切换 client 不混入上一个 client 的数据；选中 client 的加载/失败/空态、搜索无结果、无绑定 client；目录浏览与面包屑/绝对路径；文本/Markdown/二进制/截断预览；全屏阅读；新建目录；登记当前目录、重复名称/路径冲突；解除登记确认与不删除目录；client 未连接、能力缺失、权限不足、文件不存在、路径不存在等错误不显示为空目录。
- 预算：上限 120k token（源码 + 规格 + 测试）；当前仅规格，约 4 KB。
- 单独运行：实现后 `npm start` 后访问上述页面；当前阶段无独立运行入口。
- 删除测试：删除后 client 工作区无法登记、浏览或解除，发起运行失去已登记路径来源；复杂度会转移到节点页面与发起运行表单，因此保留为独立组件。
- 已知偏差：当前仅有已冻结的交互设计，无源码与测试；布局已选「注册列表 + 全宽目录浏览页」，页面入口与是否抽取共享文件浏览视图在实现阶段确定；旧 `CMP-workspaces` 仍保留为隐藏的 MOCK 演示页，不承担 client 工作区管理。

## 1 定位与边界

工作区是 client（执行节点）上登记的目录元数据，不是运行实例，也不是 git 仓库配置。登记后的路径仍通过现有 `workspacePath` 进入发起运行；目录中的文件只读查看，不在本组件内修改。

## 2 交互归属

- 注册列表、目录浏览、文件预览、新建目录、登记与解除登记的最终交互以 `works/2026-12-19-client-workspaces/interaction-design.md` 的评审结论为准。
- 节点详情中的工作区列表与「管理工作区」入口归 `CMP-harnesses`；发起运行中的已登记工作区选择归 `CMP-instances`；双方只通过页面 URL 与工作区数据接口协作，不互相 import 页面代码。
