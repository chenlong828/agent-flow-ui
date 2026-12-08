---
layer: history
module: experts
status: frozen
updated: 2026-12-08
---

# 工序：专家管理按工作流整体导入/导出（工作流整体包）

## 需求

- `REQ-0033`：专家管理页按工作流导出/导入整体包（专家 + Skill），接 `API-59` / `API-60`。验收场景 `SCN-0027`。

## 背景

orchaster 已交付工作流整体包后端（`docs/works/2026-12-08-workflow-bundle/`），并给出 UI 对接说明。本仓库专家管理页目前只有流程筛选（`REQ-0031`），没有导入/导出入口；工作流列表的「导入 DSL」只换图，不含专家与 Skill。用户要求入口放在专家管理页，一次一条工作流导出（包内批量带出专家与 Skill），导入后留在本页展示结果。

## 验收标准

1. `SCN-0027` 实现 4 正 1 反并 `verified`。
2. 导出走 `GET /api/v1/workflows/{id}/bundle`，按 zip 下载，文件名优先 `Content-Disposition`；失败展示 `message` 与 `details.issues`。
3. 导入走 `POST /api/v1/workflows/import-bundle`（`FormData` 字段 `file`，不手设 `Content-Type`）；前端拦截非 `.zip` 与 >512 MiB；成功弹结果（工作流名/新建专家与 Skill 数/warnings）并可打开工作流；失败不回滚、刷新列表并展示错误。
4. 页面不直接请求 `/api/v1/workflows*`，bundle 传输归 `CMP-workflow-data`；`CMP-bff` 仅对导入路径放开请求体上限至 512 MiB。
5. 文档同步：`CMP-experts`、`CMP-workflow-data`、`CMP-bff` 规格与 `REQ-0033` / `SCN-0027`。

## 已确认（2026-12-08）

- 导出一次只选一条工作流，不连续下载多个 zip。
- 导入成功留在专家管理页（结果弹窗 + 刷新列表），不自动跳转。
- 入口只在专家管理页，不改工作流列表/编辑器。
- BFF 对 `import-bundle` 放开到 512 MiB。

## 任务表

| ID | 类型 | 组件 | 状态 | 装载清单 |
|---|---|---|---|---|
| T-0033-01 | change | `CMP-workflow-data` | 已完成 | `assets/js/workflow/data.js`、`assets/js/shared/http.js`、`tests/workflow/data.test.js`、组件规格、本 brief、`REQ-0033`、`SCN-0027` |
| T-0033-02 | change | `CMP-bff` | 已完成 | `bff/index.js`、`tests/bff/bff.test.js`、组件规格、本 brief |
| T-0033-03 | change | `CMP-experts` | 已完成 | `assets/js/pages/experts.js`、`pages/experts.html`（如需）、`tools/fake-b1.js`、`tools/verify-m1-scenarios.js`、组件规格、本 brief、`SCN-0027` |
| T-0033-04 | verify | `CMP-experts` + `CMP-workflow-data` + `CMP-bff` | 已完成 | `npm run test:gate`、`node tools/verify-m1-scenarios.js SCN-0027`、`npm test` |

## 装载清单（必读）

- `docs/requirements/REQ-0033-expert-bundle-export-import.md`
- `docs/design/scenarios/assets/expert-registry/bundle-transfer/scenario.md`
- orchaster `docs/works/2026-12-08-workflow-bundle/ui-handoff.md`、`docs/design/components/http-gateway/spec.md` §4.1/§5.6
- `assets/js/workflow/data.js`、`assets/js/shared/http.js`、`assets/js/pages/experts.js`、`bff/index.js`
- `tools/fake-b1.js`、`tools/verify-m1-scenarios.js`、`tests/workflow/data.test.js`、`tests/bff/bff.test.js`
- `docs/design/components/experts/spec.md`、`workflow-data/spec.md`、`bff/spec.md`

## 待办与风险

- 导入失败不回滚；结果弹窗只反映响应里的 `created`，不额外查询。
- BFF 整包缓冲 512 MiB 的导入请求体，内存压力由后端同口径限额兜底；不做流式改造（后端本身整包读入）。
- Safari 对 `Blob` 下载的文件名遵循 `a[download]`；`Content-Disposition` 只用于取名字，不依赖浏览器解析。
