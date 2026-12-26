/**
 * 计划任务列表（CMP-schedules）
 *
 * 数据源：API-78 GET /api/v1/scheduled-tasks（triggerId/workflowId/enabled + limit/offset）。
 * 关联名称用已加载的触发器/工作流/Harness 列表按 ID 联查；没有名称就显示 ID。
 */

import { DF } from '../ui.js';
import { API } from '../api.js';
import { createWorkflowData } from '../workflow/data.js';
import { createScheduleData, errorText } from '../schedule/data.js';
import { taskNextFireText, formatZoned } from '../schedule/model.js';
import { openTaskForm } from '../schedule/task-form.js';
import { openExecuteDialog, runNoticeHtml } from '../schedule/execute.js';
import { createLaunchPrefs } from '../run/launch-prefs.js';

const { esc, icon, tag } = DF;
const data = createScheduleData();
const workflows = createWorkflowData();
const PAGE_SIZE = 50;

function browserStorage() { try { return window.localStorage; } catch { return null; } }
const prefs = createLaunchPrefs(browserStorage());

const state = {
  items: [],
  total: 0,
  limit: PAGE_SIZE,
  offset: 0,
  filters: { triggerId: '', workflowId: '', enabled: '' },
  triggers: [],
  wfItems: [],
  harnesses: [],
  refsError: false,
  loading: true,
  error: null,
  seq: 0,
  runNotice: null
};
let body = null;

function refName(map, id, cls) {
  const item = map.get(id);
  if (item && item.name) return esc(item.name);
  return '<span class="mono' + (cls ? ' ' + cls : '') + '" title="' + esc(id || '') + '">' + esc(id || '—') + '</span>';
}

function maps() {
  return {
    triggers: new Map(state.triggers.map(function (t) { return [t.id, t]; })),
    workflows: new Map(state.wfItems.map(function (w) { return [w.id, w]; })),
    harnesses: new Map(state.harnesses.map(function (h) { return [h.id, h]; }))
  };
}

function fmtUpdated(iso, tz) {
  if (!iso) return '—';
  return tz ? formatZoned(iso, tz) : String(iso).slice(0, 16).replace('T', ' ');
}

function optionHtml(value, label, selected) {
  return '<option value="' + esc(value) + '"' + (selected ? ' selected' : '') + '>' + esc(label) + '</option>';
}

function filterHtml() {
  const triggerOptions = state.triggers.slice().sort(function (a, b) { return String(a.name).localeCompare(String(b.name), 'zh'); });
  const workflowOptions = state.wfItems.slice().sort(function (a, b) { return String(a.name).localeCompare(String(b.name), 'zh'); });
  return '<div class="sched-toolbar">' +
    '<label class="sched-field"><span class="sched-k">触发器</span><select class="inp" id="st-trigger-filter">' +
      optionHtml('', '全部触发器', state.filters.triggerId === '') +
      triggerOptions.map(function (t) { return optionHtml(t.id, t.name, t.id === state.filters.triggerId); }).join('') +
    '</select></label>' +
    '<label class="sched-field"><span class="sched-k">工作流</span><select class="inp" id="st-workflow-filter">' +
      optionHtml('', '全部工作流', state.filters.workflowId === '') +
      workflowOptions.map(function (w) { return optionHtml(w.id, w.name, w.id === state.filters.workflowId); }).join('') +
    '</select></label>' +
    '<label class="sched-field"><span class="sched-k">状态</span><select class="inp" id="st-enabled">' +
      optionHtml('', '全部状态', state.filters.enabled === '') +
      optionHtml('true', '已启用', state.filters.enabled === 'true') +
      optionHtml('false', '已停用', state.filters.enabled === 'false') +
    '</select></label>' +
    '<span class="sp"></span>' +
    '<span class="sub">按更新时间倒序 · 仅支持以上筛选，无关键字搜索</span>' +
    '<button type="button" class="btn sm" data-act="refresh">' + icon('refresh', 13) + '刷新</button>' +
  '</div>';
}

