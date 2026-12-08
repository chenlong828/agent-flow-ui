---
layer: design
module: workflow-editor
component: CMP-workflow-editor
requirement: REQ-0017
scenario: SCN-0019
status: active
updated: 2026-12-08
---

# 工作流编辑器（B3 live）

> 导航：流程研发 / 工作流 → 编辑器　|　形态：画布 + 双击属性弹层 + DSL　|　前置：`design/components/ui-shell/spec.md`、`design/components/workflow-data/spec.md`

## 0 模块卡

> 追溯：`REQ-0017` / `SCN-0019`（verified；Playwright 28/28）+ `REQ-0034` / `SCN-0019-T11`（专家绑定卡片与选择弹层）。

- 状态：active（2026-10-30 从 MOCK 原型切到 B3 live）
- 单元 / 层：组件 / L2 页面组件
- 业务价值：让 B3 当前工作流定义可被真实编辑与持久化；没有它，`stages/nodes/edges`、`layout/viewport`、专家绑定与乐观锁都没有 UI 入口。
- 负责 / 不负责：负责加载详情、画布/阶段/节点/边编辑、专家绑定（卡片回显 + 选择弹层）、本地校验与阻断、手动保存、DSL 只读预览/复制/导出；不负责新建（列表向导/复制）、导入（列表页）、列表检索、运行/发布/版本（明确不做）。
- 内部逻辑：B3 图 → `toEditorGraph`（layout→x/y/box，viewport 归一）；编辑只改视图模型；`validateEditorGraph` 实时产出 errors/warnings；保存时 `toB3Graph`（box→layout）并 `PUT /definition` 带 `If-Match`；名称/类型/描述变更先 `PUT /workflows/{id}`，再用新 revision 保存图；视口平移/缩放不算 dirty，保存时随图提交。
- 数据所有权：B3 `WorkflowDefinition` 的唯一编辑写入口（经 `workflow/data`）；页面只持有当前详情、编辑器图、selection/dirty 等内存态；不写 localStorage、不写 `MOCK`。节点选边 `inSide/outSide` 是前端布局字段，写入 `node.layout` 后随图保存，不参与拓扑。
- 公开契约：入口 `pages/workflow-editor.html?id=<uuid>`；操作 `#open`、`#add-node`、`#connect-edge`、`#inspector`、`#validate`、`#save`、`#dsl`；不变量：单击只选中，双击节点/阶段/连线才打开属性弹层；属性弹层占视口 90% × 90%，内容超出时在弹层主体内部滚动，Esc/遮罩/× 关闭；专家绑定区先显示卡片（色块/名称/角色定位/停用标记），点「更换」打开 900×640 选择弹层（左列表可搜索、右详情），单击行只选中并加载 `GET /experts/{id}`，点「绑定此专家」才写回 `node.expertId`，Esc/取消不改绑定；`confirm` 节点不提供绑定入口；非法图保存按钮置灰、问题元素红框、图级阻断条；写操作必须带 `If-Match`；409/428 不覆盖当前编辑；缺 id/404 显式报错，不回落第一条；每节点四向锚点、seq 边仍最多一进一出，选边只影响贴边不影响 `from/to/kind`。
- 依赖：`DF`（外壳、`modal` 90% 大弹层与选择弹层、`searchBox`、Toast、下载）、`API`（专家列表 `list` 与详情 `get`）、`workflow/expert-picker`（`expertCard` / `openExpertPicker`）、`shared/markdown`（职责预览）、`workflow/model`、`workflow/validate`（含 `checkNewEdge`）、`workflow/data`、`workflow/views/{canvas,inspector,dsl}`、`shared/canvas-geometry`（连线几何）；不依赖列表页 JS；跨页只走 URL。
- 冷热属性：冷；单详情加载 + 用户编辑，无轮询。
- 变化轴：节点类型/边类型/校验矩阵；`layout/viewport` 结构变化集中在 `model`；三块视图分别演进。
- 验证入口：`node tools/verify-workflow-editor.js`（SCN-0019，28/28）；`npm run test:workflow`；真实 B3 只读走查 `/pages/workflow-editor.html?id=<真实 id>`。
- 验证计划：T1 加载/layout/viewport、单击只选中与双击 90% 属性弹层、未知 id；T2 编辑与保存（含元数据、If-Match、layout/viewport）；T3 非法图阻断与服务端 400 回填；T4 409/428、离开警告、无发布/版本/运行；T5 节点拖动可达画布左上边缘（80% 与 45% 缩放）、`fit` 含负坐标；T6 连线拖拽预览、目标合法性高亮与非法投放拦截；T7 四向锚点、选边写入 layout、刷新后还原；T8 同一节点进出锚点相同被拦截；T9 旧数据同侧进出加载后自动拆开；T10 连线终点箭头可见；T11 专家绑定卡片回显、选择弹层搜索/键盘/详情、详情失败重试、Esc 取消不改绑定。
- 预算：页面编排约 28 KB + 三视图约 7 KB + 本规格；远低于 120k token。
- 单独运行：`npm start` → `/pages/workflow-editor.html?id=<workflowId>`。
- 删除测试：删除后工作流只能被创建/删除，不能改结构、校验或导出 DSL，编排能力整体消失；故保留独立页面。
- 已知偏差：2026-11-12 已对齐 B3 七类节点（删除 `fanin`、新增 `split`、`fanout` 唯一前驱必须是 `split`）；元数据与图是两次 PUT，非原子；元数据成功、图失败时列表名称已变、图未变（页面保留编辑态并提示）。无自动保存/草稿/版本历史/发布/运行。现有 B3 测试数据需确认后清理。2026-11-13 四向锚点与选边：`inSide/outSide` 作为前端布局字段写入 `node.layout`，B3 运行时不解释；`dsl.schema.json` 的 node layout 同步允许这两个可选枚举。2026-11-19 连线几何抽到 `shared/canvas-geometry`（`REQ-0028`），编辑器连线输出保持逐字不变，由 `tests/workflow/canvas.test.js` 的基准路径锁定。
- 2026-11-13 修复画布拖动死区：`#cvScaler` 曾按默认中心缩放、节点/阶段坐标被 `Math.max(0, …)` 钳在原点右侧下方，开始节点在 80% 缩放下距画布左边 116px / 上边 65px 即停，45% 缩放下约 498px / 264px；现改为左上变换原点、允许负坐标并还原滚动偏移，`fit` 按包围盒平移（`SCN-0019-T5`）。
- 2026-11-17 属性编辑从右侧抽屉改为双击弹层（`REQ-0020`）：单击只做选中高亮，双击节点/阶段/连线打开 90% × 90% 视口弹层（`DF.modal size:'screen'`），弹层尺寸随窗口 resize 重算，内容超出时在弹层主体内滚动；新增节点/阶段只选中不自动弹层，避免遮挡调色板；阶段拖动改为实际移动后才置 dirty（此前单击阶段标题也会置 dirty）。
- 2026-12-08 专家绑定从下拉改为卡片 + 选择弹层（`REQ-0034`）：原生 `<select>` 只能显示名称，专家增多后近名项无法区分、选中结果也不可核对；现改为卡片回显 `color/name/role/enabled`，`openExpertPicker` 提供搜索、列表、「当前」标记与详情预览（`duty` 走 `shared/markdown`，技能组合取 `GET /experts/{id}`）。`DF.modal` 单实例，选择弹层打开时属性弹层关闭、关闭后按图状态重建，编辑不丢；`confirm` 节点仍不提供绑定入口。

