---
layer: design
module: instances
status: verified
flow: control-instance
scenario: SCN-0004
updated: 2026-12-22
---

# SCN-0004 运行实例监控与发起运行（B4 live）

> 需求：`REQ-0019`（取代 `REQ-0004`）；节点详情交互调整见 `REQ-0020`；多轮历史查看见 `REQ-0021`；发起运行的工作区路径历史见 `REQ-0024`；超时节点继续执行见 `REQ-0025`；资产删除后的运行快照见 `REQ-0027`；发起运行记住最近选择见 `REQ-0035`；隐藏已结束运行见 `REQ-0036`；列表提交内容摘要与两行条目见 `REQ-0039`；同工作区多运行排队与人工等待调度见 `REQ-0042`。

## 入口

- `CMP-instances/assets/js/pages/instances.js#init`
- `CMP-instances/assets/js/pages/instance-detail.js#init`
- `CMP-instances/pages/instances.html`、`pages/instance-detail.html?id=<runId>`

## 运行序

1. 打开列表：并发加载 `GET /runs?limit=200` 与 `GET /workflows?limit=200`；按状态分组渲染五个 Tab（全部 / 进行中（`created` + `queued` + `running`） / 等待人工确认 / 等待继续 / 已结束），工作流名优先取 `RunSummary.workflowName`，缺省才在页面侧 join；每条运行渲染为两行条目：第一行是「提交内容」与 `RunSummary.intentPreview` 单行摘要（超长省略，空/缺失显示「未记录提交内容」），第二行是运行 ID、工作流/版本、执行节点、当前节点、状态、耗时、开始时间与按状态出现的操作（详情、去确认、去继续、终止、隐藏/取消隐藏）；全选可隐藏位于工具条。同工作区的多条未结束运行全部展示，不按 `workspacePath`/`instanceId` 去重，也不展示队列位置或预计等待时间。列表只发一次 `GET /runs`，不得为摘要逐条请求详情。
2. 发起运行：工作流下拉按最近成功发起排序并默认选中最近一次；选执行 Harness（`/harnesses` 中 `enabled && clientId`）后，工作区路径默认带出该执行节点最近一条，可手输绝对路径或从最近 10 条下拉中选择、用小叉删除单条，切换 Harness 时路径改写为新节点最近一条（无历史则清空）；在 Milkdown 编辑器写启动意图，可勾选「记录本次启动意图」；可选在「初始资料（图片）」粘贴/拖放/选择图片，点「发起运行」时才上传并随 `inputs` 绑定（`REQ-0029` / `SCN-0024`）。提交 `POST /workflows/{id}/runs`，成功后把本次工作流、路径（按 `clientId`）置顶记入本机，并按勾选状态保存意图，随后跳转详情（`REQ-0035`）；成功提示改为「已提交运行；工作区忙时会自动排队」，不再把 `409 run_conflict` 当作工作区占用处理。
3. 详情：`GET /runs/{id}`；有 `RunDetail.graph` 时直接按 `toEditorGraph` 布局，标题用 `RunSummary.workflowName`，不再请求 `GET /workflows/{workflowId}`；`run.graph` 缺失时才回退 `GET /workflows/{workflowId}`，回退也失败则显示「该运行没有可用的图快照」占位。轨迹图占满内容区，画布颜色取 `run.nodes` 中该节点最大 `visit`；单击节点只切换选中高亮，双击节点打开 90% × 90% 弹层（`DF.modal size:'screen'`，窗口 resize 重算，内容超出在弹层主体内滚动，Esc/遮罩/× 关闭）。同一节点按 `nodeId + visit` 保留全部执行轮次：多轮时弹层显示「最新 · 第 N 轮 / 第 N-1 轮…」Tab，默认最新轮；切到历史轮显示该轮的状态、消息、判定结论、错误与会话日志，历史轮只读。节点消息与确认说明按 Markdown 渲染，不再提供二次「全屏」；非终态每 5s 轮询，弹层打开时按最新数据重绘（停留在最新则跟随新轮，停留在历史则保持）。
4. 人工确认：双击 `waiting_confirm` 节点，弹层顶部出现橙色卡片；节点「专家」优先显示 `RunNodeView.expertName`，没有快照时才查当前专家列表，仍无则显示「—」而不显示裸 UUID；仅最新轮可提交，批准/驳回提交 `POST /runs/{id}/nodes/{nodeId}/decision`，成功后刷新详情，节点状态与 run 状态由后端推进。
5. 终止：二次确认后 `POST /runs/{id}/cancel`，成功刷新；终态 run 不再显示终止。
6. 超时继续：`GET /runs/{id}` 返回 `state=waiting_resume` 且当前节点为 `waiting_resume` 时，轨迹上方显示等待横幅（节点名、`error.code`/`error.message`、原任务原会话提示、不占用执行位提示、「继续执行」「取消运行」），画布当前节点用 amber 等待继续态；双击该节点，最新轮弹层出现同款等待卡与继续按钮，非等待节点与历史轮不出现。点击继续后按钮禁用并显示「正在继续…」，调用 `POST /runs/{id}/nodes/{nodeId}/resume`（无请求体），请求期间不重复提交；`200` 后用响应 `RunDetail` 或重新拉取更新页面，run 回到 `running`、节点回到 `dispatched`、等待横幅与等待卡消失，提示「已提交，等待客户端执行」，同一 `taskId` 保留；若响应 `state=queued`，提示「已提交，排队等待执行位」并显示排队横幅（见第 9 步）；`409` 按 `details.reason` 提示并刷新，`503`/网络错误保留按钮可重试，`404` 提示并返回列表。等待期「取消运行」沿用取消端点。
7. 资产删除兼容：工作流/专家/Harness 的删除确认框都说明未结束的运行会阻止删除；删除只被终态 run 引用的资产成功后，历史运行仍可用 `RunDetail.graph` 与 `workflowName` 打开；删除被活跃 run 引用的资产返回 409 `referenced`，前端按 `details.references` 中 `type="run"` 提示「有未结束的运行」并保留当前列表/对话框，不自动取消运行。
8. 隐藏已结束运行：默认列表请求不传 `hidden`，只显示未隐藏运行；对 `done && hidden=false` 行显示「隐藏」并二次确认，确认后提交 `PATCH /api/v1/runs {runIds:[id], hidden:true}`，成功后重新拉当前列表与 Tab 计数，行从默认列表消失。勾选若干终态行后工具栏出现「隐藏所选（N）」，一次提交 `{runIds, hidden:true}`；勾选集合只含 `done && !hidden` 行，刷新、切 Tab、切换可见性后清空。打开「显示已隐藏」后请求带 `hidden=all`，已隐藏行显示「已隐藏」标签，操作列变为「取消隐藏」，提交 `hidden:false` 后仍留在当前列表并去掉标签；详情页副标题显示「已隐藏」。Tab 与显隐开关写入 URL 并互相保留筛选条件。
9. 同工作区多运行与人工等待调度：`GET /runs` 同时返回同工作区多条未结束运行时全部展示，按 `created_at desc` 排序，不做前端去重；`queued` 条目出现在「进行中」Tab，状态标签为「排队中」（中性灰），有「终止」入口，不出现「去确认」或「去继续」。打开 `queued` 详情：轨迹上方显示排队横幅（标题「排队中，等待工作区执行位」、正文「当前工作区正在执行其他运行。当前节点结束后，本运行会自动开始或继续。」、底部「等待期间可终止本次运行；不会影响同工作区其他运行。」），无确认/继续入口，有终止按钮，继续按现有节奏轮询；工作区释放后详情自动切到「运行中」，排队横幅消失。人工确认或超时续跑返回 `state=queued` 时，用响应 `RunDetail` 更新页面、显示排队横幅并提示「已提交，排队等待执行位」，不得提示「已提交，等待客户端执行」；续跑仅当响应 `state=running` 且当前节点 `dispatched` 时才提示「已提交，等待客户端执行」。`waiting_resume` 横幅提示「等待期间不占用工作区执行位，其他运行可以继续；继续后本运行可能需要排队等待执行位。」，节点等待继续卡提示「继续后节点进入「待执行」，取得工作区执行位后再变为「运行中」」。终止排队运行只结束目标运行，确认文案说明只结束本次运行、不会影响同工作区其他运行；成功取消后目标运行进入已终止，同工作区其他运行继续执行。启动接口返回 `201 {runId}` 后统一提示已提交并跳转详情；旧 `409 run_conflict` 不再映射为工作区占用文案，其他 409 仍按现有刷新/提示处理。


