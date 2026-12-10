/**
 * 发起运行弹窗的本机偏好（CMP-instances）
 *
 * 只服务「发起运行」弹窗，集中持有三个 localStorage 键的形状、校验与读写：
 *  - `df-launch-workspace-paths`：按执行节点 `clientId` 保存最近 10 条工作区绝对路径；
 *  - `df-launch-recent-workflows`：最近成功发起的工作流 ID，用于下拉排序；
 *  - `df-launch-intent`：最近一次「记录启动意图」的 Markdown 与勾选状态。
 *
 * 这里只有 UI 偏好，不参与运行业务数据；损坏 JSON、版本不符、非法条目一律按空值处理，
 * 读写失败（隐私模式/配额）静默忽略，绝不阻塞发起运行。页面只经本模块读写这些键。
 */

const WS_PATHS_KEY = 'df-launch-workspace-paths';
const RECENT_WORKFLOWS_KEY = 'df-launch-recent-workflows';
const INTENT_KEY = 'df-launch-intent';
const WS_PATHS_MAX = 10;
const RECENT_WORKFLOWS_MAX = 10;
const INTENT_MAX_CHARS = 1000000;

function isAbsPath(value) {
  return typeof value === 'string' && value.charAt(0) === '/';
}

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function uniqueStrings(list, max) {
  const out = [];
  if (!Array.isArray(list)) return out;
  list.forEach(function (item) {
    if (typeof item !== 'string' || !item) return;
    if (out.indexOf(item) >= 0 || out.length >= max) return;
    out.push(item);
  });
  return out;
}

function cleanPaths(list) {
  const out = [];
  if (!Array.isArray(list)) return out;
  list.forEach(function (path) {
    if (!isAbsPath(path)) return;
    if (out.indexOf(path) >= 0 || out.length >= WS_PATHS_MAX) return;
    out.push(path);
  });
  return out;
}

/**
 * @param {Storage|null} storage 浏览器 localStorage；测试可注入替身或传 null
 */
export function createLaunchPrefs(storage) {
  function readJSON(key) {
    if (!storage) return null;
    let raw;
    try { raw = storage.getItem(key); } catch { return null; }
    if (!raw) return null;
    try { return JSON.parse(raw); } catch { return null; }
  }

  function writeJSON(key, value) {
    if (!storage) return;
    try { storage.setItem(key, JSON.stringify(value)); } catch { /* 隐私模式/配额不足：偏好丢失不影响发起 */ }
  }

  /* ---------------- 工作区路径历史 ---------------- */

  function readWorkspaceStore() {
    const data = readJSON(WS_PATHS_KEY);
    const byClient = {};
    if (!data || data.v !== 1 || !isPlainObject(data.byClient)) return byClient;
    Object.keys(data.byClient).forEach(function (clientId) {
      const list = cleanPaths(data.byClient[clientId]);
      if (list.length) byClient[clientId] = list;
    });
    return byClient;
  }

  function workspacePaths(clientId) {
    if (!clientId) return [];
    return readWorkspaceStore()[clientId] || [];
  }

  function latestWorkspacePath(clientId) {
    const list = workspacePaths(clientId);
    return list.length ? list[0] : '';
  }

  function rememberWorkspacePath(clientId, path) {
    if (!clientId || !isAbsPath(path)) return;
    const byClient = readWorkspaceStore();
    const rest = (byClient[clientId] || []).filter(function (p) { return p !== path; });
    byClient[clientId] = [path].concat(rest).slice(0, WS_PATHS_MAX);
    writeJSON(WS_PATHS_KEY, { v: 1, byClient: byClient });
  }

  function forgetWorkspacePath(clientId, path) {
    if (!clientId) return;
    const byClient = readWorkspaceStore();
    const list = (byClient[clientId] || []).filter(function (p) { return p !== path; });
    if (list.length) byClient[clientId] = list;
    else delete byClient[clientId];
    writeJSON(WS_PATHS_KEY, { v: 1, byClient: byClient });
  }

  /* ---------------- 最近工作流 ---------------- */

  function recentWorkflowIds() {
    const data = readJSON(RECENT_WORKFLOWS_KEY);
    if (!data || data.v !== 1 || !Array.isArray(data.ids)) return [];
    return uniqueStrings(data.ids, RECENT_WORKFLOWS_MAX);
  }

  function rememberWorkflow(workflowId) {
    if (typeof workflowId !== 'string' || !workflowId) return;
    const rest = recentWorkflowIds().filter(function (id) { return id !== workflowId; });
    writeJSON(RECENT_WORKFLOWS_KEY, { v: 1, ids: [workflowId].concat(rest).slice(0, RECENT_WORKFLOWS_MAX) });
  }

  /** 按最近成功发起排序；未记录过的保持原顺序，排在已记录项之后。 */
  function orderWorkflows(workflows) {
    const rank = new Map();
    recentWorkflowIds().forEach(function (id, index) { rank.set(id, index); });
    return (workflows || []).map(function (wf, index) {
      return { wf: wf, index: index, rank: rank.has(wf.id) ? rank.get(wf.id) : Number.MAX_SAFE_INTEGER };
    }).sort(function (a, b) {
      return a.rank - b.rank || a.index - b.index;
    }).map(function (item) { return item.wf; });
  }

  /* ---------------- 启动意图 ---------------- */

  function readIntent() {
    const data = readJSON(INTENT_KEY);
    if (!data || data.v !== 1) return { remember: false, markdown: '' };
    const markdown = typeof data.markdown === 'string' && data.markdown.length <= INTENT_MAX_CHARS
      ? data.markdown
      : '';
    return { remember: data.remember === true, markdown: markdown };
  }

  /**
   * @param {string} markdown 本次提交的意图
   * @param {boolean} remember 是否勾选「记录本次启动意图」
   * 未勾选时保留上一次记录的正文，只把勾选状态记为 false。
   */
  function saveIntent(markdown, remember) {
    const text = String(markdown == null ? '' : markdown);
    if (text.length > INTENT_MAX_CHARS) return;
    const prev = readIntent();
    writeJSON(INTENT_KEY, {
      v: 1,
      remember: remember === true,
      markdown: remember === true ? text : prev.markdown,
      updatedAt: new Date().toISOString()
    });
  }

  return {
    workspacePaths: workspacePaths,
    latestWorkspacePath: latestWorkspacePath,
    rememberWorkspacePath: rememberWorkspacePath,
    forgetWorkspacePath: forgetWorkspacePath,
    recentWorkflowIds: recentWorkflowIds,
    rememberWorkflow: rememberWorkflow,
    orderWorkflows: orderWorkflows,
    readIntent: readIntent,
    saveIntent: saveIntent
  };
}
