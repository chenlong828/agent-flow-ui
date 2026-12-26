---
layer: design
module: schedules
component: CMP-schedules
requirement: REQ-0047
scenario: SCN-0032
status: active
updated: 2026-12-26
---

# 预定义任务与触发器

> 导航：运行与运营 / 预定义任务、触发器　|　形态：两个一级列表页 + 预定义任务详情 + 触发器详情 + 绑定详情　|　前置：`design/components/ui-shell/spec.md`、`design/components/schedule-data/spec.md`、`design/components/instances/spec.md`

## 0 模块卡

- 状态：active（2026-12-26 按「预定义任务 + 触发器任务绑定」模型重写，覆盖 `SCN-0032`–`SCN-0034`）
- 单元 / 层：组件 / L2 页面组件（5 个页面入口：`predefined-tasks.html`、`predefined-task-detail.html`、`triggers.html`、`trigger-detail.html`、`trigger-task-detail.html`）
- 业务价值：为研发人员提供可复用的预定义任务定义、触发器、以及两者之间的绑定；没有它，后端 API-71–87 没有配置/观察面：定时规则无处创建，任务定义无法复用，绑定执行记录与手动执行也没有入口。
- 负责 / 不负责：负责预定义任务列表/详情/表单、触发器列表/表单/详情、触发器任务绑定列表与绑定弹窗、绑定详情的执行记录与立即执行、周期表单与 intent 原文/宏说明；不负责 `nextFireAt` 与周期计算、时区解析、运行启动/排队/人工等待/结果（后端与 `CMP-instances`）、触发器事实历史、工作区登记、工作流/Harness 自身维护、自动确认（不出现该开关）、绑定字段覆盖（绑定不保存内容）。
- 内部逻辑：预定义任务保存 name / workflowId / harnessId / workspacePath / intentTemplate，**没有 triggerId、enabled、autoConfirm**；列表只使用 `workflowId`/`harnessId` 过滤，没有启停标签、下次触发与执行记录。触发器只描述何时触发：列表 `GET /triggers`（`enabled` 过滤）、新建/编辑弹窗（五种周期）、启停、删除。触发器详情 `GET /triggers/{id}` + `GET /triggers/{id}/tasks` 展示「已绑定任务」：每项显示预定义任务名（按 `predefinedTaskId` 从 `GET /predefined-tasks` 全量分页联查、缺失显示 ID）、绑定启停、绑定 revision、操作（启用/停用、解绑、立即执行、查看执行记录）；「绑定预定义任务」弹窗列出 API-78 的预定义任务，已绑定项禁用，未绑定可多选，确认后逐个 `POST /triggers/{id}/tasks` 且 body 只有 `{predefinedTaskId}`（不覆盖任何字段）。绑定停用/解绑用**绑定自己的** revision 带 `If-Match`；解绑删除绑定执行记录，不删预定义任务/触发器、不取消运行。绑定详情 `trigger-task-detail.html?triggerId=&id=` 显示绑定信息与 `GET /trigger-tasks/{id}/executions` 执行记录（四态、attempts、error、runId 打开运行），有 pending/starting 每 3 秒轮询至消失；立即执行 `POST /trigger-tasks/{id}/execute` 可选 macroTime（只影响宏、不延迟启动，省略时无 body），不写执行记录；绑定或触发器停用仍可执行。详情页的写操作成功后重新 GET；错误按 400 字段/409 name_conflict/revision_conflict/referenced/invalid_state 处理，409 referenced 展示 `predefined_task` / `trigger` 引用并可跳转。
- 数据所有权：业务数据由编排侧拥有——触发器经 API-71–76，预定义任务经 API-77–81，绑定经 API-82–85，执行记录经 API-87，手动执行 run 归现有运行编排（API-86 + API-43）；本组件不落库、不缓存 DTO、不把列表摘要当详情、不写 localStorage/sessionStorage（选择/加载/筛选只在内存）；不写 MOCK。页面只持有加载态、错误态、筛选与选中弹窗数据。`localStorage` 只经 `launch-prefs` 读最近工作区路径（可删），预定义任务表单不回填历史路径。
- 公开契约：入口 `pages/predefined-tasks.html`、`pages/predefined-task-detail.html?id=<uuid>`、`pages/triggers.html`、`pages/trigger-detail.html?id=<uuid>`、`pages/trigger-task-detail.html?triggerId=<uuid>&id=<uuid>`；操作 `CMP-schedules#list-predefined-tasks`、`#detail-predefined-task`、`#create-predefined-task`、`#update-predefined-task`、`#delete-predefined-task`、`#list-triggers`、`#create-trigger`、`#update-trigger`、`#toggle-trigger`、`#delete-trigger`、`#trigger-detail`、`#bind-predefined-tasks`、`#toggle-binding`、`#unbind-binding`、`#binding-detail`、`#list-executions`、`#poll-executions`、`#execute-binding`、`#open-run`。不变量：预定义任务无启停/无 triggerId/无执行记录；触发器下可绑定多个预定义任务，同一预定义任务可绑定多个触发器，各绑定有独立 ID/revision/执行记录；绑定不覆盖预定义任务字段；触发器「下一次触发」只读 trigger.enabled 与 `nextFireAt`（不因某个绑定停用改变）；绑定停用只停止为它建新记录，不取消已建档/已启动的运行；执行记录只到运行创建成功，`started` 不等于完成；手动执行不进入执行记录；删除触发器/预定义任务/解绑遵守主文档的引用与确认语义。
- 依赖：`DF`（外壳、弹窗、Toast、字段原语、`main.css` 的 `.sched-*` / `.st-*` / `.bind-*` 样式）、`assets/js/schedule/data.js`（API-71–87 唯一数据入口）、`assets/js/schedule/model.js`（周期文案、时区格式化、bindingNextFireText、路径/字节/macroTime 校验、intent 预览）、`assets/js/schedule/predefined-task-form.js`、`trigger-form.js`、`trigger-actions.js`、`trigger-bind-modal.js`、`execute.js`、`timezones.js`、`assets/js/shared/workspace-picker.js`、`shared/reference-dialog.js`、`workflow/data.js`（工作流名称列表）、`api.js`（Harness 名称列表）、`client-workspaces/data.js`、`run/launch-prefs.js`；不 import 其他页面组件。
- 冷热属性：冷（管理面交互）；列表/详情在打开或点击刷新时拉取；绑定详情中存在 pending/starting 时页面内 3 秒轮询，结束后停止；无 SSE、无后台任务、无重试。
- 变化轴：周期种类、触发器类型扩展点 `type`+`config`、预定义任务字段与 intent 宏、`TriggerTaskView` 与执行状态词表、引用类型；DTO 变化集中在 `CMP-schedule-data`，表单与周期展示集中在 `model.js` + 三个表单/弹窗模块。
- 验证入口：`node tools/verify-scheduled-tasks.js`（SCN-0032–0034，25/25；Playwright WebKit + fake B1/B3）、`node --test tests/shared/schedule-data.test.js`（11/11）、`node --test tests/shared/schedule-model.test.js`（10/10）、`npm run test:smoke`（22 页）、`npm run check:docs`。2026-12-26 已通过：SCN-0032 7/7、SCN-0033 9/9、SCN-0034 9/9、smoke 22/22、`npm test` 全量通过。
- 验证计划：SCN-0032 覆盖触发器列表/五种周期/If-Match/启停/过期 once/校验与 `predefined_task` 引用；SCN-0033 覆盖预定义任务列表/筛选分页/无 enabled/表单与详情/编辑/删除/冲突/`predefined_task` 与 `trigger` 引用；SCN-0034 覆盖触发器详情绑定列表/多选绑定弹窗/重复绑定/绑定启停解绑/绑定详情执行记录四态/轮询/立即执行/跨触发器复用/缺参 404；`schedule-data` 单测覆盖 17 端点、查询编码、If-Match、execute body、全量分页 helper、错误映射；`schedule-model` 覆盖周期摘要、时区、bindingNextFire、路径/字节/宏时间、预览。
- 预算：上限 120k token；源码 + 规格 + 测试按字节折算约 45k token 以内。
- 单独运行：`npm start` 后访问 `/pages/predefined-tasks.html`、`/pages/triggers.html`、`/pages/trigger-detail.html?id=<id>`、`/pages/trigger-task-detail.html?triggerId=<id>&id=<id>`；`node tools/verify-scheduled-tasks.js`。
- 删除测试：删掉后预定义任务/触发器/绑定没有入口，API-71–87 无可见配置与观察面，定时能力从产品消失；五页共享同一数据服务、表单与绑定组件，保留独立组件边界，不并入 `CMP-instances`。
- 已知偏差：预定义任务没有独立「绑定数」或引用查询端点，故不能在列表显示绑定数；绑定名按 ID 从预定义任务列表全量联查，缺失显示 ID；没有单条绑定 GET，绑定详情从触发器任务列表按 ID 查找；本地 intent 预览用独立预览时区示意，最终以后端渲染为准；预定义任务详情时间用 ISO 时间戳的前 16 字符（UTC）显示，不规定时区；执行记录无按状态筛选、无重试按钮；`started` 不显示运行完成；旧 `scheduled-tasks` 页面与端点已删除。

