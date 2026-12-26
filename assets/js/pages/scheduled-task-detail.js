/**
 * 计划任务详情（CMP-schedules）
 *
 * 展示 ScheduledTaskView 的完整 intentTemplate 与自动执行记录（API-84）。
 * 自动执行记录只到「运行是否创建成功」；运行状态与结果打开现有运行详情。
 */

import { DF } from '../ui.js';
import { API } from '../api.js';
import { createWorkflowData } from '../workflow/data.js';
import {
  createScheduleData,
  errorText,
  EXECUTION_STATE,
  ACTIVE_EXECUTION_STATES
} from '../schedule/data.js';
import {
  taskNextFireText,
  formatZoned,
  formatZonedWithZone,
  previewIntent
} from '../schedule/model.js';
import { openTaskForm } from '../schedule/task-form.js';
import { openExecuteDialog, runNoticeHtml } from '../schedule/execute.js';
import { createLaunchPrefs } from '../run/launch-prefs.js';

const { esc, icon, tag } = DF;
const data = createScheduleData();
const workflows = createWorkflowData();

function browserStorage() { try { return window.localStorage; } catch { return null; } }
const prefs = createLaunchPrefs(browserStorage());

const state = {
  id: DF.qs('id') || '',
  task: null,
  trigger: null,
  triggers: [],
  wfItems: [],
  harnesses: [],
  loading: true,
  error: null,
  seq: 0,
  execSeq: 0,
  exec: { items: [], total: 0, limit: 50, offset: 0, loading: true, error: null },
  pollTimer: null,
  runNotice: null
};
let body = null;

const EXEC_TONE = { pending: 'orange', starting: 'blue', started: 'green', failed: 'red' };

function stopPoll() {
  if (state.pollTimer) { clearTimeout(state.pollTimer); state.pollTimer = null; }
}

function schedulePoll() {
  stopPoll();
  const active = state.exec.items.some(function (ex) { return ACTIVE_EXECUTION_STATES.indexOf(ex.state) >= 0; });
  if (!active) return;
  state.pollTimer = setTimeout(function () {
    state.pollTimer = null;
    if (!state.task || state.id !== state.task.id) return;
    loadExecutions(false);
  }, 3000);
}

function nameOf(list, id) {
  const hit = list.find(function (item) { return item.id === id; });
  return hit && hit.name ? hit.name : null;
}

function refHtml(name, id) {
  if (name) return esc(name);
  return '<span class="mono" title="' + esc(id || '') + '">' + esc(id || '—') + '</span>';
}

function zoneOf() {
  return state.trigger && state.trigger.config ? state.trigger.config.timezone : '';
}

function fmtInZone(iso) {
  if (!iso) return '—';
  const tz = zoneOf();
  return tz ? formatZoned(iso, tz) : String(iso).slice(0, 16).replace('T', ' ');
}

function macroLegendHtml() {
  return '<div class="st-macro-title">可用宏（大小写敏感、无空格；其他 {{...}} 原样保留）</div>' +
    '<table class="st-macro-table"><tbody>' +
      '<tr><td><code>{{date}}</code></td><td>触发时区本地日期 <code>YYYY-MM-DD</code></td></tr>' +
      '<tr><td><code>{{time}}</code></td><td>触发时区本地时间 <code>HH:mm:ss</code></td></tr>' +
      '<tr><td><code>{{datetime}}</code></td><td>带时区偏移的 ISO 时间 <code>YYYY-MM-DDTHH:mm:ss+08:00</code></td></tr>' +
      '<tr><td><code>{{workspacePath}}</code></td><td>任务的工作区路径原值</td></tr>' +
    '</tbody></table>';
}

