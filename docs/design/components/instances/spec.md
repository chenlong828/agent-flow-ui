---
layer: design
module: instances
component: CMP-instances
requirement: REQ-0019
scenario: SCN-0004
status: active
updated: 2026-12-26
---

# 运行实例（列表 + 详情 + 运行队列，B4 live）

> 导航：运行与运营 / 运行实例、运行队列　|　形态：列表页 + 独立详情二级页 + 运行队列页　|　前置：`design/components/ui-shell/spec.md`、`design/components/run-data/spec.md`
>
> 列表/弹窗源码：`assets/js/pages/instances.js`；详情页源码：`assets/js/pages/instance-detail.js`；运行队列源码：`assets/js/pages/run-queue.js`（页面 `pages/run-queue.html`）；画布 `assets/js/run/views/run-canvas.js`；节点弹层片段 `assets/js/run/node-view.js`；发起弹窗附件栏 `assets/js/run/views/launch-inputs.js`；初始资料暂存队列 `assets/js/run/input-upload.js`；发起弹窗本机偏好 `assets/js/run/launch-prefs.js`；时间格式化 `assets/js/run/format.js`。

## 0 模块卡

> 追溯：`REQ-0019`（原 `REQ-0004`）/ `SCN-0004`（verified；Playwright 32 条，2026-12-22 同工作区多运行排队）；`REQ-0038`（文件全窗口阅读，服务 `SCN-0021-T14/T15`）；`REQ-0039`（列表提交内容摘要与两行条目，服务 `SCN-0004-T23–T26`）；执行中确认点见 `REQ-0026` / `SCN-0022`；图片初始资料（提交时上传）见 `REQ-0029` / `SCN-0024`；发起运行记住最近选择见 `REQ-0035`；同工作区多运行排队与人工等待调度见 `REQ-0042`；工作区运行队列页见 `REQ-0045` / `SCN-0031`；运行队列一级入口与默认选择见 `REQ-0048` / `SCN-0035`。

