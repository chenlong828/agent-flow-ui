/**
 * 触发器详情（CMP-schedules）
 *
 * 触发器信息 + 已绑定任务（TriggerTaskView）+ 绑定预定义任务入口。
 * 绑定项自己的启停与解绑用绑定 revision；执行记录与立即执行在独立绑定详情页。
 */

import { DF } from '../ui.js';
import { API } from '../api.js';
import { createWorkflowData } from '../workflow/data.js';
import { createScheduleData, errorText } from '../schedule/data.js';
import { recurrenceSummary, triggerNextFireText, formatZoned } from '../schedule/model.js';
import { openTriggerForm } from '../schedule/trigger-form.js';
import { toggleTrigger, deleteTrigger } from '../schedule/trigger-actions.js';
import { openTriggerBindModal } from '../schedule/trigger-bind-modal.js';
import { openExecuteDialog, runNoticeHtml } from '../schedule/execute.js';

const { esc, icon, tag } = DF;
const data = createScheduleData();
const workflows = createWorkflowData();

const state = {
  id: DF.qs('id') || '',
  trigger: null,
  bindings: [],
  predefs: [],
  wfItems: [],
  harnesses: [],
  loading: true,
  error: null,
  bindingsError: null,
  seq: 0,
  runNotice: null
};
let body = null;

function maps() {
  return {
    predefs: new Map(state.predefs.map(function (t) { return [t.id, t]; })),
    workflows: new Map(state.wfItems.map(function (w) { return [w.id, w]; })),
    harnesses: new Map(state.harnesses.map(function (h) { return [h.id, h]; }))
  };
}

function fmtInZone(iso, tz) {
  if (!iso) return '—';
  return tz ? formatZoned(iso, tz) : String(iso).slice(0, 16).replace('T', ' ');
}

function nameOrId(map, id) {
  const hit = map.get(id);
  return hit && hit.name ? esc(hit.name) : '<span class="mono" title="' + esc(id || '') + '">' + esc(id || '—') + '</span>';
}

function bindingRowHtml(binding, m) {
  const predef = m.predefs.get(binding.predefinedTaskId) || null;
  const name = predef ? '<a class="sched-name" href="predefined-task-detail.html?id=' + encodeURIComponent(binding.predefinedTaskId) + '">' +
      esc(predef.name) + '</a>'
    : '<span class="mono" title="' + esc(binding.predefinedTaskId) + '">' + esc(binding.predefinedTaskId) + '</span>';
  const link = 'trigger-task-detail.html?triggerId=' + encodeURIComponent(state.id) + '&id=' + encodeURIComponent(binding.id);
  return '<div class="bind-item" data-binding-id="' + esc(binding.id) + '">' +
    '<div class="bind-head">' +
      name +
      (binding.enabled ? tag('已启用', 'green') : tag('已停用', 'gray')) +
      '<span class="sub">绑定 r' + esc(binding.revision) + '</span>' +
      '<span class="sched-acts">' +
        '<button type="button" class="btn sm" data-act="binding-toggle" data-id="' + esc(binding.id) + '">' + (binding.enabled ? '停用' : '启用') + '</button>' +
        '<button type="button" class="btn sm" data-act="binding-unbind" data-id="' + esc(binding.id) + '">解绑</button>' +
        '<button type="button" class="btn sm" data-act="binding-execute" data-id="' + esc(binding.id) + '">立即执行</button>' +
        '<a class="btn sm" href="' + link + '">查看执行记录</a>' +
      '</span>' +
    '</div>' +
    '<div class="sched-item-meta">' +
      (predef
        ? '<span class="sched-meta"><span class="sched-k">工作流</span>' + nameOrId(m.workflows, predef.workflowId) + '</span>' +
          '<span class="sched-meta"><span class="sched-k">Harness</span>' + nameOrId(m.harnesses, predef.harnessId) + '</span>'
        : '<span class="sched-meta sub">预定义任务未在当前列表中找到，显示原始 ID</span>') +
      '<span class="sched-meta"><span class="sched-k">绑定创建</span>' + esc(fmtInZone(binding.createdAt, state.trigger ? state.trigger.config.timezone : '')) + '</span>' +
    '</div>' +
  '</div>';
}

function bindingsHtml() {
  if (state.bindingsError) {
    return '<div class="notice warn">已绑定任务加载失败：' + esc(errorText(state.bindingsError)) +
      ' <button type="button" class="btn sm" data-act="bindings-retry">重试</button></div>';
  }
  if (!state.bindings.length) {
    return DF.empty({
      icon: 'calendar',
      title: '还没有绑定任务',
      html: '<div class="sub">在触发器里绑定预定义任务后，触发时才执行它；触发器周期对所有绑定生效。</div>',
      action: { id: 'tbind-empty', label: '绑定预定义任务', icon: 'plus', primary: true, act: 'bind-open' }
    });
  }
  const m = maps();
  return '<div class="bind-list" id="bindings-list">' + state.bindings.map(function (b) { return bindingRowHtml(b, m); }).join('') + '</div>';
}

