/**
 * 运行实例列表（CMP-instances）
 *
 * 数据源：B4 运行编排 API-44 `GET /runs`；工作流名称取自 B3 列表。
 * 页面状态只保存 API DTO；不复用 MOCK，不建第二套视图模型。
 * 后端未提供的能力（暂停/恢复/节点重试/重跑）在这里不出现。
 */

import { DF } from '../ui.js';
import { request } from '../shared/http.js';
import { createWorkflowData } from '../workflow/data.js';
import { mountMarkdown, destroyMarkdown } from '../shared/markdown-editor.js';
import {
  createRunData,
  errorText,
  uploadErrorText,
  visibilityErrorText,
  durationMs,
  RUN_STATE,
  RUN_OUTCOME,
  ARCHIVE_STATE,
  ACTIVE_STATES
} from '../run/data.js';
import { launchInputsFieldHTML, mountLaunchInputs } from '../run/views/launch-inputs.js';
import { createLaunchPrefs } from '../run/launch-prefs.js';
import { listWorkspaces, errorText as workspaceErrorText } from '../client-workspaces/data.js';

const { esc, icon, tag } = DF;
const runs = createRunData();
const workflows = createWorkflowData();

const TABS = ['全部', '进行中', '等待人工确认', '等待继续', '已结束'];
const TAB_STATE = {
  进行中: ['created', 'queued', 'running'],
  等待人工确认: ['waiting_confirm'],
  等待继续: ['waiting_resume'],
  已结束: ['done']
};

const DEFAULT_WORKSPACE_PATH = '';

/* 发起运行弹窗的本机偏好（工作区路径历史 / 最近工作流 / 启动意图）统一由
 * run/launch-prefs 读写；页面不再直接碰 localStorage，也不参与键的形状校验。 */
function browserStorage() {
  try { return window.localStorage; } catch { return null; }
}
const launchPrefs = createLaunchPrefs(browserStorage());

function harnessClientId(harnesses, harnessId) {
  const h = (harnesses || []).find(function (x) { return x.id === harnessId; });
  return h && h.clientId ? h.clientId : null;
}

const state = {
  runs: [],
  workflows: new Map(),
  loading: true,
  error: null,
  now: Date.now(),
  showHidden: DF.qs('hidden') === '1',
  selected: new Set(),
  busy: false,
  editor: null,
  wsPickerDispose: null,
  launchView: null
};

function currentTab() {
  const t = DF.qs('tab');
  return TABS.indexOf(t) >= 0 ? t : '全部';
}

/** 只有已结束且当前未隐藏的运行可以隐藏；隐藏行只能取消隐藏。 */
function isSelectable(run) {
  return run.state === 'done' && !run.hidden;
}

/** 列表 URL 状态：切换 Tab 或可见性时保留另一个筛选条件。 */
function pageUrl(patch) {
  patch = patch || {};
  const q = new URLSearchParams();
  const tab = patch.tab !== undefined ? patch.tab : currentTab();
  if (tab !== '全部') q.set('tab', tab);
  const wfId = DF.qs('wfId');
  if (wfId) q.set('wfId', wfId);
  if (patch.hidden !== undefined ? patch.hidden : state.showHidden) q.set('hidden', '1');
  const text = q.toString();
  return 'instances.html' + (text ? '?' + text : '');
}

function shortId(id) {
  return id ? String(id).slice(0, 8) : '—';
}

function inTab(run, tab) {
  if (tab === '全部') return true;
  return (TAB_STATE[tab] || []).indexOf(run.state) >= 0;
}

function countOf(tab) {
  return state.runs.filter(function (r) { return inTab(r, tab); }).length;
}

function pendingCount() {
  return state.runs.filter(function (r) { return r.state === 'waiting_confirm'; }).length;
}

function wfOf(run) {
  return state.workflows.get(run.workflowId) || null;
}

function wfLabel(run) {
  if (run.workflowName) return run.workflowName;
  const wf = wfOf(run);
  return wf ? wf.name : shortId(run.workflowId);
}

/** 筛选横幅的工作流名：工作流已删除时从历史运行快照里找，仍找不到再回落短 ID。 */
function wfNameById(workflowId) {
  const run = state.runs.find(function (r) { return r.workflowId === workflowId; });
  if (run && run.workflowName) return run.workflowName;
  const wf = state.workflows.get(workflowId);
  return wf ? wf.name : shortId(workflowId);
}

