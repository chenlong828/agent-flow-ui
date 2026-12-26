/**
 * 预定义任务列表（CMP-schedules）
 *
 * 数据源：API-78 GET /api/v1/predefined-tasks（workflowId/harnessId 筛选 + limit/offset）。
 * 预定义任务不含 triggerId / enabled / 下次触发 / 执行记录；这些都属于触发器或绑定。
 */

import { DF } from '../ui.js';
import { API } from '../api.js';
import { createWorkflowData } from '../workflow/data.js';
import { createScheduleData, errorText } from '../schedule/data.js';
import { openPredefinedTaskForm } from '../schedule/predefined-task-form.js';
import { openReferenceConflict } from '../shared/reference-dialog.js';
import { createLaunchPrefs } from '../run/launch-prefs.js';

const { esc, icon } = DF;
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
  filters: { workflowId: '', harnessId: '' },
  wfItems: [],
  harnesses: [],
  refsError: false,
  loading: true,
  error: null,
  seq: 0
};
let body = null;

function optionHtml(value, label, selected) {
  return '<option value="' + esc(value) + '"' + (selected ? ' selected' : '') + '>' + esc(label) + '</option>';
}

function maps() {
  return {
    workflows: new Map(state.wfItems.map(function (w) { return [w.id, w]; })),
    harnesses: new Map(state.harnesses.map(function (h) { return [h.id, h]; }))
  };
}

function nameOrId(map, id) {
  const hit = map.get(id);
  if (hit && hit.name) return esc(hit.name);
  return '<span class="mono" title="' + esc(id || '') + '">' + esc(id || '—') + '</span>';
}

function fmtUpdated(task) {
  if (!task.updatedAt) return '—';
  return String(task.updatedAt).slice(0, 16).replace('T', ' ');
}

function filterHtml() {
  const workflowsSorted = state.wfItems.slice().sort(function (a, b) { return String(a.name).localeCompare(String(b.name), 'zh'); });
  const harnessesSorted = state.harnesses.slice().sort(function (a, b) { return String(a.name).localeCompare(String(b.name), 'zh'); });
  return '<div class="sched-toolbar">' +
    '<label class="sched-field"><span class="sched-k">工作流</span><select class="inp" id="pt-workflow-filter">' +
      optionHtml('', '全部工作流', state.filters.workflowId === '') +
      workflowsSorted.map(function (w) { return optionHtml(w.id, w.name, w.id === state.filters.workflowId); }).join('') +
    '</select></label>' +
    '<label class="sched-field"><span class="sched-k">Harness</span><select class="inp" id="pt-harness-filter">' +
      optionHtml('', '全部 Harness', state.filters.harnessId === '') +
      harnessesSorted.map(function (h) { return optionHtml(h.id, h.name, h.id === state.filters.harnessId); }).join('') +
    '</select></label>' +
    '<span class="sp"></span>' +
    '<span class="sub">按更新时间倒序 · 没有启停、触发器绑定或执行记录</span>' +
    '<button type="button" class="btn sm" data-act="refresh">' + icon('refresh', 13) + '刷新</button>' +
  '</div>';
}

function rowHtml(task, m) {
  return '<div class="sched-item pt-item" data-id="' + esc(task.id) + '">' +
    '<div class="sched-item-head">' +
      '<a class="sched-name rowlink" href="predefined-task-detail.html?id=' + encodeURIComponent(task.id) + '">' + esc(task.name) + '</a>' +
      '<span class="sched-acts">' +
        '<button type="button" class="btn sm" data-act="edit" data-id="' + esc(task.id) + '">编辑</button>' +
        '<button type="button" class="btn sm danger" data-act="delete" data-id="' + esc(task.id) + '">删除</button>' +
      '</span>' +
    '</div>' +
    '<div class="sched-item-meta">' +
      '<span class="sched-meta"><span class="sched-k">工作流</span>' + nameOrId(m.workflows, task.workflowId) + '</span>' +
      '<span class="sched-meta"><span class="sched-k">Harness</span>' + nameOrId(m.harnesses, task.harnessId) + '</span>' +
      '<span class="sched-meta"><span class="sched-k">工作区</span><span class="mono sched-path" title="' + esc(task.workspacePath) + '">' + esc(task.workspacePath) + '</span></span>' +
      '<span class="sched-meta"><span class="sched-k">更新时间</span>' + esc(fmtUpdated(task)) + '</span>' +
    '</div>' +
  '</div>';
}

