---
layer: design
module: global
status: current
updated: 2026-12-26
---

# 验证方法

不同层次的检查能发现不同的问题。策略是：**用静态检查挡语法和结构，用纯逻辑测试覆盖规则，用真实浏览器验证界面与网络行为，用真实后端做联调，最后以真机确认引擎差异。**

浏览器自动化统一使用 Playwright WebKit，不模拟 DOM，也不使用 jsdom。环境准备见[开发环境](dev-environment.md)。

## 1. 分层策略

| 层次 | 工具 | 擅长发现 | 不擅长发现 |
|---|---|---|---|
| 静态与结构 | `node --check`、`npm run check:docs`、`check:deps`、`check:architecture`、`check:scenario-trace` | 语法错误、文档/依赖/架构边界漂移、场景追溯缺失 | 运行行为 |
| 逻辑 | `node --test`（`tests/`） | 纯函数、模型、错误映射、DSL 往返、数据层契约、状态词表 | 布局、层叠、真实请求 |
| 浏览器行为 | Playwright WebKit + fake API | 页面初始化、交互、渲染尺寸、遮挡、网络请求、下载、SSE、持久化 | 真实后端数据差异、真实 Safari 的全部行为 |
| 联调与人工 | 运行中的 AgentFlow 服务、Safari 真机 | 真实接口字段、权限/版本条件、浏览器差异 | 需要可重复和自动化 |

推荐的执行顺序：

1. 改完代码先跑 `node --check` 或 `npm run check:syntax`。
2. 纯函数和数据层变化跑对应 `node --test`。
3. 涉及 DOM、网络或布局时跑相关 Playwright 场景。
4. 提交前至少跑 `npm run test:gate`；条件允许时跑 `npm test`。
5. 改动真实接口调用时再跑 `npm run test:b1-pages` / `npm run test:b1-writes`；写入验证会操作真实数据。

命令速查：

```bash
npm run test:gate        # 零浏览器快速门禁
npm test                 # 门禁 + Playwright 场景
npm run test:smoke       # 全部页面结构与初始化错误
npm run test:scenarios   # 业务场景
npm run test:workflow    # 工作流逻辑 + 列表/编辑器
npm run test:observability
npm run test:client-workspaces
npm run test:scheduled-tasks
npm run test:mock-pages
```

## 2. 全站冒烟

`npm run test:smoke` 会枚举 `pages/` 下的全部 HTML，在真实 WebKit 中加载并等待渲染完成，收集 `pageerror` 和 `console.error`，并确认页面区域已渲染出内容。演示页自动带 `?demo=1`。这是改完页面后最省时的全站回归入口，不需要手写页面清单。

某个页面加载失败时，先从它自身的初始化报错查起；页面查询参数（如 `workflow-editor.html?id=`、`instance-detail.html?id=`）不存在时，应以入口显示的明确错误和重试/返回行为作为验收对象，而不是只看外壳是否出现。

## 3. 层叠与遮挡断言

DOM 存在不等于用户看得到。检查弹层是否位于遮罩之上，使用真实命中测试：

```javascript
const hit = await page.evaluate(() => {
  const el = document.querySelector('.modal');
  const r = el.getBoundingClientRect();
  const top = document.elementFromPoint(r.left + 30, r.top + 40);
  return Boolean(top && top.closest('.modal'));
});
```

同样的方法适用于确认框、菜单和抽屉。层级骨架在 `assets/css/main.css` 顶部注释中定义；不要仅凭 CSS 数值判断遮挡关系。

## 4. 坐标、缩放与拖拽

缩放会同时影响视觉坐标、弹层尺寸和画布几何。验证时遵循以下规则：

- **优先使用真实视觉坐标**：`getBoundingClientRect()` 返回的是页面渲染后的坐标；画布内部坐标还需要按当前缩放系数和滚动量换算。
- **先滚入视口再取坐标**：画布中的节点可能在视口外。先 `scrollIntoView()`，再取矩形和派发事件，否则操作会命中空白区域。
- **缩放场景下用页面内事件**：当 `page.mouse` 的坐标与页面内部命中测试不一致时，用 `page.evaluate` 构造 `MouseEvent` 并派发。事件坐标取视觉坐标，`mousedown` → `mousemove` → `mouseup` 要成对完成。
- **依赖点击坐标的菜单不要用 `el.click()`**：程序化点击的 `clientX`/`clientY` 可能为 0，菜单会按错误位置定位；用带真实坐标的 `MouseEvent`，或 Playwright 的真实点击。
- **确认锚点语义**：`DF.menu` 的默认位置是左缘坐标，顶部用户区下拉使用 `alignRight` 的右缘语义，两者不能混用。
- **先排除测试脚本问题**：进度看似没动时，先确认事件派到了正确元素、坐标在视口内、没有被遮挡；再判断页面是否有缺陷。

## 5. 引擎行为探针

遇到引擎特性疑问（例如 `zoom`、`transform` 的实际生效范围），不要只读规范或只看 `getComputedStyle()`；写一个最小 HTML 探针，用 `getBoundingClientRect()` 测真实布局结果。

探针应同时覆盖：

1. 声明式样式与 CSSOM 动态赋值；
2. 流内元素与 `position: fixed` 元素；
3. 真实渲染尺寸、视口包含块和滚动行为。

结论要标注所用的引擎与构建号，换引擎或构建号后重新验证。当前本机 WebKit 2104 对 `<html>` 的 CSS `zoom` 支持不完整，因此 `assets/js/ui.js` 采用「探测生效则 zoom，否则以 transform 缩放外壳」的双路径，所有涉及缩放的尺寸和坐标统一走 `DF.zoomK()` / `DF.zoomOnFixed()`。

## 6. 用户报告响应流程

用户报告「页面白屏 / 样式错乱 / 点不动」时：

1. 先让其强制刷新（`Command + Option + R`），排除陈旧静态资源；记录浏览器与页面 URL。
2. 读取控制台报错（`Option + Command + C`）和网络请求状态。
3. 用 Playwright WebKit 按同一路径和输入复现；复现不了再用最小引擎探针判断是否为 Safari 专属差异。
4. 服务端问题查看运行 `server.js` 的终端日志与同源 `/api/v1` 响应；不要通过修改页面去掩盖后端错误。

## 7. 状态与持久化断言

- 业务数据由后端拥有：工作流、资产、运行、客户端工作区、预定义任务和触发器在重载后仍来自服务端。页面自己的列表筛选、选择和弹层状态刷新后可以重新初始化。
- 界面偏好写在 `localStorage`（例如字号、列表视图和最近发起的路径/意图），只影响本机交互；它们不是业务数据，也不能作为跨页或跨用户的正确性依据。演示页的数据只存在浏览器内存中，刷新即复位。
- 测试 localStorage 持久化时，要在**同一个 page 会话**里先设置、再 `reload()`。新建 page/context 会得到空存储。
- 运行队列、人工确认结果、超时继续、隐藏状态和 `nextFireAt` 由服务端决定。验证刷新和轮询时，应断言重新请求后的真实状态，而不是仅检查本地变量。
- 文件、会话和原始图片按需读取；不要因为某次列表没有带出二进制内容就断言功能缺失。测试应直接访问相应只读入口，并覆盖空态、404、超时与流式错误。