function fmtTime(iso) {
  if (!iso) return '—';
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return '—';
  return DF.fmtClock(new Date(ms));
}

function fmtDuration(run) {
  const ms = durationMs(run, state.now);
  return ms == null ? '—' : DF.fmtDur(Math.round(ms / 1000));
}

function stateTag(run) {
  if (run.state === 'done') return tag(RUN_OUTCOME[run.outcome] || '已结束', run.outcome === 'succeeded' ? 'green' : run.outcome === 'cancelled' ? 'gray' : 'red');
  const tone = run.state === 'waiting_confirm' ? 'orange'
    : run.state === 'waiting_resume' ? 'amber'
    : run.state === 'running' ? 'blue' : 'gray';
  return tag(RUN_STATE[run.state] || run.state, tone);
}

/* ---------------- 载入 ---------------- */

async function load() {
  state.loading = true;
  state.error = null;
  state.selected.clear();
  render();
  const wfId = DF.qs('wfId');
  try {
    const [page, wfPage] = await Promise.all([
      runs.list({
        limit: 200,
        workflowId: wfId || undefined,
        hidden: state.showHidden ? 'all' : undefined
      }),
      workflows.list({ limit: 200 })
    ]);
    state.runs = page.items || [];
    state.workflows = new Map((wfPage.items || []).map(function (w) { return [w.id, w]; }));
    state.now = Date.now();
  } catch (err) {
    state.error = err;
  } finally {
    state.loading = false;
    render();
    syncBell();
  }
}

/* ---------------- 渲染 ---------------- */

function syncBell() {
  const bell = document.getElementById('df-bell');
  if (!bell) return;
  const n = pendingCount();
  bell.innerHTML = DF.icon('bell', 18) + (n ? '<span class="badge-count">' + n + '</span>' : '');
}

function render() {
  const body = document.getElementById('page-body');
  if (!body) return;
  if (state.loading) {
    body.innerHTML = '<div class="loading">正在加载运行实例…</div>';
    return;
  }
  if (state.error) {
    body.innerHTML = '<div class="empty"><div class="e-ic">⚠️</div>运行实例加载失败<br><span class="sub">' +
      esc(errorText(state.error)) + '</span><br><br><button class="btn primary" id="in-retry">重试</button></div>';
    document.getElementById('in-retry').onclick = load;
    return;
  }
  const tab = currentTab();
  const wfId = DF.qs('wfId');
  const list = state.runs.filter(function (r) { return inTab(r, tab); });
  const selectable = list.filter(isSelectable);
  const selectedCount = state.selected.size;
  body.innerHTML =
    DF.tabsHtml(TABS.map(function (t) { return { k: t, label: t, count: countOf(t) || null }; }), tab, 'data-t', 'id="in-tabs"') +
    (wfId ? '<div class="notice" style="margin-bottom:10px">正在筛选工作流「' + esc(wfNameById(wfId)) +
      '」的实例 <a href="instances.html" style="margin-left:8px">清除筛选</a></div>' : '') +
    '<div class="in-toolbar">' +
      '<label class="in-toggle"><input type="checkbox" id="in-show-hidden"' + (state.showHidden ? ' checked' : '') +
        '> 显示已隐藏</label>' +
      '<label class="in-toggle" title="全选可隐藏的运行"><input type="checkbox" id="in-check-all" aria-label="全选可隐藏的运行"> 全选可隐藏</label>' +
      '<button class="btn sm primary" id="in-hide-selected" style="' + (selectedCount ? '' : 'display:none') + '">' +
        icon('x', 12) + '<span id="in-hide-label">隐藏所选（' + selectedCount + '）</span></button>' +
    '</div>' +
    (list.length
      ? '<div class="in-list" id="in-list">' + list.map(itemHTML).join('') + '</div>'
      : '<div class="empty"><div class="e-ic">🗂</div>' +
        (state.runs.length ? '暂无该状态下的运行' : '还没有运行记录') +
        '<br><span class="sub">可从右上角「发起运行」启动一个工作流</span></div>');

  document.getElementById('in-tabs').onclick = function (e) {
    const t = e.target.closest('.tab');
    if (!t) return;
    location.href = pageUrl({ tab: t.dataset.t });
  };
  document.getElementById('in-show-hidden').onchange = function (e) {
    location.href = pageUrl({ hidden: e.target.checked });
  };
  const checkAll = document.getElementById('in-check-all');
  checkAll.disabled = selectable.length === 0;
  checkAll.checked = selectable.length > 0 && selectable.every(function (r) { return state.selected.has(r.runId); });
  checkAll.indeterminate = selectedCount > 0 && !checkAll.checked;
  checkAll.onchange = function () {
    state.selected.clear();
    body.querySelectorAll('.in-row-check').forEach(function (cb) {
      cb.checked = checkAll.checked;
      if (checkAll.checked) state.selected.add(cb.dataset.check);
    });
    updateSelectionUI();
  };
  body.querySelectorAll('.in-row-check').forEach(function (cb) {
    cb.onchange = function () {
      if (cb.checked) state.selected.add(cb.dataset.check);
      else state.selected.delete(cb.dataset.check);
      updateSelectionUI();
    };
  });
  document.getElementById('in-hide-selected').onclick = hideSelected;
  body.querySelectorAll('[data-act]').forEach(function (btn) {
    btn.onclick = function () { doAction(btn.dataset.act, btn.dataset.id); };
  });
}

