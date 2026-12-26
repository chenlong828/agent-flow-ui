/**
 * 客户端工作区注册页（CMP-client-workspaces）
 *
 * 按选中客户端节点查看已登记工作区；不加载其他 client，不提供「全部客户端」。
 * 登记/解除登记只改工作区元数据，不删除 client 目录。
 */

import { DF } from '../ui.js';
import { API } from '../api.js';
import {
  listWorkspaces, registerWorkspace, unregisterWorkspace,
  errorText as workspaceErrorText, workspaceConflictField
} from '../client-workspaces/data.js';
import { isValidAbsolutePosixPath } from '../client-workspaces/paths.js';
import { firstAvailableClientNode } from '../shared/client-nodes.js';

const { esc, icon } = DF;
const HEALTH_TXT = { online: '在线', offline: '离线', overloaded: '高负载', unknown: '未知' };

const state = {
  clients: [],
  clientsError: null,
  clientId: null,
  client: null,
  invalidWanted: false,
  ws: { status: 'idle', items: [], error: null },
  wsSeq: 0,
  query: ''
};
let body = null;

function healthColor(h) {
  if (h.health === 'online') return 'green';
  if (h.health === 'overloaded') return 'orange';
  return 'gray';
}
function healthText(h) {
  if (!h.enabled) return '已停用';
  return HEALTH_TXT[h.health] || '未知';
}
function findClient(id) {
  return state.clients.find(function (c) { return c.clientId === id; }) || null;
}
function hasControl(value) {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) return true;
  }
  return false;
}
function fmtDateTime(value) {
  const ms = value ? Date.parse(value) : NaN;
  if (Number.isNaN(ms)) return '—';
  const d = new Date(ms);
  const p = function (n) { return n < 10 ? '0' + n : String(n); };
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) +
    ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
}
function explorerHref(clientId, path) {
  let href = 'client-workspace-explorer.html?clientId=' + encodeURIComponent(clientId);
  if (path) href += '&path=' + encodeURIComponent(path);
  return href;
}
function queueHref(clientId, path) {
  return 'run-queue.html?clientId=' + encodeURIComponent(clientId) +
    '&workspacePath=' + encodeURIComponent(path);
}
function replaceUrl() {
  const params = new URLSearchParams();
  if (state.clientId) params.set('clientId', state.clientId);
  const qs = params.toString();
  history.replaceState(null, '', location.pathname + (qs ? '?' + qs : ''));
}
function setFieldError(root, field, text) {
  const box = root.querySelector('[data-err="' + field + '"]');
  if (box) box.textContent = text || '';
}
function emptyCard(html) {
  return '<div class="card"><div class="empty cws-empty">' + html + '</div></div>';
}

