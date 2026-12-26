/**
 * 工作区运行队列页（CMP-instances）
 *
 * 数据源：API-44 `GET /runs?state=running&state=queued&clientId=&workspacePath=&sort=queue`。
 * 展示顺序完全由后端返回（running 置顶，queued 按调度顺序）；页面不重排、不推算队列位置/等待时间。
 * 取消走 API-45 `POST /runs/{id}/cancel`；勾选多条时逐条调用并汇总成功/失败。
 */

import { DF } from '../ui.js';
import { request } from '../shared/http.js';
import { createRunData, errorText, RUN_STATE } from '../run/data.js';
import { listWorkspaces, errorText as workspaceErrorText } from '../client-workspaces/data.js';
import { firstAvailableClientNode } from '../shared/client-nodes.js';

const { esc, icon, tag } = DF;
const runs = createRunData();
const POLL_MS = 5000;

const state = {
  clients: [],
  clientsStatus: 'loading',
  clientsError: null,
  clientId: null,
  client: null,
  workspaces: { status: 'idle', items: [], error: null },
  wsSeq: 0,
  workspacePath: null,
  queue: { status: 'idle', items: [], error: null, total: 0 },
  queueSeq: 0,
  selected: new Set(),
  busy: false,
  timer: null
};
let body = null;

function findClient(id) {
  return state.clients.find(function (c) { return c.clientId === id; }) || null;
}

function shortId(id) {
  return id ? String(id).slice(0, 8) : '—';
}

function fmtDateTime(iso) {
  const ms = iso ? Date.parse(iso) : NaN;
  if (Number.isNaN(ms)) return '—';
  const d = new Date(ms);
  const p = function (n) { return n < 10 ? '0' + n : String(n); };
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) +
    ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
}

function replaceUrl() {
  const params = new URLSearchParams();
  if (state.clientId) params.set('clientId', state.clientId);
  if (state.workspacePath) params.set('workspacePath', state.workspacePath);
  const qs = params.toString();
  history.replaceState(null, '', location.pathname + (qs ? '?' + qs : ''));
}

/* ---------------- 选择器 ---------------- */

function clientOptions() {
  const items = state.clients.slice();
  if (state.clientId && !items.some(function (c) { return c.clientId === state.clientId; })) {
    items.push({ clientId: state.clientId, name: '未知客户端节点', enabled: false });
  }
  return '<option value="">请选择客户端节点</option>' + items.map(function (c) {
    return '<option value="' + esc(c.clientId) + '"' + (c.clientId === state.clientId ? ' selected' : '') + '>' +
      esc(c.name) + ' · ' + esc(c.clientId) + (c.enabled ? '' : '（已停用）') + '</option>';
  }).join('');
}

function workspaceItems() {
  const items = state.workspaces.items.slice();
  if (state.workspacePath && !items.some(function (ws) { return ws.path === state.workspacePath; })) {
    items.unshift({ name: '未登记路径', path: state.workspacePath });
  }
  return items;
}

function workspaceOptions() {
  if (!state.clientId) return '<option value="">请先选择客户端节点</option>';
  const items = workspaceItems();
  if (state.workspaces.status === 'loading' && !state.workspacePath) {
    return '<option value="">正在加载已登记工作区…</option>';
  }
  if (!items.length) return '<option value="">该节点暂无已登记工作区</option>';
  return '<option value="">请选择工作区</option>' + items.map(function (ws) {
    return '<option value="' + esc(ws.path) + '"' + (ws.path === state.workspacePath ? ' selected' : '') + '>' +
      esc(ws.name) + ' · ' + esc(ws.path) + '</option>';
  }).join('');
}

function workspaceLabel() {
  if (!state.workspacePath) return '';
  const found = state.workspaces.items.find(function (ws) { return ws.path === state.workspacePath; });
  return found ? found.name : '未登记路径';
}

function contextMeta() {
  if (!state.clientId) return '选择客户端节点与工作区后查看队列';
  if (state.workspaces.status === 'loading') return '正在加载已登记工作区…';
  if (state.workspaces.status === 'error') return '已登记工作区加载失败';
  return state.workspaces.items.length ? '已登记 ' + state.workspaces.items.length + ' 个工作区' : '该节点暂无已登记工作区';
}