/** 勾选态只改工具栏与全选框，不重绘表格，避免翻动已加载页面时丢焦点。 */
function updateSelectionUI() {
  const count = state.selected.size;
  const btn = document.getElementById('in-hide-selected');
  const label = document.getElementById('in-hide-label');
  if (btn) btn.style.display = count ? '' : 'none';
  if (label) label.textContent = '隐藏所选（' + count + '）';
  const checkAll = document.getElementById('in-check-all');
  if (!checkAll) return;
  const boxes = Array.prototype.slice.call(document.querySelectorAll('.in-row-check'));
  checkAll.disabled = boxes.length === 0;
  checkAll.checked = boxes.length > 0 && boxes.every(function (cb) { return cb.checked; });
  checkAll.indeterminate = !checkAll.checked && boxes.some(function (cb) { return cb.checked; });
}

/** 列表元信息单元：标签用灰字，值保留运行 ID 链接、状态标签等已有 HTML。 */
function metaHTML(label, valueHTML) {
  return '<span class="in-meta"><span class="in-k">' + esc(label) + '</span>' + valueHTML + '</span>';
}

function intentPreview(run) {
  return typeof run.intentPreview === 'string' ? run.intentPreview.trim() : '';
}

function itemHTML(run) {
  const active = ACTIVE_STATES.indexOf(run.state) >= 0;
  const confirmable = run.state === 'waiting_confirm';
  const resumable = run.state === 'waiting_resume';
  const canHide = isSelectable(run);
  let act = '<button class="btn sm" data-act="view" data-id="' + esc(run.runId) + '">详情</button>';
  if (confirmable) act += '<button class="btn sm" data-act="view" data-id="' + esc(run.runId) + '">' + icon('warn', 12) + '去确认</button>';
  if (resumable) act += '<button class="btn sm" data-act="view" data-id="' + esc(run.runId) + '">' + icon('play', 12) + '去继续</button>';
  if (active) act += '<button class="btn sm danger" data-act="stop" data-id="' + esc(run.runId) + '">' + icon('stop', 12) + '终止</button>';
  if (canHide) act += '<button class="btn sm" data-act="hide" data-id="' + esc(run.runId) + '">隐藏</button>';
  if (run.hidden) act += '<button class="btn sm" data-act="unhide" data-id="' + esc(run.runId) + '">取消隐藏</button>';
  const archive = run.archiveState && run.archiveState !== 'none'
    ? '<span class="sub">' + esc(ARCHIVE_STATE[run.archiveState] || run.archiveState) + '</span>' : '';
  const hiddenTag = run.hidden ? tag('已隐藏', 'gray') : '';
  const preview = intentPreview(run);
  const promptHTML = preview
    ? '<span class="in-prompt-text" title="' + esc(preview) + '">' + esc(preview) + '</span>'
    : '<span class="in-prompt-text in-prompt-empty">未记录提交内容</span>';
  const statusHTML = '<span class="in-status">' + stateTag(run) + hiddenTag + archive + '</span>';
  return '<div class="in-item' + (confirmable ? ' row-warn' : '') + '" data-run="' + esc(run.runId) + '">' +
    '<div class="in-item-head">' +
      '<span class="in-item-check">' + (canHide
        ? '<input type="checkbox" class="in-row-check" data-check="' + esc(run.runId) + '" aria-label="选择运行 ' +
          esc(shortId(run.runId)) + '"' + (state.selected.has(run.runId) ? ' checked' : '') + '>'
        : '') + '</span>' +
      '<span class="in-prompt-tag">提交内容</span>' + promptHTML +
    '</div>' +
    '<div class="in-item-body">' +
      metaHTML('运行', '<a class="rowlink" data-act="view" data-id="' + esc(run.runId) + '" href="javascript:void(0)" title="' + esc(run.runId) + '">' + esc(shortId(run.runId)) + '</a>') +
      metaHTML('工作流', esc(wfLabel(run)) + ' <span class="sub">r' + esc(run.workflowRevision) + '</span>') +
      metaHTML('执行节点', run.clientId ? '<span class="mono">' + esc(run.clientId) + '</span>' : '<span class="sub">—</span>') +
      metaHTML('当前节点', run.currentNodeId ? '<span class="mono">' + esc(run.currentNodeId) + '</span>' : '<span class="sub">—</span>') +
      metaHTML('状态', statusHTML) +
      metaHTML('耗时', esc(fmtDuration(run))) +
      metaHTML('开始', esc(fmtTime(run.startedAt))) +
      '<span class="in-actions">' + act + '</span>' +
    '</div></div>';
}

