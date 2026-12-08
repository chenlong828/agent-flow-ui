---
layer: requirements
module: workflow-editor
status: delivered
updated: 2026-12-08
---

# REQ-0034 工作流节点绑定专家改为卡片回显 + 可搜索选择弹层

| 字段 | 内容 |
|---|---|
| ID | `REQ-0034` |
| 类型 | `feature` |
| 场景叙述 | 研发人员在编辑器里给节点绑定专家：双击节点后，专家绑定区先显示一张专家卡片（头像色块、名称、角色定位一句话、停用标记），一眼能看出当前绑的是谁、这个角色是干什么的；点「更换」打开选择弹层，左侧可按名称/角色定位/性格搜索并显示每位专家的角色一句话，右侧预览选中专家的职责（Markdown）与完整技能组合，确认后写回节点并回到属性弹层。 |
| 价值 | 专家数量增长后（当前真实环境 25+ 个），原生下拉只有名称，近名项（需求分析/需求拆解、缺陷修复/缺陷定位/缺陷评审/缺陷验证/缺陷收尾）无法区分；选完也看不到绑定结果。后端 `GET /experts` 已返回 `color/role/persona/skillCount`，详情已返回 `duty` 与完整 `skills[]`，只缺前端入口。 |
| 非目标 | 不改专家管理页；不改其他页面的专家选择处（密钥绑定仍用现有勾选弹窗）；不新增后端字段或接口；不做按节点类型推荐/过滤专家；不做专家分组、标签、收藏与最近使用；不引入新的搜索索引或运行时依赖。 |
| 约束 | 列表数据只来自页面已加载的 `state.experts`（`GET /experts?limit=200`），详情经 `API.get('expert', id)` 现取并在弹层内按 id 缓存，弹层关闭即丢弃，不落页面状态；选择弹层全部经 `DF.modal` 打开，属性弹层关闭后由页面按图状态重建（`DF.modal` 单实例）；写回只改 `node.expertId`，仍走既有 `markDirty` 与保存路径；`confirm` 节点不提供绑定入口；专家列表加载失败只降级绑定区（给重试），不改动已有绑定的校验语义。 |
| 影响场景 | `SCN-0019`（新增 T11 验收证据）；`SCN-0006`、`SCN-0026` 不受影响（专家管理页与列表契约不变） |
| 澄清记录 | 2026-12-08：用户确认 ① 形态取「已绑定专家卡片 + 更换弹层」；② 列表需显示角色一句话、头像色块，并提供职责/Skill 详情预览；③ 只用现有 `/experts` 字段，不动后端；④ 本次只改工作流编辑器的节点绑定；⑤ 弹层用「替换-重开」而不做二级浮层；⑥ 单击行只选中并加载详情，再点「绑定此专家」才写回。 |
| 状态 | `delivered`（2026-12-08；`SCN-0019` 28/28，`npm run test:workflow`、`npm run test:gate` 通过） |

## 契约依赖

- 上游：`GET /api/v1/experts`（`ExpertListItem`：`id/name/color/role/persona/enabled/skillCount/refCount/skills[≤3]{id,name}/revision/updatedAt`）；`GET /api/v1/experts/{id}`（`ExpertDetail`：另含 `duty` 与 `skills[]{id,name,categoryCode,categoryLabel,description}`）。均为 B1 现有接口，本次不新增。
- 前端：`CMP-workflow-editor` 新增 `assets/js/workflow/expert-picker.js`（`expertCard` / `openExpertPicker`）；`workflow/views/inspector.js` 的专家绑定区由 `<select>` 改为卡片；`pages/workflow-editor.js` 注入 `loadDetail`、写回 `node.expertId` 并重建属性弹层。
