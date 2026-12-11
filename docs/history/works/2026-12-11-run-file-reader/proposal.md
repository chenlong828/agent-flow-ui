---
layer: history
module: instances
status: frozen
updated: 2026-12-11
procedure: 2026-12-11-run-file-reader
---

# 影响规格：运行任务文件全窗口阅读

## 1 现状与目标

- 运行详情节点弹层与页头「任务文件」都用 `DF.modal.open({ size: 'screen' })` 的 90% 弹层承载 `CMP-run-files`。
- 文件 Tab 的可用高度被页头、轮次、确认卡、Tab 与页脚占去，预览宽度还要扣掉 280px 文件列表；长文件阅读时每屏可见正文很少。
- 目标：在不改变文件读取接口、只读语义和弹层关闭/Esc 行为的前提下，把当前文件所在的弹层切到 100% 视口，并把列表折叠能力交给阅读者。

## 2 方案比较

| 方案 | 做法 | 结论 |
|---|---|---|
| A（采用） | 复用所在 `DF.modal`：宿主加 `id-fullmode` 类把弹层改为 100% 视口并隐藏轮次/确认卡/Tab/页脚；文件视图加 `in-reader` 管理列表折叠、退出按钮与 Esc；不新增弹层 | 尺寸、遮罩、关闭、Esc 叠层继续由既有弹层负责，文件视图不搬家、不重建 |
| B | `DF.modal.open({ size: 'full', stack: true })` 新开 100% 弹层，把文件视图搬进去 | 需要扩展 `DF.modal` 公共选项，且多一层弹层与 `stack` 清理；Esc 要区分「退阅读层」与「关节点弹层」，失败面更大 |
| C | 自定义 fixed 全屏覆盖层 + 自管 Esc/滚动锁 | 与 `design/code-refactoring.md` §4「弹层能力下沉 `DF.modal`」冲突，重复弹层管理 |
| D | 浏览器 Fullscreen API | 不同浏览器/嵌入环境行为不一致，地址栏与 Esc 语义不受页面控制，用户已否决 |

## 3 契约与影响面

### 3.1 契约 diff（`CMP-run-files`）

```js
// 旧
mountRunFiles(container, { runId, root, path, selectedPath, roots })
// 新（可选参数，向后兼容）
mountRunFiles(container, { runId, root, path, selectedPath, roots, onFullModeChange })
// onFullModeChange(on: boolean)：进入/退出全窗口时各调用一次；duck typing，不传则不显示入口
```

- `getState()` 返回值、取数方法、`roots` 语义、`selectedPath` 恢复规则均不变。
- 新增视图状态 `fullMode` 与 `readerListCollapsed`，只在内存；不写 localStorage/URL。
- 新增 DOM 契约：全窗口期间 `.rf.in-reader`、`.rf.rf-nolist`；宿主 `.modal.id-fullmode` 由 `CMP-instances` 在两个挂载点自行加/删，样式归 `pages/instance-detail.html`。

### 3.2 影响面

| 文件 | 改动 |
|---|---|
| `assets/js/run/views/files.js` | 入口按钮、全窗口进出、列表折叠、Esc 捕获、滚动比例保存/恢复 |
| `assets/js/pages/instance-detail.js` | 节点弹层与页头任务文件两处传入 `onFullModeChange`，切换各自 `.modal` 的 `id-fullmode` |
| `pages/instance-detail.html` | 全窗口弹层布局、`rf-reader-only` / `rf-nolist` / `in-reader` 样式 |
| `tools/fake-b1.js` | `big.log` 内容改成长文本，供滚动位置断言 |
| `tools/verify-node-observability.js` | 新增 SCN-0021-T14/T15 |
| 文档 | REQ-0038、SCN-0021、`run-files` / `instances` 组件规格、architecture、roadmap |
| 不改 | `DF.modal` 公共选项、`CMP-run-data`、`RunDetail` / 文件 DTO、BFF、依赖清单 |

### 3.3 取舍与不变量

- 保留弹层标题与右上 ×：全窗口仍是「运行详情上下文里的阅读模式」，不是独立页面；× 关闭整个弹层（与现状一致），Esc 先退全窗口、再按一次才关弹层。
- 全窗口内列表可折叠；折叠状态跟随当前视图实例，切 Tab 重挂载后恢复展开（不做本机持久化）。
- 全窗口不触发目录/文件重取；换文件仍只走既有 `readFile`。
- 滚动位置按「scrollTop / (scrollHeight - clientHeight)」比例保存与恢复，宽度变化引起重排时仍保持相对阅读位置。

## 4 回滚

- 删除 `onFullModeChange` 参数与两个挂载点的回调、入口按钮与相关 CSS，即回到 90% 弹层；无数据迁移、无接口变更、无持久化需要清理。

## 5 测试计划

- `SCN-0021-T14`（正）：节点文件 Tab 全窗口；100% 视口；滚动比例保持；列表折叠/展开；全窗口内换文件；Esc 只退阅读层；退出后选中与滚动保持。
- `SCN-0021-T15`（反）：二进制/未选中文件无入口；页头任务文件入口可用；进出全窗口不重取目录；关闭弹层时全窗口清理并恢复页面滚动；无页面错误。
- 回归：`node tools/verify-node-observability.js`（SCN-0021 15 条）、`node tools/verify-m1-scenarios.js SCN-0004`（节点消息「无二次全屏」断言）、`npm run test:gate`。

## 6 定级与确认

- 定级：`P2`（跨 `CMP-run-files` 与 `CMP-instances`，给内部视图增加可选回调；无数据结构/接口/依赖变更）。
- 人工确认：2026-12-11 23:36 用户确认页面内全窗口层、两处入口、保留可折叠列表；本影响规格的设计细节由 agent 完成，实施与验证后随工序收口。