/* ---------------- 操作 ---------------- */

function doAction(act, id) {
  if (act === 'view') { location.href = 'instance-detail.html?id=' + encodeURIComponent(id); return; }
  if (act === 'stop') stopRun(id);
  if (act === 'hide') hideRun(id);
  if (act === 'unhide') setVisibility([id], false);
}

/** 单条与批量共用的可见性提交：成功后重拉当前列表与 Tab 计数，失败提示后同样刷新。 */
function setVisibility(ids, hidden) {
  if (state.busy || !ids.length) return;
  state.busy = true;
  runs.setVisibility(ids, hidden).then(function () {
    DF.toast((hidden ? '已隐藏 ' : '已取消隐藏 ') + ids.length + ' 条', 'ok');
    return load();
  }).catch(function (err) {
    DF.toast(visibilityErrorText(err), 'err');
    return load();
  }).finally(function () {
    state.busy = false;
  });
}

function hideRun(id) {
  DF.modal.confirm({
    title: '隐藏运行',
    html: '隐藏后默认列表不再显示该运行；可在「显示已隐藏」中找回。<br><b>不会删除运行、日志或归档。</b>',
    okText: '隐藏'
  }).then(function (ok) {
    if (ok) setVisibility([id], true);
  });
}

function hideSelected() {
  const ids = Array.from(state.selected);
  if (!ids.length) return;
  DF.modal.confirm({
    title: '隐藏所选运行',
    html: '将隐藏选中的 ' + ids.length + ' 个已结束运行；可在「显示已隐藏」中找回。<br><b>不会删除运行、日志或归档。</b>',
    okText: '隐藏 ' + ids.length + ' 条'
  }).then(function (ok) {
    if (ok) setVisibility(ids, true);
  });
}

function stopRun(id) {
  DF.modal.confirm({
    title: '终止运行',
    html: '只结束本次运行；如当前有执行中的节点会被取消；<b>不会影响同工作区其他运行</b>。',
    danger: true,
    okText: '终止'
  }).then(function (ok) {
    if (!ok) return;
    runs.cancel(id).then(function () {
      DF.toast('运行已终止', 'warn');
      return load();
    }).catch(function (err) {
      DF.toast(errorText(err), 'err');
      return load();
    });
  });
}

/* ---------------- 发起运行 ---------------- */

/* 工作区路径选择器：输入框保底可手输，右侧下拉列出当前执行节点的历史路径；
 * 列表项右侧小叉只删除该条历史，不改输入框内容。返回清理函数，弹窗关闭时移除全局监听。 */
function pickerClientId(ctx) {
  const h = ctx.harnessMap.get(ctx.harnessSel.value);
  return h && h.clientId ? h.clientId : null;
}

