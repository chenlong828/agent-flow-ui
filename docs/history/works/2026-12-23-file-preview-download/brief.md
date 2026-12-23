---
layer: history
module: global
status: frozen
updated: 2026-12-23
procedure: 2026-12-23-file-preview-download
level: P2
---

# 工序：文件预览下载当前文件

## 需求

- `REQ-0046`：在运行文件 / 客户端工作区文件预览的文件头增加「下载」按钮，下载当前单个文件。
- 范围：文本/Markdown/代码/Mermaid 使用已读取的完整 `content`；受支持图片经 `API-69`/`API-70` raw URL 下载原始字节；非图片二进制与超过 1 MiB 的截断文本禁用并说明原因；不新增后端接口。

## 背景

文件预览当前只提供阅读与全屏阅读，不提供单文件下载。运行文件与客户端工作区共用 `shared/file-preview` 的文件头，适合统一加入当前文件级下载动作。现有接口只对图片提供原始字节、文本内容在 1 MiB 处截断、非图片二进制无内容，因此不能对所有文件伪造完整下载。

## 验收标准

1. 文件头显示「下载」按钮；文本/Markdown/代码/Mermaid 与有效图片可点击，二进制和截断文本按钮禁用并带原因 title。
2. 文本下载文件名正确、内容与当前 `content` 一致；图片下载通过同源 raw URL 获取原字节，文件名与字节与源文件一致。
3. 图片下载失败（如 415）显示 Toast，不产生错误文件；图片下载不绕过 8 MiB 与能力门禁。
4. 下载按钮在普通与全屏阅读文件头都可用；不改变全屏入口、文件列表、导航与其他预览行为。
5. `SCN-0021` T20/T21、`SCN-0029` T10/T11 通过；真实 dev 环境文本与图片下载走查通过；`npm run test:gate` 通过。
6. 文档同步：`REQ-0046`、场景、组件规格、架构/README/路线图、场景索引与工序结果。

## 任务表

| ID | 类型 | 组件 | 状态 | 装载清单 |
|---|---|---|---|---|
| T-0045-01 | design | `shared/file-preview` / 两宿主 | 已完成（2026-12-23） | 文件头、图片下载错误处理、下载可用性边界 |
| T-0045-02 | change | `CMP-run-files` / `CMP-client-workspaces` | 已完成（2026-12-23） | `shared/file-preview`、`shared/image-preview`、两宿主与样式 |
| T-0045-03 | verify | 场景 | 已完成（2026-12-23） | 两个 Playwright runner 新增文本/图片下载与禁用反例 |
| T-0045-04 | verify | dev 环境 | 已完成（2026-12-23） | 真实 UI 下载 `intent.md`（1034 B）与 `pixel.png`（73 B，字节一致） |
| T-0045-05 | docs | 文档同步 | 已完成（2026-12-23） | 需求、场景、组件规格、架构、路线图、README、结果 |

## 装载清单（必读）

- `docs/requirements/REQ-0046-file-preview-download.md`
- `assets/js/shared/file-preview.js`、`assets/js/shared/image-preview.js`
- `assets/js/run/views/files.js`、`assets/js/client-workspaces/file-view.js`
- `assets/css/main.css`
- `tools/verify-node-observability.js`、`tools/verify-client-workspaces.js`
- `docs/design/components/{run-files,client-workspaces}/spec.md`

## 已知边界

- 非图片二进制与截断文本不可下载完整字节；要覆盖它们需后端补通用原始文件下载接口，不在本工序内。
- 图片下载只在用户点击时 fetch；成功后才生成 Blob 与下载，失败只 Toast 不生成文件。