- 状态：active（2026-11-12 从 MOCK 原型切到 B4 `/runs` live）
- 单元 / 层：组件 / L2 页面组件（列表 + 详情 + 运行队列三个页面入口）
- 业务价值：运行观察者与操作者要能看见真实工作流跑到哪一步、失败在哪、并终止、做人工确认或让超时节点继续执行；没有它，工作流只能被定义，无法被观察、干预或审批。
- 负责 / 不负责：负责运行列表（状态 Tab/计数/耗时、提交内容单行摘要与两行条目）、运行队列（当前工作区 running+queued 真实顺序、运行/排队行勾选与行内终止、5s 轮询）、详情（快照轨迹图、节点状态/结论/日志下载）、发起运行（工作流 + Harness + 工作区路径 + 意图 + 可选图片初始资料）、终止、人工确认决策、历史运行快照展示、运行初始资料的只读缩略图；不负责工作流定义与画布编辑（`CMP-workflow-editor`）、B1 资产定义、运行状态机（后端运行编排服务）。
- 内部逻辑：列表一次取 `/runs?limit=200`（默认只取未隐藏运行，开启「显示已隐藏」时带 `hidden=all`）与 `/workflows?limit=200`，工作流名优先取 `RunSummary.workflowName`，缺省才在页面侧 join；Tab 由 run.state 分组（全部 / created+queued+running / waiting_confirm / waiting_resume / done），Tab 与显隐开关写入 URL（`?tab=&wfId=&hidden=1`）并互相保留；每条运行按两行条目渲染：第一行「提交内容」+ `RunSummary.intentPreview` 单行摘要（缺/空显示「未记录提交内容」，不回调详情），第二行运行 ID/工作流与版本/执行节点/当前节点/状态/耗时/开始时间/操作按钮组；同工作区多条未结束运行全部展示，不按 `workspacePath`/`instanceId` 去重，也不展示队列位置或预计等待时间；全选可隐藏在工具条；列表对 `done && !hidden` 行提供「隐藏」、对 `hidden` 行提供「取消隐藏」，批量勾选只允许前者，单条与批量都提交 `PATCH /runs {runIds,hidden}`，成功后重拉当前列表与 Tab 计数，失败按 409 `run_not_done`/404 提示并同样刷新；详情取 run，优先用 `RunDetail.graph` 经 `toEditorGraph` 得到画布坐标（缺失时才回查 `GET /workflows/{id}`，仍失败显示无图占位），标题用 `RunSummary.workflowName`；轨迹图连线用 `shared/canvas-geometry` 的 `edgeSides/edgePath`（与编辑器同一套锚点规则），画布按 `graph.viewport` 设 `#cvScaler` 的 transform；节点颜色取 `run.nodes` 中该节点最大 `visit` 的行；同一节点按 `nodeId + visit` 保留全部轮次，弹层中用轮次 Tab 切换最新与历史；单击节点只选中高亮，双击节点在 90% × 90% 视口弹层中查看概要、专家、文件、执行会话与会话日志；节点「专家」优先显示 `RunNodeView.expertName`，其次查当前专家列表，最后显示「—」；专家 Tab 取 `GET /experts/{id}` 展示专家卡与 Skill 装配顺序，Skill 以 `SKPM.open({readOnly:true, stack:true})` 打开只读面板；最初请求取 `RunDetail.intentMarkdown`；默认折叠的调试区展开时懒加载 `GET /runs/{id}/nodes/{nodeId}/prompts`，按 `visit` 与下发时间展示全部 prompt（同一轮确认续跑产生的多次也逐条展示）；页头「任务文件」打开同尺寸任务文件弹层；文件视图由 `RunDetail.taskSpacePath`/`workspacePath` 拼出当前目录绝对路径，有可读内容的文本/Markdown 可「全屏阅读」把所在弹层切到 100% 视口，左侧列表可折叠、Esc 只退阅读层；执行会话概览宽屏单行六格、窄屏换行；非终态（含 `queued`）每 5s 轮询；人工确认为 `waiting_confirm` 节点写决策，`RunNodeView.verdict.kind === "confirmation_request"` 时渲染执行中确认卡（问题/上下文/候选答案/补充说明），否则按 `confirm` 节点渲染批准/驳回；`queued` 运行在轨迹上方显示排队横幅，继续按 5s 轮询，工作区释放后自动切到 `running`；`waiting_resume` 运行在轨迹上方显示等待横幅（不占用工作区执行位），调用续跑端点前禁用按钮、成功后用响应 `RunDetail` 更新并再拉一次详情；响应 `state=queued` 时显示排队横幅并提示「已提交，排队等待执行位」，仅响应 `running` 且节点 `dispatched` 时才提示「已提交，等待客户端执行」；409/404/503 分别提示、返回列表或保留按钮；终止调用 cancel 并刷新，确认文案只结束本次运行且不影响同工作区其他运行。发起运行弹窗由 `run/launch-prefs` 读写三样本机偏好：工作流下拉按最近成功发起排序并默认选中最近一次；工作区路径输入框默认带出当前 Harness 对应执行节点（`clientId`）最近一条；右侧下拉分「已登记工作区」（按该 clientId 读 `API-63`，名称 + 路径）与「本机最近使用」（最近 10 条，小叉删除单条）两组，点选只填入输入框，切换 Harness 时重新读取并改写到新节点最近一条（无历史清空）；启动意图下方勾选「记录本次启动意图」后，下次打开回填正文并保持勾选。发起成功后将提交的工作流与路径置顶记入本机，并按勾选状态保存意图。发起运行的「初始资料（图片）」只在浏览器内存暂存（64px 缩略图走 object URL），点「发起运行」时才按列表顺序逐张上传（并发 3），随后把 `inputId` 列表随启动请求提交；上传失败或启动失败会 DELETE 已上传暂存项并保留本地图片供重试，启动成功后已绑定项不再删除；关闭弹窗中止在途上传并释放 URL。详情页并行取 `GET /runs/{id}/inputs`，有值时在轨迹上方显示只读缩略图，无值不渲染。弹层骨架只建一次：轮询只同步标题/轮次/确认卡/概要，文件/专家/会话面板不重建，EventSource 不重开；切 Tab/轮次/关闭时 `unmount` 对应视图。 运行队列页（`pages/run-queue.html`，`run-queue.js`）从工作区列表/目录浏览页带 `clientId` + `workspacePath` 进入，顶部选择客户端节点与已登记工作区；队列请求 `GET /runs?state=running&state=queued&clientId=&workspacePath=&sort=queue&limit=200`，按返回顺序展示 `running` 置顶（标「正在执行」）与 `queued`（从 1 编号），不在前端重排、不展示预计等待时间；`running`/`queued` 均可勾选或行内终止，逐条调用 `cancel` 并汇总成功/失败，失败项保留勾选；5s 轮询保留仍存在的勾选，切换客户端/工作区清空选择并忽略旧请求返回。运行队列缺省进入时，按 `/harnesses` 返回顺序选第一个可用客户端节点（已绑定 client、`enabled=true` 且 `health=online`，由 `shared/client-nodes.js` 判定）；未带 `workspacePath` 时再默认选该节点第一个已登记工作区，同步 URL 后请求队列；显式 `clientId`/`workspacePath` 优先；无可用节点或无已登记工作区时不自动选择、不请求队列。
- 数据所有权：读 B4 `RunSummary`/`RunDetail`（含 `workflowName`/`harnessName`/`intentPreview`/`graph`/`expertName`/`hidden`，经 `CMP-run-data`）、B3 工作流图（仅 `run.graph` 缺失时经 `CMP-workflow-data` 回退）与 client 文件/session（经 `CMP-run-data` 的只读方法）、当前 Harness `clientId` 的已登记工作区（经 `client-workspaces/data` 读取 `API-63`，只读）；写 localStorage 三个 UI 偏好键（只经 `run/launch-prefs`）：`df-launch-workspace-paths`（`{v:1,byClient:{<clientId>:string[]}}`，按执行节点保存最近 10 条工作区绝对路径，最近置顶、去重、成功后写入）、`df-launch-recent-workflows`（`{v:1,ids:string[]}`，最近成功发起的工作流，置顶、10 条封顶、成功后写入）、`df-launch-intent`（`{v:1,remember:boolean,markdown:string,updatedAt:string}`，仅勾选时保存本次意图正文；未勾选只记勾选态并保留上次正文）；损坏/版本不符/非法条目按空历史、接口原顺序或未勾选空正文回落；不写 `MOCK`、不用 `sessionStorage`；隐藏状态由后端 `workflow_run.hidden` 拥有，页面只读 `hidden` 并通过 `PATCH /runs` 请求修改，不落本地偏好；页面只持有当前列表/详情/选择/弹层与视图句柄内存态；文件视图的全窗口/列表折叠阅读态由视图自身内存持有，页面只经 `onFullModeChange` 切换弹层类，不写 localStorage/URL。
- 公开契约：入口 `pages/instances.html?tab=&wfId=&hidden=1`、`pages/instance-detail.html?id=<runId>`、`pages/run-queue.html?clientId=&workspacePath=`；操作 `CMP-instances#list`、`#set-visibility`、`#launch`、`#detail`、`#cancel`、`#decide`、`#resume-node`、`#session-log`、`#run-files`、`#node-modal`、`#run-queue`；不变量：列表首行只消费 `RunSummary.intentPreview`（单行省略，缺/空显示「未记录提交内容」，不查详情）；每条运行两行，元信息与操作按钮保留且桌面宽度下换行不裁切；全选可隐藏在工具条，只覆盖 `done && !hidden`；隐藏只对 `done` 运行开放，批量勾选集合只含 `done && !hidden` 行，刷新/切 Tab/切换显隐后清空；`PATCH /runs` 失败必须提示并刷新列表，不得本地把行移除；详情不用常驻右侧面板，双击节点才打开 90% × 90% 弹层（内容内部滚动，Esc/遮罩/× 关闭）；弹层 Tab 固定为 概要 / 专家 / 文件 / 执行会话 / 会话日志；页头「任务文件」与节点文件 Tab 共用 `CMP-run-files`；文件视图在宿主传入 `onFullModeChange` 时提供「全屏阅读」，全窗口覆盖 100% 视口（不是 90%），隐藏轮次/确认/Tab/页脚但保留标题与关闭，Esc 只退阅读层不关弹层，列表可折叠，进出不重取目录且恢复预览滚动；专家 Tab 的 Skill 只读（不出现编辑入口、不写草稿）、最初请求只读、提示词调试默认折叠且不在轮询中自动请求；文件视图绝对路径只由 run 根路径与相对 path 拼接，缺失根路径显示不可用；会话概览压缩不得隐藏六项指标；多轮节点必须保留历史轮次，最新轮跟随轮询、历史轮只读且不出现人工确认与继续执行入口；有 `RunDetail.graph` 时不得再请求 `GET /workflows/{id}`，`run.graph` 缺失才回退，回退失败显示无图占位而不是整页错误；工作流名优先 `workflowName`，节点专家名优先 `expertName`，专家已删除不得显示裸 UUID；会话日志按 `visit` 下载；执行会话按 `visit` 建流；发起运行三个必填（`harnessId`/`workspacePath`/`intentMarkdown`）缺一不提交；工作区路径历史按选中 Harness 的 `clientId` 隔离、每节点最多 10 条、只保留以 `/` 开头的路径，删除只作用于历史不改输入框；已登记工作区只读当前 Harness 的 `clientId`（`API-63`），与本机历史分组展示，加载失败不阻塞手输/历史/提交；点选或手输未登记路径不得自动登记工作区，提交体不新增 `workspaceId`；工作流下拉按最近成功发起排序、默认第一项，工作区路径默认带出当前节点最近一条并在切换 Harness 时同步改写（无历史清空），两者只在发起成功后写入；启动意图只在勾选「记录本次启动意图」后保存正文，未勾选不得保存本次正文，下次打开按保存的勾选态回填；偏好键损坏/版本不符不得阻塞发起；Harness 只列 `enabled && clientId`；人工确认只对 `waiting_confirm` 节点出现，`confirm` 节点保持批准/驳回与回退文案，`confirmation_request` 确认点使用「确认并继续 / 拒绝并反馈」且 reject 不回退；执行中确认点的 `comment` 由「选项 + 换行 + 补充说明」拼成，reject 必填、pass 可空，不新增 `answer` 字段；提交中按钮禁用，409 刷新后不自动重复提交；图片初始资料提交前不得发上传/删除请求，提交时上传并发 ≤3、顺序 = 添加顺序，`inputs` 只传 `inputId`，上传或启动失败必须回滚已上传暂存项并保留本地图片；继续执行只对 `waiting_resume` 当前节点最新轮出现，请求期间禁用按钮，不传请求体，不展示 `sessionId`/`attempt`；`queued` 是非终态：列表计入「进行中」并显示终止，详情显示排队横幅且继续轮询，不出现确认/继续入口，不展示队列位置/预计时间；同工作区多条未结束运行不去重；确认/续跑响应 `queued` 时提示「已提交，排队等待执行位」且不提示等待客户端执行；终止排队运行只结束目标运行；旧 `run_conflict` 不映射固定文案；终态 run 不显示终止；运行队列缺省进入时按 `/harnesses` 返回顺序选第一个可用客户端节点（已绑定 client、已启用且 `health='online'`），未带 `workspacePath` 时默认选该节点第一个已登记工作区后请求队列，显式 `clientId`/`workspacePath` 优先，无可用节点或无已登记工作区时不自动选择、不请求队列；运行队列只按 `state=running&state=queued`、`clientId`、`workspacePath`、`sort=queue` 取当前工作区列表，按返回顺序展示（running 置顶、queued 从 1 编号），不在前端重排，不展示预计时间，不按 workspace/instance 去重；running 与 queued 均可单条或批量终止，批量确认包含正在执行数量，逐条取消并汇总成功/失败，失败项保留勾选；队列 5s 轮询保留仍存在的勾选，切换客户端/工作区清空选择并忽略旧请求；运行队列页不写本地偏好；后端未提供的能力按钮置灰并注明原因。
- 依赖：`DF`（外壳、表格、Tabs、90% 大弹层、Toast、时间格式化）、`CMP-run-data`、`CMP-workflow-data`（仅图缺失回退）、`workflow/model`（图映射）、`shared/canvas-geometry`（连线几何与视口变换）、`shared/http`（Harness/专家列表/专家详情）、`shared/markdown`（专家职责与最初请求渲染）、`shared/markdown-editor`（发起运行意图编辑）、`run/launch-prefs`（发起弹窗本机偏好）、`client-workspaces/data`（当前 Harness 的已登记工作区只读列表）、`CMP-skills` 的 `SKPM.open`（只读/叠层，页面动态加载）；不 import 其他页面 JS；跨页只走 URL。
- 冷热属性：热（列表/详情/运行队列轮询、发起运行、决策）；轮询只在非终态运行期间存在，页面隐藏时跳过一轮。
- 变化轴：B4 run DTO 与状态闭集、可用操作集合（当前只有 cancel/decision）、发起运行入参；变化集中在 `run/data` 与两个页面。
- 验证入口：`node tools/verify-m1-scenarios.js SCN-0004`（32 条）、`node tools/verify-m1-scenarios.js SCN-0031`（7 条，运行队列页）、`node tools/verify-m1-scenarios.js SCN-0035`（4 条，运行队列一级入口与默认选择）、`node tools/verify-m1-scenarios.js SCN-0023`（4 条，连线同源与保存视口）、`node tools/verify-m1-scenarios.js SCN-0022`（8 条）、`node tools/verify-m1-scenarios.js SCN-0024`（6 条，图片初始资料）、`node --test tests/shared`（含 `launch-prefs` 8 条、`run-data` 7 条（含 `queued` 活动态与旧 `run_conflict` 文案移除））、`node tools/verify-node-observability.js`（SCN-0021，19 条）、`node tools/verify-client-workspaces.js SCN-0030`（4 条，发起运行时选择已登记工作区）；`npm start` + `/pages/instances.html`、`/pages/instance-detail.html?id=<runId>`、`/pages/run-queue.html?clientId=&workspacePath=`；真实 dev 环境走查 `GET /runs` 的 `intentPreview` 列表展示与详情完整 `intentMarkdown`（2026-12-19）。
- 验证计划：列表计数与 Tab 分组（含排队与等待继续）；列表每条首行显示 `intentPreview` 单行摘要（长文省略、空/缺失占位、不暴露原文尾部），次行保留全部执行元信息与按状态操作；1440/1024 视口下操作按钮不越出条目、页面无横向滚动；全选可隐藏在工具条且只选可隐藏行；列表不为摘要发 `GET /runs/{id}`；列表默认不出现已隐藏运行、开启「显示已隐藏」后出现并带标签、取消隐藏后恢复；单条与批量隐藏只提交 `done && !hidden` 的 runId，成功后列表与 Tab 计数同步，409/404 提示后刷新且不自动重试；详情轨迹/节点状态来自 run.nodes；双击节点打开 90% 弹层且不出现右侧面板、内容超高走弹层内部滚动；五个 Tab 切换；专家 Tab 的 Skill 只读叠层、最初请求、提示词调试默认折叠与同轮多次；文件绝对路径与全窗口阅读（100% 视口、列表折叠、滚动保持、两处入口、Esc 只退阅读层、关闭弹层清理）；执行会话概览宽/窄屏密度；页头任务文件；多轮节点显示最新/历史 Tab、历史轮只读、按轮下载会话日志、按轮建会话流；轮询不重置文件目录/选中文件、不重开 EventSource；切 Tab/关闭弹层关闭 EventSource；人工确认推进；取消终止不改状态；发起运行请求体（harness/路径/意图）；工作区路径历史按 `clientId` 隔离、下拉点选、单条删除、成功后置顶/去重/封顶 10 条，损坏或他节点数据不进入表单；已登记工作区按当前 Harness 的 `clientId` 读取、与本机历史分组、切换 Harness 隔离；未登记路径不自动写入工作区，`API-63` 失败/空态/无可用 Harness 的处理不阻塞提交或正确禁用；发起运行偏好：最近工作流排序与默认选中、路径默认带出与切换 Harness 同步、勾选意图回填与勾选态保持、成功提交后三键置顶/更新、损坏记录回落与未勾选不存正文；等待横幅显示超时码与不占用执行位提示、继续按钮 loading/禁用、成功后 run 变 `running` 且节点变 `dispatched`、409 按 reason 提示、503 保留按钮、非等待节点无继续入口；执行中确认点按 `verdict.kind` 渲染问题/上下文/选项、pass/reject 的 `comment` 拼接与 toast、reject 不回退、无选项时只提交自由文本、异常 verdict 只读、提交中禁用与 409 单次提交、历史轮不出现卡片；轨迹图连线与编辑器同源（沿用 `inSide/outSide`、箭头、回退标签）、按保存视口缩放；图片初始资料：粘贴/拖放/选择入栏、提交前零上传、删除零请求、提交顺序与 `inputs` 一致、超 8 张被拒、上传/启动失败回滚与重试、详情缩略图与空态；有 `run.graph` 时详情不再请求 `GET /workflows/{id}`；`run.graph` 缺失回退旧接口、回退失败显示无图占位；专家已删除时节点弹层显示 `expertName` 而非 UUID；列表与筛选横幅优先 `workflowName`；删除弹窗含「未结束的运行」；409 `references` 含 run 时提示运行中实例且不删除；`queued` 列表/详情横幅、排队轮询后自动转运行中、确认/续跑返回 `queued` 的提示与横幅、终止只影响目标运行、旧 `run_conflict` 文案不再命中；运行队列页按当前工作区请求 `state=running&state=queued&sort=queue`，running 置顶/queued 按返回顺序从 1 编号，批量与行内终止、批量确认含正在执行数量、部分失败保留勾选、轮询保留仍存在勾选、切换工作区重置、加载失败重试、工作区列表与目录浏览入口；运行队列一级入口/默认选择：无 `clientId` 时按 `/harnesses` 顺序默认选第一个可用客户端（跳过停用/离线/高负载/未绑定），无 `workspacePath` 时默认该节点第一个已登记工作区并加载队列，显式参数优先、无可用节点时不请求队列。
- 预算：列表约 20 KB + 详情约 24 KB + `run/data` 约 8 KB + `launch-prefs` 约 5 KB；远低于 120k token。
- 单独运行：`node tools/verify-m1-scenarios.js SCN-0004`。
- 删除测试：删除后运行只能由 API 直接操作，无法观察、终止或审批；复杂度会回流到工作流页面，故保留独立组件。
- 已知偏差：新运行的轨迹用 `RunDetail.graph` 冻结快照渲染，旧后端/旧运行缺 `graph` 时才按当前工作流图回退（工作流被改后节点名可能漂移）；后端未提供暂停/恢复、节点重试、从节点重跑、输入输出与 fan-out 子任务下钻，相关入口置灰并注明「后端未提供」；`split`/`fanout` 可保存但启动返回 `unsupported_node_type`。2026-11-17 节点详情从右侧面板改为双击 90% × 90% 弹层（`REQ-0020`），概要与会话日志不再常驻；节点消息/确认说明直接按 Markdown 在弹层内展示，移除了原来的二次「全屏」入口（`SCN-0004-T2/T4`）。同日补多轮历史（`REQ-0021`）：同一节点按 `nodeId + visit` 聚合，弹层轮次 Tab 查看最新与历史；历史轮只读，确认入口只在最新轮；历史会话日志按 `visit` 下载。若后端只回传最新一轮，页面只能展示收到的记录，前端不做丢失数据的兜底（`SCN-0004-T6`）。同日接入节点观测（`REQ-0022` / `SCN-0021`）：弹层新增「文件」「执行会话」Tab 与页头「任务文件」入口，BFF 对 SSE/raw 改为流式；文件是 run 级、会话是 `nodeId + visit` 级；代码预览由 `shared/file-preview` 按需加载 highlight.js 高亮并显示行号，Mermaid 由共享预览按需渲染（`REQ-0043`），本组件只负责宿主入口与全窗口阅读；2026-12-23 文件视图接入图片预览（`REQ-0044` / `SCN-0021-T18/T19`）：图片经 `API-69` raw URL 直接加载，失败显示错误文案，不进入全屏阅读；同日新增下载（`REQ-0046` / `SCN-0021-T20/T21`）：文本/图片可下载当前文件，二进制/截断禁用。 2026-12-23 新增运行队列页（`REQ-0045` / `SCN-0031`）：按工作区请求 `running + queued` 并通过 `sort=queue` 取后端真实顺序，running 置顶、queued 从 1 编号；running/queued 均可单条或批量取消，局部失败保留失败项；页面 5s 轮询保留勾选；工作区列表与目录浏览页提供入口，未新增端点或 DTO 字段；2026-12-26 随 `REQ-0048` 将运行队列提升为「运行与运营」一级入口并把工作区移入同组，缺省进入默认选第一个可用客户端与首个已登记工作区（`SCN-0031-T7`、`SCN-0035`）。2026-11-18 发起运行工作区路径增加按 `clientId` 隔离的最近 10 条历史（`REQ-0024` / `SCN-0004-T7/T8`）：历史只存本机 localStorage，不校验路径在执行节点上是否存在；换浏览器或清缓存后历史为空，后端仍以 `workspacePath` 为准。同日接入超时节点继续执行（`REQ-0025` / `SCN-0004-T9/T10/T11`）：`waiting_resume` 为非终态，等待横幅与节点等待卡共用续跑处理；UI 不传 `sessionId`、不感知 attempt，等待期间不占用工作区执行位，续跑 TTL 由后端约束。同日接入执行中确认点（`REQ-0026` / `SCN-0022`）：`waiting_confirm` 不再只等于 `confirm` 节点，按 `RunNodeView.verdict.kind === "confirmation_request"` 识别 agent/design 执行中的确认；确认点 pass/reject 都由后端续跑同一 session，UI 只提交 `{decision, comment}`，`visit` 不变而 `taskId` 会替换，因此不缓存任务 ID、不把 reject 当作回退；无法识别的 waiting_confirm 数据只读提示，不提交。同日接入资产删除后的运行快照（`REQ-0027` / `SCN-0004-T12–T16`）：列表/标题优先 `workflowName`，详情优先 `RunDetail.graph` 且不再回查已删除工作流，节点专家名优先 `expertName`；旧运行缺 graph 时保留回退路径；删除被活跃 run 引用的资产仍由后端 409 阻止，UI 只提示不自动取消。2026-11-19 轨迹图连线改为复用 `shared/canvas-geometry` 并按 `graph.viewport` 呈现（`REQ-0028` / `SCN-0023`）：此前运行页固定右边框出、左边框进，不读 `inSide/outSide`，也没有箭头与回退标签；同一份 10 节点图 12 条边中 9 条与编辑器不同。共享后编辑器连线输出逐字不变（golden 锁定），运行页只读、不提供缩放控件；`RunDetail.graph` 冻结快照语义不变。2026-11-19 发起运行支持图片初始资料（`REQ-0029` / `SCN-0024`）：按用户裁决由上游的「粘贴即上传」改为提交时上传，提交前删除只改本地、零请求；上传失败或启动失败立即 DELETE 已上传暂存并保留本地图片重试；上传途中关闭弹窗或崩溃可能留下服务端孤儿（暂存无 TTL），需运维清理。2026-12-10 发起运行记住最近选择（`REQ-0035` / `SCN-0004-T17/T18`）：工作流下拉按最近成功发起排序并默认最近一次，工作区路径默认带出并按 Harness 切换改写，启动意图新增「记录本次启动意图」复选框；三个偏好键集中到 `run/launch-prefs`，仍只存本机、只在发起成功后写入工作流与路径，意图仅在勾选时保存正文；换浏览器/清缓存后全部回落默认，不跨设备同步。2026-12-10 运行列表支持隐藏已结束运行（`REQ-0036` / `SCN-0004-T19–T22`）：默认列表只返回未隐藏运行，`done && !hidden` 行可单条或批量隐藏，已隐藏行可取消隐藏；隐藏只改 `workflow_run.hidden`，不改 state/outcome/archiveState/节点/日志/归档；服务端分页仍按 `OQ-9` 暂缓，隐藏后 Tab 计数仍基于本次加载的 200 条。2026-12-11 节点弹层新增「专家」Tab（`REQ-0037` / `SCN-0021-T9–T13`）：专家详情取 live `GET /experts/{id}`，专家删除时只显示 `expertName` 快照名；Skill 打开共享面板只读态并叠在节点弹层之上；最初请求取 `RunDetail.intentMarkdown`，缺失显示占位、不读 `intent.md`；提示词调试默认折叠、展开时懒加载 `API-62`，同轮确认续跑的多条也逐条展示；文件 Tab 显示绝对路径；执行会话概览压缩为宽屏单行六格，窄屏按列换行。专家详情是 live 数据，运行后被编辑时 Skill 列表可能与历史 prompt 不一致，调试区以 prompt 原文为准。2026-12-11 文件视图新增全窗口阅读（`REQ-0038` / `SCN-0021-T14/T15`）：仅文本/Markdown 显示入口，复用所在 90% 弹层放大到 100% 视口并隐藏节点弹层轮次/确认/Tab/页脚，列表可折叠；全窗口只是布局模式，不新增接口、不重取数据、不使用浏览器原生全屏；阅读态与折叠状态不持久化，关闭弹层由文件视图 `unmount` 先退出阅读态。2026-12-19 运行列表新增提交内容摘要与两行条目（`REQ-0039` / `SCN-0004-T23–T26`）：列表只消费后端 `RunSummary.intentPreview`，完整 `intentMarkdown` 仍只在详情；首行单行省略，空/缺失显示「未记录提交内容」；操作按钮改为自动换行，桌面宽度下不裁切；全选可隐藏从表头移到工具条。`intentPreview` 是后端响应期派生，不落库；本页不做 Markdown 清洗或截断，不回调详情补摘要。 2026-12-20 发起运行工作区路径选择器增加「已登记工作区」只读分组（`REQ-0041` / `SCN-0030`）：按当前 Harness 的 `clientId` 读 `API-63`，与本机最近历史分组；不自动登记未登记路径；该接口失败/无已登记工作区不阻塞手输、历史与提交；不改变启动接口与 `workspacePath`，不新增 `workspaceId`。 2026-12-22 同工作区多运行排队（`REQ-0042` / `SCN-0004-T27–T32`）：`RunState.queued` 加入活动态，列表进入「进行中」、详情显示排队横幅并继续轮询；确认/续跑响应 `queued` 时提示「已提交，排队等待执行位」，不再一律提示等待客户端执行；`waiting_resume` 不再占用工作区执行位，相关横幅与节点继续卡文案更新；终止排队运行只结束目标运行且确认文案明确不影响同工作区其他运行；旧 `409 run_conflict` 映射移除；队列位置/预计等待时间/调序接口不存在，UI 不展示也不推断。