## 1 页面与操作

| 页面 | 入口 | 主要操作 |
|---|---|---|
| 预定义任务列表 | `pages/predefined-tasks.html` | 工作流/Harness 筛选、分页、新建、编辑、删除 |
| 预定义任务详情 | `pages/predefined-task-detail.html?id=` | 原文模板、宏说明/本地预览、编辑、删除 |
| 触发器列表 | `pages/triggers.html` | 启用筛选、分页、新建、编辑、启用/停用、删除；名称/详情入口 |
| 触发器详情 | `pages/trigger-detail.html?id=` | 触发器信息、已绑定任务、绑定预定义任务、绑定启停/解绑/立即执行/查看执行记录；编辑/启停/删除触发器 |
| 绑定详情 | `pages/trigger-task-detail.html?triggerId=&id=` | 绑定信息、自动执行记录、轮询、刷新、立即执行、启停/解绑 |

三个列表详情页都调用 `DF.renderShell`：预定义任务页 `active:'predefined-tasks'`，触发器及其详情/绑定详情 `active:'triggers'`。

## 2 表单契约

- 触发器表单：名称、时区（IANA 选择，默认浏览器时区并标注）、周期类型、按类型字段（`date` / `weekdays` / `anchorDate` / `dayOfMonth` / `time`）、创建时才有的初始启停；`time` 为 24 小时制时/分下拉；编辑不出现 `type`/`enabled`，只 PATCH 变化字段，时区/周期变化提交完整 config。
- 预定义任务表单：名称（1–80）、工作流、Harness、工作区、intent 模板；无触发器选择、无启停、无 autoConfirm。intent 原文 textarea、四个宏插入按钮、UTF-8 字节数 ≤262144、可折叠本地预览（预览时区下拉仅示意）。编辑时顶部固定提示：修改会影响所有仍绑定它的触发器之后的自动处理；不改已建档/已启动执行、不自动启停绑定。
- 绑定弹窗：只选预定义任务；已绑定禁用；不提供工作流/Harness/工作区/intent 覆盖字段；请求体仅 `predefinedTaskId`；重复绑定 400 在弹窗内显示。
- 所有写操作成功后重新 GET；400 字段错误/409 name_conflict 保留输入并聚焦对应字段；409 revision_conflict 提示 currentRevision 不静默覆盖；428 是实现缺陷；409 referenced 用共享引用弹窗展示 `predefined_task` / `trigger` 并可跳到详情。

## 3 与其他组件的关系

- 预定义任务的工作区复用 `assets/js/shared/workspace-picker.js`（已登记工作区 + 最近路径 + 手输），发起运行原有行为不变；不默认带出历史路径。
- 绑定详情的「打开运行」只拼 `instance-detail.html?id=<runId>`，不嵌入运行状态；`started` 的真实状态由 `CMP-instances` 的 API-43 读取。
- 工作流 / Harness 删除的 409 `referenced` 由 `shared/reference-text.js` 识别 `predefined_task`；删除预定义任务时识别 `trigger`，由 `shared/reference-dialog.js` 统一展示可跳转引用。原有 `run` 引用提示保持不变。
