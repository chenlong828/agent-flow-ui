---
layer: history
module: instances
status: frozen
updated: 2026-12-10
procedure: 2026-12-10-run-visibility
---

# 工序：运行实例隐藏已结束运行（UI）

## 需求

- `REQ-0036`：运行实例列表可隐藏已结束运行，支持单条/批量隐藏、显示已隐藏与取消隐藏；验收场景 `SCN-0004`（T19–T22）。

## 背景

orchaster 已交付运行可见性后端（`workflow_run.hidden`、`GET /runs?hidden=`、`PATCH /runs`），并给出 UI 对接说明 `docs/works/2026-12-10-run-visibility-pagination/ui-handoff.md`。本仓库运行列表仍一次取 200 条并在前端分组，没有隐藏入口；已结束运行堆积后会把进行中与等待处理的行挤出视野。本轮只接可见性；服务端分页按 `OQ-9` 继续暂缓，不新增分页代码。

## 验收标准

1. 默认列表只显示未隐藏运行；`done && !hidden` 行可「隐藏」并二次确认，成功后行消失、Tab 计数同步。
2. 勾选若干终态行后可批量隐藏；勾选集合只含 `done && !hidden`，刷新/切 Tab/切换显隐后清空。
3. 「显示已隐藏」写入 URL（`hidden=1`）并请求 `hidden=all`；已隐藏行带「已隐藏」标签、可「取消隐藏」；详情副标题显示「已隐藏」。
4. 非终态行没有隐藏入口或勾选框；`409 run_not_done` 与 `404` 提示后刷新列表，不自动重试，不本地移除行。
5. `SCN-0004` T19–T22 通过；数据层 `setVisibility` 与 `visibilityErrorText` 有单测；`npm run test:gate` 通过。

## 任务表

| ID | 类型 | 组件 | 状态 | 装载清单 |
|---|---|---|---|---|
| T-0036-01 | change | `CMP-run-data` | 已完成 | `assets/js/run/data.js`、`tests/shared/run-data.test.js`、组件规格、本 brief |
| T-0036-02 | change | `CMP-instances` | 已完成 | `assets/js/pages/instances.js`、`assets/js/pages/instance-detail.js`、`assets/css/main.css`、组件规格、本 brief、`SCN-0004` |
| T-0036-03 | change | `CMP-instances`（测试夹具） | 已完成 | `tools/fake-b1.js`、`tools/verify-m1-scenarios.js`、`SCN-0004` |
| T-0036-04 | verify | `CMP-run-data` + `CMP-instances` | 已完成 | `node tools/verify-m1-scenarios.js SCN-0004`、`node --test tests/shared`、`npm run test:gate` |

## 装载清单（必读）

- `docs/requirements/REQ-0036-hide-run-instances.md`
- `docs/design/scenarios/operations/instances/control-instance/scenario.md`
- orchaster `docs/works/2026-12-10-run-visibility-pagination/ui-handoff.md`、`docs/design/components/http-gateway/spec.md` §4.1.1/§5.9
- `assets/js/run/data.js`、`assets/js/pages/instances.js`、`assets/js/pages/instance-detail.js`、`assets/css/main.css`
- `tools/fake-b1.js`、`tools/verify-m1-scenarios.js`、`tests/shared/run-data.test.js`
- 组件规格：`docs/design/components/instances/spec.md`、`run-data/spec.md`

## 待办与风险

- 列表仍固定取 200 条；分页未接，超过 200 条时的 Tab 计数与全量覆盖仍受既有上限影响，属 `OQ-9` 范围。
- 隐藏是幂等写：重复隐藏返回 `200 updated=0`，UI 以提交条数提示，不依赖 `updated`。
- 详情页只追加「已隐藏」副标题，不改变节点/文件/会话/日志与操作能力。
