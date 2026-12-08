---
layer: design
module: workflow-editor
status: verified
flow: edit-workflow-live
scenario: SCN-0019
execution: playwright
updated: 2026-12-08
---

# SCN-0019 工作流编辑器同源加载、校验与保存

> 需求：`REQ-0017`；节点属性交互调整见 `REQ-0020`；专家绑定卡片与选择弹层见 `REQ-0034`。

## 入口

- `CMP-workflow-editor/assets/js/pages/workflow-editor.js#init`
- `CMP-workflow-editor/pages/workflow-editor.html?id=<workflowId>`
- `CMP-bff/bff/index.js#handle`（同源转发，B3 `/api/v1/workflows/{id}*`）

## 运行序

1. 带 `?id=<uuid>` 进入，`GET /workflows/{id}` 加载当前定义；画布按 `graph.nodes/edges/stages` 渲染，应用 `graph.viewport` 与节点/阶段 `layout`；缺 id 显示错误并回列表，不静默回落第一条。
2. 单击节点/阶段/连线只切换选中高亮，双击才打开属性弹层；弹层由 `DF.modal` 的 `size:'screen'` 提供，宽高各为视口 90%，头部/底部固定，表单内容在弹层主体内滚动（窗口 resize 重算，Esc/遮罩/× 关闭）。在弹层内修改名称/类型/专家绑定（专家绑定区显示角色卡片，点「更换」打开可搜索的选择弹层，选中看职责与技能组合后确认写回）；增删阶段/节点/边；新增节点/阶段只选中不自动弹层。节点/阶段可拖到画布可视区任意位置（含四边；越过画布原点记负坐标，B3 `layout.x/y` 无下界）；ID 由 `workflow/model` 生成并满足 B3 规则；6 类节点类型与边类型（seq/rollback）按矩阵约束；每节点上/右/下/左四向锚点，从哪边拖出写 `outSide`、投放到目标哪边写 `inSide`（落在主体取朝向源节点的一侧），存入 `node.layout`；缺省按中心相对位置自动选边；同一节点的入边和出边不能落在同一个锚点，冲突时拒绝并提示，旧数据同侧时加载后清空出口回落自动。拖拽时显示跟随指针/目标锚点的虚线预览，悬停目标由 `validate.checkNewEdge` 判定并标绿/标红，非法目标提示原因且不建边。阶段标题单击不置 dirty，实际拖动后才置 dirty。
3. 实时本地校验：`workflow/validate` 产出 `errors/warnings`；有 error 的节点/边加红框角标，图级问题（缺 start/end、seq 环、缺专家）显示顶部阻断条；保存按钮置灰；校验面板列出全部问题，点击定位。
4. 手动保存：图合法时 `PUT /workflows/{id}/definition` 带 `If-Match`，body `{graph}`（含 `stages/nodes/edges/viewport`）；成功刷新 revision 与 warnings，清除未保存标记。
5. 视口：平移/缩放只改本地视图，不算未保存修改；保存时把当前 `viewport` 随图提交；布局按 `dsl.schema.json` 本地校验，非法则阻断保存。
6. 离开：存在未保存修改时 `beforeunload` 与页内跳转二次确认；无未保存则直接离开。
7. 导出 DSL：`GET /workflows/{id}/dsl?format=json|yaml`；编辑器只读预览/复制/下载，不导入（导入在列表页）。
8. 移除发布/版本/运行入口；编辑器不提供运行入口。

失败路径：保存遇 400 → 展示 `details.issues` 并定位，保留编辑态；409 → 提示刷新/对比，不覆盖；428 → 提示重新加载；404 → 回列表；后端不可用不回落 MOCK。

## 不可变引用

- B3 API-37/38/40：整图替换；`graph.viewport` 随图保存或清空；拓扑/绑定/专家不存在 400；停用专家 warning；`If-Match` 缺失 428、旧 revision 409。
- `WorkflowGraph`：`stages/nodes/edges` + 可选 `viewport`；节点类型 `start|end|agent|review|confirm|fanout|fanin`；边 `seq|rollback`；ID 规则同上。
- `layout/viewport` 由前端拥有、后端透传；前端以 `src/components/workflow/dsl.schema.json` 为详细结构来源。节点 `layout.inSide/outSide` 是显示字段（top/right/bottom/left），不进入边的 `from/to/kind`，不影响拓扑与执行语义。
- 页面入口 `pages/workflow-editor.html?id=` 与列表跳转约定；查看/编辑共用页面。

