---
layer: plan
module: global
status: current
updated: 2026-12-23
---

# 开放问题

本表只收跨工序疑问；需求请建 `requirements/REQ-xxxx.md`。工序领取时在 `brief.md` 记编号；有结论后写去向（转 REQ / 落 `history/decisions/`），条目不删除。

| # | 问题 | 结论/去向 |
|---|---|---|
| OQ-1 | 评审节点**回退次数上限**（超限自动转人工确认节点）——当前按“无上限，人工可终止”演示，如需防死循环可补充。 | — |
| OQ-2 | 人工确认节点**驳回后**是否允许画一条固定「驳回回退边」（与评审节点对称）——建议允许。 | — |
| OQ-3 | **准出打分卡**：R3 未选入节点配置，但轻量看板含“准出记录汇总”——原型按“评审结果记录汇总（非 50 项打分卡配置）”处理，是否认可。 | — |
| OQ-4 | 示例工作流的 4 个模板选择与数量是否认可（见 `design/product.md` 第 7 节）。 | — |
| OQ-5 | 工作流列表「类型」分类维度（研发主流程 / 专项子流程 / 批量审视任务）是否认可。 | — |
| OQ-6 | fan-out 数千规模的演示口径：按 2,048 子任务做聚合统计 + 抽样 50 条明细，是否可接受。 | — |
| OQ-7 | 顶栏右上角用户区域：显示名改为「陈龙」；点击弹出下拉菜单（含退出登录）；可验收口径为全部页面显示「陈龙」、菜单开合、Key 管理跳转、退出登录确认与反馈（原型静态）。 | 已转 `REQ-0001`（2026-10-23）；场景 `SCN-0001`，45/45 通过；Safari 人工走查待验收（R9） |
| OQ-9 | **列表分页**：5 个 live 列表（运行实例 / Skill / 专家 / Harness / 工具）以 `limit=200` 一次拉全量、无翻页，超过后端上限 200 条即静默截断；范围、方式（服务端分页 + 统一分页器 / 前端分页 / 仅补分页器）、每页条数与批次待定。 | 未裁定（2026-11-12 用户指示暂缓、以后再做）；提案见 `works/2026-11-12-list-pagination-proposal/proposal.md`；裁定后转 REQ + SCN 并排期 |
| OQ-10 | **运行最初请求与节点历次提示词**：UI 需要 `RunDetail.intentMarkdown` 与 `GET /runs/{id}/nodes/{nodeId}/prompts`；后端字段名、端点路径与错误码待 `agent-flow-orchaster` 评审确认，确认前 UI 不接 live、不以文件或会话事件兜底。 | 已交付（2026-12-11）：后端按提案落地 `RunDetail.intentMarkdown` 与 `API-62`；UI 接 live，`SCN-0021` 13/13。过程见 `history/works/2026-12-11-run-node-expert-request/` |
| OQ-11 | **文件预览图片读取的后端契约**：需新增运行/工作区原始图片接口；体积上限、图片 MIME 白名单、SVG 是否首期纳入、`file-preview-images` 能力声明与 `API-69`/`API-70` 编号待 `agent-flow-orchaster` / `agent-flow-client` 确认。 | 已交付（2026-12-23）：编排侧 `API-69`/`API-70` 与 client `O-12`/`W-04`、`file-preview-images` 已实现；UI 接入见 `history/works/2026-12-23-image-preview-ui/`。提案归档 `history/works/2026-12-22-image-preview-proposal/` |