## 1 页面定位

运行观察者从列表看到全部 run 的状态与耗时，进入详情看轨迹与节点结论；操作者在这里发起运行、终止运行、对人工确认节点做批准/驳回，并下载执行节点上传的会话日志。

## 2 运行列表页

### 2.1 布局

```
┌──────────────────────────────────────────────────────────────────────┐
│ 运行实例                                            [▶ 发起运行]       │
│ Tab: 全部(10)|进行中|等待人工确认|已结束(10)                          │
│ [ ] 显示已隐藏  [ ] 全选可隐藏                    [隐藏所选（2）]      │
├──────────────────────────────────────────────────────────────────────┤
│ ☐ [提交内容] 修复登录页在 Safari 下…（单行省略）                       │
│   运行 01a1cef7  工作流 研发演示 r3  执行节点 client-stub-01  …  [详情] [隐藏] │
│ ☐ [提交内容] 联调确认…                                               │
│   运行 01a1cef6  工作流 联调确认 r1  当前节点 n3  状态 [成功][已归档]  … │
│ …                                                                    │
└──────────────────────────────────────────────────────────────────────┘
```

### 2.2 元素

| 元素 | 说明 |
|---|---|
| 状态 Tab | 全部 / 进行中（`created`+`queued`+`running`）/ 等待人工确认 / 等待继续（`waiting_resume`）/ 已结束（`done`）；计数来自当次列表（默认不含已隐藏，开启开关后含已隐藏），0 不显示角标；切 Tab 保留 `wfId` 与 `hidden` |
| 可见性工具栏 | 「显示已隐藏」开关（`?hidden=1`，请求带 `hidden=all`）；「全选可隐藏」只勾选 `done && !hidden` 条目；勾选若干终态条目后出现「隐藏所选（N）」，点击二次确认后一次提交；刷新、切 Tab、切换显隐后清空勾选 |
| 条目第一行 | 勾选框（仅 `done && !hidden` 可勾选，其余留占位）、「提交内容」标签、`RunSummary.intentPreview` 单行摘要（空/缺失显示「未记录提交内容」；CSS 单行省略，不出现完整原文或 `undefined`） |
| 条目第二行 | 运行 ID（前 8 位，点击进详情）、工作流名（优先 `RunSummary.workflowName`）+ `r<revision>`、执行节点 `clientId`、当前节点 `currentNodeId`、状态标签（终态显示 outcome；`queued` 显示「排队中」中性灰；已隐藏「已隐藏」标签，归档态附后）、耗时、开始时间、操作按钮组；自动换行，不裁切 |
| 操作 | 详情；`waiting_confirm` 行额外「去确认」；`waiting_resume` 行额外「去继续」；非终态行「终止」（二次确认）；`done && !hidden` 行「隐藏」（二次确认）；`hidden` 行「取消隐藏」 |
| 空态/错误 | 无运行时提示「从右上角发起运行」；加载失败显示错误文案与重试，不回落夹具 |