function detailHtml() {
  const t = state.trigger;
  const tz = t.config ? t.config.timezone : '';
  return '<div id="trg-run-slot">' + (state.runNotice ? runNoticeHtml(state.runNotice) : '') + '</div>' +
    '<section class="card st-card">' +
      '<div class="st-info-head">' +
        '<div class="st-name-row"><h2 class="st-task-name">' + esc(t.name) + '</h2>' +
          (t.enabled ? tag('已启用', 'green') : tag('已停用', 'gray')) + '</div>' +
        '<div class="st-next-big"><span class="sched-k">下一次触发</span> <strong>' + esc(triggerNextFireText(t)) + '</strong></div>' +
      '</div>' +
      (t.enabled ? '' : '<div class="notice warn">触发器已停用：它当前及以后绑定的预定义任务都不会自动触发；仍可立即执行。</div>') +
      '<div class="st-kv">' +
        '<span class="st-k">周期</span><span class="st-v">' + esc(recurrenceSummary(t.config ? t.config.recurrence : {})) + '</span>' +
        '<span class="st-k">时区</span><span class="st-v">' + esc(tz || '—') + '</span>' +
        '<span class="st-k">更新时间</span><span class="st-v">' + esc(fmtInZone(t.updatedAt, tz)) + '</span>' +
        '<span class="st-k">创建时间</span><span class="st-v">' + esc(fmtInZone(t.createdAt, tz)) + '</span>' +
      '</div>' +
    '</section>' +
    '<section class="card st-card" id="bindings">' +
      '<div class="st-section-head"><h3>已绑定任务</h3>' +
        '<span class="sub">共 ' + state.bindings.length + ' 个绑定；只保存引用与启停，不覆盖预定义任务字段</span>' +
        '<button type="button" class="btn sm primary" id="tbind-add" data-act="bind-open">' + icon('plus', 13) + '绑定预定义任务</button>' +
      '</div>' +
      '<div class="notice">绑定与预定义任务的关系是多对多：同一个预定义任务可被多个触发器分别绑定，各绑定有独立的启停、revision 与执行记录。</div>' +
      bindingsHtml() +
    '</section>';
}

function renderHeader() {
  const acts = document.querySelector('.page-header .acts');
  const h1 = document.querySelector('.page-header h1');
  if (!state.trigger) { if (acts) acts.innerHTML = ''; return; }
  if (h1) h1.textContent = state.trigger.name;
  document.title = state.trigger.name + ' · AgentFlow';
  if (!acts) return;
  acts.innerHTML =
    '<button type="button" class="btn" id="trg-detail-edit">编辑</button>' +
    '<button type="button" class="btn" id="trg-detail-toggle">' + (state.trigger.enabled ? '停用' : '启用') + '</button>' +
    '<button type="button" class="btn danger" id="trg-detail-delete">删除</button>';
  document.getElementById('trg-detail-edit').onclick = editTrigger;
  document.getElementById('trg-detail-toggle').onclick = function () {
    toggleTrigger(state.trigger, function () { loadDetail(); });
  };
  document.getElementById('trg-detail-delete').onclick = function () {
    deleteTrigger(state.trigger, function (deleted) {
      if (deleted) location.href = 'triggers.html';
      else loadDetail();
    });
  };
}

function render() {
  if (!body) return;
  renderHeader();
  if (state.loading) {
    body.innerHTML = state.trigger ? detailHtml() : '<div class="loading">正在加载触发器…</div>';
    return;
  }
  if (state.error) {
    const noId = state.error.noId === true;
    const notFound = state.error.status === 404;
    const title = noId ? '缺少触发器 ID' : (notFound ? '触发器不存在或已删除' : '触发器加载失败');
    const message = noId ? '请从触发器列表进入详情。' : (notFound ? '请确认链接是否正确，或回到触发器列表重新选择。' : errorText(state.error));
    body.innerHTML = DF.empty({ icon: 'warn', title: title, html: '<div class="sub">' + esc(message) + '</div>' }) +
      '<div style="text-align:center;margin-top:8px">' +
        (noId || notFound ? '' : '<button type="button" class="btn sm" data-act="detail-retry">重试</button> ') +
        '<a class="btn" href="triggers.html">返回触发器列表</a>' +
      '</div>';
    return;
  }
  if (!state.trigger) return;
  body.innerHTML = detailHtml();
}

