---
layer: design
module: schedules
component: CMP-schedules
requirement: REQ-0047
scenario: SCN-0032
status: active
updated: 2026-12-26
---

# 计划任务与定时触发器

> 导航：运行与运营 / 触发器、计划任务　|　形态：两个一级列表页 + 计划任务独立详情页　|　前置：`design/components/ui-shell/spec.md`、`design/components/schedule-data/spec.md`、`design/components/instances/spec.md`

## 0 模块卡

- 状态：active（2026-12-26 实现，覆盖 `SCN-0032`–`SCN-0034`）
- 单元 / 层：组件 / L2 页面组件（`triggers.html`、`scheduled-tasks.html`、`scheduled-task-detail.html` 三个页面入口）
- 业务价值：为研发人员提供定时触发器的配置面与计划任务的绑定/观察面；没有它，后端的定时触发能力没有用户可见的创建入口，自动执行记录也无法被理解或追到运行结果。
- 负责 / 不负责：负责触发器与计划任务两个独立导航入口、两行条目列表与筛选分页、触发器创建/编辑/启停/删除、计划任务创建/编辑/启停/删除/立即执行、计划任务详情中的原始 intent 与自动执行记录、pending/starting 的短期轮询、删除引用冲突展示；不负责 `nextFireAt` 计算、时区解析、周期触发与补跑、运行启动/排队/人工等待/结果（后端与 `CMP-instances`）、触发器事实历史、工作区登记、工作流或 Harness 的自身维护、自动确认（不出现该开关）。
- 内部逻辑：左侧导航各有一个一级入口。触发器页 `GET /triggers`（`enabled` 过滤 + 分页），两行条目展示名称、周期摘要、时区、启停、下一次触发、更新时间；新建/编辑弹窗提交完整 `config{timezone,recurrence}`，创建带 `type:"timer"` 与 `enabled`，编辑只 PATCH 变化字段且不带 `type`/`enabled`，启停单独走 `/enabled`；写后重新 GET。计划任务页 `GET /scheduled-tasks`（`triggerId`/`workflowId`/`enabled` 过滤 + 分页），用已加载的触发器/工作流/Harness 列表按 ID 联查名称、找不到显示 ID，下一次自动触发只读 `trigger.nextFireAt`（任务与触发器都启用才显示时间，否则给出停用原因），时间按 `config.timezone` 格式化。新建/编辑弹窗从 `GET /scheduled-tasks/{id}` 取完整 intent 模板与最新 revision，先 GET 后编辑；工作区复用 `shared/workspace-picker` 的已登记工作区 + 最近路径 + 手输，只做路径形状校验，不默认填历史路径；intent 为原文 textarea（保留宏，不走所见即所得），给宏说明与可折叠本地预览（固定提示以后端为准），按 UTF-8 字节数限制 262144。计划任务详情显示完整模板、执行记录（`pending` 待启动 / `starting` 启动中 / `started` 已启动 / `failed` 启动失败、attempts、error、runId 的「打开运行」），有 pending/starting 时每 3 秒轮询至消失。立即执行弹窗写清「写入现有运行队列、人工节点按现有规则等待、不写自动执行记录」，可选「指定宏时间」（RFC 3339，带 Z 或偏移；只影响宏、不延迟启动；省略时请求体为空）；成功后给「打开运行」入口并提示不计入记录，失败展示 `run.start` 错误、不造记录。删除任务只删任务和执行记录，不取消已有运行；引用冲突（含工作流/Harness 删除）把 `scheduled_task` 显示为「计划任务」并可跳转。
- 数据所有权：业务数据由编排侧拥有——触发器 `TriggerView` 经 API-71–76，计划任务 `ScheduledTaskSummary/View` 经 API-77–82，自动执行记录 `ScheduledExecutionView` 经 API-84，手动执行产生的 run 归现有运行编排（API-83 + API-43）；本组件不落库、不缓存 DTO、不把列表摘要当详情、不写 localStorage/sessionStorage（选择的筛选和页面加载状态只在内存）；不写 MOCK；页面只持有加载态/错误态、选中过滤与当前弹窗数据。
- 公开契约：入口 `pages/triggers.html`、`pages/scheduled-tasks.html`、`pages/scheduled-task-detail.html?id=<uuid>`；操作 `CMP-schedules#list-triggers`、`#create-trigger`、`#update-trigger`、`#toggle-trigger`、`#delete-trigger`、`#list-scheduled-tasks`、`#create-scheduled-task`、`#update-scheduled-task`、`#toggle-scheduled-task`、`#delete-scheduled-task`、`#detail`、`#intent-template`、`#list-executions`、`#poll-executions`、`#execute-scheduled-task`、`#open-run`。不变量：两个独立一级入口，不合并成一个混合表单；触发器与计划任务各自启停，只有两边都启用且 `nextFireAt != null` 才有下一次自动触发；触发器停用/任务停用分别显示原因；列表不展示 intent 模板正文；编辑必须 GET 详情后用最新 revision 带 `If-Match`，写入成功后重新 GET，409 revision_conflict 保留用户输入不覆盖；页面不显示自动确认开关、不显示触发事实历史、不显示绑定任务数、不提供搜索 `q` 或排序；`started` 只表示运行已创建，不等于完成；手动执行不进入自动执行记录；触发器删除被任务引用时展示 `details.references` 并可跳转。
- 依赖：`DF`（外壳、弹窗、Toast、字段原语；行样式在 `assets/css/main.css` 的 `.sched-*` / `.st-*`）、`assets/js/schedule/data.js`（API-71–84 唯一数据入口）、`assets/js/schedule/model.js`（周期文案、时区格式化、下一次触发原因、表单校验与字段错误纯函数）、`assets/js/schedule/task-form.js`（列表与详情共用的计划任务表单）、`assets/js/schedule/execute.js`（立即执行确认框）、`assets/js/shared/reference-dialog.js` + `reference-text.js`（引用冲突）、`assets/js/shared/workspace-picker.js`（与发起运行共用的工作区选择器）、`assets/js/workflow/data.js`（工作流名称列表）、`assets/js/api.js`（Harness 名称列表）、`assets/js/client-workspaces/data.js`（选择器内的工作区列表）、`assets/js/run/launch-prefs.js`（最近路径偏好，只读/可删）；不 import 其他页面组件。
- 冷热属性：冷（管理面交互）；列表与详情只在打开/点击刷新时拉取；详情存在 pending/starting 时页面内 3 秒轮询，结束后停止；无 SSE、无后台任务、无重试。
- 变化轴：定时周期种类、`ScheduledTask` 绑定字段与 intent 宏、执行状态词表、API 错误码与引用类型；端点/DTO 变化集中在 `CMP-schedule-data`，周期展示与表单变化集中在 `schedule/model.js` 与 `task-form.js`。
- 验证入口：`node tools/verify-scheduled-tasks.js`（SCN-0032–SCN-0034，Playwright WebKit + fake B1/B3）、`node --test tests/shared/schedule-data.test.js`、`node --test tests/shared/schedule-model.test.js`、`npm run test:smoke`（20 页）、`npm run check:docs`。 2026-12-26 已通过：21/21（SCN-0032 7、SCN-0033 8、SCN-0034 6）、schedule-data 9/9、schedule-model 10/10、smoke 20/20、`npm test` 全量通过。
- 验证计划：`SCN-0032` 覆盖触发器列表/五种周期/If-Match/启停/过期 once/校验与引用；`SCN-0033` 覆盖计划任务列表联查/nextFire 原因/筛选分页/表单与工作区选择器/编辑/启停删除/冲突与跨页引用；`SCN-0034` 覆盖详情模板/执行记录四态/轮询/立即执行与宏时间/失败路径/缺失 id；`schedule-data` 单测覆盖端点映射、查询参数、If-Match、错误映射与空请求体；`schedule-model` 单测覆盖周期摘要、时区格式化、下一次触发原因、路径与字节校验。
- 预算：上限 120k token；当前源码 + 规格 + 测试按字节折算约 30k token 以内。
- 单独运行：`npm start` 后访问 `/pages/triggers.html`、`/pages/scheduled-tasks.html`、`/pages/scheduled-task-detail.html?id=<id>`；`node tools/verify-scheduled-tasks.js`。
- 删除测试：删除后触发器与计划任务没有创建/编辑/观察入口，定时能力从产品消失；组件边界保留两个独立列表与一个详情页（不复用 `CMP-instances` 的运行状态机）。
- 已知偏差：触发器不设单独详情页（列表条目已含 TriggerView 全部字段，编辑用弹窗）；不显示每个触发器的绑定任务数（后端无字段，不为此做逐行 N+1 联查）；一次性触发自动停用只显示「已停用 · 无下一次触发」，不新增「已完成」状态；执行记录不做按状态筛选（后端无参数，避免把当前页筛选当全量）；没有执行记录重试按钮；本地 intent 预览仅为前端静态展示，最终以后端渲染为准；触发器/任务名称在取不到关联列表时显示原始 ID。