### 2.3 发起运行弹窗

| 字段 | 控件 | 必填 | 说明 |
|---|---|---|---|
| 工作流 | 下拉（B3 全部工作流） | 是 | 选项带 `r<revision> · <nodeCount> 节点`；按最近成功发起排序，默认选中最近一次；启动时后端冻结图快照 |
| 执行 Harness | 下拉（`/harnesses`） | 是 | 只列 `enabled && clientId`；未绑定/停用的选项置灰并注明原因；无可用项时提交按钮禁用 |
| 工作区路径 | 单行文本 + 历史下拉（绝对路径） | 是 | 默认带出当前 Harness 执行节点最近一条；占位提示 `/abs/path/on/client`，由用户改写或从历史下拉选择；右侧下拉分「已登记工作区」（按当前 `clientId` 读取 `API-63`）与「本机最近使用」（最近 10 条，小叉删除单条）；切换 Harness 时输入框改写为新节点最近一条，无历史则清空；前端校验以 `/` 开头；同 `clientId` + 路径已有实例时后端复用 |
| 启动意图 | Milkdown 所见即所得编辑器 | 是 | 保存时取 `getMarkdown()` 作为 `intentMarkdown`，由 start 节点写入 task-space；勾选「记录本次启动意图」并成功发起后，下次打开回填正文与勾选态 |
| 记录本次启动意图 | 复选框 | 否 | 仅控制 `df-launch-intent` 是否保存本次正文；默认取上次保存的勾选态，未勾选时不记录本次正文（保留上次正文） |
| autoConfirm | 复选框 | 否 | 提交到 `autoConfirm`；`true` 时 confirm 节点自动通过 |
| 初始资料（图片） | 粘贴/拖放/选择 + 64px 缩略图附件栏 | 否 | 只接受 PNG/JPEG/WebP/GIF；单张 ≤8 MiB、最多 8 张、合计 ≤20 MiB。**提交前只存在浏览器内存，不发任何请求**；点「发起运行」后才上传（并发 3）并随 `inputs` 绑定；删除暂存只改本地；上传/启动失败回滚已上传项并可重试 |