## 测试

执行层：Playwright WebKit（DOM + 网络拦截/ B3 stub）；可执行：`node tools/verify-workflow-editor.js`（Playwright WebKit + fake B3/B1）。

最近一次执行：2026-12-08，28/28 通过（T1 3 / T2 2 / T3 3 / T4 4 / T5 3 / T6 3 / T7 2 / T8 2 / T9 1 / T10 1 / T11 4）。

真实 B3 写路径追加验证（2026-10-30）：从列表创建临时工作流进入本页，改名后保存（元数据 PUT + definition PUT，revision 2），`layout`/`viewport` 落库；随后由列表删除，GET 404。

| ID | 类型 | 断言 | 对应脚本 |
|---|---|---|---|
| SCN-0019-T1 | 正 | 加载真实详情：节点/边/阶段数与 DTO 一致；`viewport` 与节点/阶段 `layout` 应用；单击只选中不弹层，双击节点/阶段/连线打开 90% × 90% 属性弹层，视口变矮后重算高度且内容走弹层内部滚动；未知 id 不回落首条 | `tools/verify-workflow-editor.js` |
| SCN-0019-T2 | 正 | 改名/改专家/增删阶段节点边后保存：元数据与图各一次 PUT，`If-Match` 依次为当前 revision；请求体含完整 `graph`/`layout`/`viewport`；revision 更新；未保存标记清除 | `tools/verify-workflow-editor.js` |
| SCN-0019-T3 | 正 | 非法图：保存置灰、问题元素红框、校验面板定位；修正后恢复可保存；服务端 400 issues 回填定位 | `tools/verify-workflow-editor.js` |
| SCN-0019-T4 | 反 | 409/428 不覆盖、提示刷新；离开有未保存修改弹确认；无发布/版本/运行入口；不回落 MOCK | `tools/verify-workflow-editor.js` |
| SCN-0019-T5 | 正 | 画布拖动可达边缘：80% 与 45% 缩放下开始节点可拖到画布左上边缘（节点与画布边距 ≤5px）、越过原点记负坐标；「适应画布」后负坐标节点仍在可视区 | `tools/verify-workflow-editor.js` |
| SCN-0019-T6 | 正/反 | 连线拖拽：虚线预览跟随指针；合法目标绿框、松开建立连线；非法目标（结束节点出边）红框、松开提示原因且不新增连线；结束后预览与高亮清除 | `tools/verify-workflow-editor.js` |
| SCN-0019-T7 | 正 | 四向锚点：每节点 4 个锚点；从底部拖到顶部后 `outSide=bottom`/`inSide=top` 写入节点 layout；刷新后按 layout 还原贴边，旧边（无选边）回落右→左自动选边 | `tools/verify-workflow-editor.js` |
| SCN-0019-T8 | 反 | 同一节点进出同锚点被拦截：源出口与已有入口相同、目标入口与已有出口相同，均红框提示且不新增/替换连线 | `tools/verify-workflow-editor.js` |
| SCN-0019-T9 | 正 | 旧数据 `inSide === outSide` 加载后清空 `outSide`，保存请求不再携带同侧出口，图恢复可保存 | `tools/verify-workflow-editor.js` |
| SCN-0019-T10 | 正 | 连线终点箭头：seq 路径带 `marker-end=url(#arw)` 且 marker 填充可见，rollback 使用紫色 `arw-rb` | `tools/verify-workflow-editor.js` |
| SCN-0019-T11 | 正 | 专家绑定卡片回显姓名与角色定位，「更换」打开 900×640 选择弹层；搜索过滤与无结果文案、↑↓/Enter 绑定生效；详情区渲染职责 Markdown、性格与技能组合；详情请求 500 时显示错误并可重试，重试成功后仍能完成绑定；Esc 取消不改动已有绑定 | `tools/verify-workflow-editor.js` |
