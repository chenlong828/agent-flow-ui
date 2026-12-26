/**
 * 工作区路径选择器（发起运行 / 预定义任务表单共用）
 *
 * 输入框保底可手输；右侧下拉列出当前执行节点的「已登记工作区」与「本机最近使用」。
 * 最近路径来自 CMP-instances 的 launch-prefs；本模块只读、可删，不写新路径。
 * 页面自己负责默认值（发起运行默认最近一条；预定义任务不回填历史路径）。
 */

import { DF } from '../ui.js';
import { listWorkspaces, errorText as workspaceErrorText } from '../client-workspaces/data.js';

const { esc, icon } = DF;

export function workspacePickerHtml(prefix, value) {
  return '<div class="ws-path" id="' + prefix + '-path-wrap">' +
    '<input class="inp mono" id="' + prefix + '-path" value="' + esc(value || '') + '" placeholder="/abs/path/on/client" autocomplete="off">' +
    '<button type="button" class="ws-path-toggle" id="' + prefix + '-path-toggle" title="选择最近使用的工作区路径" aria-label="选择最近使用的工作区路径" aria-expanded="false">' + icon('down', 14) + '</button>' +
    '<div class="ws-path-pop" id="' + prefix + '-path-pop" hidden></div>' +
    '</div>';
}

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
  const paths = ctx.prefs.workspacePaths(clientId);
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
    ctx.prefs.forgetWorkspacePath(pickerClientId(ctx), del.dataset.del);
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

/**
 * 挂载一个已由 workspacePickerHtml(prefix) 渲染的选择器。
 * 返回 dispose（弹窗关闭时调用）；元素缺失返回 null。
 */
export function mountWorkspacePicker(opts) {
  const body = opts.body;
  const harnesses = opts.harnesses || [];
  const harnessSel = opts.harnessSelect;
  const prefix = opts.prefix || 'rn';
  const input = body.querySelector('#' + prefix + '-path');
  const toggle = body.querySelector('#' + prefix + '-path-toggle');
  const pop = body.querySelector('#' + prefix + '-path-pop');
  const wrap = body.querySelector('#' + prefix + '-path-wrap');
  if (!input || !toggle || !pop || !wrap || !harnessSel) return null;
  const ctx = {
    body: body,
    input: input,
    toggle: toggle,
    pop: pop,
    wrap: wrap,
    harnessSel: harnessSel,
    harnessMap: new Map(harnesses.map(function (h) { return [h.id, h]; })),
    prefs: opts.prefs,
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