/* ---------------- 页面结构 ---------------- */
function clientOptions() {
  return '<option value="">请选择客户端节点</option>' + state.clients.map(function (c) {
    return '<option value="' + esc(c.clientId) + '">' + esc(c.name) + ' · ' + esc(c.clientId) +
      (c.enabled ? '' : '（已停用）') + '</option>';
  }).join('');
}
function clientHeadHtml() {
  const c = state.client;
  const ws = state.ws;
  const count = ws.status === 'ready'
    ? '已登记 ' + ws.items.length + ' 个工作区'
    : (ws.status === 'error' ? '工作区加载失败' : '正在加载工作区…');
  return '<div class="cws-client-head">' +
    '<span class="cws-client-name">' + esc(c.name) + '</span>' +
    DF.tag(healthText(c), healthColor(c)) +
    '<span class="mono" style="font-size:12px">clientId ' + esc(c.clientId) + '</span>' +
    '<span class="cws-count">' + esc(count) + '</span>' +
    '<span class="sp"></span>' +
    '<a class="btn sm" href="' + esc(explorerHref(c.clientId, '')) + '">浏览该节点目录</a>' +
    '</div>';
}
function basePromptHtml() {
  return emptyCard('<div class="e-ic">' + icon('folder', 36) + '</div>' +
    '<div>选择一个客户端节点，查看它已登记的工作区。</div>');
}
function invalidPromptHtml() {
  return '<div class="warn-box" style="margin-bottom:12px">客户端节点不存在或未绑定 Harness，请选择其他客户端节点。</div>' + basePromptHtml();
}
function filteredItems() {
  const q = state.query.trim().toLowerCase();
  if (!q) return state.ws.items;
  return state.ws.items.filter(function (ws) {
    return ws.name.toLowerCase().indexOf(q) >= 0 || ws.path.toLowerCase().indexOf(q) >= 0;
  });
}
function emptyWorkspacesHtml() {
  return '<div class="card"><div class="empty cws-empty">' +
    '<div class="e-ic">' + icon('folder', 36) + '</div>' +
    '<div>该节点暂无已登记工作区。</div>' +
    '<div style="margin-top:12px">' +
      '<a class="btn sm" href="' + esc(explorerHref(state.clientId, '')) + '">浏览目录</a> ' +
      '<button class="btn sm" data-act="manual">手动登记</button>' +
    '</div></div></div>';
}
function noMatchHtml() {
  return '<div class="card"><div class="empty cws-empty">' +
    '<div>没有匹配「' + esc(state.query.trim()) + '」的工作区。</div>' +
    '<div style="margin-top:12px"><button class="btn sm" data-act="clear-search">清除搜索</button></div>' +
    '</div></div>';
}
function workspaceTableHtml(items) {
  const rows = items.map(function (ws) {
    return '<tr>' +
      '<td><a class="rowlink" href="' + esc(explorerHref(state.clientId, ws.path)) + '">' + esc(ws.name) + '</a></td>' +
      '<td class="mono"><span class="cws-path" title="' + esc(ws.path) + '">' + esc(ws.path) + '</span></td>' +
      '<td>' + esc(fmtDateTime(ws.createdAt)) + '</td>' +
      '<td><div class="cws-actions">' +
        '<a class="btn sm" href="' + esc(explorerHref(state.clientId, ws.path)) + '">浏览</a>' +
        '<a class="btn sm" href="' + esc(queueHref(state.clientId, ws.path)) + '">运行队列</a>' +
        '<button class="btn sm" data-act="unregister" data-id="' + esc(ws.id) + '">解除登记</button>' +
      '</div></td>' +
      '</tr>';
  });
  return DF.table(['名称', '绝对路径', '登记时间', { t: '操作', s: 'style="width:230px"' }], rows);
}
function listAreaHtml() {
  const ws = state.ws;
  if (ws.status === 'loading') {
    return '<div class="card">' + DF.empty({ icon: '⏳', html: '正在加载工作区…' }) + '</div>';
  }
  if (ws.status === 'error') {
    return '<div class="card">' + DF.empty({
      icon: '⚠️',
      html: '<div style="margin-bottom:6px">工作区加载失败</div><div class="sub">' + esc(ws.error) + '</div>',
      action: { act: 'retry', label: '重试', icon: 'refresh', primary: true }
    }) + '</div>';
  }
  if (!ws.items.length) return emptyWorkspacesHtml();
  const matched = filteredItems();
  if (!matched.length) return noMatchHtml();
  return workspaceTableHtml(matched);
}
function searchCountText() {
  const total = state.ws.items.length;
  return state.query.trim() ? '匹配 ' + filteredItems().length + ' / ' + total : '共 ' + total;
}
function searchHtml() {
  return '<div class="toolbar">' + DF.searchBox('cws-q', '搜索名称或绝对路径', state.query) +
    '<span class="sp"></span><span class="cws-count" id="cws-match-count">' + searchCountText() + '</span></div>';
}
function bindSearch() {
  const q = document.getElementById('cws-q');
  if (!q) return;
  q.oninput = function () {
    state.query = q.value;
    const list = document.getElementById('cws-list-box');
    if (list) list.innerHTML = listAreaHtml();
    const count = document.getElementById('cws-match-count');
    if (count) count.textContent = searchCountText();
  };
}
function renderContent() {
  const el = document.getElementById('cws-content');
  if (!el) return;
  if (!state.clientId) {
    el.innerHTML = state.invalidWanted ? invalidPromptHtml() : basePromptHtml();
    return;
  }
  let inner = clientHeadHtml();
  if (state.ws.status === 'ready') inner += searchHtml();
  inner += '<div id="cws-list-box">' + listAreaHtml() + '</div>';
  el.innerHTML = inner;
  if (state.ws.status === 'ready') bindSearch();
}

