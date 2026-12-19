---
layer: history
module: instances
status: frozen
updated: 2026-12-19
procedure: 2026-12-18-run-list-intent-preview
level: P2
---

# 工序：运行列表提交内容预览与两行条目排版

## 需求

- `REQ-0039`：运行列表每条显示提交内容单行摘要；改为两行条目（提交内容 / 执行元信息与操作入口），并修复操作按钮裁切。
- 后端契约由 `agent-flow-orchaster` 单独实施，后端合并后再改本仓库 UI；方案见 [proposal.md](proposal.md)。

## 背景

运行实例列表目前只能靠运行 ID、工作流名与当前节点分辨多次运行；启动诉求原文只在详情 `RunDetail.intentMarkdown` 返回，列表 `RunSummary` 不带任何诉求信息。操作列在等待人工确认等行会被挤出视口。用户 2026-12-18 确认：前后端一起改，先在后端单独改；UI 采用两行条目，第一行提交内容，第二行执行元信息与操作入口。

## 验收标准

1. 后端 `RunSummary` 返回 `intentPreview`（≤160 字符单行纯文本），列表不返回完整 `intentMarkdown`；详情仍返回完整 `intentMarkdown`。
2. 运行列表每条第一行显示「提交内容」与 `intentPreview`，单行省略；空值显示「未记录提交内容」。
3. 每条第二行显示运行、工作流/版本、执行节点、当前节点、状态、耗时、开始时间与操作，操作按钮换行不裁切；桌面宽度下整页无横向滚动。
4. 列表不为提示词发额外详情请求；全选、批量隐藏、状态操作、Tab 计数、显示已隐藏等既有行为不回归。
5. `SCN-0004` T23–T26 通过；`npm run test:gate` 通过；真实后端列表走查通过。
6. 文档同步：REQ-0039、SCN-0004、`CMP-instances` / `CMP-run-data` 规格、architecture、roadmap 与本工序结果。

## 任务表

| ID | 类型 | 组件 | 状态 | 装载清单 |
|---|---|---|---|---|
| T-0039-01 | design | 无（跨仓契约提案） | 已完成（2026-12-18） | `REQ-0039`、本 brief、`proposal.md`、`docs/design/components/instances/spec.md`、`run-data/spec.md`、`tools/fake-b1.js`、`tools/verify-m1-scenarios.js`、后端 `src/components/run/{types,store-view,queries}.ts`、`http-gateway/openapi.yaml` |
| T-0039-02 | change | 后端 `CMP-run` + `CMP-http-gateway`（独立仓库） | 已完成（2026-12-19，`agent-flow-orchaster` 交付 `RunSummary.intentPreview` 与 dev 部署） | 后端提案 §3；后端 REQ/SCN/OpenAPI/测试；完成后回传字段与版本 |
| T-0039-03 | change | `CMP-instances` + `CMP-run-data`（UI 测试夹具） | 已完成（2026-12-19） | `assets/js/pages/instances.js`、`pages/instances.html`、`assets/css/main.css`、`tools/fake-b1.js`、`tools/verify-m1-scenarios.js`、本规格 |
| T-0039-04 | verify | `CMP-instances` | 已完成（2026-12-19；SCN-0004 26/26、live dev 走查通过） | `node tools/verify-m1-scenarios.js SCN-0004`、`npm run test:gate`、真实后端走查 |

## 装载清单（必读）

- `docs/requirements/REQ-0039-run-list-intent-preview.md`
- `docs/works/2026-12-18-run-list-intent-preview/proposal.md`
- `docs/design/scenarios/operations/instances/control-instance/scenario.md`
- `docs/design/components/instances/spec.md`、`run-data/spec.md`、`architecture.md`
- `assets/js/pages/instances.js`、`pages/instances.html`、`assets/css/main.css`
- `tools/fake-b1.js`、`tools/verify-m1-scenarios.js`
- 后端只读：`src/components/run/{types,store-view,queries,service}.ts`、`src/components/http-gateway/openapi.yaml`、`tests/components/http-gateway/run-prompts.test.ts`、`tests/components/run/service.test.ts`

## 待决与风险

- 后端字段名与长度已按本提案冻结：`RunSummary.intentPreview`、160 字符；后端如改名需先同步 UI。
- 后端已完成 `RunSummary.intentPreview` 并部署到 dev，接口真实响应已核对；本 UI 不再保留「等后端」阻塞。
- 后端使用其自身场景编号，UI 场景仍为 `SCN-0004`；跨仓库编号不进入 UI 当前文档。
- 列表分页仍受 `OQ-9` 暂缓影响（一次取 200 条），本需求不接分页。

## 验证结果

- `node tools/verify-m1-scenarios.js SCN-0004`：26 passed / 0 failed（2026-12-19）。
- 真实 dev 环境：`GET http://127.0.0.1:3101/api/v1/runs` 返回 `intentPreview`；通过 `http://127.0.0.1:3001/pages/instances.html` 加载，提交内容摘要、元信息、操作按钮正常，无横向溢出、无页面错误。
- 详见 [result.md](result.md)。