function pickerRegisteredHtml(reg, clientId) {
  let html = '<div class="ws-group-title">已登记工作区</div>';
  if (reg.clientId !== clientId || reg.status === 'idle' || reg.status === 'loading') {
    return html + '<div class="ws-reg-empty">正在加载已登记工作区…</div>';
  }
  if (reg.status === 'error') {
    return html + '<div class="ws-reg-error">' + esc(reg.error || '已登记工作区加载失败') +
      '<button type="button" class="ws-reg-retry" data-reg-retry>重试</button></div>';
  }
  if (!reg.items.length) {
    return html + '<div class="ws-reg-empty">该节点暂无已登记工作区 ' +
      '<a class="ws-reg-link" href="client-workspaces.html?clientId=' + encodeURIComponent(clientId) +
      '" target="_blank" rel="noopener">去管理工作区</a></div>';
  }
  return html + reg.items.map(function (ws) {
    return '<div class="ws-reg-item" role="button" tabindex="0" data-reg-path="' + esc(ws.path) + '" title="' + esc(ws.path) + '">' +
      '<span class="ws-reg-name">' + esc(ws.name) + '</span>' +
      '<span class="ws-reg-path mono">' + esc(ws.path) + '</span></div>';
  }).join('');
}

function pickerRenderList(ctx) {
  const clientId = pickerClientId(ctx);
  if (!clientId) {
    ctx.pop.innerHTML = '<div class="ws-path-empty">请先选择已绑定执行节点的 Harness</div>';
    return;
  }
  const paths = launchPrefs.workspacePaths(clientId);
  let html = pickerRegisteredHtml(ctx.reg, clientId);
  html += '<div class="ws-group-title">本机最近使用</div>';
  if (!paths.length) {
    html += '<div class="ws-path-empty">该执行节点暂无历史路径<div class="hint">发起运行成功后会记录，最多保留 10 条</div></div>';
  } else {
    html += paths.map(function (path) {
      return '<div class="ws-path-item" data-path="' + esc(path) + '">' +
        '<span class="ws-path-text mono" title="' + esc(path) + '">' + esc(path) + '</span>' +
        '<button type="button" class="ws-path-del" data-del="' + esc(path) + '" title="从最近路径中删除" aria-label="删除 ' + esc(path) + '">' +
        icon('x', 12) + '</button></div>';
    }).join('');
  }
  ctx.pop.innerHTML = html;
}

/* 列表在弹层主体内展开：优先向下，空间不足时向上或收窄高度，避免被 .d-body 裁切。 */
function pickerPlace(ctx) {
  const bodyBox = ctx.body.getBoundingClientRect();
  const inputBox = ctx.input.getBoundingClientRect();
  const below = bodyBox.bottom - inputBox.bottom - 16;
  const above = inputBox.top - bodyBox.top - 16;
  ctx.pop.style.top = '';
  ctx.pop.style.bottom = '';
  if (below < 140 && above > below) {
    ctx.pop.style.top = 'auto';
    ctx.pop.style.bottom = 'calc(100% + 4px)';
    ctx.pop.style.maxHeight = Math.max(100, Math.min(240, above)) + 'px';
  } else {
    ctx.pop.style.maxHeight = Math.max(100, Math.min(240, below)) + 'px';
  }
}

function pickerFetchRegistered(ctx, force) {
  const clientId = pickerClientId(ctx);
  if (!clientId) {
    ctx.reg.status = 'idle';
    ctx.reg.items = [];
    ctx.reg.error = null;
    ctx.reg.clientId = null;
    ctx.reg.seq++;
    if (!ctx.pop.hidden) pickerRenderList(ctx);
    return;
  }
  if (!force && ctx.reg.status === 'ready' && ctx.reg.clientId === clientId) return;
  const seq = ++ctx.reg.seq;
  ctx.reg.status = 'loading';
  ctx.reg.items = [];
  ctx.reg.error = null;
  ctx.reg.clientId = clientId;
  if (!ctx.pop.hidden) { pickerRenderList(ctx); pickerPlace(ctx); }
  listWorkspaces(clientId).then(function (page) {
    if (ctx.disposed || seq !== ctx.reg.seq) return;
    ctx.reg.status = 'ready';
    ctx.reg.items = page && Array.isArray(page.items) ? page.items : [];
    ctx.reg.error = null;
    if (!ctx.pop.hidden) { pickerRenderList(ctx); pickerPlace(ctx); }
  }).catch(function (err) {
    if (ctx.disposed || seq !== ctx.reg.seq) return;
    ctx.reg.status = 'error';
    ctx.reg.items = [];
    ctx.reg.error = workspaceErrorText(err, 'list');
    if (!ctx.pop.hidden) { pickerRenderList(ctx); pickerPlace(ctx); }
  });
}

