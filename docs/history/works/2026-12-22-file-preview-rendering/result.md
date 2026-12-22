---
layer: history
module: global
status: frozen
updated: 2026-12-22
---

# 工序结果：文件预览代码高亮、行号与 Mermaid

## 1 结论

`REQ-0043` 已实现：运行文件与客户端工作区两个预览入口共用 `shared/file-preview`，代码文件显示 highlight.js 高亮与行号；Markdown 的 `mermaid` 围栏、独立 `.mmd` / `.mermaid` 文件渲染为 SVG；Mermaid 语法错误与依赖加载失败保留源码并提示，不阻塞预览。图片预览按用户指示延后，已形成后端契约提案（`REQ-0044`，待后端）。

## 2 实现与文件

- 依赖准入：新增 `DEP-0002` highlight.js 11.13.0（BSD-3-Clause，45.4 KiB gzip）与 `DEP-0003` mermaid 13.0.0（MIT，916.1 KiB gzip），文件落 `assets/vendor/`，仅按需加载。
- 共享预览：`assets/js/shared/file-preview.js` 增加代码块行号栏、Mermaid 文件识别、`enhanceFilePreview`；`shared/markdown.js` 将 `mermaid` 围栏输出为带源码的占位容器。
- 适配层：新增 `shared/syntax-highlight.js`（highlight.js）、`shared/mermaid-render.js`（mermaid + `securityLevel: strict`）、`shared/vendor-script.js`（同 URL 单次加载）。
- 样式：`assets/css/main.css` 增加 `.rf-code` / `.rf-gutter`、语法高亮 token 颜色、`.md-mermaid` 与错误提示。
- 宿主接入：`assets/js/run/views/files.js` 与 `assets/js/client-workspaces/file-view.js` 在预览 HTML 插入后调用 `enhanceFilePreview`。
- 测试夹具与断言：`tools/fake-b1.js` 新增 `flow.md`、`diagram.mmd`、`broken.mmd`；`tools/verify-client-workspaces.js` 新增同类 fixture；`tools/verify-node-observability.js` 新增 T16/T17，`tools/verify-client-workspaces.js` 新增 T6/T7；`tests/shared/markdown.test.js` 新增 Mermaid 占位转义断言。
- 文档：`REQ-0043`、`REQ-0044`、`SCN-0021`、`SCN-0029`、`CMP-run-files`、`CMP-client-workspaces`、architecture、dependencies、roadmap、README 与场景索引。
- 后端提案：`works/2026-12-22-image-preview-proposal/`（图片 raw 接口、能力、上限、错误与测试；未改后端）。

## 3 验收对照

| 验收 | 落点与结果 |
|---|---|
| 代码文件高亮 + 行号 | `SCN-0021-T16`、`SCN-0029-T6` 通过；行号 1..4 / 1..2 与 hljs token 断言 |
| Markdown 代码块高亮 | `SCN-0021-T16`、`SCN-0029-T6` 通过 |
| Mermaid 围栏与 `.mmd` 渲染 | `SCN-0021-T16`、`SCN-0029-T6` 通过；断言 SVG 与 `data-mermaid-state=done` |
| Mermaid 语法错误降级 | `SCN-0021-T17`、`SCN-0029-T7` 通过；源码保留、错误提示、无 SVG |
| 纯文本/未知语言降级 | `SCN-0021-T17`、`SCN-0029-T7` 的 `big.log` 断言通过；`.big.log` 无 hljs 高亮且不报错 |
| 现有二进制/截断/全屏/导航不回归 | `SCN-0021` 17/17、`SCN-0029` 7/7 通过 |
| Markdown HTML 转义 | `tests/shared/markdown.test.js` 45/45 通过（含新增 Mermaid 用例） |
| 依赖准入 | `npm run check:deps` 通过；仅打印 Mermaid 单依赖与全站体积观测 WARN |

## 4 验证记录

| 项 | 结果 |
|---|---|
| `node tools/verify-node-observability.js` | 17 passed / 0 failed（2026-12-22） |
| `node tools/verify-client-workspaces.js SCN-0029` | 7 passed / 0 failed（2026-12-22） |
| `npm run test:shared` | 45 passed / 0 failed（2026-12-22） |
| `npm run check:syntax` / `check:style` | 通过（0 warnings / 0 errors） |
| `npm run check:deps` | 通过（3 deps；体积 WARN） |
| `npm run check:architecture` / `check:scenario-trace` | 通过 |
| `npm run test:gate` | PASS（syntax / style / docs / docs:index / deps / architecture / scenario-trace；`tests/shared` 45/45、contract 8/8、bff 17/17） |
| `npm run test:scenarios` | 112 passed / 0 failed（2026-12-22） |
| `npm run test:client-workspaces` | 16/16（SCN-0028–0030，2026-12-22） |
| `npm run test:smoke` | 16 个页面全部通过（2026-12-22） |
| 视觉走查 | 1440×900 下代码高亮、Mermaid 图与语法错误三态已截图核对，布局/溢出正常 |

## 5 边界与残留

- 图片预览不在本工序：`REQ-0044` 为 draft，后端提案已交；后端完成后另开工序实现 raw 接口接入、图片预览与场景断言。
- Mermaid 13 单文件 UMD gzip 916.1 KiB，超过单依赖观测阈值；只在出现 Mermaid 时加载，后续如体积成为首屏/交互问题，再评估按图类型拆包构建（当前不引入构建链）。
- highlight.js 使用全语言包（gzip 45.4 KiB），未知语言与纯文本不猜测、不高亮。
- Mermaid 错误提示保留解析错误摘要，方便定位；不显示原始 HTML，`securityLevel: strict`。
- 现有 `SCN-0021` / `SCN-0029` 的既有断言均回归通过。