- 提交成功：关闭弹窗、提示「已提交运行；工作区忙时会自动排队」、跳转详情页；失败按 `validation_error` / `unsupported_node_type` / `client_unsupported` 等后端错误显示，弹窗保留；同工作区已有运行不再返回 `409 run_conflict`。
- 有图片时提交分两段：先上传（按钮显示「上传图片 i/N…」），全部成功后才启动；任一段失败都恢复按钮与本地图片，已上传暂存项由暂存队列 DELETE。
- 工作区路径历史：localStorage `df-launch-workspace-paths`（`{v:1,byClient:{<clientId>:string[]}}`）；只记录发起成功提交的路径，同路径去重置顶，每 `clientId` 最多 10 条；打开弹窗与切换 Harness 时输入框改写为该执行节点的最近一条，无历史时为空；下拉列表随 Harness 切换，历史为空显示空态，仍可手输新路径；损坏 JSON、版本不符、非 `/` 开头条目按空历史/过滤处理，不阻塞发起。已登记工作区只读 `API-63`、不写本机存储；该接口失败时只在选择器内显示错误与重试，手动输入和历史仍可用。
- 最近工作流：localStorage `df-launch-recent-workflows`（`{v:1,ids:string[]}`）；只记录发起成功的工作流 ID，最近置顶、去重、10 条封顶；下拉按该顺序排列，默认第一项；记录损坏或为空时保持接口原顺序。
- 启动意图：localStorage `df-launch-intent`（`{v:1,remember:boolean,markdown:string,updatedAt:string}`）；勾选时在发起成功后保存本次 `intentMarkdown`，下次打开回填编辑器并恢复勾选；未勾选只把勾选态记为 false 并保留上次正文，不保存本次正文；记录损坏按未勾选、空正文处理。

