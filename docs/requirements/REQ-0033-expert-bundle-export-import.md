---
layer: requirements
module: experts
status: delivered
updated: 2026-12-08
---

# REQ-0033 专家管理按工作流整体导入/导出专家与 Skill 包

| 字段 | 内容 |
|---|---|
| ID | `REQ-0033` |
| 类型 | `feature` |
| 场景叙述 | 研发人员要把一条工作流里用到的专家与 Skill 一次性搬到另一套环境：在专家管理页点「导出整体包」，选一条工作流后下载 zip（含图、节点绑定的专家与这些专家的全部 Skill）；在另一环境点「导入整体包」，选同一个 zip，系统新建工作流、专家与 Skill，页面留在专家管理，弹窗展示新工作流名、新建专家/Skill 数量与重命名警告，并可直接打开该工作流。 |
| 价值 | 专家与 Skill 目前只能逐个手工重建；跨环境迁移只能直接改库。后端已交付 `API-59` / `API-60`，前端不接就仍然没有可用入口。 |
| 非目标 | 不做单专家/单 Skill 的独立导出；不做一次选多条工作流导出；不做进度条、断点续传、后台导入任务；不做导入回滚或增量合并；不在工作流列表/编辑器另加入口；不导入运行历史、运行产物、Harness、工具、工作区与 Key；不新增前端模块或运行时依赖。 |
| 约束 | 只经 `CMP-workflow-data` 新增的 bundle 操作访问 `GET /workflows/{id}/bundle`、`POST /workflows/import-bundle`，页面不直接 `fetch /api/v1/workflows*`；导出响应是 zip 二进制，不按 JSON 解析，文件名优先 `Content-Disposition`、缺失时用工作流名；导入用 `FormData` 且不手动设置 `Content-Type`，一次只传一个 zip，前端拦截扩展名非 `.zip` 与超过 512 MiB 的文件；导入失败不回滚，失败后刷新专家列表与流程列表；导入在专家管理页只展示结果与工作流链接，不改工作流业务数据；`CMP-bff` 只对 `POST /api/v1/workflows/import-bundle` 放开请求体上限至 512 MiB，其他路径仍按原上限；导入/导出入口在流程列表加载失败时禁用并提示，不影响专家列表。 |
| 影响场景 | `SCN-0027`（新建，验收证据）；`SCN-0006`、`SCN-0026` 不新增断言（专家列表/详情/筛选契约不变） |
| 澄清记录 | 2026-12-08：用户确认 ① 导出一次只选一条工作流（包内批量带出专家与 Skill，不连续下载多个 zip）；② 导入成功后留在专家管理页，结果弹窗 + 刷新列表，不自动跳转；③ 入口只在专家管理页；④ BFF 对导入接口放开到 512 MiB。 |
| 状态 | `delivered`（2026-12-08；`SCN-0027` 5/5，`npm run test:gate` 通过） |

## 契约依赖

- 上游：`GET /api/v1/workflows/{id}/bundle`（`API-59`，`200 application/zip`，`Content-Disposition`，无需 `If-Match`；`404 not_found`、`400 validation_error`、`500 package_unavailable`）；`POST /api/v1/workflows/import-bundle`（`API-60`，`multipart/form-data` 字段 `file`，`201` + `Location` + `{workflow, created:{skills,experts}, warnings}`；`400/409/413/415/500/503`）。权威契约见 orchaster `docs/design/components/http-gateway/spec.md` §4.1/§5.6 与 `docs/works/2026-12-08-workflow-bundle/ui-handoff.md`。
- 前端：`CMP-experts#export-bundle`、`#import-bundle`；`CMP-workflow-data#export-bundle`、`#import-bundle`；`CMP-bff` 仅改导入请求体上限。
