---
layer: design
module: client-workspaces
status: verified
flow: client-workspace
scenario: SCN-0029
execution: playwright
updated: 2026-12-26
---

# SCN-0029 客户端工作区注册、目录浏览与文件查看

> 状态：verified（2026-12-26）。需求：`REQ-0040` / `REQ-0043` / `REQ-0044` / `REQ-0046` / `REQ-0048`。历史工序与交互设计见 `history/works/2026-12-19-client-workspaces/interaction-design.md`。

## 入口

- 计划实现后新增：`CMP-client-workspaces/assets/js/pages/client-workspaces.js#init`、`CMP-client-workspaces/pages/client-workspaces.html#page-body`
- 计划实现后新增：`CMP-client-workspaces/assets/js/pages/client-workspace-explorer.js#init`、`CMP-client-workspaces/pages/client-workspace-explorer.html#page-body`
- 从客户端节点详情的「管理工作区」入口进入注册列表；从工作区行或「浏览目录」进入目录浏览。

## 运行序

1. 工作区页先读 `/harnesses?limit=200` 得到可选的已绑定 `clientId` 节点；URL 未带 `clientId` 时默认选中按返回顺序第一个可用节点（已绑定 client、`enabled=true` 且 `health='online'`），并加载该 client 的 `GET /clients/{clientId}/workspaces`、把 `clientId` 同步到 URL；无可用节点时保持未选择提示、不调 `API-63`。也可手动选择任一已绑定 client（含离线/停用）；URL 显式 `clientId` 优先。选择后只读取当前 client，不加载其他 client、不提供「全部客户端」。切换 client 时清空搜索与上一个 client 的列表；可按当前 client 的名称/路径搜索。
2. 选中 client 后，选中头提供「浏览该节点目录」；顶部「手动登记」弹窗锁定当前 client，填写名称与绝对路径后登记，未选 client 或无已绑定 client 时不可用并说明原因。登记成功后刷新当前 client 列表；重复名称/路径按 `409 workspace_conflict` 的 `details.field` 显示字段错误。
3. 目录浏览：未带 `path` 时调用 `GET /clients/{clientId}/files` 取 home；带 `path` 时进入该路径；点击目录逐层进入，支持「主目录」、面包屑/绝对路径跳转与刷新；列出 `entries` 的名称、类型、大小/时间，`truncated` 时显示「目录条目超过 2000 条，仅显示前 2000 条」。
4. 文件查看：点击文本文件调用 `GET /clients/{clientId}/files/content?path=<绝对路径>`；Markdown 按 Markdown 渲染（`mermaid` 围栏异步渲染为图），其他文本按带行号栏的代码预览展示并由按需加载的 highlight.js 高亮，`.mmd`/`.mermaid` 文件直接渲染 Mermaid，未知语言与纯文本保持原文；Mermaid 语法/加载失败时保留源码并提示；受支持图片（PNG/JPEG/GIF/WebP/BMP/AVIF）用同源 `API-70` raw URL 通过 `<img>` 直接加载，失败时按响应显示类型不支持、超限、文件不存在、能力缺失或工作区文件面未开启；其他二进制只显示元数据与「二进制文件，暂不支持预览」，`truncated` 时提示已截断。文件头「下载」按钮下载当前文本/Markdown/代码/Mermaid（已读取内容）与受支持图片（fetch raw URL 原字节），非图片二进制与截断文本禁用并说明原因，图片下载失败只 Toast 不产生文件。文件视图提供「全屏阅读」：100% 视口、文件列表可折叠、Esc 只退出阅读层，行为与 `CMP-run-files` 一致；图片不在全屏阅读范围内。
5. 新建目录：对当前目录输入一级目录名，`POST /clients/{clientId}/directories`，不递归、不覆盖；成功后刷新并进入新目录。登记当前目录：路径不是已登记记录时打开名称弹窗，名称默认取目录名，`POST /clients/{clientId}/workspaces` 成功后更新「已登记」状态；路径已经登记时只显示所属工作区名称，不重复提交。
6. 解除登记：在注册列表对记录二次确认，`DELETE /clients/{clientId}/workspaces/{workspaceId}` 成功后从列表移除；提示明确「只解除登记，不删除 client 上的目录；运行和实例仍保留原路径」，表单/列表失败后按服务端响应提示，不本地猜测删除结果。
7. 失败路径：client 未连接或未声明 `workspace-files` 时显示明确「未连接/未开启能力」状态，不能显示为空目录；`403 file_permission_denied`、`404 file_not_found`、`404 parent_not_found`、`409 path_exists`、`415 unsupported_file` 等分别显示错误，`workspace-files` 能力不满足时注册列表与手动登记仍可用；`API-63`–`API-65` 不因 client 离线而不可用。Mermaid 语法错误或高亮/图库加载失败时保留源码并提示，不抛页面错误，不影响再次选择其他文件。图片 raw 失败按响应显示「不支持的图片格式」「图片超过 8 MiB 预览上限」「工作区文件面未开启」「执行节点暂不支持图片预览」等文案，不阻塞文件列表与其他文件预览；图片下载失败只显示 Toast，不生成错误文件。