function pickerSetOpen(ctx, open) {
  ctx.pop.hidden = !open;
  ctx.toggle.setAttribute('aria-expanded', String(open));
  if (!open) return;
  pickerRenderList(ctx);
  pickerPlace(ctx);
  pickerFetchRegistered(ctx, true);
}

function pickerSelectPath(ctx, path) {
  ctx.input.value = path;
  pickerSetOpen(ctx, false);
  ctx.input.focus();
}

function pickerOnDocDown(ctx, e) {
  if (!ctx.wrap.contains(e.target)) pickerSetOpen(ctx, false);
}

function pickerOnKey(ctx, e) {
  if (ctx.pop.hidden) return;
  if (e.key === 'Escape') { e.stopPropagation(); pickerSetOpen(ctx, false); return; }
  if (e.key !== 'Enter' && e.key !== ' ') return;
  const item = e.target.closest && e.target.closest('.ws-reg-item');
  if (!item) return;
  e.preventDefault();
  pickerSelectPath(ctx, item.getAttribute('data-reg-path') || '');
}

function pickerOnResize(ctx) {
  if (!ctx.pop.hidden) pickerPlace(ctx);
}

function pickerOnPopClick(ctx, e) {
  const del = e.target.closest('[data-del]');
  if (del) {
    e.stopPropagation();
    launchPrefs.forgetWorkspacePath(pickerClientId(ctx), del.dataset.del);
    pickerRenderList(ctx);
    return;
  }
  if (e.target.closest('[data-reg-retry]')) {
    e.stopPropagation();
    pickerFetchRegistered(ctx, true);
    return;
  }
  const regItem = e.target.closest('[data-reg-path]');
  if (regItem) {
    pickerSelectPath(ctx, regItem.getAttribute('data-reg-path') || '');
    return;
  }
  const item = e.target.closest('[data-path]');
  if (item) pickerSelectPath(ctx, item.dataset.path);
}

function mountWorkspacePicker(body, harnesses) {
  const input = body.querySelector('#rn-path');
  const toggle = body.querySelector('#rn-path-toggle');
  const pop = body.querySelector('#rn-path-pop');
  const wrap = body.querySelector('#rn-path-wrap');
  const harnessSel = body.querySelector('#rn-harness');
  if (!input || !toggle || !pop || !wrap || !harnessSel) return null;
  const ctx = {
    body: body,
    input: input,
    toggle: toggle,
    pop: pop,
    wrap: wrap,
    harnessSel: harnessSel,
    harnessMap: new Map(harnesses.map(function (h) { return [h.id, h]; })),
    reg: { status: 'idle', items: [], error: null, clientId: null, seq: 0 },
    disposed: false
  };

  toggle.onclick = function (e) {
    e.preventDefault();
    e.stopPropagation();
    pickerSetOpen(ctx, pop.hidden);
  };
  pop.onclick = function (e) { pickerOnPopClick(ctx, e); };
  harnessSel.addEventListener('change', function () { if (!pop.hidden) pickerFetchRegistered(ctx, true); });

  const onDocDown = function (e) { pickerOnDocDown(ctx, e); };
  const onResize = function () { pickerOnResize(ctx); };
  const onKey = function (e) { pickerOnKey(ctx, e); };
  document.addEventListener('mousedown', onDocDown);
  window.addEventListener('resize', onResize);
  wrap.addEventListener('keydown', onKey);

  return function dispose() {
    ctx.disposed = true;
    ctx.reg.seq++;
    document.removeEventListener('mousedown', onDocDown);
    window.removeEventListener('resize', onResize);
    wrap.removeEventListener('keydown', onKey);
  };
}

/* ---------------- 发起运行（含图片初始资料） ---------------- */