function intentSectionHtml(task) {
  const tz = zoneOf();
  let previewHtml;
  if (tz) {
    const text = previewIntent(task.intentTemplate, {
      timeZone: tz,
      at: new Date(),
      workspacePath: task.workspacePath
    });
    previewHtml =
      '<details class="st-preview" id="st-preview"><summary>本地预览 <span class="sub">仅预览，最终以后端渲染为准</span></summary>' +
        '<div class="sub">按触发时区 ' + esc(tz) + ' 与当前时间预览；不写回模板。</div>' +
        '<pre id="st-preview-text">' + esc(text) + '</pre>' +
      '</details>';
  } else {
    previewHtml = '<div class="hint">触发器不可用，无法按触发时区本地预览。</div>';
  }
  return '<section class="card st-card">' +
    '<div class="st-section-head"><h3>Intent 模板</h3><span class="sub">原文保存；四个宏由后端在触发或手动执行时渲染</span></div>' +
    '<pre class="st-intent" id="st-intent">' + esc(task.intentTemplate) + '</pre>' +
    macroLegendHtml() +
    previewHtml +
  '</section>';
}

function executionMeta(ex, tz) {
  const parts = [];
  parts.push('<span class="sched-meta"><span class="sched-k">记录创建</span>' + esc(tz ? formatZoned(ex.createdAt, tz) : String(ex.createdAt || '—').slice(0, 16).replace('T', ' ')) + '</span>');
  if (ex.startedAt) parts.push('<span class="sched-meta"><span class="sched-k">启动时间</span>' + esc(tz ? formatZoned(ex.startedAt, tz) : String(ex.startedAt).slice(0, 16).replace('T', ' ')) + '</span>');
  return '<div class="ex-meta">' + parts.join('') + '</div>';
}

function executionRowHtml(ex) {
  const tz = zoneOf();
  const stateLabel = EXECUTION_STATE[ex.state] || ex.state || '未知状态';
  const scheduled = tz ? formatZonedWithZone(ex.scheduledFor, tz) : String(ex.scheduledFor || '—');
  const tone = EXEC_TONE[ex.state] || 'gray';
  const runId = ex.runId;
  const runLink = runId
    ? '<a class="btn sm" data-open-run href="instance-detail.html?id=' + encodeURIComponent(runId) + '" title="' + esc(runId) + '">打开运行</a>'
    : '';
  let errorHtml = '';
  if (ex.error) {
    errorHtml = '<div class="ex-error" data-error-code="' + esc(ex.error.code || '') + '">' +
      '<span class="ex-error-label">启动失败：</span>' + esc(ex.error.message || '未知错误') +
      ' <span class="mono sub">' + esc(ex.error.code || '') + '</span></div>';
  }
  let unknownHtml = '';
  if (ex.error && ex.error.code === 'start_unknown') {
    unknownHtml = '<div class="ex-unknown">启动结果无法确认：<b>可能已创建运行</b>，请到运行列表核对或使用手动执行兜底。</div>';
  }
  let startedHtml = '';
  if (ex.state === 'started') {
    startedHtml = '<div class="ex-started-note sub">运行已创建，<b>不等于运行完成</b>；状态与结果请打开运行查看。</div>';
  }
  return '<div class="ex-item" data-state="' + esc(ex.state) + '" data-id="' + esc(ex.id) + '">' +
    '<div class="ex-item-head">' +
      tag(stateLabel, tone) +
      '<span class="ex-time"><span class="sched-k">预定触发</span> ' + esc(scheduled) + '</span>' +
      '<span class="ex-attempts"><span class="sched-k">尝试</span> ' + esc(ex.attempts) + ' 次</span>' +
      '<span class="ex-acts">' + runLink + '</span>' +
    '</div>' +
    executionMeta(ex, tz) +
    errorHtml + unknownHtml + startedHtml +
  '</div>';
}

