# 文档导航

`docs/` 按「五态分离」组织：**位置即状态**。需求回答「为什么做」，计划回答「接下来做什么」，设计回答「系统现在是什么」，工序记录「正在做什么」，历史只保留「怎么走到这里」。现行事实以 `design/` 为准，`history/` 只读且不作为设计依据。

## 第一次访问

按下面的顺序读，通常不需要一次读完：

1. [项目 README](../README.md) —— 项目是什么、能做什么、怎么启动。
2. [产品概览](design/product.md) —— 定位、核心概念、能力地图与范围。
3. [系统架构](design/architecture.md) —— 运行形态、组件地图、依赖规则和数据归属。
4. 需要改某一部分时，再读对应的[组件规格](design/components/)或[场景文档](design/scenarios/)。
5. 需要在本机运行或验证时，读[开发环境](design/dev-environment.md)与[验证方法](design/debugging-and-testing.md)。

## 目录结构

```text
docs/
├─ requirements/      需求卡：为什么做、范围与验收边界
├─ plan/              路线图、风险与开放问题
├─ design/            现行设计真相
│  ├─ product.md                产品概览
│  ├─ architecture.md           系统架构
│  ├─ dependencies.md           第三方依赖准入
│  ├─ dev-environment.md        本地开发环境
│  ├─ debugging-and-testing.md  分层验证方法
│  ├─ code-refactoring.md       编码边界与重构注意事项
│  ├─ components/<id>/spec.md   组件规格与契约
│  └─ scenarios/.../scenario.md 场景运行序与测试
├─ works/             进行中的工序
└─ history/           已冻结的决策、工序、旧场景与坑档案
```

## 按问题查找

- **第一次了解产品**：读[产品概览](design/product.md)，再浏览根 README 的能力表。
- **了解系统怎么组成**：读[系统架构](design/architecture.md)和[组件规格](design/components/)。
- **确认某个场景怎么走通**：查自动生成的[场景索引](design/scenarios/_index.md)，再打开对应场景。
- **准备开工或提交**：读[验证方法](design/debugging-and-testing.md)、[开发环境](design/dev-environment.md)；修改边界前先检查组件规格中的模块卡。
- **了解为什么这样设计**：查[需求卡](requirements/)与[历史决策](history/decisions/)；归档材料不替代现行设计。

## 维护约定

- 文件按状态放在对应目录，并保留 frontmatter 的 `layer`、`module`、`status`、`updated`；状态值域和路径规则由文档门禁校验。
- 同一事实只写一份：产品概览讲能力，架构讲边界，组件规格写契约，场景写运行序与测试；其他地方引用而不复制。
- 组件规格必须包含模块卡、数据所有权和独立验证入口；页面边界、数据入口或公共契约变化时同步更新规格和架构。
- 场景索引 `design/scenarios/_index.md` 是生成物，运行 `npm run docs:index` 更新，不手改。
- 需求、计划与工序按各自的生命周期流转；已完成的工序写 `result.md` 后归档到 `history/`，不继续作为现行依据。
- 改动后运行 `npm run check:docs`、`npm run docs:index:check`；日常检查用 `npm run test:gate`，完整验证用 `npm test`。