/* ---------------- 页面结构 ---------------- */

function contextHTML() {
  return '<div class="rq-context">' +
    '<div class="rq-field"><span class="rq-label">客户端节点</span>' +
      '<select class="inp" id="rq-client" aria-label="客户端节点"' + (state.busy ? ' disabled' : '') + '>' +
        clientOptions() + '</select></div>' +
    '<div class="rq-field"><span class="rq-label">工作区</span>' +
      '<select class="inp" id="rq-workspace" aria-label="工作区"' + (state.busy || !state.clientId ? ' disabled' : '') + '>' +
        workspaceOptions() + '</select></div>' +
    '<span class="sp"></span>' +
    '<span class="rq-meta" id="rq-context-meta">' + esc(contextMeta()) + '</span>' +
    '<button type="button" class="btn" id="rq-refresh"' + (state.busy ? ' disabled' : '') + '>' + icon('refresh', 14) + '刷新</button>' +
    (state.clientId
      ? '<a class="btn sm" href="client-workspaces.html?clientId=' + encodeURIComponent(state.clientId) + '">管理工作区</a>'
      : '') +
    '</div>';
}

function queueSummaryHTML() {
  const items = state.queue.items || [];
  const running = items.filter(function (run) { return run.state === 'running'; }).length;
  const queued = items.filter(function (run) { return run.state === 'queued'; }).length;
  const total = state.queue.status === 'ready' ? Number(state.queue.total) || items.length : 0;
  const clientName = state.client ? state.client.name : (state.clientId || '—');
  return '<div class="rq-summary">' +
    '<div><span class="rq-k">当前工作区</span><b>' + esc(workspaceLabel()) + '</b> ' +
      '<span class="rq-path mono" title="' + esc(state.workspacePath || '') + '">' + esc(state.workspacePath || '—') + '</span></div>' +
    '<div><span class="rq-k">客户端节点</span>' + esc(clientName) +
      (state.clientId ? ' <span class="mono">' + esc(state.clientId) + '</span>' : '') + '</div>' +
    (state.queue.status === 'ready'
      ? '<div><span class="rq-k">运行中</span><b>' + running + '</b></div>' +
        '<div><span class="rq-k">排队中</span><b>' + queued + '</b></div>' +
        (total > items.length ? '<div class="rq-note">共 ' + total + ' 条，当前显示前 ' + items.length + ' 条</div>' : '')
      : '') +
    '</div>';
}

function intentPreview(run) {
  const text = typeof run.intentPreview === 'string' ? run.intentPreview.trim() : '';
  return text || '未记录提交内容';
}

function queuePositions(items) {
  const positions = new Map();
  let next = 0;
  items.forEach(function (run) {
    if (run.state === 'queued') {
      next += 1;
      positions.set(run.runId, next);
    }
  });
  return positions;
}

function rowHTML(run, position) {
  const running = run.state === 'running';
  const order = running
    ? '<span class="rq-running-label">正在执行</span>'
    : '<span class="rq-pos" title="排队顺序">' + esc(position) + '</span>';
  const preview = intentPreview(run);
  return '<tr data-run="' + esc(run.runId) + '"' + (running ? ' class="rq-row-running"' : '') + '>' +
    '<td class="rq-check"><input type="checkbox" class="rq-row-check" data-check="' + esc(run.runId) + '"' +
      ' aria-label="选择运行 ' + esc(shortId(run.runId)) + '"' +
      (state.selected.has(run.runId) ? ' checked' : '') + (state.busy ? ' disabled' : '') + '></td>' +
    '<td>' + order + '</td>' +
    '<td class="rq-run"><a class="rowlink" href="instance-detail.html?id=' + encodeURIComponent(run.runId) + '" title="' + esc(run.runId) + '">' +
      esc(shortId(run.runId)) + '</a></td>' +
    '<td>' + esc(run.workflowName || shortId(run.workflowId)) +
      ' <span class="sub">r' + esc(run.workflowRevision) + '</span></td>' +
    '<td><span class="mono">' + esc(run.currentNodeId || '—') + '</span></td>' +
    '<td><span class="rq-preview" title="' + esc(preview) + '">' + esc(preview) + '</span></td>' +
    '<td>' + (running ? tag(RUN_STATE.running, 'blue') : tag(RUN_STATE.queued, 'gray')) + '</td>' +
    '<td class="sub">' + esc(fmtDateTime(run.createdAt)) + '</td>' +
    '<td><div class="rq-actions">' +
      '<a class="btn sm" href="instance-detail.html?id=' + encodeURIComponent(run.runId) + '">详情</a>' +
      '<button type="button" class="btn sm danger" data-act="stop" data-id="' + esc(run.runId) + '"' +
        (state.busy ? ' disabled' : '') + '>' + icon('stop', 12) + '终止</button>' +
    '</div></td>' +
    '</tr>';
}