function launchBodyHTML(wfList, harnesses, usable) {
  const recentWfList = launchPrefs.orderWorkflows(wfList);
  const options = harnesses.map(function (h) {
    const bound = Boolean(h.enabled && h.clientId);
    return '<option value="' + esc(h.id) + '"' + (bound ? '' : ' disabled') + '>' +
      esc(h.name) + '（' + esc(h.kind) + (h.clientId ? ' · ' + esc(h.clientId) : ' · 未绑定执行节点') + (h.enabled ? '' : ' · 已停用') + '）</option>';
  }).join('');
  return DF.field('工作流',
      '<select class="inp" id="rn-wf">' + recentWfList.map(function (w) {
        return '<option value="' + esc(w.id) + '">' + esc(w.name) + '（r' + esc(w.revision) + ' · ' + esc(w.nodeCount) + ' 节点）</option>';
      }).join('') + '</select>',
      { required: true, hint: '默认选中最近成功发起的工作流；启动时冻结当前图快照；split/fanout 节点暂不可执行' }) +
    DF.field('执行 Harness',
      '<select class="inp" id="rn-harness">' + options + '</select>',
      { required: true, hint: usable.length ? '只列出已绑定执行节点且启用的 Harness' : '没有可用的执行节点：请先在 Harness 详情登记 clientId 与凭据' }) +
    DF.field('工作区路径',
      '<div class="ws-path" id="rn-path-wrap">' +
        '<input class="inp mono" id="rn-path" value="' + esc(DEFAULT_WORKSPACE_PATH) + '" placeholder="/abs/path/on/client" autocomplete="off">' +
        '<button type="button" class="ws-path-toggle" id="rn-path-toggle" title="选择最近使用的工作区路径" aria-label="选择最近使用的工作区路径" aria-expanded="false">' + icon('down', 14) + '</button>' +
        '<div class="ws-path-pop" id="rn-path-pop" hidden></div>' +
      '</div>',
      { required: true, hint: '执行节点上的绝对路径；默认带出该节点最近一条，下拉可选已登记工作区或最近 10 条本机历史，同一 clientId + 路径已有实例时复用' }) +
    DF.field('启动意图（Markdown）',
      '<div class="rn-editor" id="rn-intent"></div>',
      { required: true, hint: '所见即所得编辑，保存后作为 intentMarkdown 传给 start 节点' }) +
    '<label class="rn-check"><input type="checkbox" id="rn-remember-intent"> 记录本次启动意图（仅保存在本机，下次打开自动带出）</label>' +
    launchInputsFieldHTML() +
    '<label class="rn-check"><input type="checkbox" id="rn-auto"> 自动通过人工确认节点（autoConfirm）</label>';
}

function mountLaunchForm(body, harnesses, usable) {
  const harnessSel = body.querySelector('#rn-harness');
  const pathInput = body.querySelector('#rn-path');
  if (usable.length) harnessSel.value = usable[0].id;

  /* 工作区路径默认带出当前执行节点最近一条；切换 Harness 时同步改写为该节点最新路径。 */
  function syncWorkspacePath() {
    pathInput.value = launchPrefs.latestWorkspacePath(harnessClientId(harnesses, harnessSel.value));
  }
  syncWorkspacePath();
  harnessSel.addEventListener('change', syncWorkspacePath);

  const storedIntent = launchPrefs.readIntent();
  body.querySelector('#rn-remember-intent').checked = storedIntent.remember;
  state.intent = storedIntent.remember ? storedIntent.markdown : '';

  state.wsPickerDispose = mountWorkspacePicker(body, harnesses);
  state.editor = null;
  state.launchView = mountLaunchInputs(body, {
    upload: function (file, opts) { return runs.uploadInput(file, opts); },
    remove: function (inputId) { return runs.deleteInput(inputId); }
  });
  mountMarkdown(document.getElementById('rn-intent'), {
    markdown: storedIntent.remember ? storedIntent.markdown : '',
    editable: true,
    onChange: function (md) { state.intent = md; }
  }).then(function (handle) {
    state.editor = handle;
    if (handle && typeof handle.focus === 'function') handle.focus();
  }).catch(function (err) {
    const box = document.getElementById('rn-intent');
    if (box) box.innerHTML = '<div class="notice">编辑器初始化失败：' + esc(err && err.message ? err.message : '未知错误') + '</div>';
  });
}