function execPagerHtml() {
  const from = state.exec.total ? state.exec.offset + 1 : 0;
  const to = Math.min(state.exec.offset + state.exec.items.length, state.exec.total);
  return '<div class="sched-pager" id="st-exec-pager">' +
    '<span>共 ' + state.exec.total + ' 条' + (state.exec.total ? ' · 第 ' + from + '–' + to + ' 条' : '') + '</span>' +
    '<button type="button" class="btn sm" data-act="exec-prev"' + (state.exec.offset <= 0 ? ' disabled' : '') + '>上一页</button>' +
    '<button type="button" class="btn sm" data-act="exec-next"' + (state.exec.offset + state.exec.items.length >= state.exec.total ? ' disabled' : '') + '>下一页</button>' +
    '</div>';
}

function execHtml() {
  const e = state.exec;
  let content;
  if (e.loading && !e.items.length) {
    content = '<div class="loading">正在加载自动执行记录…</div>';
  } else if (e.error) {
    content = '<div class="notice warn">自动执行记录加载失败：' + esc(errorText(e.error)) +
      ' <button type="button" class="btn sm" data-act="exec-retry">重试</button></div>';
  } else if (!e.items.length) {
    content = DF.empty({
      icon: 'play',
      title: '暂无自动执行记录',
      html: '<div class="sub">到点触发后会出现在这里；<b>立即执行不会出现在此列表</b>。</div>'
    });
  } else {
    const waiting = e.items.some(function (ex) { return ACTIVE_EXECUTION_STATES.indexOf(ex.state) >= 0; });
    content = (waiting ? '<div class="hint st-waiting">有记录正在等待启动结果：每 3 秒自动刷新，结束后停止。</div>' : '') +
      '<div class="ex-list" id="st-exec-list">' + e.items.map(executionRowHtml).join('') + '</div>' + execPagerHtml();
  }
  return content;
}

function infoRow(k, v) {
  return '<span class="st-k">' + esc(k) + '</span><span class="st-v">' + v + '</span>';
}

function detailHtml() {
  const task = state.task;
  const trigger = state.trigger;
  const wfName = nameOf(state.wfItems, task.workflowId);
  const hName = nameOf(state.harnesses, task.harnessId);
  const triggerName = trigger && trigger.name ? trigger.name : nameOf(state.triggers, task.triggerId);
  const notice = state.runNotice ? runNoticeHtml(state.runNotice) : '';
  return '<div id="st-run-slot">' + notice + '</div>' +
    '<section class="card st-card">' +
      '<div class="st-info-head">' +
        '<div class="st-name-row"><h2 class="st-task-name">' + esc(task.name) + '</h2>' +
          (task.enabled ? tag('已启用', 'green') : tag('已停用', 'gray')) + '</div>' +
        '<div class="st-next-big"><span class="sched-k">下一次自动触发</span> <strong>' + esc(taskNextFireText(task, trigger)) + '</strong></div>' +
      '</div>' +
      '<div class="st-kv">' +
        infoRow('触发器', refHtml(triggerName, task.triggerId)) +
        infoRow('工作流', refHtml(wfName, task.workflowId)) +
        infoRow('Harness', refHtml(hName, task.harnessId)) +
        infoRow('工作区', '<span class="mono st-workspace">' + esc(task.workspacePath) + '</span>') +
        infoRow('更新时间', esc(fmtInZone(task.updatedAt))) +
        infoRow('创建时间', esc(fmtInZone(task.createdAt))) +
      '</div>' +
    '</section>' +
    intentSectionHtml(task) +
    '<section class="card st-card" id="executions">' +
      '<div class="st-section-head"><h3>自动执行记录</h3>' +
        '<span class="sub">只记录自动触发是否成功创建运行；运行状态与最终结果请打开运行查看</span>' +
        '<button type="button" class="btn sm" data-act="exec-refresh">' + icon('refresh', 13) + '刷新</button>' +
      '</div>' +
      '<div class="notice">自动执行记录只到「运行是否创建成功」；它不表示运行完成。<b>立即执行不会写入此列表</b>。</div>' +
      execHtml() +
    '</section>';
}

