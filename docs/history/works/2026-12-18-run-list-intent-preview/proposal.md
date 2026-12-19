---
layer: history
module: instances
status: frozen
updated: 2026-12-19
procedure: 2026-12-18-run-list-intent-preview
---

# 方案：运行列表提交内容预览与两行条目排版

> 需求：UI `REQ-0039`；后端拟新增 `REQ-0010`（运行列表提交内容预览）。改动级别 P2（新增 `RunSummary` 字段，兼容性契约扩展；无数据库迁移）。
> 实施顺序：后端 `agent-flow-orchaster` 先行，合并后再接 UI。本提案已于 2026-12-19 落地，结果见 [result.md](result.md)。

## 1 现状与问题

- UI 运行列表每条只显示运行 ID、工作流/版本、执行节点、当前节点、状态、耗时、开始时间与操作。列表无法分辨同一工作流的多次运行各在跑什么。
- 启动诉求原文已经持久化在 `workflow_run.intent_markdown`，但 `RunDetail` 才返回 `intentMarkdown`；`RunSummary` 不带任何诉求信息，`GET /runs` 无法供列表展示。
- 现有列表是宽表格，操作列在等待人工确认行（详情/去确认/终止）容易超出右侧视口；用户要求改成一运行一条目、两行展示：第一行提交内容，第二行执行元信息与操作入口。

## 2 已确认的取舍

1. **列表只拿摘要，不拿全文**：`RunSummary` 新增 `intentPreview`，由后端从 `intent_markdown` 生成单行纯文本预览。
2. **不新增端点**：仍走 `API-44 GET /runs`；列表一次请求返回每条运行的预览。
3. **不做前端 N+1**：页面不得为每行调用 `GET /runs/{id}`；缺字段显示占位。
4. **不做数据库迁移**：`workflow_run.intent_markdown` 已存在，且列表查询的列集合已包含它；只在响应映射阶段生成预览。
5. **详情保持原样**：`RunDetail.intentMarkdown` 仍是完整原文，详情「最初请求」不变；`RunDetail` 因继承 `RunSummary` 会同时带 `intentPreview`，属于兼容增量。
6. **长度与格式**：预览 ≤160 个 Unicode 码点（含末尾 `…`），单行、无 Markdown 结构标记；原始诉求为空字符串时返回空字符串。预览不是完整内容的第二个真相，来源只有 `intent_markdown`。

## 3 后端契约（agent-flow-orchaster）

### 3.1 DTO

`RunSummary` 增加必填字段，其余字段与顺序不变：

```ts
type RunSummary = {
  // ...既有字段
  intentPreview: string; // 单行纯文本，≤160 字符；空诉求为 ""
};

type RunDetail = RunSummary & {
  intentMarkdown: string; // 完整原文，详情独有，保持不变
  // ...既有字段
};
```

OpenAPI `RunSummary.required` 增加 `intentPreview`；`properties.intentPreview` 为 `string`、`maxLength: 160`，描述注明「列表展示用单行预览，完整原文仍在 RunDetail.intentMarkdown；不保证是完整句子」。`RunDetail` 继续 `allOf` 继承，不重复定义。

### 3.2 生成规则

新增内部纯函数 `intentPreviewOf(markdown: string): string`（建议放在 `src/components/run/intent-preview.ts`，不新增组件、不改依赖方向）：

1. 统一换行，去掉代码围栏、标题/引用/列表/分隔线/表格分隔行前缀、HTML 标签、行内代码与粗斜体/链接标记；图片与链接保留可读文字。
2. 所有连续空白折叠为一个空格；若清洗后为空但原文非空，退回「原文折叠空白」结果，避免无意义的空预览。
3. 超长时按 Unicode 码点截到 159 个字符并追加 `…`，总长不超过 160；不切分代理对。
4. 只读、无缓存、无网络；输出不含原始 Markdown 控制符（代码块内容也按纯文本保留）。

`toRunSummary` 增加 `intentPreview: intentPreviewOf(row.intent_markdown)`；`detailOf` 自动继承。

### 3.3 请求/响应与错误

- 端点、方法、查询参数、分页、状态/可见性过滤均不变。
- 不新增错误码；数据库异常按既有 500 映射。
- 旧客户端忽略新字段；新 UI 看到字段缺失时显示占位，不回查详情。

### 3.4 后端测试

新增场景 `SCN-0311`（`run-list-intent-preview`，`SCN-0310` 已被待确认的客户端工作区工序占用，避开冲突），4 条：

