---
layer: design
module: client-workspaces
component: CMP-client-workspaces
requirement: REQ-0040
scenario: SCN-0029
status: active
updated: 2026-12-26
---

# 客户端工作区（注册与目录浏览）

> 导航：运行与运营 / 工作区　|　形态：注册列表 + 独立目录浏览页　|　前置：`design/components/harnesses/spec.md`、`design/components/run-files/spec.md`

## 0 模块卡

> 追溯：`REQ-0040` / `SCN-0029`（verified，Playwright 11 条）；`REQ-0048` / `SCN-0035`（导航移入运行与运营、默认选中可用客户端，更新 `SCN-0029-T1`）。

- 状态：active（2026-12-20 实现并验证；2026-12-22 随 `REQ-0043` 接入共享代码高亮、行号与 Mermaid 渲染；2026-12-23 随 `REQ-0044` 接入 `API-70` 图片预览，随 `REQ-0046` 增加当前文件下载）
- 单元 / 层：组件 / L2 页面组件（注册列表 + 目录浏览两个页面入口）
- 业务价值：为研发人员提供 client 上可执行目录的登记、发现与只读探索；没有它，发起运行只能手填绝对路径，登记的工作区也没有维护入口。
- 负责 / 不负责：负责按选中的 client 列出、登记、解除已登记工作区；进入 client 可读目录逐层浏览；只读预览文本/Markdown 与代码（语法高亮、行号）、Mermaid 图、受支持图片；下载当前可完整读取的文本/图片；新建一级空目录；把当前目录登记为工作区；目录与文件视图的加载、空态、错误态与全屏阅读。不负责 client 绑定与节点详情（`CMP-harnesses`）、运行启动与路径选择器（`CMP-instances`）、client HTTP 传输与错误映射（编排侧 client-workspace 组件 / BFF）、文件写入/删除/上传、二进制与截断文本下载、git 与容器布局校验、目录索引与搜索。
- 内部逻辑：注册列表只按 client 查看：URL 未带 `clientId` 时默认选中按 `/harnesses` 返回顺序第一个可用节点（已绑定 client、`enabled=true` 且 `health='online'`，由 `shared/client-nodes.js` 判定），加载其已登记工作区并把 `clientId` 同步到 URL；无可用节点时保持未选择提示、不发 `API-63`、不加载其他 client。也可手动选择任一已绑定 client（含离线/停用）；URL 显式 `clientId` 优先。选择后只加载当前 client，切换时清空上一个 client 的列表与搜索。浏览页按 `clientId` 与可选绝对路径进入；从 home 开始，位置栏接受绝对 POSIX 路径，面包屑/刷新/主目录更新当前目录；文件列表懒加载，文件按 `README.md`、普通文本、二进制、图片、截断显示，文本/代码/Markdown 经 `shared/file-preview` 渲染并在插入后调用 `enhanceFilePreview` 补齐代码高亮、行号与 Mermaid，失败保留源码并提示；受支持图片通过 `fileRawUrl(clientId, path)` 让浏览器直接加载 `API-70`，`<img>` 失败时才诊断错误响应；文件头「下载」对完整文本生成 Blob、对图片点击时 fetch raw URL，二进制与截断文本禁用并说明；`symlink` 读失败（415）时回退为目录列表。当前目录已在已加载工作区记录中时登记按钮显示「已登记」并禁用；列表不可用时允许提交、由服务端校验重复。工作区列表每行提供「运行队列」链接，携带当前 `clientId` + `workspacePath` 跳转 `run-queue.html`；目录浏览页在当前有客户端与路径时提供「运行队列」按钮，跳转当前目录的队列；登记只提交 `{name, path}`，不检查目录是否存在；工作区名称/路径唯一；新建目录只创建当前目录下的一级空目录；解除登记二次确认且明确「只解除登记，不删除目录」；目录内容与工作区列表只在页面内存中存在。
- 数据所有权：业务数据由编排侧拥有——工作区记录经 `API-63`–`API-65` 读写，目录/文本/建目录经 `API-66`–`API-68` 读取或创建，图片原始字节经 `API-70` 读取；本组件不落盘文件内容、不缓存目录条目、不写 localStorage/sessionStorage、不写 `MOCK`；页面仅持有当前 client、当前路径、选中文件与加载错误等内存态。
- 公开契约：入口 `pages/client-workspaces.html?clientId=`（`clientId` 可缺省，缺省默认选中第一个可用客户端节点；无可用节点时显示选择提示）与 `pages/client-workspace-explorer.html?clientId=&path=`；操作 `CMP-client-workspaces#list`、`#browse`、`#open-directory`、`#read-file`、`#read-image`、`#download-file`、`#create-directory`、`#register`、`#unregister`、`#fullscreen-read`、`#open-run-queue`；不变量：同一时刻只查看一个 client，不提供「全部客户端」汇总；空目录与不可用（client 未连接/无能力/权限不足）必须区分；默认选择只影响初始选中，可用节点 = 已绑定 client、已启用且 `health='online'`，按 `/harnesses` 返回顺序取第一个；URL 显式 `clientId` 优先（离线/停用节点仍可手选）；无可用节点时不自动选择、不请求 `API-63`；选择变化时同步 URL；目录和文本只读；解除登记不删除 client 目录；登记不依赖 client 在线；全屏阅读只覆盖 100% 视口、文件列表可折叠、Esc 只退阅读层；「运行队列」入口只拼 URL 跳转，不在本组件取队列或取消运行。
- 依赖：`DF`（外壳、表格、弹层、字段、Toast、空态等）、`assets/js/client-workspaces/data.js`（API-63–API-70 的唯一数据入口）、`assets/js/client-workspaces/paths.js`（路径校验与拼接）、`assets/js/client-workspaces/file-view.js`（目录浏览与预览视图）、`shared/client-nodes.js`（可用客户端节点判定与默认选择）、`shared/file-preview.js`（与运行文件共用的 Markdown/代码/Mermaid/图片/文本/二进制/截断渲染）、`shared/markdown.js`、`shared/syntax-highlight.js`、`shared/mermaid-render.js`、`shared/image-preview.js`、`shared/vendor-script.js`、`DEP-0002` highlight.js、`DEP-0003` mermaid（均按需加载）；不 import 其他页面组件。
- 冷热属性：冷（管理面与单个用户的交互式浏览）；不轮询、不后台刷新；失败快速显示原因并提供重试。
- 变化轴：client 文件协议的路径/限额与可浏览范围；工作区身份、归属与唯一性规则；注册列表和浏览视图的布局；文件预览类型（Markdown/代码/Mermaid/图片/二进制）与全屏阅读入口。
- 验证入口：`npm start` + `/pages/client-workspaces.html`、`/pages/client-workspaces.html?clientId=<clientId>`、`/pages/client-workspace-explorer.html?clientId=<clientId>&path=<绝对路径>`；场景 `SCN-0029`、`SCN-0035`；`SCN-0031` T1/T3 覆盖工作区列表与目录浏览页的「运行队列」入口；`npm run test:client-workspaces`、`node tools/verify-m1-scenarios.js SCN-0035`、`npm run test:shared`。
- 验证计划：URL 无 `clientId` 时默认选第一个可用节点并加载工作区（跳过停用/离线/高负载/未绑定，同步 URL）；无可用节点时无工作区请求与列表；显式 `clientId` 优先（即使离线/停用）；手动清空后不显示列表；选中 client 的加载/失败/空态、搜索无结果、无绑定 client；切换 client 不混入上一个 client；目录浏览与面包屑/绝对路径；文本/Markdown/代码高亮与行号/Mermaid/图片/二进制/目录与文件截断预览；文本/图片下载与二进制/截断禁用；全屏阅读 100% 视口、列表折叠与 Esc；新建目录；登记当前目录、重复名称/路径字段冲突；解除登记确认与不删除目录；client 未连接、能力缺失、权限不足、文件不存在、父目录缺失、目录已存在、非法路径；未绑定 client 的节点不出现在选择器；client 离线时工作区列表、解除登记、手动登记仍可用。目录 2000 条截断由 fake B1 的 listing 标志验证。
- 预算：上限 120k token；当前组件源码 + 规格 + 测试约 100 KB（按字节折算约 26k token），低于上限。
- 单独运行：`npm start` 后访问上述入口；`node tools/verify-client-workspaces.js SCN-0029`。
- 删除测试：删除后 client 工作区无法登记、浏览或解除，发起运行失去已登记路径来源；复杂度会转移到节点页面与发起运行表单，因此保留为独立组件。
- 已知偏差：文件内容渲染使用 `shared/file-preview.js`，与运行文件视图共用 Markdown/代码/Mermaid/图片/文本/二进制/截断规则；代码高亮与 Mermaid 依赖用户批准的 `DEP-0002`/`DEP-0003`，按需加载，不进入页面首屏；图片预览使用 `API-70` raw URL，浏览器直接加载、失败时一次错误响应诊断，不支持 SVG；全屏阅读的宿主实现各自独立（运行文件由弹层宿主切 100% 视口，工作区由页面宿主切固定阅读层），交互断言分别由 `SCN-0021` 与 `SCN-0029-T2` 守住。目录不提供递归树或搜索；工作区没有改名/更新接口；仅下载当前完整文本/图片，二进制与截断文本禁用；`workspace-files` 能力不体现在 Harness DTO 中，只能用目录接口的 `client_unsupported` 反馈，不能按 Harness 健康状态推断；旧 `CMP-workspaces` 的 MOCK 演示页仍保留为隐藏入口，不承担 client 工作区管理。

## 1 定位与边界

工作区是 client（执行节点）上登记的目录元数据，不是运行实例，也不是 git 仓库配置。登记后的路径仍通过现有 `workspacePath` 进入发起运行；目录中的文件只读查看，不在本组件内修改。

## 2 交互归属

- 注册列表、目录浏览、文件预览、新建目录、登记与解除登记的实现入口是 `pages/client-workspaces.html`、`pages/client-workspace-explorer.html` 与 `assets/js/client-workspaces/*`；行为以本规格和 SCN-0029 为准。
- 节点详情中的工作区列表与「管理工作区」入口归 `CMP-harnesses`；发起运行中的已登记工作区选择归 `CMP-instances`；双方只通过页面 URL 与工作区数据接口协作，不互相 import 页面代码。