function pagerHtml() {
  const from = state.total ? state.offset + 1 : 0;
  const to = Math.min(state.offset + state.items.length, state.total);
  return '<div class="sched-pager" id="pt-pager">' +
    '<span>共 ' + state.total + ' 条' + (state.total ? ' · 第 ' + from + '–' + to + ' 条' : '') + '</span>' +
    '<button type="button" class="btn sm" data-act="prev"' + (state.offset <= 0 ? ' disabled' : '') + '>上一页</button>' +
    '<button type="button" class="btn sm" data-act="next"' + (state.offset + state.items.length >= state.total ? ' disabled' : '') + '>下一页</button>' +
    '</div>';
}

function renderBody() {
  if (!body) return;
  if (state.loading && !state.items.length) {
    body.innerHTML = '<div class="loading">正在加载预定义任务…</div>';
    return;
  }
  if (state.error) {
    body.innerHTML = '<div class="notice warn">预定义任务列表加载失败：' + esc(errorText(state.error)) +
      ' <button type="button" class="btn sm" data-act="retry">重试</button></div>';
    return;
  }
  const m = maps();
  const refsWarn = state.refsError
    ? '<div class="notice warn">部分关联名称加载失败：查不到的工作流/Harness 已显示原始 ID。</div>'
    : '';
  const hasFilter = Boolean(state.filters.workflowId || state.filters.harnessId);
  let content;
  if (!state.items.length) {
    content = DF.empty({
      icon: 'calendar',
      title: hasFilter ? '没有符合筛选的预定义任务' : '还没有预定义任务',
      html: '<div class="sub">预定义任务保存工作流、Harness、工作区与 intent 模板；在触发器里绑定后才会被调度。</div>',
      action: { id: 'pt-empty-add', label: '新建预定义任务', icon: 'plus', primary: true, act: 'add' }
    });
  } else {
    content = '<div class="sched-list" id="pt-list">' + state.items.map(function (task) { return rowHtml(task, m); }).join('') + '</div>' + pagerHtml();
  }
  body.innerHTML = refsWarn + filterHtml() + content;
}

async function loadRefs() {
  const results = await Promise.allSettled([
    workflows.list({ limit: 200 }),
    API.list('harness', { limit: 200 })
  ]);
  if (results[0].status === 'fulfilled' && results[0].value) state.wfItems = results[0].value.items || [];
  if (results[1].status === 'fulfilled' && results[1].value) state.harnesses = results[1].value.items || [];
  state.refsError = results.some(function (r) { return r.status === 'rejected'; });
}

function load(reset) {
  if (reset) state.offset = 0;
  const seq = ++state.seq;
  state.loading = true;
  state.error = null;
  renderBody();
  const params = { limit: state.limit, offset: state.offset };
  if (state.filters.workflowId) params.workflowId = state.filters.workflowId;
  if (state.filters.harnessId) params.harnessId = state.filters.harnessId;
  return data.listPredefinedTasks(params).then(function (page) {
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
  openPredefinedTaskForm({
    task: null,
    workflows: state.wfItems,
    harnesses: state.harnesses,
    prefs: prefs,
    onSaved: function () { load(true); }
  });
}

function openEdit(id) {
  data.getPredefinedTask(id).then(function (detail) {
    openPredefinedTaskForm({
      task: detail,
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

function deleteTask(task) {
  DF.modal.confirm({
    title: '删除预定义任务',
    danger: true,
    okText: '删除',
    html: '删除「' + esc(task.name) + '」？<br>仍被任何触发器绑定时不能删除，<b>停用的绑定也算引用</b>；' +
      '删除不会取消已启动运行。'
  }).then(function (ok) {
    if (!ok) return;
    data.deletePredefinedTask(task.id, task.revision).then(function () {
      DF.toast('已删除预定义任务', 'ok');
      load(false);
    }).catch(function (err) {
      if (!openReferenceConflict(err)) DF.toast(errorText(err), 'err');
    });
  });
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
  if (act === 'delete') deleteTask(task);
}

function onBodyChange(e) {
  if (!e.target || !e.target.id) return;
  if (e.target.id === 'pt-workflow-filter') { state.filters.workflowId = e.target.value; load(true); }
  if (e.target.id === 'pt-harness-filter') { state.filters.harnessId = e.target.value; load(true); }
}

function init() {
  body = DF.renderShell({
    pendingCount: 0,
    active: 'predefined-tasks',
    breadcrumb: [{ label: '运行与运营' }, { label: '预定义任务' }],
    title: '预定义任务',
    subtitle: '可复用的任务定义：工作流、Harness、工作区与 intent 模板；在触发器中绑定后才会被调度',
    actions: '<button class="btn primary" id="pt-add">' + icon('plus', 14) + '新建预定义任务</button>'
  });
  document.getElementById('pt-add').addEventListener('click', openCreate);
  body.addEventListener('click', onBodyClick);
  body.addEventListener('change', onBodyChange);
  load(true);
}

init();