function rowHtml(task, m) {
  const trigger = m.triggers.get(task.triggerId) || null;
  const tz = trigger && trigger.config ? trigger.config.timezone : '';
  return '<div class="sched-item st-item" data-id="' + esc(task.id) + '">' +
    '<div class="sched-item-head">' +
      '<a class="sched-name rowlink" href="scheduled-task-detail.html?id=' + encodeURIComponent(task.id) + '">' + esc(task.name) + '</a>' +
      (task.enabled ? tag('已启用', 'green') : tag('已停用', 'gray')) +
      '<span class="sched-acts">' +
        '<button type="button" class="btn sm" data-act="execute" data-id="' + esc(task.id) + '">立即执行</button>' +
        '<button type="button" class="btn sm" data-act="edit" data-id="' + esc(task.id) + '">编辑</button>' +
        '<a class="btn sm" href="scheduled-task-detail.html?id=' + encodeURIComponent(task.id) + '#executions">执行记录</a>' +
        '<button type="button" class="btn sm" data-act="more" data-id="' + esc(task.id) + '">更多 ▾</button>' +
      '</span>' +
    '</div>' +
    '<div class="sched-item-meta">' +
      '<span class="sched-meta"><span class="sched-k">触发器</span>' + refName(m.triggers, task.triggerId) + '</span>' +
      '<span class="sched-meta"><span class="sched-k">工作流</span>' + refName(m.workflows, task.workflowId) + '</span>' +
      '<span class="sched-meta"><span class="sched-k">Harness</span>' + refName(m.harnesses, task.harnessId) + '</span>' +
      '<span class="sched-meta"><span class="sched-k">工作区</span><span class="mono sched-path" title="' + esc(task.workspacePath) + '">' + esc(task.workspacePath) + '</span></span>' +
      '<span class="sched-meta"><span class="sched-k">下一次自动触发</span>' + esc(taskNextFireText(task, trigger)) + '</span>' +
      '<span class="sched-meta"><span class="sched-k">更新时间</span>' + esc(fmtUpdated(task.updatedAt, tz)) + '</span>' +
    '</div>' +
  '</div>';
}

function pagerHtml() {
  const from = state.total ? state.offset + 1 : 0;
  const to = Math.min(state.offset + state.items.length, state.total);
  return '<div class="sched-pager" id="st-pager">' +
    '<span>共 ' + state.total + ' 条' + (state.total ? ' · 第 ' + from + '–' + to + ' 条' : '') + '</span>' +
    '<button type="button" class="btn sm" data-act="prev"' + (state.offset <= 0 ? ' disabled' : '') + '>上一页</button>' +
    '<button type="button" class="btn sm" data-act="next"' + (state.offset + state.items.length >= state.total ? ' disabled' : '') + '>下一页</button>' +
    '</div>';
}

function renderBody() {
  if (!body) return;
  if (state.loading && !state.items.length) {
    body.innerHTML = '<div class="loading">正在加载计划任务…</div>';
    return;
  }
  if (state.error) {
    body.innerHTML = '<div class="notice warn">计划任务列表加载失败：' + esc(errorText(state.error)) +
      ' <button type="button" class="btn sm" data-act="retry">重试</button></div>';
    return;
  }
  const m = maps();
  const notice = state.runNotice ? runNoticeHtml(state.runNotice) : '';
  const toolbar = filterHtml();
  const refsWarn = state.refsError
    ? '<div class="notice warn">部分关联名称加载失败：查不到的触发器/工作流/Harness 已显示原始 ID。</div>'
    : '';
  let content;
  if (!state.items.length) {
    const hasFilter = Boolean(state.filters.triggerId || state.filters.workflowId || state.filters.enabled);
    content = DF.empty({
      icon: 'calendar',
      title: hasFilter ? '没有符合筛选的计划任务' : '还没有计划任务',
      html: '<div class="sub">计划任务把一个触发器绑定到工作流、Harness、工作区与 intent 模板。</div>',
      action: { id: 'st-empty-add', label: '新建计划任务', icon: 'plus', primary: true, act: 'add' }
    });
  } else {
    content = '<div class="sched-list" id="st-list">' + state.items.map(function (task) { return rowHtml(task, m); }).join('') + '</div>' + pagerHtml();
  }
  body.innerHTML = '<div id="st-run-slot">' + notice + '</div>' + refsWarn + toolbar + content;
}

async function loadRefs() {
  const results = await Promise.allSettled([
    data.listTriggers({ limit: 200 }),
    workflows.list({ limit: 200 }),
    API.list('harness', { limit: 200 })
  ]);
  if (results[0].status === 'fulfilled' && results[0].value) {
    state.triggers = Array.isArray(results[0].value.items) ? results[0].value.items : [];
  }
  if (results[1].status === 'fulfilled' && results[1].value) {
    state.wfItems = Array.isArray(results[1].value.items) ? results[1].value.items : [];
  }
  if (results[2].status === 'fulfilled' && results[2].value) {
    state.harnesses = Array.isArray(results[2].value.items) ? results[2].value.items : [];
  }
  state.refsError = results.some(function (r) { return r.status === 'rejected'; });
}

function load(reset) {
  if (reset) state.offset = 0;
  const seq = ++state.seq;
  state.loading = true;
  state.error = null;
  renderBody();
  const params = { limit: state.limit, offset: state.offset };
  if (state.filters.triggerId) params.triggerId = state.filters.triggerId;
  if (state.filters.workflowId) params.workflowId = state.filters.workflowId;
  if (state.filters.enabled !== '') params.enabled = state.filters.enabled;
  return data.listTasks(params).then(function (page) {
    if (seq !== state.seq) return null;
    state.items = Array.isArray(page.items) ? page.items : [];
    state.total = Number(page.total) || 0;
    state.limit = Number(page.limit) || PAGE_SIZE;
    state.offset = Number(page.offset) || 0;
    return loadRefs().then(function () {
      if (seq !== state.seq) return;
      state.loading = false;
      state.error = null;
      if (!state.items.length && state.total > 0 && state.offset > 0) {
        state.offset = Math.max(0, state.offset - state.limit);
        load(false);
        return;
      }
      renderBody();
    });
  }).catch(function (err) {
    if (seq !== state.seq) return;
    state.loading = false;
    state.error = err;
    renderBody();
  });
}

