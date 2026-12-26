---
layer: design
module: global
status: current
generated: true
updated: 2026-12-26
---

# 场景索引

> 生成物，请勿手改。运行 `npm run docs:index` 重新生成；`npm run docs:index:check` 校验无 diff。

## 统计

- 场景：33
- 文档用例：223
- Playwright runner：129
- 其他执行层：94（引擎 / BFF / 真实 B1）

## 清单

| 场景 | 标题 | 领域 / 价值流 | 状态 | 路径 |
|---|---|---|---|---|
| SCN-0001 | SCN-0001 顶栏用户区下拉菜单 | shell / topbar | verified | `design/scenarios/shell/topbar/user-menu/scenario.md` |
| SCN-0004 | SCN-0004 运行实例监控与发起运行（B4 live） | operations / instances | verified | `design/scenarios/operations/instances/control-instance/scenario.md` |
| SCN-0005 | SCN-0005 Skill 维护与渐进披露 | assets / skill-library | verified | `design/scenarios/assets/skill-library/manage-skill/scenario.md` |
| SCN-0006 | SCN-0006 专家注册与组合配置 | assets / expert-registry | verified | `design/scenarios/assets/expert-registry/manage-expert/scenario.md` |
| SCN-0007 | SCN-0007 Harness 注册与健康治理 | assets / harness-pool | verified | `design/scenarios/assets/harness-pool/manage-harness/scenario.md` |
| SCN-0008 | SCN-0008 工具注册、引用与治理 | assets / tool-registry | verified | `design/scenarios/assets/tool-registry/manage-tool/scenario.md` |
| SCN-0009 | SCN-0009 效能看板只读回看 | operations / performance | verified | `design/scenarios/operations/performance/review-performance/scenario.md` |
| SCN-0010 | SCN-0010 工作区创建、配置与归档 | workspace / workspace-config | verified | `design/scenarios/workspace/workspace-config/configure-workspace/scenario.md` |
| SCN-0011 | SCN-0011 个人 Key 登记、校验与绑定 | workspace / credential | verified | `design/scenarios/workspace/credential/manage-key/scenario.md` |
| SCN-0012 | SCN-0012 B1 资产同源接入与四类资产读写 | integration / b1-integration | verified | `design/scenarios/integration/b1-integration/scenario.md` |
| SCN-0013 | SCN-0013 Skill 契约 v2 展示端适配（已废弃） | integration / b1-integration | deprecated | `design/scenarios/integration/b1-integration/skill-contract-v2/scenario.md` |
| SCN-0014 | SCN-0014 Skill 专门页面查看、编辑与下载 | assets / skill-library | verified | `design/scenarios/assets/skill-library/open-skill-detail/scenario.md` |
| SCN-0015 | SCN-0015 正文渲染（Milkdown 适配层） | assets / skill-library | verified | `design/scenarios/assets/skill-library/render-skill-document/scenario.md` |
| SCN-0016 | SCN-0016 草稿编辑与保存 Skill 包 | assets / skill-library | verified | `design/scenarios/assets/skill-library/edit-skill-draft/scenario.md` |
| SCN-0017 | SCN-0017 整包下载 SKILL.zip | assets / skill-library | verified | `design/scenarios/assets/skill-library/download-skill-package/scenario.md` |
| SCN-0018 | SCN-0018 工作流列表同源浏览、创建与生命周期 | flow / workflow-list | verified | `design/scenarios/flow/workflow-list/browse-workflows-live/scenario.md` |
| SCN-0019 | SCN-0019 工作流编辑器同源加载、校验与保存 | flow / workflow-editor | verified | `design/scenarios/flow/workflow-editor/edit-workflow-live/scenario.md` |
| SCN-0020 | SCN-0020 MOCK 演示页关闭与演示模式 | shell / navigation | verified | `design/scenarios/shell/navigation/mock-pages-gate/scenario.md` |
| SCN-0021 | SCN-0021 运行节点文件与执行会话审查 | operations / instances | verified | `design/scenarios/operations/instances/inspect-node-observability/scenario.md` |
| SCN-0022 | SCN-0022 执行中确认点（MCP confirmation_request） | operations / instances | verified | `design/scenarios/operations/instances/confirm-during-execution/scenario.md` |
| SCN-0023 | SCN-0023 运行轨迹图与编辑器画布同源 | operations / instances | verified | `design/scenarios/operations/instances/inspect-run-trace/scenario.md` |
| SCN-0024 | SCN-0024 发起运行的图片初始资料（提交时上传） | operations / instances | verified | `design/scenarios/operations/instances/start-run-with-images/scenario.md` |
| SCN-0025 | SCN-0025 从专家弹层查看与编辑 Skill | assets / expert-registry | verified | `design/scenarios/assets/expert-registry/open-skill-panel/scenario.md` |
| SCN-0026 | SCN-0026 专家列表按工作流筛选 | assets / expert-registry | verified | `design/scenarios/assets/expert-registry/workflow-filter/scenario.md` |
| SCN-0027 | SCN-0027 专家管理按工作流整体导入/导出 | assets / expert-registry | verified | `design/scenarios/assets/expert-registry/bundle-transfer/scenario.md` |
| SCN-0028 | SCN-0028 客户端节点独立详情与 client 绑定 | assets / harness-pool | verified | `design/scenarios/assets/harness-pool/inspect-client-node/scenario.md` |
| SCN-0029 | SCN-0029 客户端工作区注册、目录浏览与文件查看 | workspace / client-workspace | verified | `design/scenarios/workspace/client-workspace/manage-client-workspaces/scenario.md` |
| SCN-0030 | SCN-0030 发起运行选择已登记工作区 | operations / instances | verified | `design/scenarios/operations/instances/start-run-from-registered-workspace/scenario.md` |
| SCN-0031 | SCN-0031 工作区运行队列查看与终止 | operations / instances | verified | `design/scenarios/operations/instances/workspace-run-queue/scenario.md` |
| SCN-0032 | SCN-0032 触发器管理 | operations / scheduled-tasks | verified | `design/scenarios/operations/scheduled-tasks/manage-triggers/scenario.md` |
| SCN-0033 | SCN-0033 预定义任务管理 | operations / scheduled-tasks | verified | `design/scenarios/operations/scheduled-tasks/manage-scheduled-tasks/scenario.md` |
| SCN-0034 | SCN-0034 触发器任务绑定与执行 | operations / scheduled-tasks | verified | `design/scenarios/operations/scheduled-tasks/run-scheduled-task/scenario.md` |
| SCN-0035 | SCN-0035 运行与运营下的工作区与运行队列入口 | operations / instances | verified | `design/scenarios/operations/instances/workspace-run-queue-entry/scenario.md` |