function queueTableHTML(items) {
  const positions = queuePositions(items);
  const rows = items.map(function (run) { return rowHTML(run, positions.get(run.runId) || 0); });
  return DF.table(['', '顺序', '运行', '工作流', '当前节点', '提交内容', '状态', '创建时间', { t: '操作', s: 'style="width:150px"' }],
    rows, { cls: 'rq-table' });
}

function queueToolbarHTML(items) {
  const allChecked = items.length > 0 && items.every(function (run) { return state.selected.has(run.runId); });
  return '<div class="rq-toolbar">' +
    '<label class="rq-check-all"><input type="checkbox" id="rq-check-all"' +
      (allChecked ? ' checked' : '') + (state.busy || !items.length ? ' disabled' : '') + '> 全选当前队列</label>' +
    '<span class="rq-meta" id="rq-selected-count">已选 ' + state.selected.size + ' / 共 ' + items.length + ' 条</span>' +
    '<span class="sp"></span>' +
    '<button type="button" class="btn danger" id="rq-cancel-selected"' +
      (state.busy || state.selected.size === 0 ? ' disabled' : '') + '>' + icon('stop', 12) +
      '<span id="rq-cancel-label">终止所选（' + state.selected.size + '）</span></button>' +
    '</div>';
}

function queueAreaHTML() {
  if (!state.clientId) {
    return '<div class="card">' + DF.empty({
      icon: 'play',
      html: '选择一个客户端节点和工作区，查看当前工作区的执行与排队运行。'
    }) + '</div>';
  }
  if (!state.workspacePath) {
    if (state.workspaces.status === 'loading') {
      return '<div class="card"><div class="loading">正在加载已登记工作区…</div></div>';
    }
    if (state.workspaces.status === 'error') {
      return '<div class="card">' + DF.empty({
        icon: '⚠️',
        html: '<div style="margin-bottom:6px">工作区加载失败</div><div class="sub">' + esc(state.workspaces.error) + '</div>',
        action: { id: 'rq-ws-retry', label: '重试', icon: 'refresh', primary: true }
      }) + '</div>';
    }
    if (!state.workspaces.items.length) {
      return '<div class="card">' + DF.empty({
        icon: 'folder',
        html: '该客户端节点暂无已登记工作区。可先在 <a class="rowlink" href="client-workspaces.html?clientId=' +
          encodeURIComponent(state.clientId) + '">工作区</a> 登记，或从目录浏览页进入当前目录的运行队列。'
      }) + '</div>';
    }
    return '<div class="card">' + DF.empty({
      icon: 'play',
      html: '请选择一个工作区，查看该工作区的执行与排队运行。'
    }) + '</div>';
  }
  const summary = queueSummaryHTML();
  if (state.queue.status === 'loading' || state.queue.status === 'idle') {
    return summary + '<div class="loading">正在加载运行队列…</div>';
  }
  if (state.queue.status === 'error') {
    return summary + '<div class="card">' + DF.empty({
      icon: '⚠️',
      html: '<div style="margin-bottom:6px">运行队列加载失败</div><div class="sub">' + esc(state.queue.error) + '</div>',
      action: { id: 'rq-queue-retry', label: '重试', icon: 'refresh', primary: true }
    }) + '</div>';
  }
  const items = state.queue.items || [];
  if (!items.length) {
    return summary + '<div class="card">' + DF.empty({
      icon: 'play',
      html: '当前工作区没有运行中或排队中的运行。',
      action: { id: 'rq-refresh-empty', label: '刷新', icon: 'refresh' }
    }) + '</div>';
  }
  return summary + queueToolbarHTML(items) + queueTableHTML(items);
}