| ID | 角色 | 断言 |
|---|---|---|
| `TC-RUN-037` | 正 | 启动带诉求的运行后，列表项 `intentPreview` 为纯文本摘要，`intentMarkdown` 不在列表响应；详情仍返回完整 `intentMarkdown`，且 `intentPreview` 与其同源 |
| `TC-RUN-038` | 正 | 含标题/列表/链接/代码块的诉求，预览为单行纯文本；300 字诉求截到 160 字符且以 `…` 结尾；`Array.from(preview).length ≤ 160` |
| `TC-RUN-039` | 正 | 多条运行与分页/按 `workflowId`、`state`、`hidden` 过滤时，每条返回各自的预览，不影响 `total`/`items` 顺序 |
| `TC-RUN-040` | 反 | 存量空诉求记录的预览为 `""`，不回落默认文案；列表响应不出现完整 `intentMarkdown`；`intentPreview` 超长/组合字符不切坏 |

测试落点：

- `tests/components/run/intent-preview.test.ts`：纯函数（Markdown 清洗、空串、160 截断、代理对）。
- `tests/components/http-gateway/run-intent-preview.test.ts`：4 条场景断言。
- `tests/components/http-gateway/openapi.test.ts`：`RunSummary.required` 含 `intentPreview`、类型与 `maxLength`。
- 同步修改既有断言：`tests/components/run/service.test.ts` 与 `tests/components/http-gateway/run-prompts.test.ts` 仍断言列表不含 `intentMarkdown`，补断言含 `intentPreview`。

后端验证命令（在 `agent-flow-orchaster` 内）：

```bash
export PATH="$PWD/.local/bun:$PATH"
bun test tests/components/run/intent-preview.test.ts tests/components/http-gateway/run-intent-preview.test.ts
bun run typecheck
bun test --max-concurrency=1
bun run docs:check
bun run quality:report
```

### 3.5 后端文档落点

- 新建 `docs/requirements/REQ-0010-run-list-intent-preview.md`（accepted；澄清记录指向本提案）。
- 新建 `docs/works/2026-12-18-run-list-intent-preview/brief.md`，任务表含组件/测试/文档。
- 新建 `docs/design/scenarios/workflow-orchestration/workflow-execution/run-list-intent-preview/scenario.md`（`SCN-0311`，`FLOW-RUN-007`，3 正 1 反，测试落点见 §3.4）。
- 更新 `docs/design/components/run/spec.md`：`RunSummary.intentPreview`、§4.x 预览生成规则、验证计划与预算。
- 更新 `docs/design/components/http-gateway/spec.md`：`API-44` 说明、`RunSummary` DTO（§5.9）与 `RunDetail` 关系；`API-44` 响应不变。
- 更新 `src/components/http-gateway/openapi.yaml`。
- 运行场景索引生成命令 `bun run docs:index`，不手改 `_index.md`。

## 4 前端改造（agent-flow-ui，后端合并后实施）

### 4.1 两行条目

去掉旧表头与 `DF.table` 行结构，改为 `.in-item` 列表；每条运行两行，整个条目是一个卡片：

```
☐  提交内容  帮我修复登录页在 Safari 下……（单行，超出省略）
   运行 01a2865c   工作流 单一任务处理流程 r5   执行节点 hundsun-demo-01   当前节点 n-3ewr…   状态 [等待人工确认]   耗时 8.9h   开始 07:35   [详情] [去确认] [终止]
```

- 第一行固定：勾选框（仅 `done && !hidden` 可勾选，其余占位）+「提交内容」标签 + `intentPreview`；单行省略。空值显示「未记录提交内容」。
- 第二行固定：运行、工作流/版本、执行节点、当前节点、状态/隐藏/归档、耗时、开始时间、操作入口；标签用小号灰字，值可换行。
- 操作入口全部保留现有按状态显示的集合（详情/去确认/去继续/终止/隐藏/取消隐藏），改为按钮组 `display:flex; flex-wrap:wrap; gap:6px; margin-left:auto`，不再被右侧裁切。
- 全选可隐藏的复选框从旧表头移到工具条，行为不变；勾选集合仍只含 `done && !hidden`。
- 空态沿用「还没有运行记录 / 暂无该状态下的运行」文案；加载、错误、Tab、显隐、批量隐藏、状态动作均不改变。

### 4.2 数据与代码落点