## 1 页面定位

以画布维护「阶段 + 节点 + 有向边」结构，节点绑定专家；评审/确认节点可发回退边；`split` 负责拆分、`fanout` 负责展开并行（`fanout` 的唯一 seq 前驱必须是 `split`）。双击元素在 90% 视口弹层编辑属性，底部显示校验问题；DSL 只读。

## 2 布局

```
┌ [名称输入] 已保存·rN [画布|DSL] [校验] [保存] ┐
│ 节点面板 │ 画布（阶段框/连线/节点/缩放）        │
│          │ 校验面板（错误/警告）               │
└────────────────────────────────────────────────┘

双击节点/阶段/连线 → 90% × 90% 属性弹层（内容内部滚动）
```

- 选中与打开分离：单击画布元素只切换选中高亮并支持 Delete 删除；双击才打开属性弹层。
- 属性弹层使用 `DF.modal.open({ size: 'screen' })`：宽高各为视口 90%，头部标题与底部「关闭/保存」固定，表单区在 `.d-body` 内滚动；窗口尺寸变化时重算；Esc、遮罩点击、右上 × 均可关闭。
- 弹层内容按卡片分栏（`#we-inspector` grid），大屏不把表单拉成单列满宽。
- 新增节点/阶段只选中并置 dirty，不自动弹层；需要编辑时双击。

## 3 编辑与约束