/* ---------------- 加载 ---------------- */
async function loadClients() {
  body.innerHTML = '<div class="card">' + DF.empty({ icon: '⏳', html: '正在加载客户端节点…' }) + '</div>';
  state.clientsError = null;
  try {
    const page = await API.list('harness', { limit: 200 });
    state.clients = (page && page.items ? page.items : []).filter(function (h) { return !!h.clientId; });
  } catch (err) {
    state.clientsError = API.errorText(err);
    body.innerHTML = '<div class="card">' + DF.empty({
      icon: '⚠️',
      html: '<div style="margin-bottom:6px">客户端节点加载失败</div><div class="sub">' + esc(state.clientsError) + '</div>',
      action: { id: 'cws-retry-clients', label: '重试', icon: 'refresh', primary: true }
    }) + '</div>';
    const retry = document.getElementById('cws-retry-clients');
    if (retry) retry.onclick = loadClients;
    updateAddButton();
    return;
  }
  if (!state.clients.length) {
    body.innerHTML = '<div class="card">' + DF.empty({
      icon: 'server',
      html: '<div>还没有绑定 client 的客户端节点，无法登记工作区。</div>',
      action: { id: 'cws-go-nodes', label: '前往客户端节点', primary: true }
    }) + '</div>';
    const go = document.getElementById('cws-go-nodes');
    if (go) go.onclick = function () { location.href = 'harnesses.html'; };
    updateAddButton();
    return;
  }
  body.innerHTML =
    '<div class="cws-toolbar">' +
      '<span class="cws-label">客户端节点</span>' +
      '<select class="inp" id="cws-client">' + clientOptions() + '</select>' +
      '<span class="cws-count">登记只保存名称和绝对路径，不检查目录是否存在，也不修改目录内容。</span>' +
    '</div>' +
    '<div id="cws-content"></div>';
  const selector = document.getElementById('cws-client');
  selector.onchange = function () {
    const id = selector.value;
    if (!id) deactivateClient(); else activateClient(id);
  };
  updateAddButton();
  const wanted = (new URLSearchParams(location.search)).get('clientId');
  if (wanted) {
    if (findClient(wanted)) activateClient(wanted);
    else {
      state.invalidWanted = true;
      renderContent();
    }
  } else {
    const preferred = firstAvailableClientNode(state.clients);
    if (preferred) activateClient(preferred.clientId);
    else renderContent();
  }
}

async function loadWorkspaces() {
  if (!state.clientId) { renderContent(); return; }
  const seq = ++state.wsSeq;
  state.ws = { status: 'loading', items: [], error: null };
  updateAddButton();
  renderContent();
  try {
    const page = await listWorkspaces(state.clientId);
    if (seq !== state.wsSeq) return;
    state.ws = { status: 'ready', items: page && Array.isArray(page.items) ? page.items : [], error: null };
  } catch (err) {
    if (seq !== state.wsSeq) return;
    state.ws = { status: 'error', items: [], error: workspaceErrorText(err, 'list') };
  }
  renderContent();
}

function activateClient(clientId) {
  const c = findClient(clientId);
  if (!c) return;
  state.clientId = clientId;
  state.client = c;
  state.invalidWanted = false;
  state.query = '';
  state.ws = { status: 'loading', items: [], error: null };
  state.wsSeq++;
  const selector = document.getElementById('cws-client');
  if (selector) selector.value = clientId;
  replaceUrl();
  updateAddButton();
  renderContent();
  loadWorkspaces();
}
function deactivateClient() {
  state.clientId = null;
  state.client = null;
  state.invalidWanted = false;
  state.query = '';
  state.ws = { status: 'idle', items: [], error: null };
  state.wsSeq++;
  const selector = document.getElementById('cws-client');
  if (selector) selector.value = '';
  replaceUrl();
  updateAddButton();
  renderContent();
}