### 2.4 运行队列页（独立入口）

布局：

```
┌────────────────────────────────────────────────────────────────────┐
│ 客户端节点 [客户端节点 ▾] 工作区 [工作区 ▾]  已登记 N   [刷新] [管理工作区] │
├────────────────────────────────────────────────────────────────────┤
│ 当前工作区 项目A /abs/path   客户端 local-mac-01   运行中 1  排队中 2   │
│ [ ] 全选当前队列     已选 0 / 共 3 条              [终止所选（0）]      │
├────────────────────────────────────────────────────────────────────┤
│ ☐ 正在执行  01a1cef7  研发流程 r3  n2  提交内容摘要  运行中  …  [详情][终止] │
│ ☐ 1        01a1cef8  研发流程 r3  n1  提交内容摘要  排队中  …  [详情][终止] │
│ ☐ 2        01a1cef9  研发流程 r3  n1  提交内容摘要  排队中  …  [详情][终止] │
└────────────────────────────────────────────────────────────────────┘
```

- 入口：左侧「运行与运营 → 运行队列」一级入口、工作区列表每行的「运行队列」与目录浏览页的「运行队列」都进入 `pages/run-queue.html`（可用 `clientId` + `workspacePath` 带参直达）；页面顶部可切换绑定 client 的客户端节点与该 client 已登记工作区。缺省 `clientId` 时默认选中 `/harnesses` 返回顺序第一个可用客户端节点（已绑定 client、已启用且 `health='online'`）；缺省 `workspacePath` 时默认选中该节点第一个已登记工作区，并把两者同步到 URL 后请求队列；URL 显式 `clientId`/`workspacePath` 优先，不被默认值覆盖。无可选节点或该节点无已登记工作区时显示选择提示，不发队列请求；URL 路径未登记时仍作为「未登记路径」展示；切换客户端/工作区重写 URL 并清空勾选；切换客户端时未显式指定工作区则同样默认选新节点第一个已登记工作区。
- 队列请求：`GET /runs?state=running&state=queued&clientId=<clientId>&workspacePath=<absolutePath>&sort=queue&limit=200`；`state` 以重复查询参数编码。展示顺序完全取响应 `items`：`running` 置顶并标「正在执行」，`queued` 从 1 开始按返回顺序编号；不按 `createdAt` 或其他字段重排，不展示预计等待时间，不按 `workspacePath`/`instanceId` 去重；只展示 `running`/`queued`，不展示 `waiting_confirm`/`waiting_resume`/`done`。`total` 大于当前 200 条时显示总数提示。
- 勾选与终止：`running` 与 `queued` 行都可勾选，工具栏支持全选与「终止所选（N）」；行内「终止」只提交当前运行。二次确认说明所选数量、其中正在执行的数量（将取消其当前节点任务）及不影响同工作区其他运行；确认后逐条 `POST /runs/{id}/cancel`，汇总成功/失败，部分失败时保留失败项勾选；全部成功后清空勾选并刷新队列。
- 轮询与错误：队列按现有 5s 节奏刷新，离开队列的运行自动消失，仍存在的运行保留勾选，`queued` 编号随返回顺序更新；轮询请求失败显示错误与重试，不伪造空队列；切换工作区或关闭页面后停止旧请求写回。未选择工作区、无已登记工作区、无队列运行分别给出空态，客户端节点列表加载失败或队列加载失败均提供重试。
- 页面只使用内存选择状态，不写 localStorage；队列与运行状态仍由后端拥有。

## 3 运行详情页（独立二级页）

### 3.1 布局

```
┌────────────────────────────────────────────────────────────────────┐
│ ← 返回 │ 01a1cef7 · 工作流 r3 │ [运行中] 耗时 42s [暂停禁用][恢复禁用]  │
│                         [↺从节点重跑 禁用] [⏹终止]                   │
├────────────────────────────────────────────────────────────────────┤
│  轨迹图（B3 图 + run.nodes 状态着色，占满内容区）                     │
│   [开始✓]──[执行●]──[确认◆]──[结束○]                                 │
│   图例：成功/运行中/等待人工/失败/已驳回/待执行 · 双击节点查看详情       │
└────────────────────────────────────────────────────────────────────┘

双击节点 → 90% × 90% 节点详情弹层（概要 | 专家 | 文件 | 执行会话 | 会话日志；内容内部滚动）
```

有初始资料时，页头与轨迹图之间显示「初始资料（N）」横向缩略图（48px，只读，点击新标签打开原图）；无资料不渲染区块。运行 `hidden=true` 时，页头副标题末尾追加「已隐藏」；隐藏不改变详情页的任何操作能力。

### 3.2 头部控制区