- 节点类型：`start|end|agent|split|review|confirm|fanout`（与 B3 七类一致，`fanin` 已删除）；边：`seq|rollback`；ID 由 `model.newId` 生成，符合 B3 规则。
- `start/end/agent/split/review/fanout` 必须绑定专家；`confirm` 禁止绑定专家；`fanout` 的唯一 seq 前驱必须是 `split`；回退只能从 review/confirm 指向 seq 祖先且不能指向 end。
- 顺序边每个节点最多一进一出；拖出边会替换同源/同目标的旧 seq；回退边每个源最多一条。
- 端口拖拽连线：每节点上/右/下/左四个锚点；从哪边拖出写 `outSide`，投放到目标哪边写 `inSide`，落在节点主体取朝向源节点的一侧；选边存入 `node.layout.inSide/outSide`（`top|right|bottom|left`），缺省按两节点中心相对位置自动选边（横向差 ≥ 纵向差走左右，否则上下）。
- 同一节点的入边和出边必须落在不同锚点：创建时若出口与已有入边同侧、或入口与已有出边同侧，拒绝并提示换端口；旧数据加载时若 `inSide === outSide` 则清空出口回落自动；自动算出的两侧相同时，按目标方向把自动的一侧错到未占用边。
- 连线渲染：seq 边终点灰色箭头、rollback 边终点紫色箭头，按曲线切线自动定向；箭头由 `<marker>` 提供，连线样式改用 `svg.cv-edges > path` 直接子选择器，避免 `fill:none` 命中 marker 内部路径。
- 拖拽反馈：源端口到指针/目标锚点画虚线橡皮筋（直线跟随，不套用边曲线）；悬停目标由 `validate.checkNewEdge` 判定，合法绿框、非法红框；非法投放 Toast 原因且不建边（自连、开始入边、结束出边、seq 环、fanout 前驱、回退祖先）；合法投放才进入替换与建边。选边只影响渲染贴边，不进入 `from/to/kind` 或拓扑校验。连线几何（锚点、自动选边、冲突错开、曲线、箭头、回退标签位置、视口 transform）统一由 `shared/canvas-geometry` 计算，运行轨迹图复用同一套；编辑器只负责选中/错误/命中/预览等专属标记。
- 保存前本地校验 errors 必须为 0；服务端 400 的 `details.issues` 回填到面板/红框，并保留编辑态。
- 专家绑定：属性弹层先渲染卡片（头像色块取 `expert.color`，名称 + `role` 一句话，停用显示「已停用」）；绑定 id 不在当前列表时显示「专家不在当前列表」并可重新选择；专家列表加载失败时卡片降级为错误态 + 「重试」，不静默清空绑定。选择弹层 900×640，左栏 330px 列表、右栏详情；搜索匹配名称/角色定位/性格，↑↓ 切换、Enter 绑定、Esc 关闭；行单击只选中并加载详情，`#xp-ok` 才写回；详情请求失败在详情区给错误 + 「重试」，不阻塞绑定。

## 4 保存与并发

- 名称/类型/描述有变更：先 `PUT /workflows/{id}`（`If-Match` 当前 revision），成功后用返回 revision 再 `PUT /definition`。
- 图保存：`PUT /workflows/{id}/definition`，body `{graph}`，`If-Match` 当前 revision；成功清 dirty、刷新 revision/warnings。
- 409：提示刷新/版本冲突，不覆盖；428：提示缺少版本条件；404：提示已删除。
- 视口/布局：pan/zoom 只改本地 viewport，不置 dirty；保存时提交当前 viewport 与节点/阶段 layout。画布以左上为变换原点（`#cvScaler{transform-origin:0 0}`），节点/阶段可拖到可视区任意位置，越过原点记负坐标（B3 `layout.x/y` 为 number、无下界）；指针坐标换算需还原画布 `scrollLeft/scrollTop`；「适应画布」按内容包围盒（含负坐标）平移。

## 5 DSL

- 只读预览由本地编辑图生成（`toDsl`），不提交；导出 JSON/YAML 走 B3 已保存版本；不提供导入（列表页负责）。

## 6 离开与禁止入口

- `beforeunload` 与页内链接在 dirty 时二次确认；无 dirty 直接离开。
- 无发布、版本历史、运行、更新人入口；不 import `MOCK`。

## 7 数据依赖

B3 详情/定义/校验/导出全部经 `workflow/data`；专家列表与详情经 `API`（`list` / `get`），详情弹层内按 id 缓存、关闭即弃。页面不直接 `fetch /api/v1/workflows*`。