/* ---------------- 登记 / 解除登记 ---------------- */
function openRegisterModal() {
  if (!state.clientId) return;
  DF.modal.open({
    title: '手动登记工作区',
    width: 560,
    body: '<div class="field"><label>所属客户端</label><div class="mono" style="font-size:12px;color:var(--t-2)">' +
        esc(state.client.name) + ' · client ' + esc(state.clientId) + '</div></div>' +
      '<div class="field"><label>名称<span class="req">*</span></label>' +
        '<input class="inp" id="cws-reg-name" autocomplete="off" placeholder="工作区名称">' +
        '<div class="cws-form-err" data-err="name"></div></div>' +
      '<div class="field"><label>绝对路径<span class="req">*</span></label>' +
        '<input class="inp mono" id="cws-reg-path" autocomplete="off" placeholder="/absolute/path">' +
        '<div class="cws-form-err" data-err="path"></div></div>' +
      '<div class="hint">登记不会检查目录是否存在或当前可访问；可在目录浏览中确认。新建目录需在目录浏览中完成。</div>' +
      '<div class="cws-form-err" data-err="form"></div>',
    footer: '<button class="btn" id="cws-reg-cancel">取消</button>' +
      '<button class="btn primary" id="cws-reg-save">' + icon('check', 14) + '登记</button>',
    onMount: function (b, close) {
      const root = b.closest('.modal');
      root.querySelector('#cws-reg-cancel').onclick = close;
      root.querySelector('#cws-reg-save').onclick = function () { submitRegister(b, close, this); };
    }
  });
}
function submitRegister(b, close, btn) {
  const name = b.querySelector('#cws-reg-name').value.trim();
  const path = b.querySelector('#cws-reg-path').value.trim();
  setFieldError(b, 'form', '');
  setFieldError(b, 'name', '');
  setFieldError(b, 'path', '');
  if (!name) { setFieldError(b, 'name', '请填写名称'); return; }
  if (name.length > 80) { setFieldError(b, 'name', '名称不能超过 80 个字符'); return; }
  if (hasControl(name)) { setFieldError(b, 'name', '名称不能包含控制字符'); return; }
  if (!isValidAbsolutePosixPath(path)) { setFieldError(b, 'path', '请输入绝对、规范的 POSIX 路径'); return; }
  btn.disabled = true;
  btn.textContent = '登记中…';
  registerWorkspace(state.clientId, { name: name, path: path }).then(function () {
    close();
    DF.toast('已登记工作区「' + name + '」', 'ok');
    loadWorkspaces();
  }).catch(function (err) {
    btn.disabled = false;
    btn.innerHTML = icon('check', 14) + '登记';
    const field = workspaceConflictField(err);
    if (field === 'name') setFieldError(b, 'name', '该节点下已有同名工作区');
    else if (field === 'path') setFieldError(b, 'path', '该路径已登记为工作区');
    else setFieldError(b, 'form', workspaceErrorText(err, 'register'));
  });
}
function openUnregisterModal(id) {
  const ws = state.ws.items.find(function (item) { return item.id === id; });
  if (!ws) return;
  const c = state.client;
  DF.modal.confirm({
    title: '解除工作区登记',
    danger: true,
    okText: '确认解除',
    html: '确定解除 <b>' + esc(ws.name) + '</b>（<span class="mono">' + esc(ws.path) + '</span>）的登记？' +
      '<div class="sub" style="margin-top:6px">所属客户端：' + esc(c ? c.name : state.clientId) +
      ' · client ' + esc(state.clientId) + '</div>' +
      '<div class="sub" style="margin-top:6px">只解除登记，不删除 client 上的目录；运行实例和运行记录仍保留原来的路径。</div>'
  }).then(function (ok) {
    if (!ok) return;
    unregisterWorkspace(state.clientId, id).then(function () {
      state.ws.items = state.ws.items.filter(function (item) { return item.id !== id; });
      renderContent();
      DF.toast('已解除工作区「' + ws.name + '」的登记', 'ok');
    }).catch(function (err) {
      DF.toast(workspaceErrorText(err, 'unregister'), 'err');
      if (err.status === 404) loadWorkspaces();
    });
  });
}

function updateAddButton() {
  const btn = document.getElementById('cws-add');
  if (!btn) return;
  btn.disabled = !state.clientId;
  btn.title = state.clientId ? '' : '请先选择客户端节点';
}

function onBodyClick(e) {
  const el = e.target.closest('[data-act]');
  if (!el) return;
  const act = el.getAttribute('data-act');
  if (act === 'retry') { loadWorkspaces(); return; }
  if (act === 'manual') { openRegisterModal(); return; }
  if (act === 'unregister') { openUnregisterModal(el.getAttribute('data-id')); return; }
  if (act === 'clear-search') {
    state.query = '';
    const q = document.getElementById('cws-q');
    if (q) q.value = '';
    const list = document.getElementById('cws-list-box');
    if (list) list.innerHTML = listAreaHtml();
    const count = document.getElementById('cws-match-count');
    if (count) count.textContent = searchCountText();
  }
}

function init() {
  body = DF.renderShell({
    active: 'client-workspaces',
    breadcrumb: [{ label: '运行与运营' }, { label: '工作区' }],
    title: '工作区',
    subtitle: '按客户端节点查看已登记的目录；登记只保存名称与绝对路径',
    actions: '<button class="btn primary" id="cws-add">' + icon('plus', 14) + '手动登记</button>'
  });
  body.addEventListener('click', onBodyClick);
  const add = document.getElementById('cws-add');
  add.onclick = openRegisterModal;
  updateAddButton();
  loadClients();
}

init();