function renderHeader() {
  const acts = document.querySelector('.page-header .acts');
  const h1 = document.querySelector('.page-header h1');
  if (!state.task) {
    if (acts) acts.innerHTML = '';
    return;
  }
  if (h1) h1.textContent = state.task.name;
  document.title = state.task.name + ' · AgentFlow';
  if (!acts) return;
  acts.innerHTML =
    '<button type="button" class="btn" id="st-detail-edit">编辑</button>' +
    '<button type="button" class="btn" id="st-detail-toggle">' + (state.task.enabled ? '停用' : '启用') + '</button>' +
    '<button type="button" class="btn primary" id="st-detail-execute">立即执行</button>' +
    '<button type="button" class="btn danger" id="st-detail-delete">删除</button>';
  document.getElementById('st-detail-edit').onclick = openEdit;
  document.getElementById('st-detail-toggle').onclick = toggleTask;
  document.getElementById('st-detail-execute').onclick = executeTask;
  document.getElementById('st-detail-delete').onclick = deleteTask;
}

function render() {
  if (!body) return;
  renderHeader();
  if (state.loading) {
    body.innerHTML = state.task ? detailHtml() : '<div class="loading">正在加载计划任务…</div>';
    return;
  }
  if (state.error) {
    const noId = state.error.noId === true;
    const notFound = state.error.status === 404;
    const title = noId ? '缺少计划任务 ID' : (notFound ? '计划任务不存在或已删除' : '计划任务加载失败');
    const message = noId ? '请从计划任务列表进入详情。' : (notFound ? '请确认链接是否正确，或回到计划任务列表重新选择。' : errorText(state.error));
    body.innerHTML = DF.empty({
      icon: 'warn',
      title: title,
      html: '<div class="sub">' + esc(message) + '</div>'
    }) +
    '<div style="text-align:center;margin-top:8px">' +
      (noId || notFound ? '' : '<button type="button" class="btn sm" data-act="detail-retry">重试</button> ') +
      '<a class="btn" href="scheduled-tasks.html">返回计划任务列表</a>' +
    '</div>';
    return;
  }
  if (!state.task) return;
  body.innerHTML = detailHtml();
}

function loadExecutions(reset) {
  if (reset) state.exec.offset = 0;
  const seq = ++state.execSeq;
  stopPoll();
  state.exec.loading = true;
  state.exec.error = null;
  render();
  return data.listExecutions(state.id, { limit: state.exec.limit, offset: state.exec.offset }).then(function (page) {
    if (seq !== state.execSeq) return;
    state.exec.items = Array.isArray(page.items) ? page.items : [];
    state.exec.total = Number(page.total) || 0;
    state.exec.limit = Number(page.limit) || 50;
    state.exec.offset = Number(page.offset) || 0;
    state.exec.loading = false;
    state.exec.error = null;
    if (!state.exec.items.length && state.exec.total > 0 && state.exec.offset > 0) {
      state.exec.offset = Math.max(0, state.exec.offset - state.exec.limit);
      loadExecutions(false);
      return;
    }
    render();
    schedulePoll();
  }).catch(function (err) {
    if (seq !== state.execSeq) return;
    state.exec.loading = false;
    state.exec.error = err;
    render();
  });
}

function loadDetail() {
  const seq = ++state.seq;
  if (!state.task) state.loading = true;
  state.error = null;
  render();
  return data.getTask(state.id).then(function (task) {
    if (seq !== state.seq) return;
    return Promise.allSettled([
      data.listTriggers({ limit: 200 }),
      workflows.list({ limit: 200 }),
      API.list('harness', { limit: 200 })
    ]).then(function (results) {
      if (seq !== state.seq) return;
      state.task = task;
      if (results[0].status === 'fulfilled' && results[0].value) {
        state.triggers = Array.isArray(results[0].value.items) ? results[0].value.items : [];
      }
      if (results[1].status === 'fulfilled' && results[1].value) {
        state.wfItems = Array.isArray(results[1].value.items) ? results[1].value.items : [];
      }
      if (results[2].status === 'fulfilled' && results[2].value) {
        state.harnesses = Array.isArray(results[2].value.items) ? results[2].value.items : [];
      }
      state.trigger = state.triggers.find(function (t) { return t.id === task.triggerId; }) || null;
      const finish = function () {
        if (seq !== state.seq) return;
        state.loading = false;
        state.error = null;
        render();
        loadExecutions(true);
      };
      if (state.trigger) { finish(); return; }
      return data.getTrigger(task.triggerId).then(function (t) {
        if (seq !== state.seq) return;
        state.trigger = t;
      }).catch(function () {
        if (seq !== state.seq) return;
        state.trigger = null;
      }).then(finish);
    });
  }).catch(function (err) {
    if (seq !== state.seq) return;
    state.loading = false;
    state.task = null;
    state.trigger = null;
    state.error = err;
    stopPoll();
    render();
  });
}