失败路径：损坏或版本不符的路径历史按空历史处理，其他 `clientId` 的历史不得进入当前下拉，删除历史不得改写输入框；工作流/意图偏好损坏或版本不符时回落到接口原顺序与未勾选空正文，不得阻塞发起；未勾选「记录本次启动意图」时不得保存本次意图正文；`intentPreview` 缺失或为空时只显示「未记录提交内容」，不得渲染 `undefined`、不得回调详情、不得伪造摘要；列表不得为提示词向 `GET /runs/{id}` 产生 N+1 请求；未双击节点不出现节点详情；历史轮次不出现人工确认入口；取消终止确认不改状态；驳回未填意见被前端拦住；非 `waiting_confirm` 节点不出现确认卡片；非 `waiting_resume` 节点不出现继续入口；续跑 `409` 按 reason 提示并保留等待态、不伪造成功，`503` 保留按钮；`run_not_found` 显示「运行不存在或已删除」且不回落夹具；发起运行缺 Harness/路径/意图时前端不提交；有 `run.graph` 时不得再请求 `GET /workflows/{id}`；`run.graph` 与回退工作流都没有时显示无图占位而不是整页错误；专家已删除时不得显示裸 UUID；删除 409 含 run 时必须提示「有未结束的运行」且不删除；非终态运行不得出现隐藏入口或勾选框；隐藏 `409 run_not_done` 提示「运行尚未结束，不能隐藏」并刷新列表、不自动重试，`404` 提示「运行不存在或已被清理」并刷新；隐藏失败不得把行从列表移除；`queued` 不得从列表去重，不得展示队列位置/预计等待时间或按等待时长判失败，详情不得在排队时出现确认/继续入口，终止排队运行不得影响同工作区其他运行，确认/续跑返回 `queued` 时不得出现「等待客户端执行」提示，旧 `run_conflict` 文案不得命中，其他 409 仍按现有分支刷新并提示。