function render() {
  if (!body) return;
  if (state.clientsStatus === 'loading') {
    body.innerHTML = '<div class="loading">正在加载客户端节点…</div>';
    return;
  }
  if (state.clientsStatus === 'error') {
    body.innerHTML = '<div class="card">' + DF.empty({
      icon: '⚠️',
      html: '<div style="margin-bottom:6px">客户端节点加载失败</div><div class="sub">' + esc(state.clientsError) + '</div>',
      action: { id: 'rq-retry-clients', label: '重试', icon: 'refresh', primary: true }
    }) + '</div>';
    const retry = document.getElementById('rq-retry-clients');
    if (retry) retry.onclick = loadClients;
    return;
  }
  if (!state.clients.length && !state.clientId) {
    body.innerHTML = '<div class="card">' + DF.empty({
      icon: 'server',
      html: '还没有绑定 client 的客户端节点，无法查看工作区运行队列。',
      action: { id: 'rq-go-clients', label: '前往客户端节点', primary: true }
    }) + '</div>';
    const go = document.getElementById('rq-go-clients');
    if (go) go.onclick = function () { location.href = 'harnesses.html'; };
    return;
  }
  body.innerHTML = contextHTML() + '<div id="rq-area">' + queueAreaHTML() + '</div>';
  bindContext();
  bindQueueArea();
}

function renderQueueArea() {
  const el = document.getElementById('rq-area');
  if (!el) { render(); return; }
  el.innerHTML = queueAreaHTML();
  bindQueueArea();
}

/* ---------------- 交互 ---------------- */

function bindContext() {
  const clientSel = document.getElementById('rq-client');
  if (clientSel) clientSel.onchange = function () { changeClient(clientSel.value); };
  const workspaceSel = document.getElementById('rq-workspace');
  if (workspaceSel) workspaceSel.onchange = function () { changeWorkspace(workspaceSel.value); };
  const refresh = document.getElementById('rq-refresh');
  if (refresh) refresh.onclick = refreshPage;
}

function updateSelectionUI() {
  const count = state.selected.size;
  const countEl = document.getElementById('rq-selected-count');
  if (countEl) {
    const total = (state.queue.items || []).length;
    countEl.textContent = '已选 ' + count + ' / 共 ' + total + ' 条';
  }
  const label = document.getElementById('rq-cancel-label');
  if (label) label.textContent = '终止所选（' + count + '）';
  const cancelBtn = document.getElementById('rq-cancel-selected');
  if (cancelBtn) cancelBtn.disabled = state.busy || count === 0;
  const checkAll = document.getElementById('rq-check-all');
  if (!checkAll) return;
  const boxes = Array.prototype.slice.call(document.querySelectorAll('.rq-row-check'));
  checkAll.disabled = state.busy || boxes.length === 0;
  checkAll.checked = boxes.length > 0 && boxes.every(function (cb) { return cb.checked; });
  checkAll.indeterminate = !checkAll.checked && boxes.some(function (cb) { return cb.checked; });
}