function findTask(id) {
  return state.items.find(function (t) { return t.id === id; }) || null;
}

function openCreate() {
  openTaskForm({
    task: null,
    triggers: state.triggers,
    workflows: state.wfItems,
    harnesses: state.harnesses,
    prefs: prefs,
    onSaved: function () { load(true); }
  });
}

function openEdit(id) {
  data.getTask(id).then(function (detail) {
    openTaskForm({
      task: detail,
      triggers: state.triggers,
      workflows: state.wfItems,
      harnesses: state.harnesses,
      prefs: prefs,
      onSaved: function () { load(false); }
    });
  }).catch(function (err) {
    DF.toast(errorText(err), 'err');
    load(false);
  });
}

function toggleTask(task) {
  const next = !task.enabled;
  const run = function () {
    data.setTaskEnabled(task.id, task.revision, next).then(function () {
      DF.toast(next ? '计划任务已启用' : '计划任务已停用', 'ok');
      load(false);
    }).catch(function (err) { DF.toast(errorText(err), 'err'); });
  };
  if (next) { run(); return; }
  DF.modal.confirm({
    title: '停用计划任务',
    html: '停用「' + esc(task.name) + '」后，它不会再自动发起新运行；<b>已有运行不受影响</b>，触发器和其他任务也不受影响。',
    okText: '停用'
  }).then(function (ok) { if (ok) run(); });
}

function deleteTask(task) {
  DF.modal.confirm({
    title: '删除计划任务',
    danger: true,
    okText: '删除',
    html: '删除「' + esc(task.name) + '」及其自动执行记录？<br><b>不会取消已启动或等待中的运行</b>，已有运行仍可在「运行实例」中找到。'
  }).then(function (ok) {
    if (!ok) return;
    data.deleteTask(task.id, task.revision).then(function () {
      DF.toast('已删除计划任务', 'ok');
      load(false);
    }).catch(function (err) {
      DF.toast(errorText(err), 'err');
      load(false);
    });
  });
}

function moreMenu(task, anchor) {
  const rect = anchor.getBoundingClientRect();
  DF.menu([
    { label: task.enabled ? '停用' : '启用', onClick: function () { toggleTask(task); } },
    { label: '删除', icon: 'trash', danger: true, onClick: function () { deleteTask(task); } }
  ], rect.left, rect.bottom + 6);
}

function onBodyClick(e) {
  const el = e.target.closest('[data-act]');
  if (!el || !body.contains(el)) return;
  const act = el.getAttribute('data-act');
  const id = el.getAttribute('data-id');
  if (act === 'add') { openCreate(); return; }
  if (act === 'refresh' || act === 'retry') { load(false); return; }
  if (act === 'prev') { state.offset = Math.max(0, state.offset - state.limit); load(false); return; }
  if (act === 'next') { state.offset = state.offset + state.limit; load(false); return; }
  const task = id ? findTask(id) : null;
  if (!task) return;
  if (act === 'edit') openEdit(task.id);
  if (act === 'execute') openExecuteDialog(task, { onSuccess: function (runId) {
    state.runNotice = runId;
    renderBody();
    var notice = document.getElementById('run-created-notice');
    if (notice && notice.scrollIntoView) notice.scrollIntoView({ block: 'center' });
  } });
  if (act === 'more') moreMenu(task, el);
  if (act === 'toggle') toggleTask(task);
  if (act === 'delete') deleteTask(task);
}

function onBodyChange(e) {
  if (!e.target || !e.target.id) return;
  if (e.target.id === 'st-trigger-filter') { state.filters.triggerId = e.target.value; load(true); }
  if (e.target.id === 'st-workflow-filter') { state.filters.workflowId = e.target.value; load(true); }
  if (e.target.id === 'st-enabled') { state.filters.enabled = e.target.value; load(true); }
}

function init() {
  body = DF.renderShell({
    pendingCount: 0,
    active: 'scheduled-tasks',
    breadcrumb: [{ label: '运行与运营' }, { label: '计划任务' }],
    title: '计划任务',
    subtitle: '把触发器绑定到工作流、Harness、工作区与 intent 模板；到期自动发起运行',
    actions: '<button class="btn primary" id="st-add">' + icon('plus', 14) + '新建计划任务</button>'
  });
  document.getElementById('st-add').addEventListener('click', openCreate);
  body.addEventListener('click', onBodyClick);
  body.addEventListener('change', onBodyChange);
  load(true);
}

init();