function openEdit() {
  if (!state.task) return;
  openTaskForm({
    task: state.task,
    triggers: state.triggers,
    workflows: state.wfItems,
    harnesses: state.harnesses,
    prefs: prefs,
    onSaved: function () { loadDetail(); }
  });
}

function toggleTask() {
  if (!state.task) return;
  const task = state.task;
  const next = !task.enabled;
  const run = function () {
    data.setTaskEnabled(task.id, task.revision, next).then(function () {
      DF.toast(next ? '计划任务已启用' : '计划任务已停用', 'ok');
      loadDetail();
    }).catch(function (err) { DF.toast(errorText(err), 'err'); });
  };
  if (next) { run(); return; }
  DF.modal.confirm({
    title: '停用计划任务',
    html: '停用「' + esc(task.name) + '」后，它不会再自动发起新运行；<b>已有运行不受影响</b>，触发器和其他任务也不受影响。',
    okText: '停用'
  }).then(function (ok) { if (ok) run(); });
}

function deleteTask() {
  if (!state.task) return;
  const task = state.task;
  DF.modal.confirm({
    title: '删除计划任务',
    danger: true,
    okText: '删除',
    html: '删除「' + esc(task.name) + '」及其自动执行记录？<br><b>不会取消已启动或等待中的运行</b>，已有运行仍可在「运行实例」中找到。'
  }).then(function (ok) {
    if (!ok) return;
    data.deleteTask(task.id, task.revision).then(function () {
      stopPoll();
      location.href = 'scheduled-tasks.html';
    }).catch(function (err) {
      DF.toast(errorText(err), 'err');
    });
  });
}

function executeTask() {
  if (!state.task) return;
  openExecuteDialog(state.task, {
    onSuccess: function (runId) {
      state.runNotice = runId;
      render();
      const notice = document.getElementById('run-created-notice');
      if (notice && notice.scrollIntoView) notice.scrollIntoView({ block: 'center' });
    }
  });
}

function onBodyClick(e) {
  const el = e.target.closest('[data-act]');
  if (!el || !body.contains(el)) return;
  const act = el.getAttribute('data-act');
  if (act === 'detail-retry') { loadDetail(); return; }
  if (act === 'exec-refresh' || act === 'exec-retry') { loadExecutions(false); return; }
  if (act === 'exec-prev') { state.exec.offset = Math.max(0, state.exec.offset - state.exec.limit); loadExecutions(false); return; }
  if (act === 'exec-next') { state.exec.offset = state.exec.offset + state.exec.limit; loadExecutions(false); return; }
}

function init() {
  body = DF.renderShell({
    pendingCount: 0,
    active: 'scheduled-tasks',
    breadcrumb: [{ label: '运行与运营' }, { label: '计划任务', href: 'scheduled-tasks.html' }, { label: '详情' }],
    title: '计划任务详情',
    subtitle: 'Intent 模板与自动执行记录；运行状态请打开运行查看',
    actions: ''
  });
  body.addEventListener('click', onBodyClick);
  window.addEventListener('pagehide', stopPoll);

  if (!state.id) {
    state.loading = false;
    state.error = { noId: true };
    render();
    return;
  }
  loadDetail();
}

init();
