---
layer: history
module: instances
status: frozen
updated: 2026-12-11
---

# 工序：运行节点专家、最初请求与提示词可见性

## 需求

- `REQ-0037`：运行节点弹层增加「专家」Tab（专家卡 + Skill 联动 + 最初请求 + 默认折叠的历次提示词调试）；文件视图显示当前目录绝对路径；执行会话概览更紧凑。

前置：`REQ-0022` / `REQ-0023`（节点观测与执行会话）、`REQ-0030` / `SCN-0025`（共享 Skill 面板）、`REQ-0036`（运行详情现状）。后端改动不在本仓库，先产出 proposal。

## 背景

运行详情的节点弹层目前只有「概要 / 文件 / 执行会话 / 会话日志」四个 Tab。专家只显示一个名字；Skill 装配与职责要跳到专家管理页才能看；最初请求只能去 task-space 找 `intent.md`；编排侧实际发给节点的 prompt 没有可见入口；文件视图只有相对路径；会话概览在 13 寸屏上占掉近半屏。用户要求在不改运行状态机的前提下，把这些「审查所必需的事实」放回节点弹层，并提高小屏信息密度。

## 验收标准

1. `SCN-0021` 新增 T9–T12 并通过（Playwright，`tools/verify-node-observability.js`）：
   - T9：节点弹层出现「专家」Tab；显示专家名/职责/Skill 装配顺序；点 Skill 打开共享 Skill 面板查看态并叠在节点弹层之上；关闭后回到节点弹层且 Tab/轮次不变；显示最初请求。
   - T10：调试区默认折叠；展开后按 `visit` 升序、同轮按下发时间升序展示该节点历次 prompt 原文；多轮节点两轮都出现；同一轮确认续跑产生的多次下发也逐条出现；接口失败有错误态与重试；不出现 `sessionId`/`attemptId`。
   - T11：文件 Tab 与页头任务文件都显示当前目录绝对路径；切根/进目录后同步更新；根路径缺失时显示不可用。
   - T12：执行会话概览在宽屏单行六格、窄屏按列换行，六个指标仍全部可见；小屏下事件区高度不小于改造前（用视口/像素断言或截图记录）。
2. `REQ-0037` 的非目标不被突破：无编辑/重跑/提示词导出；不读 `intent.md` 兜底；不把 prompt 写入 localStorage；不新增依赖。
3. 后端 `RunDetail.intentMarkdown` 与节点提示词端点按 `proposal.md` 合并并通过其自身测试后，UI 才接 live；后端未就绪时 UI 显示明确占位，不伪造数据。
4. 文档同步：`CMP-instances`、`CMP-run-files`、`CMP-run-session`、`CMP-run-data`、`SCN-0021`、本工序 `result.md`；`npm run test:gate` 通过。

## 任务表

| ID | 类型 | 组件 | 状态 | 装载清单 |
|---|---|---|---|---|
| T-0037-01 | design | 无（跨仓契约提案） | 已完成（2026-12-11） | 本 brief、`REQ-0037`、`proposal.md`、`agent-flow-orchaster` 的 `src/components/run/{types,queries,service}.ts`、`scheduler/{types,service,store}.ts`、`http-gateway/routes/run.ts`、`openapi.yaml`、`SCN-0021` |
| T-0037-02 | change | `CMP-ui-shell` + `CMP-skills`（共享面板宿主） | 已完成（2026-12-11） | `assets/js/ui.js`（`modal` 增加可选 stack）、`pages/skill-panel-modal.js`（`stack` / `readOnly` 选项）、`SCN-0025` |
| T-0037-03 | change | `CMP-instances` | 已完成（2026-12-11） | `pages/instance-detail.js`、`assets/js/run/views/expert.js`（新内部视图）、`assets/js/run/node-view.js`、`assets/js/run/data.js`、`pages/instance-detail.html`、本规格、`SCN-0021` |
| T-0037-04 | change | `CMP-run-files` | 已完成（2026-12-11） | `assets/js/run/views/files.js`、`pages/instance-detail.js` 两处挂载、run-files 规格、`SCN-0021-T11` |
| T-0037-05 | change | `CMP-run-session` | 已完成（2026-12-11） | `assets/js/run/views/session.js`、`pages/instance-detail.html` 的 `rs-*` 样式、run-session 规格、`SCN-0021-T12` |
| T-0037-06 | verify | 四组件 | 已完成（2026-12-11） | `tools/verify-node-observability.js`、`tests/shared/run-data.test.js`、`SCN-0021`、真实 run 走查 |