| 操作 | 交互 |
|---|---|
| 任务文件 | 打开 90% × 90% 任务文件弹层（`CMP-run-files`，默认 `task-space`）；与节点弹层共用同一个只读视图，也支持全窗口阅读 |
| 终止 | 非终态可见；二次确认后 `POST /runs/{id}/cancel`，成功刷新详情 |
| 继续执行 / 取消运行 | 仅 `waiting_resume` 运行显示在轨迹上方等待横幅；继续执行调用续跑端点，取消运行复用终止确认 |
| 排队 | 仅 `queued` 运行在轨迹上方显示排队横幅；页头终止可用，横幅内不提供继续/确认入口 |
| 暂停 / 恢复 / 从节点重跑 | 保留入口、置灰，`title` 注明「后端未提供」 |

### 3.3 轨迹图（主区，只读）

- 图优先来自 `RunDetail.graph`（启动时冻结），经 `toEditorGraph` 得到节点坐标与阶段框；只有 `run.graph` 缺失时才回退 `GET /workflows/{workflowId}`，回退也失败显示「该运行没有可用的图快照」占位，不把详情页置为错误。节点状态来自 `run.nodes`（同节点多次访问取最大 `visit`，副标题显示「第 N 轮」）。
- 状态着色：`queued`→待执行灰、`dispatched`→运行中蓝、`waiting_confirm`→等待人工橙、`waiting_resume`→等待继续琥珀、`succeeded`→成功绿、`rejected`→已驳回紫、`failed`→失败红；未出现的节点为「待执行」。
- 单击节点只切换选中高亮；双击节点打开节点详情弹层。页面加载时不再默认展开任何节点的详情。
- 多轮节点画布仍按最新 `visit` 着色，节点副标题显示「第 N 轮」，`title` 提示「共 N 轮」；历史轮次只在弹层内查看。
- 连线与编辑器同源：`shared/canvas-geometry` 的 `edgeSides` 先取保存的 `outSide/inSide`，缺省按两节点相对位置自动选边，同一节点进出锚点冲突时错开；seq 边带灰色箭头，rollback 边为紫色虚线 + 紫色箭头并显示「↺ 回退」；不在这里重复实现几何。
- 视口：按 `graph.viewport` 设 `#cvScaler` 的 `transform`（`translate(x,y) scale(zoom)`，左上为原点），与保存时编辑器一致；运行页不提供缩放/平移控件，溢出走画布容器滚动。
- 图例固定七类；不显示进度百分比（后端无节点总数之外的进度字段）。

### 3.4 节点详情弹层（90% × 90%）

| Tab | 内容 |
|---|---|
| 概要 | 节点名/类型、状态、专家（优先 `RunNodeView.expertName`，已删除专家显示快照名或「—」，不显示裸 UUID）、访问轮次、任务 ID、下发/完成时间、节点耗时；`verdict` 原样 JSON（`confirmation_request` 优先结构化展示 question/context/options，原始 JSON 收进折叠区）、`error` 分块展示；`message` 按 Markdown 渲染（`shared/markdown.js`），详情本身已是大弹层，不再提供二次「全屏」；最新轮 `waiting_resume` 节点显示等待继续卡（超时码、超时说明、原任务原会话提示、继续执行按钮），非等待节点只显示错误块；底部「重试节点」「从此节点重跑」置灰并注明后端未提供；「查看任务文件」切到文件 Tab |
| 专家 | `CMP-instances` 内部视图 `run/views/expert.js`：专家卡（快照名优先）、Skill 装配顺序（`GET /experts/{id}`，点行打开共享面板 `readOnly` 查看态）、`RunDetail.intentMarkdown` 最初请求、默认折叠的「调试 · 节点提示词」（懒加载 `GET /runs/{id}/nodes/{nodeId}/prompts`，按 `visit` 与下发时间展示全部 prompt，同轮多次逐条） |
| 文件 | `CMP-run-files` 只读视图：`task-space`/`workspace` 根切换、面包屑、目录懒加载、当前目录绝对路径（`RunDetail.taskSpacePath`/`workspacePath` + 相对 path）、Markdown/代码/Mermaid/图片/文本/二进制/截断预览、文件头下载当前完整文本/图片；可读文本/Markdown 支持全窗口阅读（100% 视口、列表可折叠）；不提供编辑/上传/删除 |
| 执行会话 | `CMP-run-session` 只读视图：会话状态/cwd/起止时间/事件数/归档状态；概览六项（时长、事件、工具、Token、思考/消息、归档）宽屏单行、窄屏换行；事件分页、筛选、搜索与工具调用合并；`running` 时 `EventSource` 实时追加；raw 下载；不显示 `sessionId`/`attemptId` |
| 会话日志 | 有 `taskId` 时给下载按钮（`GET /runs/{id}/nodes/{nodeId}/session-log?visit=<n>`，gzip JSONL）；无 `taskId`（如 confirm 节点）说明不产生会话 |

- 弹层由 `DF.modal.open({ size: 'screen' })` 提供：宽高各为视口 90%，头部标题与底部「关闭」固定，`.d-body` 在内容超高时内部滚动；窗口 resize 时重算尺寸。
- **全窗口阅读**：文件工具条的「全屏阅读」把所在弹层切到 100% 视口（`id-fullmode`），保留标题与右上关闭，隐藏轮次/确认卡/Tab/页脚；左侧列表保留并可折叠；Esc 或「退出全屏」只退阅读层，退出后目录/选中/预览滚动保持；二进制/图片/超大/未选中无入口。
- **轮次 Tab**：同一 `nodeId` 存在多个 `visit` 时，弹层顶部显示「最新 · 第 N 轮 / 第 N-1 轮…」；默认最新轮，切到历史轮后该轮只读，历史提示条说明确认与操作入口在最新轮。单轮节点不显示轮次 Tab。
- 轮询刷新时弹层保持打开，只更新标题/轮次/确认卡/概要；文件与执行会话面板不重建、EventSource 不重开。停留在最新轮则跟随新轮（执行会话按新 `visit` 重挂载），停留在历史轮则保持当前轮；文件不随轮次变化。历史轮被后端移除时回落到最新轮。
- Tab 切换先 `unmount` 旧视图再 `mount` 新视图；文件 `root/path/selected` 由页面保存并在重挂载时恢复。
- 关闭方式：Esc、点击遮罩、右上 ×、底部「关闭」。

### 3.5 人工确认（`waiting_confirm`）

`waiting_confirm` 有两种来源，按以下顺序判定：

| 条件 | 类型 | 卡片 |
|---|---|---|
| 节点类型 `confirm`（`runNode.nodeType`，缺省看图节点 `type`）且等待中 | 节点级确认 | 显示节点 `message`，意见输入框（驳回必填），「批准，继续执行」/「驳回」 |
| `RunNodeView.verdict.kind === "confirmation_request"` 且 `question` 非空 | 执行中确认点 | 「执行中确认 · <节点名>」：`question`、`context`（Markdown）、`options` 单选、补充说明、模型说明折叠；「确认并继续」/「拒绝并反馈」 |
| 等待中但两者都不满足 | 异常/旧数据 | 只读提示 + 「刷新详情」，不提交 |