function loadDetail() {
  const seq = ++state.seq;
  if (!state.trigger) state.loading = true;
  state.error = null;
  state.bindingsError = null;
  renderHeader();
  render();
  return data.getTrigger(state.id).then(function (trigger) {
    if (seq !== state.seq) return;
    state.trigger = trigger;
    return Promise.allSettled([
      data.listAllTriggerTasks(state.id),
      data.listAllPredefinedTasks(),
      workflows.list({ limit: 200 }),
      API.list('harness', { limit: 200 })
    ]).then(function (results) {
      if (seq !== state.seq) return;
      if (results[0].status === 'fulfilled') state.bindings = results[0].value || [];
      else state.bindingsError = results[0].reason || new Error('已绑定任务加载失败');
      if (results[1].status === 'fulfilled') state.predefs = results[1].value || [];
      if (results[2].status === 'fulfilled' && results[2].value) state.wfItems = results[2].value.items || [];
      if (results[3].status === 'fulfilled' && results[3].value) state.harnesses = results[3].value.items || [];
      state.loading = false;
      state.error = null;
      render();
    });
  }).catch(function (err) {
    if (seq !== state.seq) return;
    state.loading = false;
    state.trigger = null;
    state.error = err;
    render();
  });
}

function editTrigger() {
  data.getTrigger(state.id).then(function (fresh) {
    openTriggerForm(fresh, { onSaved: function () { loadDetail(); } });
  }).catch(function (err) {
    DF.toast(errorText(err), 'err');
    loadDetail();
  });
}

function findBinding(id) {
  return state.bindings.find(function (b) { return b.id === id; }) || null;
}

function taskNameOf(binding) {
  const predef = state.predefs.find(function (p) { return p.id === binding.predefinedTaskId; });
  return predef ? predef.name : binding.predefinedTaskId;
}

function toggleBinding(binding) {
  const next = !binding.enabled;
  const run = function () {
    data.setTriggerTaskEnabled(binding.id, binding.revision, next).then(function () {
      DF.toast(next ? '绑定已启用' : '绑定已停用', 'ok');
      loadDetail();
    }).catch(function (err) { DF.toast(errorText(err), 'err'); });
  };
  if (next) { run(); return; }
  DF.modal.confirm({
    title: '停用绑定',
    html: '停用「' + esc(taskNameOf(binding)) + '」这个绑定后，不会再为它创建新的自动执行记录；' +
      '<b>不会取消已建档的执行或已启动的运行</b>，同一触发器的其他绑定不受影响。',
    okText: '停用'
  }).then(function (ok) { if (ok) run(); });
}

function unbind(binding) {
  DF.modal.confirm({
    title: '解绑预定义任务',
    danger: true,
    okText: '解绑',
    html: '解绑「' + esc(taskNameOf(binding)) + '」？<br><b>会删除该绑定的自动执行记录</b>；不删除预定义任务或触发器，也不取消已启动运行。'
  }).then(function (ok) {
    if (!ok) return;
    data.deleteTriggerTask(binding.id, binding.revision).then(function () {
      DF.toast('已解绑', 'ok');
      loadDetail();
    }).catch(function (err) {
      DF.toast(errorText(err), 'err');
      loadDetail();
    });
  });
}

function openBind() {
  data.listAllPredefinedTasks().then(function (tasks) {
    state.predefs = tasks || [];
    const bound = new Set(state.bindings.map(function (b) { return b.predefinedTaskId; }));
    openTriggerBindModal({
      triggerId: state.id,
      predefTasks: state.predefs,
      boundIds: bound,
      onDone: function () { loadDetail(); }
    });
  }).catch(function (err) {
    DF.toast(errorText(err), 'err');
  });
}

function onBodyClick(e) {
  const el = e.target.closest('[data-act]');
  if (!el || !body.contains(el)) return;
  const act = el.getAttribute('data-act');
  const id = el.getAttribute('data-id');
  if (act === 'bind-open') { openBind(); return; }
  if (act === 'detail-retry') { loadDetail(); return; }
  if (act === 'bindings-retry') { loadDetail(); return; }
  const binding = id ? findBinding(id) : null;
  if (!binding) return;
  if (act === 'binding-toggle') toggleBinding(binding);
  if (act === 'binding-unbind') unbind(binding);
  if (act === 'binding-execute') {
    openExecuteDialog({
      bindingId: binding.id,
      taskName: taskNameOf(binding),
      onSuccess: function (runId) {
        state.runNotice = runId;
        render();
        const notice = document.getElementById('run-created-notice');
        if (notice && notice.scrollIntoView) notice.scrollIntoView({ block: 'center' });
      }
    });
  }
}

function init() {
  body = DF.renderShell({
    pendingCount: 0,
    active: 'triggers',
    breadcrumb: [{ label: '运行与运营' }, { label: '触发器', href: 'triggers.html' }, { label: '详情' }],
    title: '触发器详情',
    subtitle: '触发器信息与已绑定任务；执行记录与立即执行在绑定详情里',
    actions: ''
  });
  body.addEventListener('click', onBodyClick);

  if (!state.id) {
    state.loading = false;
    state.error = { noId: true };
    render();
    return;
  }
  loadDetail();
}

init();
