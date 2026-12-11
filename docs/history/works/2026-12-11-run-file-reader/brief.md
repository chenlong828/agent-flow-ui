---
layer: history
module: instances
status: frozen
updated: 2026-12-11
procedure: 2026-12-11-run-file-reader
---

# 工序：运行任务文件全窗口阅读（REQ-0038）

## 需求

- `REQ-0038`：节点「文件」Tab 与页头「任务文件」的当前阅读文件可切到覆盖 100% 浏览器窗口的阅读模式，左侧文件列表保留且可折叠；验收场景 `SCN-0021`（新增 T14/T15）。

## 背景

节点弹层的文件预览与页头任务文件都复用 `CMP-run-files`。当前 90% 弹层内还要放页头、Tab、轮次与 280px 文件列表，长文件（如 27K 的 `result.md`）每屏只能露出少量正文。用户要求在文件内容展示中加一个按钮，把当前文件切到 100% 浏览器窗口，方便阅读大文件；经确认采用页面内全窗口层（非浏览器原生全屏），两处入口都生效，左侧列表保留但可折叠。

## 验收标准

1. 文本/Markdown 文件预览头出现「全屏阅读」；点击后所在的 90% 弹层切换为覆盖 100% 视口的全窗口模式，隐藏节点弹层的轮次/确认卡/Tab/页脚，保留弹层标题与右上关闭。
2. 全窗口内左侧文件列表可见，可「折叠文件列表 / 展开文件列表」；折叠后预览占满；切根、进目录、换文件沿用同一视图，不重复请求当前目录。
3. 「退出全屏」与 Esc 都只退出全窗口：回到原节点弹层/任务文件弹层，目录、选中文件与预览滚动位置保持；Esc 不关闭节点弹层。
4. 二进制/超大文件与未选中文件不出现入口；页头「任务文件」同样可进入与退出全窗口；关闭弹层时全窗口一并清理，页面滚动恢复。
5. `SCN-0021` T14/T15 通过；`node --check`、oxlint、docs/scenario 门禁通过；既有 SCN-0021 13 条不回归。

## 方案要点

- 不新增弹层：把 `CMP-run-files` 所在 `DF.modal`（节点弹层或页头任务文件弹层）临时置为 `id-fullmode`（100% 视口、无圆角、隐藏无关区块），文件视图自身加 `in-reader` 管理列表折叠、退出按钮与 Esc；弹层尺寸/关闭/Esc 叠层继续由 `DF.modal` 负责。
- `mountRunFiles` 新增可选 `onFullModeChange(on)` 回调，由 `CMP-instances` 在两个挂载点把类加到各自的 `.modal`；不传回调时不显示入口（向后兼容）。
- 预览滚动位置按滚动比例保存/恢复；不移动、不重建文件视图，也不新增取数。
- 不用浏览器 Fullscreen API：不同浏览器/嵌入环境行为不一致，且与现有弹层 Esc/关闭语义冲突。

## 任务表

| ID | 类型 | 组件 | 状态 | 装载清单 |
|---|---|---|---|---|
| T-0038-01 | change | `CMP-run-files` | 已完成 | `assets/js/run/views/files.js`、`pages/instance-detail.html`、`docs/design/components/run-files/spec.md`、本 brief/proposal |
| T-0038-02 | change | `CMP-instances` | 已完成 | `assets/js/pages/instance-detail.js`、`tools/fake-b1.js`、`tools/verify-node-observability.js`、`docs/design/scenarios/operations/instances/inspect-node-observability/scenario.md`、`docs/design/components/instances/spec.md` |
| T-0038-03 | verify | `CMP-run-files` + `CMP-instances` | 已完成 | `node tools/verify-node-observability.js`、`npm run test:gate`、`SCN-0021` |

## 装载清单（必读）

- `docs/requirements/REQ-0038-run-file-fullwindow-reader.md`
- `docs/design/scenarios/operations/instances/inspect-node-observability/scenario.md`
- `assets/js/run/views/files.js`、`assets/js/pages/instance-detail.js`、`pages/instance-detail.html`、`assets/css/main.css`
- `tools/verify-node-observability.js`、`tools/fake-b1.js`、`tools/verify-m1-scenarios.js`（SCN-0004-T2/T4 的「无二次全屏」断言）
- `docs/design/components/run-files/spec.md`、`docs/design/components/instances/spec.md`、`docs/design/architecture.md`、`docs/design/code-refactoring.md`

## 待办与风险

- `DF.modal` 的 `size:'screen'` 弹层宽度/高度是内联样式，全窗口模式必须用 `!important` 覆盖为 `100%`，退出时移除类即可回到内联 90% 尺寸；resize 时 `DF.modal` 会继续更新内联尺寸，不影响全窗口期间的表现。
- 全窗口模式依赖宿主容器在 `.modal` 内并实现 `id-fullmode` 样式；未传 `onFullModeChange` 的宿主不显示入口。
- 节点弹层轮询继续运行；全窗口期间不重建文件面板、不重开请求。
- 列表折叠状态只在当前视图实例内有效，切 Tab 重挂载后恢复展开（不写 localStorage）。
