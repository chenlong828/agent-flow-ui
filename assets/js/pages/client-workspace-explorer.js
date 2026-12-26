/**
 * 客户端目录浏览页（CMP-client-workspaces）
 *
 * 按 client 查看目录、只读文件，新建一级目录、登记当前目录。
 * 页面不提供「全部客户端」；切换 client 会回到该 client 的 home。
 */

import { DF } from '../ui.js';
import { API } from '../api.js';
import { mountClientFileBrowser } from '../client-workspaces/file-view.js';
import {
  listWorkspaces, registerWorkspace, createDirectory,
  errorText as workspaceErrorText, workspaceConflictField
} from '../client-workspaces/data.js';
import {
  isValidAbsolutePosixPath, isValidDirectoryName, joinPath, basename
} from '../client-workspaces/paths.js';

const { esc, icon } = DF;
const HEALTH_TXT = { online: '在线', offline: '离线', overloaded: '高负载', unknown: '未知' };

const state = {
  clients: [],
  clientsError: null,
  clientId: null,
  client: null,
  browser: null,
  currentPath: null,
  listing: true,
  listError: null,
  workspaces: { status: 'idle', items: [], error: null },
  wsSeq: 0,
  requestedPath: null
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
function replaceUrl(path) {
  const params = new URLSearchParams();
  if (state.clientId) params.set('clientId', state.clientId);
  if (path) params.set('path', path);
  const qs = params.toString();
  history.replaceState(null, '', location.pathname + (qs ? '?' + qs : ''));
}
function setLocationError(text) {
  const el = document.getElementById('cw-loc-err');
  if (el) el.textContent = text || '';
}
function setFieldError(root, field, text) {
  const box = root.querySelector('[data-err="' + field + '"]');
  if (box) box.textContent = text || '';
}

/* ---------------- 页面骨架 ---------------- */
function clientOptions() {
  return '<option value="">请选择客户端节点</option>' + state.clients.map(function (c) {
    return '<option value="' + esc(c.clientId) + '">' + esc(c.name) + ' · ' + esc(c.clientId) +
      (c.enabled ? '' : '（已停用）') + '</option>';
  }).join('');
}
function pageHtml() {
  return '<div class="cw-back-row">' +
    '<a class="btn sm" id="cw-back" href="' + (state.clientId
      ? 'client-workspaces.html?clientId=' + encodeURIComponent(state.clientId)
      : 'client-workspaces.html') + '">← 工作区</a>' +
    '<span class="sp"></span><span class="cw-client-meta" id="cw-client-meta"></span></div>' +
    '<div class="card" style="padding:12px 14px;margin-bottom:8px">' +
      '<div class="cw-toolbar">' +
        '<span class="cw-lbl">客户端节点</span>' +
        '<select class="inp" id="cw-client" aria-label="客户端节点">' + clientOptions() + '</select>' +
        '<span class="cw-client-meta">目录与文件只读；登记只保存名称与绝对路径。</span>' +
      '</div>' +
      '<div class="cw-toolbar">' +
        '<span class="cw-lbl">位置</span>' +
        '<input class="inp mono cw-loc" id="cw-location" autocomplete="off" placeholder="/absolute/path" aria-label="绝对路径">' +
        '<button class="btn" id="cw-go">前往</button>' +
        '<button class="btn" id="cw-home">主目录</button>' +
        '<span class="sp"></span>' +
        '<button class="btn" id="cw-mkdir">' + icon('plus', 14) + '新建目录</button>' +
        '<button class="btn primary" id="cw-register">登记当前目录</button>' +
        '<button class="btn" id="cw-queue" disabled>运行队列</button>' +
        '<span class="cw-client-meta" id="cw-ws-state"></span>' +
      '</div>' +
      '<div class="cw-loc-err" id="cw-loc-err"></div>' +
    '</div>' +
    '<div class="cw-browser" id="cw-browser"></div>';
}
function renderClientsLoading() {
  body.innerHTML = '<div class="card">' + DF.empty({ icon: '⏳', html: '正在加载客户端节点…' }) + '</div>';
}
function renderClientsError() {
  body.innerHTML = '<div class="card">' + DF.empty({
    icon: '⚠️',
    html: '<div style="margin-bottom:6px">客户端节点加载失败</div><div class="sub">' + esc(state.clientsError) + '</div>',
    action: { id: 'cw-retry-clients', label: '重试', icon: 'refresh', primary: true }
  }) + '</div>';
  const retry = document.getElementById('cw-retry-clients');
  if (retry) retry.onclick = loadClients;
}
function renderNoClients() {
  body.innerHTML = '<div class="card"><div class="empty cw-client-empty"><div class="e-ic">' + icon('server', 36) + '</div>' +
    '<div>还没有绑定 client 的客户端节点，无法浏览目录。</div>' +
    '<div style="margin-top:12px"><a class="btn primary" href="harnesses.html">前往客户端节点</a></div></div></div>';
}
function renderNoClientSelected() {
  const browser = document.getElementById('cw-browser');
  if (!browser) return;
  browser.innerHTML = '<div class="card"><div class="empty cw-client-empty"><div class="e-ic">' + icon('folder', 36) + '</div>' +
    '<div>选择一个客户端节点，查看它在执行节点上的目录。</div></div></div>';
}

/* ---------------- 加载与激活 ---------------- */
async function loadClients() {
  renderClientsLoading();
  state.clientsError = null;
  try {
    const page = await API.list('harness', { limit: 200 });
    state.clients = (page && page.items ? page.items : []).filter(function (h) { return !!h.clientId; });
  } catch (err) {
    state.clientsError = API.errorText(err);
    renderClientsError();
    return;
  }
  if (!state.clients.length) {
    renderNoClients();
    return;
  }
  body.innerHTML = pageHtml();
  bindPage();
  updateButtons();
  const wanted = (new URLSearchParams(location.search)).get('clientId');
  if (wanted) {
    const node = findClient(wanted);
    if (!node) {
      const meta = document.getElementById('cw-client-meta');
      if (meta) meta.innerHTML = '<span style="color:var(--c-fail)">客户端节点不存在或未绑定 Harness</span>';
      renderNoClientSelected();
      return;
    }
    activateClient(wanted, { initialPath: state.requestedPath });
  } else {
    renderNoClientSelected();
  }
}

function bindPage() {
  document.getElementById('cw-client').onchange = function (e) {
    const id = e.target.value;
    if (!id) { deactivateClient(); return; }
    activateClient(id, { initialPath: null, announce: true });
  };
  document.getElementById('cw-location').addEventListener('keydown', function (e) {
    if (e.key === 'Enter') { e.preventDefault(); goToLocation(); }
  });
  document.getElementById('cw-go').onclick = goToLocation;
  document.getElementById('cw-home').onclick = goHome;
  document.getElementById('cw-mkdir').onclick = openMkdirModal;
  document.getElementById('cw-register').onclick = openRegisterModal;
  document.getElementById('cw-queue').onclick = openRunQueue;
  const loc = document.getElementById('cw-location');
  loc.oninput = function () { setLocationError(''); };
}

function activateClient(clientId, opts) {
  opts = opts || {};
  const node = findClient(clientId);
  if (!node) return;
  if (state.browser) state.browser.unmount();
  state.clientId = clientId;
  state.client = node;
  state.currentPath = opts.initialPath || null;
  state.listing = true;
  state.listError = null;
  state.workspaces = { status: 'loading', items: [], error: null };
  state.wsSeq++;
  const selector = document.getElementById('cw-client');
  if (selector) selector.value = clientId;
  const locationInput = document.getElementById('cw-location');
  if (locationInput) locationInput.value = opts.initialPath || '';
  setLocationError('');
  updateClientMeta();
  updateButtons();
  const back = document.getElementById('cw-back');
  if (back) back.href = 'client-workspaces.html?clientId=' + encodeURIComponent(clientId);
  const browser = document.getElementById('cw-browser');
  if (browser) {
    browser.innerHTML = '';
    state.browser = mountClientFileBrowser(browser, {
      clientId: clientId,
      initialPath: opts.initialPath || undefined,
      onStateChange: onBrowserState,
      onFullModeChange: onFullModeChange
    });
  }
  loadWorkspaces(clientId);
  replaceUrl(state.currentPath);
  if (opts.announce) DF.toast('已切换到「' + node.name + '」，已回到主目录', 'ok');
}

function deactivateClient() {
  if (state.browser) { state.browser.unmount(); state.browser = null; }
  state.clientId = null;
  state.client = null;
  state.currentPath = null;
  state.listing = true;
  state.listError = null;
  state.workspaces = { status: 'idle', items: [], error: null };
  state.wsSeq++;
  const selector = document.getElementById('cw-client');
  if (selector) selector.value = '';
  const loc = document.getElementById('cw-location');
  if (loc) loc.value = '';
  const meta = document.getElementById('cw-client-meta');
  if (meta) meta.innerHTML = '';
  const wsState = document.getElementById('cw-ws-state');
  if (wsState) wsState.textContent = '';
  const back = document.getElementById('cw-back');
  if (back) back.href = 'client-workspaces.html';
  replaceUrl(null);
  renderNoClientSelected();
  updateButtons();
}

function onBrowserState(info) {
  if (!state.clientId) return;
  state.currentPath = info.path || null;
  state.listing = info.listing;
  state.listError = info.listError || null;
  if (info.path) {
    const input = document.getElementById('cw-location');
    if (input) input.value = info.path;
  }
  replaceUrl(state.currentPath);
  updateButtons();
}

function onFullModeChange(on) {
  document.body.classList.toggle('cw-reading', !!on);
}

/* ---------------- 工作区状态 ---------------- */
async function loadWorkspaces(clientId) {
  const seq = ++state.wsSeq;
  state.workspaces = { status: 'loading', items: [], error: null };
  updateButtons();
  try {
    const page = await listWorkspaces(clientId);
    if (seq !== state.wsSeq) return;
    state.workspaces = { status: 'ready', items: page && Array.isArray(page.items) ? page.items : [], error: null };
  } catch (err) {
    if (seq !== state.wsSeq) return;
    state.workspaces = { status: 'error', items: [], error: workspaceErrorText(err, 'list') };
  }
  updateButtons();
}
function registeredWorkspace() {
  if (state.workspaces.status !== 'ready' || !state.currentPath) return null;
  return state.workspaces.items.find(function (ws) { return ws.path === state.currentPath; }) || null;
}
function updateClientMeta() {
  const meta = document.getElementById('cw-client-meta');
  if (!meta) return;
  const c = state.client;
  if (!c) { meta.innerHTML = ''; return; }
  meta.innerHTML = DF.tag(healthText(c), healthColor(c)) + ' <span class="mono">clientId ' + esc(c.clientId) + '</span>';
}
function openRunQueue() {
  if (!state.clientId || !state.currentPath) return;
  location.href = 'run-queue.html?clientId=' + encodeURIComponent(state.clientId) +
    '&workspacePath=' + encodeURIComponent(state.currentPath);
}
function updateButtons() {
  const active = !!state.clientId;
  const hasPath = !!state.currentPath;
  const loc = document.getElementById('cw-location');
  const home = document.getElementById('cw-home');
  const go = document.getElementById('cw-go');
  const mkdir = document.getElementById('cw-mkdir');
  const register = document.getElementById('cw-register');
  const queue = document.getElementById('cw-queue');
  const wsState = document.getElementById('cw-ws-state');
  if (!loc || !home || !go || !mkdir || !register) return;
  loc.disabled = !active;
  home.disabled = !active;
  go.disabled = !active;
  if (queue) queue.disabled = !(active && hasPath);
  const dirReady = active && hasPath && !state.listing && !state.listError;
  mkdir.disabled = !dirReady;
  const reg = dirReady ? registeredWorkspace() : null;
  if (!dirReady) {
    register.disabled = true;
    register.textContent = '登记当前目录';
    register.title = '';
  } else if (state.workspaces.status === 'loading') {
    register.disabled = true;
    register.textContent = '登记当前目录';
    register.title = '正在加载工作区信息…';
  } else if (reg) {
    register.disabled = true;
    register.textContent = '已登记';
    register.title = '已登记为工作区「' + reg.name + '」';
  } else {
    register.disabled = false;
    register.textContent = '登记当前目录';
    register.title = state.workspaces.status === 'error'
      ? '工作区列表暂不可用，提交时由服务端校验重复'
      : '把当前目录登记为工作区';
  }
  if (wsState) {
    if (!active || !hasPath) wsState.textContent = '';
    else if (state.workspaces.status === 'loading') wsState.textContent = '正在加载工作区…';
    else if (reg) wsState.textContent = '已登记为「' + reg.name + '」';
    else if (state.workspaces.status === 'error') wsState.textContent = '无法读取工作区列表，提交时由服务端校验';
    else wsState.textContent = '未登记';
  }
}

/* ---------------- 位置、主目录、新建、登记 ---------------- */
function goToLocation() {
  if (!state.browser) return;
  const input = document.getElementById('cw-location');
  const value = input ? input.value.trim() : '';
  if (!isValidAbsolutePosixPath(value)) {
    setLocationError('请输入绝对、规范的 POSIX 路径（以 / 开头，不含 . / .. 或尾斜杠）。');
    return;
  }
  setLocationError('');
  state.browser.navigate(value);
}
function goHome() {
  if (!state.browser) return;
  setLocationError('');
  state.browser.navigate(null);
}
function openMkdirModal() {
  if (!state.clientId || !state.currentPath || state.listing || state.listError) return;
  const parent = state.currentPath;
  DF.modal.open({
    title: '新建目录',
    width: 560,
    body: '<div class="field"><label>父目录</label><div class="cw-readonly-path">' + esc(parent) + '</div></div>' +
      '<div class="field"><label>目录名<span class="req">*</span></label>' +
      '<input class="inp" id="cw-mkdir-name" autocomplete="off" placeholder="new-dir">' +
      '<div class="hint">只创建当前目录下的一级空目录；不递归、不覆盖。创建后会进入新目录。</div>' +
      '<div class="cw-form-err" data-err="name"></div></div>' +
      '<div class="cw-form-err" data-err="form"></div>',
    footer: '<button class="btn" id="cw-mkdir-cancel">取消</button>' +
      '<button class="btn primary" id="cw-mkdir-save">' + icon('plus', 14) + '创建并进入</button>',
    onMount: function (b, close) {
      const root = b.closest('.modal');
      root.querySelector('#cw-mkdir-cancel').onclick = close;
      root.querySelector('#cw-mkdir-save').onclick = function () { submitMkdir(b, close, this); };
    }
  });
}
function submitMkdir(b, close, btn) {
  const name = b.querySelector('#cw-mkdir-name').value.trim();
  setFieldError(b, 'form', '');
  setFieldError(b, 'name', '');
  if (!isValidDirectoryName(name)) { setFieldError(b, 'name', '请输入一个不含 / 的目录名'); return; }
  const target = joinPath(state.currentPath, name);
  if (!target) { setFieldError(b, 'name', '目录名或路径不合法'); return; }
  btn.disabled = true;
  btn.textContent = '正在创建…';
  createDirectory(state.clientId, target).then(function () {
    close();
    DF.toast('已创建目录「' + name + '」', 'ok');
    state.browser.navigate(target);
  }).catch(function (err) {
    btn.disabled = false;
    btn.innerHTML = icon('plus', 14) + '创建并进入';
    if (err.code === 'path_exists') setFieldError(b, 'name', '同名目录已存在');
    else if (err.code === 'parent_not_found') setFieldError(b, 'form', '父目录不存在');
    else if (err.code === 'file_permission_denied') setFieldError(b, 'form', '没有权限在该目录下新建目录');
    else setFieldError(b, 'form', workspaceErrorText(err, 'mkdir'));
  });
}
function openRegisterModal() {
  if (!state.clientId || !state.currentPath) return;
  const path = state.currentPath;
  const defaultName = basename(path);
  DF.modal.open({
    title: '登记当前目录',
    width: 560,
    body: '<div class="field"><label>所属客户端</label><div class="cw-readonly-path">' +
        esc(state.client ? state.client.name : '') + ' · client ' + esc(state.clientId) + '</div></div>' +
      '<div class="field"><label>绝对路径</label><div class="cw-readonly-path">' + esc(path) + '</div></div>' +
      '<div class="field"><label>名称<span class="req">*</span></label>' +
        '<input class="inp" id="cw-reg-name" autocomplete="off" value="' + esc(defaultName) + '" placeholder="工作区名称">' +
        '<div class="hint">1–80 个字符；同一 client 下名称与路径各唯一。</div>' +
        '<div class="cw-form-err" data-err="name"></div></div>' +
      '<div class="cw-form-err" data-err="form"></div>',
    footer: '<button class="btn" id="cw-reg-cancel">取消</button>' +
      '<button class="btn primary" id="cw-reg-save">' + icon('check', 14) + '登记</button>',
    onMount: function (b, close) {
      const root = b.closest('.modal');
      root.querySelector('#cw-reg-cancel').onclick = close;
      root.querySelector('#cw-reg-save').onclick = function () { submitRegister(b, close, this); };
    }
  });
}
function submitRegister(b, close, btn) {
  const name = b.querySelector('#cw-reg-name').value.trim();
  setFieldError(b, 'form', '');
  setFieldError(b, 'name', '');
  if (!name) { setFieldError(b, 'name', '请填写名称'); return; }
  if (name.length > 80) { setFieldError(b, 'name', '名称不能超过 80 个字符'); return; }
  if (hasControl(name)) { setFieldError(b, 'name', '名称不能包含控制字符'); return; }
  btn.disabled = true;
  btn.textContent = '登记中…';
  registerWorkspace(state.clientId, { name: name, path: state.currentPath }).then(function (ws) {
    close();
    state.workspaces.items.push(ws);
    if (state.workspaces.status !== 'ready') state.workspaces.status = 'ready';
    updateButtons();
    DF.toast('已登记为工作区「' + ws.name + '」', 'ok');
  }).catch(function (err) {
    btn.disabled = false;
    btn.innerHTML = icon('check', 14) + '登记';
    const field = workspaceConflictField(err);
    if (field === 'name') setFieldError(b, 'name', '该节点下已有同名工作区');
    else if (field === 'path') setFieldError(b, 'form', '该路径已登记为工作区');
    else setFieldError(b, 'form', workspaceErrorText(err, 'register'));
  });
}

/* ---------------- 初始化 ---------------- */
function init() {
  state.requestedPath = DF.qs('path') || null;
  body = DF.renderShell({
    active: 'client-workspaces',
    breadcrumb: [{ label: '运行与运营' }, { label: '工作区', href: 'client-workspaces.html' }, { label: '浏览目录' }],
    title: '浏览目录',
    subtitle: '只读查看客户端节点上的目录与文件'
  });
  loadClients();
}

init();
