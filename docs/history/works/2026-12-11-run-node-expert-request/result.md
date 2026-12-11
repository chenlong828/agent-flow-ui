---
layer: history
module: instances
status: frozen
updated: 2026-12-11
---

# 工序结果：运行节点专家、最初请求与提示词可见性

## 1 交付

- `CMP-instances`：节点弹层新增「专家」Tab（`assets/js/run/views/expert.js`）：专家卡（快照名优先，`GET /experts/{id}` 详情）、Skill 装配顺序（点击打开共享面板只读态）、`RunDetail.intentMarkdown` 最初请求、默认折叠的「调试 · 节点提示词」（懒加载 `GET /runs/{id}/nodes/{nodeId}/prompts`，按 `visit` 与下发时间展示全部 prompt，同轮确认续跑的多条也逐条展示）。
- `CMP-ui-shell`：`DF.modal.open({stack:true})` 可选叠层，Esc/遮罩/`modal.close()` 只作用最上层；默认单弹层行为不变。
- `CMP-skills`：`SKPM.open({readOnly, stack})`；只读态只保留下载/关闭，不出现编辑入口。
- `CMP-run-files`：`mountRunFiles(..., {roots})` 显示当前目录绝对路径，随根与目录切换更新，根缺失显示不可用。
- `CMP-run-session`：概览六项压缩为宽屏单行、窄屏换行，事件区获得更多高度。
- `CMP-run-data`：新增 `listNodePrompts(runId, nodeId)`（`API-62`）。
- 测试：`tools/verify-node-observability.js` 新增 T9–T13；`tests/shared/run-data.test.js` 新增提示词 URL 编码；`tools/fake-b1.js` 补 `intentMarkdown`、prompts 路由与错误注入。
- 文档：`REQ-0037`、`SCN-0021`、`CMP-instances` / `CMP-run-files` / `CMP-run-session` / `CMP-run-data` / `CMP-skills` / `CMP-ui-shell` 规格、`architecture.md`、roadmap、OQ-10。

## 2 验证

| 项 | 结果 |
|---|---|
| `node tools/verify-node-observability.js` | 13 passed / 0 failed（T1–T13） |
| `node --test tests/shared/run-data.test.js` | 6 passed / 0 failed |
| `npm run check:style` | 0 warning / 0 error |
| `npm run check:docs` | PASS |
| `npm run docs:index:check` | PASS |
| `npm run check:scenario-trace` | PASS（documented 149，external 41） |
| `npm run test:gate` | EXIT 0（syntax/style/docs/index/deps/architecture/scenario-trace/shared/contract/bff） |
| 真实后端契约 | `agent-flow-orchaster` 已交付 `RunDetail.intentMarkdown` / `API-62`；本仓库 fake B1 与状态字段按契约实现 |

## 3 结论落点

| 内容 | 落点 |
|---|---|
| 需求 | `REQ-0037`（delivered） |
| 场景 | `SCN-0021`（verified，13/13） |
| 组件规格 | `instances` / `run-files` / `run-session` / `run-data` / `skills` / `ui-shell` |
| 架构 | `design/architecture.md`（专家内部视图、SKPM 只读叠层、run/data 端点） |
| 调度 | `plan/roadmap.md`、`plan/open-questions.md#OQ-10` |
| 代码 | `assets/js/run/views/expert.js`（新）、`instance-detail.js`、`files.js`、`data.js`、`ui.js`、`skill-panel-modal.js`、`pages/instance-detail.html` |

## 4 界面截图（fake B1 夹具，1440×900）

- [专家 Tab](assets/expert-tab.png)：专家卡、Skill 装配顺序、最初请求。
- [提示词调试](assets/expert-prompts.png)：默认折叠，展开后按轮次/下发时间展示 3 条原文（含同一轮确认续跑）。
- [文件绝对路径](assets/files-abs-path.png)：task-space 当前目录绝对路径。
- [会话概览紧凑化](assets/session-compact.png)：宽屏单行六格、事件区获得更多高度。

## 5 偏差与待办

- 专家详情取 live B1；运行后专家被编辑时 Skill 列表可能与历史 prompt 不一致，调试区以 prompt 原文为准。
- 提示词接口无分页/过滤；UI 懒加载、不落缓存，超多轮或超大 prompt 时响应可能较大，后续再评估。
- `npm test` 全量在 SCN-0024 图片初始资料 3 条失败（T2/T5/T6：`waitForURL` 与错误 toast 超时）；在 `git worktree` 干净 HEAD 上复现同样 3 条失败，属存量/环境问题，非本工序回归。与本改动相关的 `SCN-0021` 13/13、`tests/shared` 6/6 通过。
- 工序已归档到 `history/works/2026-12-11-run-node-expert-request/`（2026-12-11）。
