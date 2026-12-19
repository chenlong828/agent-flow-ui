---
layer: history
module: instances
status: frozen
updated: 2026-12-19
---

# 工序结果：运行列表提交内容预览与两行条目排版

## 1 交付

- `CMP-instances`：运行列表改为每条两行条目。第一行显示勾选框、「提交内容」标签与 `RunSummary.intentPreview`（单行省略，空/缺失显示「未记录提交内容」）；第二行显示运行 ID、工作流/版本、执行节点、当前节点、状态/隐藏/归档、耗时、开始时间与操作按钮组。操作按钮自动换行，1440/1024 视口下不越出条目；全选可隐藏从表头移到工具条。
- `CMP-run-data`：未新增方法；`list` 原样透传后端 `RunSummary.intentPreview`。
- 测试夹具：`tools/fake-b1.js` 增加与后端同源的 `intentPreview` 生成与缺失注入；`tools/verify-m1-scenarios.js` 适配两行条目并新增 `SCN-0004` T23–T26。
- 文档：`REQ-0039`（delivered）、`SCN-0004`（26 条）、`CMP-instances` / `CMP-run-data` 规格、`architecture.md`、`roadmap.md`（M30）。

## 2 验证

| 项 | 结果 |
|---|---|
| `node tools/verify-m1-scenarios.js SCN-0004` | 26 passed / 0 failed（T1–T26） |
| `node tools/verify-node-observability.js` | 15 passed / 0 failed（SCN-0021） |
| `npm run test:smoke` | 13/13 页面通过 |
| 真实 dev 环境 | `GET http://127.0.0.1:3101/api/v1/runs` 返回 `intentPreview`；`http://127.0.0.1:3001/pages/instances.html` 正常渲染两行条目，无页面错误、无横向溢出；`GET /runs/{id}` 仍返回完整 `intentMarkdown` |
| `npm run test:gate` | PASS（syntax/style/docs/index/deps/architecture/scenario-trace；shared 39/39、contract 8/8、bff 17/17） |
| `npm test` | 103 passed / 3 failed / 6 skipped；失败为存量 `SCN-0024-T2/T5/T6`（图片初始资料 `waitForURL`/错误 toast 超时），与本改动无交集；2026-12-11 工序已在干净 HEAD 复现同一组环境失败 |

## 3 结论落点

| 内容 | 落点 |
|---|---|
| 需求 | `REQ-0039`（delivered） |
| 场景 | `SCN-0004`（26/26） |
| 组件规格 | `CMP-instances`、`CMP-run-data` |
| 架构 | `design/architecture.md` |
| 调度 | `plan/roadmap.md`（M30） |
| 代码 | `assets/js/pages/instances.js`、`pages/instances.html`、`tools/fake-b1.js`、`tools/verify-m1-scenarios.js` |
| 后端契约 | `agent-flow-orchaster` 的 `RunSummary.intentPreview`（该仓库独立交付，本工序只消费） |

## 4 偏差与待办

- 列表分页仍按 `OQ-9` 暂缓，页面固定取 200 条；本需求不接分页。
- 列表摘要的清洗与 160 字符截断由后端完成，本页只做单行省略展示；前端不得在摘要里重新解析 Markdown 或回调详情。
- `intentPreview` 为空字符串时按「未记录提交内容」展示；若后端字段缺失同样显示占位，不抛出错误。