- 卡片只在最新轮出现，历史轮不出现；`confirm` 节点的 `taskId` 为 `null`，执行中确认点通常有 `taskId`，会话日志与执行会话按 `taskId` 正常展示。
- `confirm` 节点文案与行为保持不变：批准 toast「已批准，流程继续」；驳回必填意见、toast「已驳回，流程回退」。
- 执行中确认点：选项与补充说明拼进 `comment`（`选项\n补充说明`），不新增 `answer` 字段；reject 必填（选项或说明至少一项），pass 可空；toast「已确认，继续执行」/「已拒绝，意见已反馈」，不出现「流程回退」。
- 决策成功响应即更新后的 `RunDetail`：直接重绘并保留弹层、继续轮询，不二次 GET；节点从 `waiting_confirm` 变 `dispatched`、`taskId` 替换、`visit` 不变；之后 5s 轮询看到节点最终结算。
- 提交中两个按钮禁用，防重复；失败按 400/404/409/503 映射：400/503 恢复按钮可重试，404 关闭弹层并刷新，409 刷新详情且不自动重复提交。
- 轮询重建键：`confirm` 节点用 `state|message|visit`；确认点用 `state|kind|question|options|visit`，避免 5s 轮询清空用户已选/已输入内容。
- 非 `waiting_confirm` 节点不出现卡片。

### 3.6 超时继续（`waiting_resume`）

- 运行级等待横幅位于轨迹上方：显示当前节点名、`error.code`（`timeout`/`prompt_timeout`/`idle_timeout`）与 `error.message`、「使用原任务、原会话继续；不会新建运行。继续后仍可能再次超时。」、「等待期间不占用工作区执行位，其他运行可以继续；继续后本运行可能需要排队等待执行位。」以及「继续执行」「取消运行」两个按钮；仅 `run.state === 'waiting_resume'` 时出现。
- 节点级等待卡位于最新轮 `waiting_resume` 节点的概要 Tab（与横幅同文案与按钮；提示「继续后节点进入「待执行」，取得工作区执行位后再变为「运行中」。」）；历史轮、非等待节点不出现。两块入口共用同一个续跑处理，`state.resuming` 为真时全部禁用并显示「正在继续…」。
- 点击继续调用 `POST /runs/{id}/nodes/{nodeId}/resume`（无请求体）；成功后以响应 `RunDetail` 更新当前页并再拉一次详情，run 回到 `running`、节点回到 `dispatched`、等待态消失、提示「已提交，等待客户端执行」；若响应 `state=queued`，显示排队横幅并提示「已提交，排队等待执行位」，等待横幅消失、节点按响应状态展示；`409` 按 `details.reason` 提示并刷新，`503`/网络错误保留按钮可重试，`404` 提示后返回列表。
- 等待期终止沿用 `POST /runs/{id}/cancel`，节点由后端置为失败、run 进入已终止；前端不本地推断终态。等待期间不占用工作区执行位。
- 等待横幅与等待卡的按钮均为请求期间禁用，防止并发重复提交；不传 `sessionId`、不新建 run、不展示 `attempt`。

### 3.7 排队（`queued`）

- 运行级排队横幅位于轨迹上方，仅 `run.state === 'queued'` 时出现：标题「排队中，等待工作区执行位」、两条说明「当前工作区正在执行其他运行。当前节点结束后，本运行会自动开始或继续。」与「等待期间可终止本次运行；不会影响同工作区其他运行。」；不提供继续/确认按钮，终止沿用页头入口。
- `queued` 加入 `ACTIVE_STATES`：详情继续 5s 轮询，状态变为 `running` 后横幅自动消失；列表进入「进行中」Tab 且可终止。同工作区多条未结束运行全部展示，不按 `workspacePath`/`instanceId` 去重，排序沿用 API 的 `created_at desc`；排队条目与详情不展示队列位置、预计等待时间或按等待时长判失败。
- 人工决策或超时续跑响应 `state=queued` 时用响应 `RunDetail` 更新页面、显示排队横幅并提示「已提交，排队等待执行位」，不提示「已提交，等待客户端执行」；续跑仅在响应 `running` 且当前节点 `dispatched` 时提示「已提交，等待客户端执行」。
- `queued` 节点的 `taskId` 可能为空或保留旧任务；确认/继续入口只由节点与运行的 `state` 决定，不由 `taskId` 推断。
- 终止排队运行只结束目标运行，确认文案说明只结束本次运行、有执行中节点会被取消且不影响同工作区其他运行。

## 4 状态与空态

- 无 run：列表空态给出「发起运行」路径；详情 `404` 显示「运行不存在或已删除」并保留返回入口。
- 终态 run：只读，无终止；归档态在列表与副标题中展示。
- `queued` 是非终态：详情继续 5s 轮询、列表计入「进行中」并显示终止；无确认/继续入口；等待不设失败阈值。
- `waiting_resume` 是非终态：详情继续 5s 轮询、列表计入非终态并显示终止；等待期不占用工作区执行位，UI 不隐藏运行也不落到「失败」。
- 运行有快照但工作流已删除：正常显示快照图与 `workflowName`；`run.graph` 与回退工作流都缺失时显示无图占位，页头「任务文件」等只读入口仍可用。
- 加载中显示占位；网络/后端错误显示 `errorText` 与重试按钮，不回落 MOCK。
- 已隐藏运行：默认列表不返回；开启「显示已隐藏」后返回并在状态区显示「已隐藏」标签；隐藏只改 `workflow_run.hidden`，不改变 `state`/`outcome`/`archiveState`/节点/日志/归档，详情仍可按 URL 直接打开。

## 5 数据依赖

- 读：`GET /api/v1/runs`（支持 `workflowId`、可重复 `state`、`hidden=all` 与 `limit`/`offset`，每项含 `RunSummary.intentPreview`）、`GET /api/v1/runs/{id}`（`CMP-run-data`，含 `workflowName`/`harnessName`/`intentPreview`/`graph`/`expertName`/`hidden`/`intentMarkdown`/`taskSpacePath`/`workspacePath`）、`GET /api/v1/runs/{id}/nodes/{nodeId}/prompts`（`CMP-run-data#listNodePrompts`，`API-62`）；`GET /api/v1/workflows`、`GET /api/v1/workflows/{id}`（`CMP-workflow-data`，详情仅在 `run.graph` 缺失时回退）；`GET /api/v1/harnesses`、`GET /api/v1/experts`（`shared/http`，专家 Tab 另取 `GET /experts/{id}`）。
- 写：`PATCH /api/v1/runs`（`{runIds, hidden}`，单条与批量共用）、`POST /api/v1/workflows/{id}/runs`、`POST /api/v1/runs/{id}/cancel`、`POST /api/v1/runs/{id}/nodes/{nodeId}/decision`、`POST /api/v1/runs/{id}/nodes/{nodeId}/resume`。
- 下载：`GET /api/v1/runs/{id}/nodes/{nodeId}/session-log`。
- 本地偏好：经 `run/launch-prefs` 读写 localStorage 三个键——`df-launch-workspace-paths`（按 `clientId` 隔离的工作区路径历史，最多 10 条）、`df-launch-recent-workflows`（最近成功发起的工作流，最多 10 条）、`df-launch-intent`（最近一次勾选记录的启动意图与勾选态）；不承载运行业务数据，后端仍以请求体 `workspacePath` 为唯一入参。
- 不再读写 `MOCK.instances`；`sessionStorage` 键 `df-new-instance` 已移除。