- `assets/js/pages/instances.js`：删除 `DF.table` 列表渲染，新增 `itemHTML(run)`、工具条全选、`.in-item` 空态；只读 `run.intentPreview`，不调用详情接口。
- `pages/instances.html`：页面私有 `.in-item` / `.in-item-head` / `.in-item-body` / `.in-actions` 样式；单行省略、操作按钮换行、桌面窄宽度不产生横向溢出。
- `assets/css/main.css`：如需调整，只动运行列表相关 `.in-*`；不涉及其它页面。
- `tools/fake-b1.js`：`runSummary` 按后端规则返回 `intentPreview`，测试夹具增加可注入摘要。
- `tools/verify-m1-scenarios.js`：`runRow` 改为 `.in-item[data-run=...]`；新增 `SCN-0004-T23`–`T26`，既有隐藏/可见性断言适配新行结构。
- 不新增依赖、不新增页面、不改详情页与后端调用方式。

### 4.3 前端测试（新增 T23–T26）

| ID | 角色 | 断言 |
|---|---|---|
| `SCN-0004-T23` | 正 | 每条运行第一行显示「提交内容」与 `intentPreview`；300 字诉求的预览单行省略，`scrollWidth > clientWidth`，不展示完整原文 |
| `SCN-0004-T24` | 正 | 每条运行第二行同时存在运行 ID、工作流/版本、执行节点、当前节点、状态、耗时、开始时间与操作按钮；1440 与 1024 视口下操作按钮都在条目内、不裁切，整页无横向滚动；全选框在工具条且全选仍只覆盖 2 条可隐藏运行 |
| `SCN-0004-T25` | 正 | 长摘要、空摘要、等待确认/等待继续/终态行都按两行渲染；空摘要显示「未记录提交内容」；状态操作入口按状态保留 |
| `SCN-0004-T26` | 反 | 初始加载只有一次 `GET /runs`，没有为提示词发任何 `GET /runs/{id}`；`intentPreview` 缺失时不取详情、不渲染 `undefined` |

### 4.4 前端文档落点

- `REQ-0039`（本仓库，已建）。
- `docs/works/2026-12-18-run-list-intent-preview/brief.md`（本仓库，待后端完成后改任务状态）。
- `docs/design/scenarios/operations/instances/control-instance/scenario.md`：场景叙述补提示词摘要，新增 T23–T26。
- `docs/design/components/instances/spec.md`：列表布局、元素、数据契约与验证计划；`docs/design/components/run-data/spec.md`：列表摘要字段说明。
- `docs/design/architecture.md`：组件职责与数据所有权补 `intentPreview`（列表只读预览）。
- `docs/plan/roadmap.md`：工序与依赖；收口后归档 `history/works/`。

## 5 影响面

| 组件 | 是否修改 | 说明 |
|---|---|---|
| `CMP-run`（后端） | 是 | 新增纯函数与 `RunSummary.intentPreview` 映射；不改状态机与持久化 |
| `CMP-http-gateway`（后端） | 是 | DTO/OpenAPI 描述与 schema 增量 |
| `CMP-run-data`（UI） | 否 | `list` 原样透传；不新增方法 |
| `CMP-instances`（UI） | 是 | 列表渲染、样式、测试；详情页不变 |
| `CMP-ui-shell` | 否 | 继续用现有 `DF` 基础能力 |
| 其它页面/端点 | 否 | 无影响 |

**兼容性**：新增字段向后兼容；旧后端不够字段时新 UI 显示占位，不崩、不查详情。旧客户端忽略新字段。

**预算**：列表每条额外最多 160 个字符（UTF-8 最坏约 480 B），200 条约 96 KB；不增加请求数。函数处理单条 ≤256 KiB 诉求，只读、无缓存。

**回滚**：后端回退字段与映射即可，无迁移；前端若先上线可保留占位回退。后端回退后 UI 的提示词摘要会显示占位，其它列表功能不受影响。

## 6 实施顺序与确认

1. **后端单独实施**（当前）：按 §3 建 REQ/SCN/测试/文档，完成 `bun run check` 或对应测试后合并并标注版本。
2. **UI 接入**：后端合并后，先在 `tools/fake-b1.js` 对齐字段，再改 `instances.js`、样式与场景测试。
3. **验收**：后端 4 条新测试 + 既有测试；UI `node tools/verify-m1-scenarios.js SCN-0004`、`npm run test:gate`，并做真实后端列表走查。

本提案已包含用户 2026-12-18 确认的三项：两端一起改、两行条目、操作区修复。后端阶段如需调整字段名（如改为 `intentSummary`）或长度，请先同步 UI，避免两端契约漂移。