## 不可变引用

- `API-63`–`API-68` 与 `API-70` 的请求/响应、错误码与路径口径：工作区按 client 归属，同一 client 名称与路径各唯一；`path` 是绝对、规范化的 POSIX 路径；`API-66` 省略 `path` 时从 home 起；`API-67` 文本上限 1 MiB、二进制只返回元数据；`API-68` 只建一级空目录，不递归、不覆盖；`API-70` 返回图片原始字节，不新增 JSON DTO。
- `Workspace` / `WorkspaceDirectoryListing` / `WorkspaceFileContent` 的 DTO 字段与 `truncated` 语义；不向 DTO 添加页面推导字段。
- `client` 文件面要求已 poll 且声明 `workspace-files`；文件内容不落盘、页面不持久化、不直连 client。
- 工作区页同一时刻只查看一个 client；未选 client（无可用节点或手动清空）不请求 `API-63`，选择切换不得保留上一个 client 的列表；不提供跨 client 汇总，不要求后端聚合端点。默认选中只影响初始选择，不缩短可选节点集合（离线/停用节点仍可手选）；可用节点判定为已绑定 client、启用且在线。
- 文件预览与全屏阅读的既有不变量（`CMP-run-files` 的 `SCN-0021` 行为）：只读、二进制/截断/2000 条提示、Esc 只退阅读层；不新增文件编辑或终端入口；文本下载只消费已读取的完整 `content`，图片与图片下载只消费 `API-70` raw URL，不新增文件 DTO；图片不在全屏阅读范围内。
- 不改变 `CMP-workspaces` 的隐藏 MOCK 演示页与 `SCN-0010` 的现有断言；新页面不复用 `MOCK` 数据。

## 测试

执行层：Playwright WebKit + fake B1 测试替身；`node tools/verify-client-workspaces.js SCN-0029`。最近一次执行：2026-12-26，11/11 通过。

| ID | 类型 | 断言 | 对应脚本 |
|---|---|---|---|
| SCN-0029-T1 | 正 | 工作区页 URL 未带 `clientId` 时默认选中第一个可用客户端节点并加载其工作区、同步 URL（跳过停用/离线/高负载/未绑定）；只显示该 client 的名称、路径与登记时间，切 client 重新加载且不混入上一个 client；名称/路径搜索得到当前 client 的正确子集；手动清空、无绑定 client、选中 client 空列表各自有空态与下一步入口 | `tools/verify-client-workspaces.js#scn0029T1` |
| SCN-0029-T2 | 正 | 进入目录浏览可从 home 或指定路径列目录，面包屑/路径输入/主目录可跳转；Markdown 渲染、代码文本、二进制、截断提示与目录 2000 条提示均按服务端返回显示；全屏阅读进入 100% 视口、可折叠列表、Esc 退出 | `tools/verify-client-workspaces.js#scn0029T2` |
| SCN-0029-T3 | 正 | 新建一级目录后刷新并进入；登记当前目录成功并提示已登记；重复名称/路径按字段显示冲突且不写入；解除登记二次确认后记录消失，提示不删除目录 | `tools/verify-client-workspaces.js#scn0029T3` |
| SCN-0029-T4 | 正 | 文件/目录区在 client 离线、无 `workspace-files` 能力、权限不足、文件不存在、父目录缺失、目录已存在时分别显示对应错误，不显示为空目录；地址栏非法路径不发请求 | `tools/verify-client-workspaces.js#scn0029T4` |
| SCN-0029-T5 | 反 | client 离线或能力缺失时，当前 client 的工作区列表、解除登记与手动登记仍可用，登记不依赖 client 在线；未绑定 client 的节点不出现在选择器；目录浏览失败不影响列表与页面内其他操作 | `tools/verify-client-workspaces.js#scn0029T5` |
| SCN-0029-T6 | 正 | 代码文件显示 hljs 高亮与行号；Markdown `mermaid` 围栏与独立 `.mmd` 文件渲染 SVG；Markdown 代码块高亮 | `tools/verify-client-workspaces.js#scn0029T6` |
| SCN-0029-T7 | 反 | Mermaid 语法错误保留源码并显示错误且不留下 SVG；纯文本预览不因高亮库加载而报错 | `tools/verify-client-workspaces.js#scn0029T7` |
| SCN-0029-T8 | 正 | 真实 2×2 PNG 通过 `API-70` raw URL 在 `<img>` 中展示（naturalWidth 2），不进入全屏阅读 | `tools/verify-client-workspaces.js#scn0029T8` |
| SCN-0029-T9 | 反 | 图片 415 与 403（工作区文件面未开启）显示错误文案，失败后其他图片仍可预览 | `tools/verify-client-workspaces.js#scn0029T9` |
| SCN-0029-T10 | 正 | 当前 Markdown 文本与图片可下载，文件名正确且字节/内容一致 | `tools/verify-client-workspaces.js#scn0029T10` |
| SCN-0029-T11 | 反 | 二进制/截断文件下载按钮禁用；无效图片下载报错且不产生文件 | `tools/verify-client-workspaces.js#scn0029T11` |