function bindQueueArea() {
  const retryClients = document.getElementById('rq-retry-clients');
  if (retryClients) retryClients.onclick = loadClients;
  const wsRetry = document.getElementById('rq-ws-retry');
  if (wsRetry) wsRetry.onclick = function () { if (state.clientId) loadWorkspaces(state.clientId); };
  const queueRetry = document.getElementById('rq-queue-retry');
  if (queueRetry) queueRetry.onclick = function () { loadQueue({ silent: false }); };
  const refreshEmpty = document.getElementById('rq-refresh-empty');
  if (refreshEmpty) refreshEmpty.onclick = refreshPage;

  const checkAll = document.getElementById('rq-check-all');
  if (checkAll) {
    checkAll.onchange = function () {
      state.selected.clear();
      document.querySelectorAll('.rq-row-check').forEach(function (cb) {
        cb.checked = checkAll.checked;
        if (checkAll.checked) state.selected.add(cb.dataset.check);
      });
      updateSelectionUI();
    };
  }
  document.querySelectorAll('.rq-row-check').forEach(function (cb) {
    cb.onchange = function () {
      if (cb.checked) state.selected.add(cb.dataset.check);
      else state.selected.delete(cb.dataset.check);
      updateSelectionUI();
    };
  });
  const cancelBtn = document.getElementById('rq-cancel-selected');
  if (cancelBtn) cancelBtn.onclick = function () { confirmCancel(Array.from(state.selected)); };
  document.querySelectorAll('[data-act="stop"]').forEach(function (btn) {
    btn.onclick = function () { confirmCancel([btn.dataset.id]); };
  });
  updateSelectionUI();
}

function confirmCancel(ids) {
  if (state.busy || !ids.length) return;
  const selected = (state.queue.items || []).filter(function (run) { return ids.indexOf(run.runId) >= 0; });
  if (!selected.length) return;
  const running = selected.filter(function (run) { return run.state === 'running'; }).length;
  let detail = selected.length === 1 ? '将终止这条运行' : '将终止所选 ' + selected.length + ' 条运行';
  if (running) {
    detail += selected.length === 1
      ? '（正在执行，将取消其当前节点任务）'
      : '，其中 ' + running + ' 条正在执行（将取消其当前节点任务）';
  }
  detail += '；<b>不会影响同工作区其他运行</b>。';
  DF.modal.confirm({
    title: selected.length > 1 ? '终止所选运行' : '终止运行',
    html: detail,
    danger: true,
    okText: selected.length > 1 ? '终止 ' + selected.length + ' 条' : '终止'
  }).then(function (ok) {
    if (ok) cancelRuns(selected.map(function (run) { return run.runId; }));
  });
}

async function cancelRuns(ids) {
  if (state.busy || !ids.length) return;
  state.busy = true;
  render();
  const failed = [];
  let okCount = 0;
  for (let i = 0; i < ids.length; i++) {
    try {
      await runs.cancel(ids[i]);
      okCount += 1;
    } catch (err) {
      failed.push({ id: ids[i], err: err });
    }
  }
  state.busy = false;
  state.selected = new Set(failed.map(function (item) { return item.id; }));
  if (!failed.length) {
    DF.toast('已终止 ' + okCount + ' 条运行', 'warn');
  } else if (okCount > 0) {
    DF.toast('已终止 ' + okCount + ' 条，' + failed.length + ' 条失败：' + errorText(failed[0].err), 'err');
  } else {
    DF.toast('终止失败：' + errorText(failed[0].err), 'err');
  }
  await loadQueue({ silent: false });
}

function stopPolling() {
  if (state.timer) { clearTimeout(state.timer); state.timer = null; }
}

function changeClient(clientId) {
  if (state.busy) return;
  stopPolling();
  state.clientId = clientId || null;
  state.client = findClient(state.clientId);
  state.workspacePath = null;
  state.selected.clear();
  state.queueSeq++;
  state.queue = { status: 'idle', items: [], error: null, total: 0 };
  state.workspaces = { status: 'idle', items: [], error: null };
  state.wsSeq++;
  replaceUrl();
  render();
  if (state.clientId) loadWorkspaces(state.clientId);
}

function changeWorkspace(path) {
  if (state.busy) return;
  stopPolling();
  state.workspacePath = path || null;
  state.selected.clear();
  state.queueSeq++;
  state.queue = { status: 'idle', items: [], error: null, total: 0 };
  replaceUrl();
  render();
  if (state.workspacePath) loadQueue({ silent: false });
}

function refreshPage() {
  if (state.busy) return;
  if (state.clientId) {
    loadWorkspaces(state.clientId);
  } else {
    render();
  }
}

/* ---------------- 加载 ---------------- */