## 1 页面与操作

| 页面 | 入口 | 主要操作 |
|---|---|---|
| 触发器列表 | `pages/triggers.html` | 启用筛选、分页、新建、编辑、启用/停用、删除；引用冲突跳转计划任务 |
| 计划任务列表 | `pages/scheduled-tasks.html` | 触发器/工作流/启停筛选、分页、新建、编辑、立即执行、查看执行记录、启用/停用、删除 |
| 计划任务详情 | `pages/scheduled-task-detail.html?id=` | 原文模板与宏说明、自动执行记录、立即执行、编辑、启用/停用、删除、打开运行 |

清除：三个页面各自调用 `DF.renderShell({active:'triggers'|'scheduled-tasks'})`，`scheduled-task-detail` 的 active 为 `scheduled-tasks`（同一导航入口高亮）。

## 2 表单契约

- 触发器表单字段：名称（1–80 字）、时区（IANA，选择后原样提交）、周期类型（`once`/`daily`/`weekly`/`biweekly`/`monthly`）、按类型变化的字段、创建才有的初始启停。`time` 用两个 24 小时下拉（时 00–23、分 00–59）拼成 `HH:mm`；`weekdays` 以 `1=周一 … 7=周日` 勾选（不重复）；`anchorDate` 与 `date` 为 `YYYY-MM-DD`；`dayOfMonth` 是 1–31 的数字。
- 计划任务表单字段：名称、触发器、工作流、Harness、工作区、intent 模板、创建才有的初始启停。工作流/Harness/触发器只能从已加载的列表里选择并显示 ID/停用提示；不要求它们启用。`workspacePath` 只校验绝对路径形状（根 `/` 允许，不接受尾斜杠、空段、`.`/`..`）。`intentTemplate` 必填、非空白、UTF-8 字节数 ≤262144。
- 所有写操作在成功后重新 GET 当前列表/详情；页面对 400 `validation_error` 用 `details.field` / `details.issues` 显示字段错误，对 409 `name_conflict` 标名称字段，对 409 `revision_conflict` 用 `details.currentRevision` 提示且保留表单，不自动覆盖。428 是实现缺陷由客户端修，不作为业务提示。

## 3 与现有组件的关系

- 发起运行的工作区选择器原在 `CMP-instances` 的 `instances.js` 内；抽出 `assets/js/shared/workspace-picker.js` 后两处共用，发起运行行为与 DOM id 不变。计划任务表单只借用「已登记工作区 + 最近路径 + 手输」，不默认带出历史路径。
- 计划任务详情的「打开运行」只拼 `instance-detail.html?id=<runId>`，不嵌入运行状态；`started` 的状态与结果由 `CMP-instances` 的 API-43 读取。
- 工作流 / Harness 删除的 409 `referenced` 由 `shared/reference-text.js` 识别 `scheduled_task`，并在列表页以弹窗显示可跳转的引用清单。工作流 / Harness 原有 `run` 引用提示文案与行为保持不变。