## 不可变引用

- B4 `RunSummary` / `RunDetail` / `RunNodeView` 字段与状态闭集（`CMP-run-data` §2；`RunState` 含 `queued`，`ACTIVE_STATES` 含 `queued`，无队列位置/预计等待时间/优先级字段）；列表摘要额外依赖 `RunSummary.intentPreview`（≤160 个 Unicode 码点的单行纯文本；完整原文仍只在 `RunDetail.intentMarkdown`）；资产删除场景额外依赖 `RunSummary.workflowName`/`harnessName`、`RunDetail.graph`、`RunNodeView.expertName` 与删除 409 `details.references` 的 `type="run"`；隐藏场景额外依赖 `RunSummary`/`RunDetail.hidden` 与 `PATCH /api/v1/runs {runIds, hidden}`（400/404/409 错误体）。
- API-42–API-47 的路径、错误码与 `If-Match` 无关（运行编排不使用 revision 头）；启动接口不再返回 `409 run_conflict`，同工作区多运行可能进入 `queued`；`RunNodeState.queued` 的 `taskId` 可为空或保留旧任务，按钮显隐只依据 run/node 的 `state`；API-54 `resumeRunNode` 无请求体，成功返回 `RunDetail`，`409 invalid_state` 的 `details.reason` 用于区分续跑失败原因。图片初始资料的 `API-55`–`API-58` 由 `SCN-0024` 引用，本场景只在无图启动时不带 `inputs`。
- `DF.renderShell`、`DF.modal`、`DF.tag`、`DF.fmtDur`、`DF.fmtClock` 的展示语义。
- Milkdown 适配层 `shared/markdown-editor.js` 的 `mountMarkdown/destroyMarkdown`。