## 装载清单（必读）

- `docs/requirements/REQ-0037-run-node-expert-request.md`
- `docs/design/scenarios/operations/instances/inspect-node-observability/scenario.md`
- `docs/design/components/instances/spec.md`、`run-files/spec.md`、`run-session/spec.md`、`run-data/spec.md`、`ui-shell/spec.md`
- `assets/js/pages/instance-detail.js`、`pages/instance-detail.html`
- `assets/js/run/views/files.js`、`session.js`、`node-view.js`、`assets/js/run/data.js`
- `assets/js/pages/skill-panel-modal.js`、`skill-panel.js`、`assets/js/ui.js`（`modal`）
- `tools/verify-node-observability.js`、`tools/fake-b1.js`
- 后端只读：`agent-flow-orchaster` 的 `src/components/run/*`、`scheduler/*`、`http-gateway/routes/run.ts`、`openapi.yaml`

## 已确认（2026-12-11）

- 新增一个「专家」Tab，集中放专家卡、Skill 列表、最初请求与提示词调试；Tab 顺序为 概要 / 专家 / 文件 / 执行会话 / 会话日志。
- 提示词调试默认折叠，展开后展示编排侧实际发给该节点的全部 prompt；节点多次进入时逐次展示，不做截断或摘要。
- 最初请求由后端 `RunDetail.intentMarkdown` 提供，UI 不以 `intent.md` 或会话事件兜底。
- 点 Skill 打开现有共享 Skill 面板的查看态；需要叠在节点弹层之上，关闭后保留节点弹层现场。
- 本轮只改 `agent-flow-ui`；先出后端 proposal，后端确认合并后再接 UI。
- 文件绝对路径与紧凑概览不依赖后端，可在后端确认前单独交付。

## 实现结果（2026-12-11）

- `CMP-instances`：节点弹层新增「专家」Tab（`assets/js/run/views/expert.js`），专家详情缓存、Skill 只读叠层、`RunDetail.intentMarkdown` 最初请求、默认折叠的历次提示词调试（`listNodePrompts`，同轮多次逐条）；文件视图传入 `roots`；执行会话概览压缩。
- `CMP-ui-shell`：`DF.modal.open({stack:true})` 叠层，Esc/遮罩/关闭只作用最上层，默认单弹层行为不变。
- `CMP-skills`：`SKPM.open({readOnly, stack})`；只读态无编辑入口，不写草稿。
- `CMP-run-files`：`mountRunFiles(..., {roots})` 显示当前目录绝对路径；根缺失显示不可用。
- `CMP-run-data`：新增 `listNodePrompts(runId, nodeId)`（`API-62`）。
- 测试：`tools/verify-node-observability.js` 新增 T9–T13（SCN-0021 13/13）；`tests/shared/run-data.test.js` 新增提示词 URL 编码（6/6）；`fake-b1` 补 `intentMarkdown` 与 prompts 路由/错误注入。
- 文档：`REQ-0037` delivered、`SCN-0021` T9–T13、`CMP-instances` / `CMP-run-files` / `CMP-run-session` / `CMP-run-data` / `CMP-skills` / `CMP-ui-shell` 规格、`architecture.md`、roadmap、OQ-10。

## 待决

- 后端端点命名与字段已按 `agent-flow-orchaster` 的 `API-62` / `RunDetail.intentMarkdown` 落地，未见偏差；若后端再调整，需同步本工序与 `REQ-0037`。
- 专家详情是 live B1 数据；运行后专家被编辑时 Skill 列表可能与历史 prompt 不一致，调试区以 prompt 原文为准（已写入规格“已知偏差”）。
- 工序已归档到 `history/works/2026-12-11-run-node-expert-request/`（2026-12-11）。
