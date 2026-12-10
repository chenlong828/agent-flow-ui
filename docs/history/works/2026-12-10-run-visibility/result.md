---
layer: history
module: instances
status: frozen
updated: 2026-12-10
procedure: 2026-12-10-run-visibility
---

# 工序结果：运行实例隐藏已结束运行

## 1 结论

`REQ-0036` / `SCN-0004-T19–T22` 落地：运行列表默认只显示未隐藏运行；`done && !hidden` 行可单条隐藏（二次确认），也可勾选后批量隐藏；「显示已隐藏」带 `hidden=all` 并写入 URL，已隐藏行显示「已隐藏」标签与「取消隐藏」；详情副标题追加「已隐藏」。隐藏只调用 `PATCH /api/v1/runs {runIds, hidden}`，不删除运行、节点、日志或归档；服务端分页按 `OQ-9` 维持暂缓。

## 2 验收对照

| 验收项 | 结果 | 证据 |
|---|---|---|
| 单条隐藏后默认列表消失、全部/已结束计数同步 | 通过 | `SCN-0004-T19` |
| 显示已隐藏后出现标签、可取消隐藏 | 通过 | `SCN-0004-T20` |
| 批量勾选只含终态未隐藏行，一次提交 | 通过 | `SCN-0004-T21` |
| 非终态无入口；409 `run_not_done` 提示并刷新、不重试 | 通过 | `SCN-0004-T22` |
| 数据层 PATCH 请求体、`hidden` 查询透传、错误文案 | 通过 | `node --test tests/shared`（38/38，`run-data.test.js` 新增 3 条） |
| 既有运行列表/详情/发起运行不回归 | 通过 | `SCN-0004` 22/22 |

## 3 验证

| 项 | 结果 |
|---|---|
| `node tools/verify-m1-scenarios.js SCN-0004` | 22/22 |
| `node --test tests/shared` | 38/38 |
| `npm run test:gate` | 通过（语法/风格/文档/索引/依赖/架构/追溯 + shared 38 + contract 8 + bff 17） |
| `npm run test:smoke` / `test:mock-pages` | 13/13 页面 / 22 条通过 |
| 视觉走查 | 1440×900 WebKit 截图：工具栏、勾选列、批量按钮、「已隐藏」标签与详情副标题均无溢出或遮挡（`assets/` 四张） |
| `npm test`（全量） | 99/102；3 条失败均为 `SCN-0024` T2/T5/T6（图片初始资料），已在干净 HEAD worktree 复现，属本次改动前的存量问题；`SCN-0004` 22/22 |

## 4 决策与偏差

- 服务端分页不接：`OQ-9` 未裁定，roadmap 明确「裁定前不新增分页代码」；列表仍取 200 条，隐藏与 Tab 计数在既有上限内工作。
- 批量隐藏只对 `done && !hidden` 开放；已隐藏行不能再次勾选，避免批量提交产生 `updated=0` 的无效操作。
- 失败路径按 UI 对接说明：409/404 提示后重拉列表，不做本地移除或自动重试。
- 切换 Tab 与显隐开关都保留 `tab`/`wfId`/`hidden` URL 状态。
- 提示文案按提交条数（「已隐藏 N 条」），不依赖响应 `updated`。

## 5 结论落点

- 组件：`CMP-run-data` `active`（新增 `setVisibility`、`visibilityErrorText`，`list` 透传 `hidden`）；`CMP-instances` `active`（新增 `#set-visibility`、可见性工具栏、勾选列与详情「已隐藏」标签）。
- 场景：`SCN-0004` `verified`（22/22）；需求：`REQ-0036` `delivered`。
- 代码：`assets/js/run/data.js`、`assets/js/pages/instances.js`、`assets/js/pages/instance-detail.js`、`assets/css/main.css`、`tools/fake-b1.js`、`tools/verify-m1-scenarios.js`、`tests/shared/run-data.test.js`。
- 未做：服务端分页/统一分页器（`OQ-9`）；详情页从列表返回时的页码恢复（无分页）。
