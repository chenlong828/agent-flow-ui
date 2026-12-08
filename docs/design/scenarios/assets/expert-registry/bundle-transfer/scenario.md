---
layer: design
module: experts
status: verified
flow: manage-expert
scenario: SCN-0027
updated: 2026-12-08
---

# SCN-0027 专家管理按工作流整体导入/导出

> 需求：`REQ-0033`。上游契约见 orchaster `docs/works/2026-12-08-workflow-bundle/ui-handoff.md`（`API-59` / `API-60`）。

## 入口

- `CMP-experts/assets/js/pages/experts.js#openExportBundle`、`#exportBundle`、`#openImportPicker`、`#importBundle`、`#showImportResult`
- `CMP-workflow-data/assets/js/workflow/data.js#exportBundle`、`#importBundle`
- `pages/experts.html`（页头「导出整体包」「导入整体包」）

## 运行序

1. 专家管理页加载时照常取流程列表（`CMP-workflow-data.list({limit:200})`）与专家列表；页头新增「导入整体包」「导出整体包」两个普通按钮，与「新建专家」并列。流程列表加载失败时导出按钮禁用并提示，导入按钮不受影响。
2. 导出：点「导出整体包」打开单工作流选择弹窗（下拉/单选，已有唯一流程筛选时预选；标题「导出整体包」），说明包内含图、节点绑定专家与这些专家的全部 Skill。确定后按钮进入「导出中…」禁用态，调 `CMP-workflow-data#export-bundle`；成功后按 `Content-Disposition` 文件名（缺失用 `<工作流名>-整体包.zip`）触发浏览器下载并关闭弹窗；失败留在弹窗恢复按钮，展示错误文案与 `details.issues`。
3. 导入：点「导入整体包」打开隐藏的文件选择（`accept=".zip,application/zip"`）。选中文件后先校验扩展名与大小（≤ 512 MiB），不合法直接提示且不发请求；合法则用 `FormData` 提交到 `CMP-workflow-data#import-bundle`，期间显示「正在导入整体包」模态并禁用重复点击。
4. 导入成功（`201`）：关闭加载态，刷新专家列表与流程列表（新工作流要出现在后续导出候选中），弹「导入结果」：新工作流名、新建专家数、新建 Skill 数、`warnings[]` 逐条（重命名）与「打开工作流」「关闭」按钮；打开工作流跳转 `workflow-editor.html?id=<workflow.id>`。
5. 导入失败：关闭加载态，刷新专家列表与流程列表（失败不回滚，可能已有资产落库），弹「导入失败」：展示 `error.message`，`details.issues` 逐条列出；`413` 提示限额、`415` 提示上传方式；不展示成功结果，不自动跳转。

失败路径：流程列表失败只禁用导出；导出 `404` 提示资源已删除并刷新列表，`400` 展开 issues；导入扩展名/大小不合法在客户端拦截；导入 `409 name_conflict` 提示改名后重试，`413/415/500/503` 按错误码提示；所有失败后页面可继续操作，专家列表不得停留在过期数据。

## 不可变引用

- `API-59` / `API-60` 的路径、请求字段、状态码、错误体与 DTO；导出不需要 `If-Match`，导入总是新建、不覆盖。
- `CMP-workflow-data` 现有 `list/get/create/update/save/validate/exportDsl/importDsl` 契约与 `CMP-experts` 现有列表/详情/筛选契约。
- `CMP-bff` 只转发不改写 DTO/错误体；本次仅对导入路径放宽请求体上限，其他路径与流式行为不变。

## 测试

执行层：Playwright WebKit + `tools/fake-b1.js` 内存传输（导出返回 zip 字节与 `Content-Disposition`；导入按夹具返回 `workflow/created/warnings` 并写入内存专家与流程，可注入失败）。纯传输与错误映射由 `tests/workflow/data.test.js` 覆盖；BFF 请求体上限由 `tests/bff/bff.test.js` 覆盖。最近一次执行：2026-12-08，SCN-0027 5/5 通过（Playwright WebKit + fake-b1；导出 zip 下载文件名与请求路径、导入 multipart、重命名警告、非 zip 拦截、失败刷新均过）。

| ID | 类型 | 断言 | 对应脚本 |
|---|---|---|---|
| SCN-0027-T1 | 正 | 导出弹窗选中一条流程后请求 `GET /workflows/w1/bundle`，浏览器收到文件名为 `workflow-w1.zip` 的 zip 下载并关闭弹窗 | `tools/verify-m1-scenarios.js#SCN-0027-T1` |
| SCN-0027-T2 | 正 | 导入成功：发出带 `file` 的多部分请求；结果弹窗显示新工作流名与「新建专家 2 位 / 新建 Skill 1 个」，专家列表出现新专家 | `tools/verify-m1-scenarios.js#SCN-0027-T2` |
| SCN-0027-T3 | 正 | 导入含重命名警告：结果弹窗逐条显示 warning 文本，并提供「打开工作流」链接指向新工作流 | `tools/verify-m1-scenarios.js#SCN-0027-T3` |
| SCN-0027-T4 | 正 | 选择非 `.zip` 文件被前端拦截：提示格式不支持且不发导入请求 | `tools/verify-m1-scenarios.js#SCN-0027-T4` |
| SCN-0027-T5 | 反 | 导入返回 `400 validation_error`：错误弹窗显示 message 与 issues，专家列表已刷新，无成功结果与跳转 | `tools/verify-m1-scenarios.js#SCN-0027-T5` |
