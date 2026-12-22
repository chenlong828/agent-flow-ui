---
layer: history
module: global
status: frozen
updated: 2026-12-22
procedure: 2026-12-22-file-preview-rendering
level: P2
---

# 工序：文件预览代码高亮、行号与 Mermaid

## 需求

- `REQ-0043`：升级 `shared/file-preview` 及其两个宿主（运行文件视图、客户端工作区目录浏览）：代码文件显示语法高亮与行号；Markdown 的 `mermaid` 围栏和独立 `.mmd` / `.mermaid` 文件渲染为图；失败降级不阻塞预览。
- 图片预览不在本工序交付：按用户 2026-12-22 指示，先提后端提案，后端完成后再做（`REQ-0044` / `works/2026-12-22-image-preview-proposal/`）。

## 背景

两个文件预览入口共用 `shared/file-preview`，当前非 Markdown 文本一律 `<pre>` 单色显示，Mermaid 只是普通代码块；`SCN-0021` / `SCN-0029` 只断言语言标签与文本内容。项目运行时依赖默认零、例外走准入；本工序已获用户批准新增 `DEP-0002` highlight.js 11.13.0 与 `DEP-0003` mermaid 13.0.0，自托管、按需加载。

## 验收标准

1. 代码文件（运行文件与客户端工作区）在 `.rf-pre` 内保留原文，加行号栏；已知语言由 highlight.js 高亮，未知语言和纯文本降级为原文，不产生页面错误。
2. Markdown 围栏代码块高亮；`mermaid` 围栏与 `.mmd` / `.mermaid` 文件异步渲染 SVG，源码在完成前/失败时可见；失败显示「Mermaid 图语法错误」并保留源码，不留下半成品 SVG。
3. 只有出现代码时才加载 highlight.js；只有出现 Mermaid 才加载 mermaid；两者都不进入页面首屏，不新增远程 URL。
4. 现有二进制、too_large、truncated、全屏阅读、滚动保持、目录导航与错误态不回归。
5. `SCN-0021` 新增 T16/T17、`SCN-0029` 新增 T6/T7 通过；`tests/shared/markdown.test.js` 覆盖 Mermaid 占位转义；`npm run test:gate` 通过。
6. 文档同步：`REQ-0043`、`REQ-0044`（draft）、场景、组件规格、架构、依赖清单、路线图、README、场景索引与本工序结果；后端图片提案独立留存。

## 任务表

| ID | 类型 | 组件 | 状态 | 装载清单 |
|---|---|---|---|---|
| T-0043-01 | design | `CMP-run-files` / `CMP-client-workspaces`（共享预览） | 已完成（2026-12-22） | `shared/file-preview`、`shared/markdown`、两宿主、依赖准入规则 |
| T-0043-02 | change | `CMP-run-files` | 已完成（2026-12-22） | 代码/行号/Mermaid 渲染、vendored 依赖、样式、`run/views/files.js` 接入 |
| T-0043-03 | change | `CMP-client-workspaces` | 已完成（2026-12-22） | `client-workspaces/file-view.js` 接入共享增强 |
| T-0043-04 | verify | 场景 + 单测 | 已完成（2026-12-22） | `tools/fake-b1.js`、`tools/verify-node-observability.js`、`tools/verify-client-workspaces.js`、`tests/shared/markdown.test.js` |
| T-0043-05 | docs | 文档同步 | 已完成（2026-12-22） | `REQ-0043`、场景、组件规格、架构、依赖、路线图、README、结果 |

## 装载清单（必读）

- `docs/requirements/REQ-0043-file-preview-rendering.md`
- `docs/design/components/run-files/spec.md`、`client-workspaces/spec.md`
- `docs/design/architecture.md`、`docs/design/dependencies.md`
- `assets/js/shared/file-preview.js`、`markdown.js`、`syntax-highlight.js`、`mermaid-render.js`、`vendor-script.js`
- `assets/js/run/views/files.js`、`assets/js/client-workspaces/file-view.js`
- `tools/fake-b1.js`、`tools/verify-node-observability.js`、`tools/verify-client-workspaces.js`

## 待决与风险

- Mermaid 13 单文件 UMD 约 2.5 MiB、gzip 916 KiB，只按需加载；如果后端后续提供图片，仍需评估大图对预览滚动与全屏的影响。
- `highlight.js` 完整语言包按需加载，单文件约 45 KiB gzip；不引入按语言拆包构建链。
- 图片支持仍待后端 `REQ-0044`；当前图片保持原「二进制文件，暂不支持预览」。