async function loadClients() {
  state.clientsStatus = 'loading';
  state.clientsError = null;
  render();
  try {
    const page = await request({ method: 'GET', path: '/api/v1/harnesses?limit=200' });
    state.clients = (page && Array.isArray(page.items) ? page.items : []).filter(function (h) { return !!h.clientId; });
    state.clientsStatus = 'ready';
  } catch (err) {
    state.clientsStatus = 'error';
    state.clientsError = errorText(err);
    render();
    return;
  }
  state.client = findClient(state.clientId);
  if (!state.clientId) {
    const preferred = firstAvailableClientNode(state.clients);
    if (preferred) {
      state.clientId = preferred.clientId;
      state.client = preferred;
      replaceUrl();
    }
  }
  if (state.clientId) await loadWorkspaces(state.clientId);
  else render();
}

async function loadWorkspaces(clientId) {
  const seq = ++state.wsSeq;
  state.workspaces = { status: 'loading', items: [], error: null };
  render();
  try {
    const page = await listWorkspaces(clientId);
    if (seq !== state.wsSeq || state.clientId !== clientId) return;
    state.workspaces = {
      status: 'ready',
      items: page && Array.isArray(page.items) ? page.items : [],
      error: null
    };
  } catch (err) {
    if (seq !== state.wsSeq || state.clientId !== clientId) return;
    state.workspaces = { status: 'error', items: [], error: workspaceErrorText(err, 'list') };
  }
  render();
  if (state.workspaces.status !== 'ready' || state.clientId !== clientId) return;
  if (!state.workspacePath && state.workspaces.items.length) {
    changeWorkspace(state.workspaces.items[0].path);
  } else if (state.workspacePath) {
    loadQueue({ silent: false });
  }
}

function schedule() {
  if (state.timer) { clearTimeout(state.timer); state.timer = null; }
  if (!state.clientId || !state.workspacePath) return;
  state.timer = setTimeout(function () {
    if (document.hidden || state.busy) { schedule(); return; }
    loadQueue({ silent: true });
  }, POLL_MS);
}

async function loadQueue(opts) {
  opts = opts || {};
  if (state.timer) { clearTimeout(state.timer); state.timer = null; }
  if (!state.clientId || !state.workspacePath) {
    state.queue = { status: 'idle', items: [], error: null, total: 0 };
    render();
    return;
  }
  const clientId = state.clientId;
  const workspacePath = state.workspacePath;
  const seq = ++state.queueSeq;
  if (!opts.silent) {
    state.queue = { status: 'loading', items: [], error: null, total: 0 };
    render();
  }
  try {
    const page = await runs.list({
      state: ['running', 'queued'],
      clientId: clientId,
      workspacePath: workspacePath,
      sort: 'queue',
      limit: 200
    });
    if (seq !== state.queueSeq || state.clientId !== clientId || state.workspacePath !== workspacePath) return;
    const items = page && Array.isArray(page.items) ? page.items : [];
    state.queue = {
      status: 'ready',
      items: items,
      error: null,
      total: page && page.total != null ? Number(page.total) : items.length
    };
    const present = new Set(items.map(function (run) { return run.runId; }));
    state.selected = new Set(Array.from(state.selected).filter(function (id) { return present.has(id); }));
  } catch (err) {
    if (seq !== state.queueSeq || state.clientId !== clientId || state.workspacePath !== workspacePath) return;
    state.queue = { status: 'error', items: [], error: errorText(err), total: 0 };
    state.selected.clear();
  }
  if (opts.silent) renderQueueArea();
  else render();
  schedule();
}

/* ---------------- 初始化 ---------------- */

function init() {
  const params = new URLSearchParams(location.search);
  state.clientId = params.get('clientId') || null;
  state.workspacePath = params.get('workspacePath') || null;
  state.client = null;
  body = DF.renderShell({
    pendingCount: 0,
    active: 'run-queue',
    breadcrumb: [{ label: '运行与运营' }, { label: '运行队列' }],
    title: '运行队列',
    subtitle: '当前工作区的执行与排队运行；顺序由后端调度返回',
    actions: '<a class="btn" href="instances.html">' + icon('play', 14) + '运行实例</a>'
  });
  loadClients();
}

init();