async function submitLaunch(body, close, harnesses) {
  const view = state.launchView;
  if (!view || view.isBusy()) return;
  const wfId = body.querySelector('#rn-wf').value;
  const harnessId = body.querySelector('#rn-harness').value;
  const workspacePath = body.querySelector('#rn-path').value.trim();
  const autoConfirm = body.querySelector('#rn-auto').checked;
  const rememberIntent = body.querySelector('#rn-remember-intent').checked;
  const intentMarkdown = state.editor && typeof state.editor.getMarkdown === 'function'
    ? String(state.editor.getMarkdown() || '')
    : (state.intent != null ? String(state.intent) : '');
  if (!wfId) { DF.toast('请选择工作流', 'warn'); return; }
  if (!harnessId) { DF.toast('请选择已绑定执行节点的 Harness', 'warn'); return; }
  if (!workspacePath || workspacePath.charAt(0) !== '/') { DF.toast('工作区路径必须是绝对路径', 'warn'); return; }
  if (!intentMarkdown.trim()) { DF.toast('请填写启动意图', 'warn'); return; }

  view.setBusy(true, 'upload');
  let inputIds;
  try {
    inputIds = await view.staging.uploadAll();
  } catch (err) {
    if (state.launchView !== view) return; // 弹窗已关闭
    view.setBusy(false);
    DF.toast(uploadErrorText(err), 'err');
    return;
  }
  view.setBusy(true, 'start');

  const payload = {
    harnessId: harnessId,
    workspacePath: workspacePath,
    intentMarkdown: intentMarkdown,
    autoConfirm: autoConfirm
  };
  if (inputIds.length) payload.inputs = inputIds.map(function (id) { return { inputId: id }; });
  try {
    const result = await runs.start(wfId, payload);
    if (state.launchView !== view) return; // 启动期间被关闭：不跳转，避免把用户带走
    view.staging.markBound();
    launchPrefs.rememberWorkspacePath(harnessClientId(harnesses, harnessId), workspacePath);
    launchPrefs.rememberWorkflow(wfId);
    launchPrefs.saveIntent(intentMarkdown, rememberIntent);
    closeRunModal(close);
    DF.toast('已提交运行；工作区忙时会自动排队', 'ok');
    state.now = Date.now();
    setTimeout(function () { location.href = 'instance-detail.html?id=' + encodeURIComponent(result.runId); }, 300);
  } catch (err) {
    if (state.launchView !== view) return; // 弹窗已关闭
    if (inputIds.length) await view.staging.rollback().catch(function () { /* 回滚失败不阻塞提示 */ });
    view.setBusy(false);
    DF.toast(errorText(err), 'err');
  }
}

async function openLaunch() {
  let wfList;
  let harnesses;
  try {
    const [wfPage, hPage] = await Promise.all([
      workflows.list({ limit: 200 }),
      request({ method: 'GET', path: '/api/v1/harnesses?limit=200' })
    ]);
    wfList = wfPage.items || [];
    harnesses = hPage.items || [];
  } catch (err) {
    DF.toast('无法加载工作流或 Harness：' + errorText(err), 'err');
    return;
  }
  if (!wfList.length) { DF.toast('还没有工作流，请先在编辑器创建', 'warn'); return; }

  const usable = harnesses.filter(function (h) { return h.enabled && h.clientId; });
  DF.modal.form({
    title: '发起运行',
    width: 760,
    okText: '发起运行',
    okDisabled: !usable.length,
    body: launchBodyHTML(wfList, harnesses, usable),
    onMount: function (body) { mountLaunchForm(body, harnesses, usable); },
    onOk: function (body, close) { return submitLaunch(body, close, harnesses); },
    onClose: function () {
      if (state.wsPickerDispose) { state.wsPickerDispose(); state.wsPickerDispose = null; }
      if (state.editor) { destroyMarkdown(state.editor); state.editor = null; }
      state.intent = '';
      if (state.launchView) { state.launchView.dispose(); state.launchView = null; }
    }
  });
}

function closeRunModal(close) {
  if (state.wsPickerDispose) { state.wsPickerDispose(); state.wsPickerDispose = null; }
  if (state.editor) { destroyMarkdown(state.editor); state.editor = null; }
  close();
}

/* ---------------- 启动 ---------------- */

function init() {
  DF.renderShell({
    pendingCount: pendingCount(),
    active: 'instances',
    breadcrumb: [{ label: '运行与运营' }, { label: '运行实例' }],
    title: '运行实例',
    subtitle: '工作流运行的实时状态：发起、查看、终止与人工确认',
    actions: '<button class="btn primary" id="in-launch">' + icon('play', 14) + '发起运行</button>'
  });
  document.getElementById('in-launch').onclick = openLaunch;
  load();
}

init();