## 测试

执行层：Playwright WebKit + 本地静态 HTTP + fake B1/B3（运行接口由 `tools/fake-b1.js` 的 run 夹具提供，工作流由 `tools/fake-b3.js` 提供；多轮夹具、隐藏/409 夹具与排队夹具由 `addRunFixture` 注入并配套自定义工作流图；`intentPreview` 夹具按后端同源规则生成）。逻辑层：`node --test tests/shared`（偏好键的校验、排序、封顶与损坏回落；`setVisibility` 的 PATCH 请求体与可见性错误文案）。可执行：`node tools/verify-m1-scenarios.js SCN-0004`。最近一次执行：2026-12-22，32/32 通过；`tests/shared` 通过；真实 dev 环境已核对 `GET /runs` 返回 `intentPreview` 且页面正常渲染。

| ID | 类型 | 断言 | 对应脚本 |
|---|---|---|---|
| SCN-0004-T1 | 正 | 列表 5 个条目；Tab 计数 全部5 / 进行中1 / 等待人工确认1 / 等待继续1 / 已结束2；执行节点显示 `client-stub-01`；`waiting_resume` 条目显示「执行超时，等待继续」 | `tools/verify-m1-scenarios.js#scn0004T1` |
| SCN-0004-T2 | 正 | 详情画布 3 个节点，成功 1 / 等待人工 1，无右侧面板；双击节点打开 90% × 90% 弹层（宽度/高度与视口 90% 误差 ≤2px），确认卡片与「请确认方案」可见且按 Markdown 渲染；Tab 可切到会话日志；视口压到 500px 后弹层重算高度、内容超高时由弹层主体滚动；无二次全屏入口；Esc 关闭；暂停按钮 disabled | `tools/verify-m1-scenarios.js#scn0004T2` |
| SCN-0004-T3 | 正 | 双击节点后空意见驳回被拦（保留卡片）；填意见后批准 → 成功节点 2、运行中节点 1，run 回到「运行中」 | `tools/verify-m1-scenarios.js#scn0004T3` |
| SCN-0004-T4 | 反 | 双击节点后节点消息按 Markdown 渲染（标题 + 2 条列表）且无全屏按钮；关闭弹层后取消终止确认仍为「运行中」且终止入口仍在；再次终止后状态「已终止」且终止入口消失 | `tools/verify-m1-scenarios.js#scn0004T4` |
| SCN-0004-T5 | 正 | 发起运行提交体 `harnessId`/`workspacePath`/`intentMarkdown` 与表单一致，`autoConfirm=false`，跳转详情 | `tools/verify-m1-scenarios.js#scn0004T5` |
| SCN-0004-T6 | 正 | 多轮节点（开发 2 轮 + 评审打回）弹层出现「最新 · 第 2 轮 / 第 1 轮」Tab；默认最新轮显示第 2 轮消息，切历史轮显示第 1 轮消息、历史提示且无确认入口；会话日志链接带 `visit=1` 与 `session-n2-v1.ndjson.gz`；打回后的评审节点仍可打开并显示「评审不通过」与驳回结论 | `tools/verify-m1-scenarios.js#scn0004T6` |
| SCN-0004-T7 | 正 | 预置 10 条 `client-stub-01` 历史与 1 条其他节点历史：打开弹窗时输入框默认带出最近一条；下拉只显示当前节点 10 条且位于输入框下方、不越出视口；点选第二条填入输入框；小叉删除第三条后列表与 localStorage 均剩 9 条且输入框不变；发起成功后新路径置顶、同路径去重、封顶 10 条 | `tools/verify-m1-scenarios.js#scn0004T7` |
| SCN-0004-T8 | 反 | localStorage 为损坏 JSON 或只含其他 `clientId` 的历史时，下拉显示空态、不出现任何历史项，输入框保持为空且仍可手输新的绝对路径 | `tools/verify-m1-scenarios.js#scn0004T8` |
| SCN-0004-T9 | 正 | 打开 `waiting_resume` 详情：画布当前节点为 `st-timeout` 且副标题「超时，等待继续」；等待横幅显示节点名、`prompt 超时（1800000ms）`、不占用执行位/其他运行可继续提示、`taskId` 与「继续执行」「取消运行」；非等待节点弹层无继续卡，等待节点弹层有继续卡、按钮与「继续后节点进入「待执行」，取得工作区执行位后再变为「运行中」」；点击继续后按钮禁用并显示「正在继续…」，只发一次 `POST /runs/{id}/nodes/n2/resume`；`200` 后横幅消失、节点变 `st-run`、run 显示「运行中」，提示「已提交，等待客户端执行」，弹层仍显示同一 `taskId` | `tools/verify-m1-scenarios.js#scn0004T9` |
| SCN-0004-T10 | 反 | 续跑返回 409 `node_not_waiting_resume`：toast 显示「继续失败：节点已不在等待继续状态，请刷新后重试」，保留等待横幅与可用按钮，不出现成功提示，run 仍为等待态 | `tools/verify-m1-scenarios.js#scn0004T10` |
| SCN-0004-T11 | 反 | 续跑返回 503：toast 显示后端不可用，保留等待横幅与可重试按钮，不本地改成成功 | `tools/verify-m1-scenarios.js#scn0004T11` |
| SCN-0004-T12 | 正 | 有 `RunDetail.graph` 时详情用快照画 3 个节点、标题显示 `workflowName` 与 `r7`，不再请求 `GET /workflows/{id}`；`run.graph` 缺失且工作流已删除时显示「该运行没有可用的图快照」占位，不进入整页错误 | `tools/verify-m1-scenarios.js#scn0004T12` |
| SCN-0004-T13 | 正 | 专家列表不含 `run.nodes[].expertId` 时，节点弹层「专家」显示 `RunNodeView.expertName`，不显示裸 UUID | `tools/verify-m1-scenarios.js#scn0004T13` |
| SCN-0004-T14 | 正 | 运行列表与 `?wfId=` 筛选横幅优先显示 `RunSummary.workflowName`；已删除工作流的运行仍可读，按历史 `workflowId` 过滤命中 1 条 | `tools/verify-m1-scenarios.js#scn0004T14` |
| SCN-0004-T15 | 正 | 工作流/专家/Harness 删除确认框均含「未结束的运行」；删除只被终态 run 引用的工作流成功，历史运行详情仍用 `RunDetail.graph` 渲染且标题保留 `workflowName` | `tools/verify-m1-scenarios.js#scn0004T15` |
| SCN-0004-T16 | 反 | 删除工作流/专家返回 409 `referenced` 且 `details.references` 含 `type="run"` 时，提示「有未结束的运行」，列表/对话框保留，不自动取消运行 | `tools/verify-m1-scenarios.js#scn0004T16` |
| SCN-0004-T17 | 正 | 预置最近工作流、工作区路径与已勾选意图：打开弹窗默认选中并置顶最近工作流、路径带出最近一条、意图回填且勾选保持；改选另一工作流/路径并勾选提交后，三个键均置顶/更新；重新打开弹窗再次带出最新值 | `tools/verify-m1-scenarios.js#scn0004T17` |
| SCN-0004-T18 | 反 | 三个偏好键为损坏 JSON/版本不符时，默认工作流保持接口原顺序、路径为空、意图未勾选且正文为空；仍可正常提交；未勾选时不写入本次意图正文 | `tools/verify-m1-scenarios.js#scn0004T18` |
| SCN-0004-T19 | 正 | 对已结束行点「隐藏」，确认框说明「不会删除运行/日志/归档」，只提交 `{runIds:[id], hidden:true}`；成功后默认列表少一行、全部与已结束 Tab 计数同步减少，提示「已隐藏 1 条」 | `tools/verify-m1-scenarios.js#scn0004T19` |
| SCN-0004-T20 | 正 | 默认列表不出现已隐藏运行；打开「显示已隐藏」后 URL 带 `hidden=1`、行数恢复，已隐藏行显示「已隐藏」标签且没有隐藏入口/勾选框；点「取消隐藏」只提交 `hidden:false`，行保留且标签消失，恢复勾选框 | `tools/verify-m1-scenarios.js#scn0004T20` |
| SCN-0004-T21 | 正 | 全选只覆盖 2 条已结束且未隐藏的行；逐条勾选后出现「隐藏所选（2）」，确认后一次提交两个 `runId` 与 `hidden:true`；成功后剩 3 行、全部计数为 3、勾选清空且按钮收起 | `tools/verify-m1-scenarios.js#scn0004T21` |
| SCN-0004-T22 | 反 | 非终态行没有隐藏按钮也没有勾选框；对已结束行提交时后端返回 409 `run_not_done`，toast 提示「运行尚未结束，不能隐藏」，只发一次请求、不自动重试，刷新后列表仍为 6 行且不出现「已隐藏」标签 | `tools/verify-m1-scenarios.js#scn0004T22` |
| SCN-0004-T23 | 正 | 每条运行第一行有「提交内容」标签与 `RunSummary.intentPreview`；300 字诉求的预览单行省略（`scrollWidth > clientWidth`）、以 `…` 结尾且不暴露原文尾部；普通诉求仍显示其摘要 | `tools/verify-m1-scenarios.js#scn0004T23` |
| SCN-0004-T24 | 正 | 每条运行分第一行摘要与第二行元信息两行；第二行含运行、工作流/版本、执行节点、当前节点、状态、耗时、开始时间与操作按钮；1440/1024 视口下按钮不越出条目、整页无横向滚动；全选可隐藏位于工具条且只覆盖可隐藏行 | `tools/verify-m1-scenarios.js#scn0004T24` |
| SCN-0004-T25 | 正 | `intentPreview` 为空或字段缺失时显示「未记录提交内容」，不渲染 `undefined`；等待确认/等待继续/终态条目仍分别保留去确认、去继续/终止、隐藏等状态入口 | `tools/verify-m1-scenarios.js#scn0004T25` |
| SCN-0004-T26 | 反 | 初始加载只有一次 `GET /runs`，不为提示词发任何 `GET /runs/{id}`；缺摘要时只显示占位 | `tools/verify-m1-scenarios.js#scn0004T26` |
| SCN-0004-T27 | 正 | 加入同工作区 `queued` 运行后列表共 6 条；「进行中」计数 2 且包含该运行，标签「排队中」、有终止、无去确认/去继续；同工作区运行未被去重 | `tools/verify-m1-scenarios.js#scn0004T27` |
| SCN-0004-T28 | 正 | `queued` 详情显示排队横幅三句文案、无确认/继续入口、有终止；轮询继续，改为 `running` 后自动切到「运行中」且横幅消失 | `tools/verify-m1-scenarios.js#scn0004T28` |
| SCN-0004-T29 | 正 | `waiting_confirm` 提交后响应 `queued`：提示「已提交，排队等待执行位」、显示排队横幅、确认卡消失、不出现「已提交，等待客户端执行」 | `tools/verify-m1-scenarios.js#scn0004T29` |
| SCN-0004-T30 | 正 | `waiting_resume` 续跑响应 `queued`：提示排队、节点回到待执行且保留旧 `taskId`、排队横幅出现，等待横幅与继续入口消失 | `tools/verify-m1-scenarios.js#scn0004T30` |
| SCN-0004-T31 | 正 | 终止排队运行确认文案只影响本次运行；取消只作用于目标 run，同工作区运行仍为「运行中」并有终止入口 | `tools/verify-m1-scenarios.js#scn0004T31` |
| SCN-0004-T32 | 反 | 启动返回 409 `run_conflict` 时不再显示旧工作区占用文案，显示后端消息、保留弹窗且不跳转详情 | `tools/verify-m1-scenarios.js#scn0004T32` |
