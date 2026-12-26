/**
 * 预定义任务详情（CMP-schedules）
 *
 * 预定义任务可复用于多个触发器绑定；本页只显示定义与 intent 原文。
 * 启停、绑定与执行记录在触发器/绑定详情里，不在预定义任务上。
 */

import { DF } from '../ui.js';
import { API } from '../api.js';
import { createWorkflowData } from '../workflow/data.js';
import { createScheduleData, errorText } from '../schedule/data.js';
import { previewIntent } from '../schedule/model.js';
import { openPredefinedTaskForm } from '../schedule/predefined-task-form.js';
import { openReferenceConflict } from '../shared/reference-dialog.js';
import { createLaunchPrefs } from '../run/launch-prefs.js';
import { browserTimeZone, timeZoneOptionsHtml } from '../schedule/timezones.js';

const { esc } = DF;
const data = createScheduleData();
const workflows = createWorkflowData();

function browserStorage() { try { return window.localStorage; } catch { return null; } }
const prefs = createLaunchPrefs(browserStorage());

const state = {
  id: DF.qs('id') || '',
  task: null,
  wfItems: [],
  harnesses: [],
  loading: true,
  error: null,
  seq: 0
};
let body = null;

function fmtUpdated(iso) {
  if (!iso) return '—';
  return String(iso).slice(0, 16).replace('T', ' ');
}

function nameOrId(list, id) {
  const hit = list.find(function (item) { return item.id === id; });
  return hit && hit.name ? esc(hit.name) : '<span class="mono" title="' + esc(id || '') + '">' + esc(id || '—') + '</span>';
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
  return '<section class="card st-card">' +
    '<div class="st-section-head"><h3>Intent 模板</h3>' +
      '<span class="sub">原文保存；四个宏由后端在触发或手动执行时渲染</span></div>' +
    '<pre class="st-intent" id="st-intent">' + esc(task.intentTemplate) + '</pre>' +
    macroLegendHtml() +
    '<details class="st-preview" id="st-preview"><summary>本地预览 <span class="sub">仅预览，最终以后端渲染为准</span></summary>' +
      '<label class="stf-preview-zone"><span>预览时区</span> ' +
        '<select class="inp" id="st-preview-zone">' + timeZoneOptionsHtml(browserTimeZone()) + '</select></label>' +
      '<div class="sub">任务本身不含时区；实际渲染使用触发器的时区与触发时刻。这里只用于本地示意。</div>' +
      '<pre id="st-preview-text"></pre>' +
    '</details>' +
  '</section>';
}

function detailHtml() {
  const t = state.task;
  return '<section class="card st-card">' +
      '<div class="st-info-head">' +
        '<div class="st-name-row"><h2 class="st-task-name">' + esc(t.name) + '</h2></div>' +
      '</div>' +
      '<div class="notice">修改此定义会影响所有仍绑定它的触发器之后处理的触发；不会改已建档或已启动的执行，也不会自动启停绑定。</div>' +
      '<div class="st-kv">' +
        '<span class="st-k">工作流</span><span class="st-v">' + nameOrId(state.wfItems, t.workflowId) + '</span>' +
        '<span class="st-k">Harness</span><span class="st-v">' + nameOrId(state.harnesses, t.harnessId) + '</span>' +
        '<span class="st-k">工作区</span><span class="st-v mono st-workspace">' + esc(t.workspacePath) + '</span>' +
        '<span class="st-k">更新时间</span><span class="st-v">' + esc(fmtUpdated(t.updatedAt)) + '</span>' +
        '<span class="st-k">创建时间</span><span class="st-v">' + esc(fmtUpdated(t.createdAt)) + '</span>' +
      '</div>' +
      '<div class="hint" style="margin-top:10px">预定义任务可被多个触发器复用；绑定关系在 <a href="triggers.html">触发器</a> 详情里管理。</div>' +
    '</section>' +
    intentSectionHtml(t);
}

function renderHeader() {
  const acts = document.querySelector('.page-header .acts');
  const h1 = document.querySelector('.page-header h1');
  if (!state.task) { if (acts) acts.innerHTML = ''; return; }
  if (h1) h1.textContent = state.task.name;
  document.title = state.task.name + ' · AgentFlow';
  if (!acts) return;
  acts.innerHTML =
    '<button type="button" class="btn" id="pt-detail-edit">编辑</button>' +
    '<button type="button" class="btn danger" id="pt-detail-delete">删除</button>';
  document.getElementById('pt-detail-edit').onclick = editTask;
  document.getElementById('pt-detail-delete').onclick = deleteTask;
}

function bindPreview() {
  const box = document.getElementById('st-preview');
  const zone = document.getElementById('st-preview-zone');
  const text = document.getElementById('st-preview-text');
  if (!box || !zone || !text) return;
  function update() {
    text.textContent = previewIntent(state.task.intentTemplate, {
      timeZone: zone.value,
      at: new Date(),
      workspacePath: state.task.workspacePath
    });
  }
  zone.addEventListener('change', update);
  box.addEventListener('toggle', update);
  update();
}

function render() {
  if (!body) return;
  renderHeader();
  if (state.loading) {
    body.innerHTML = state.task ? detailHtml() : '<div class="loading">正在加载预定义任务…</div>';
    return;
  }
  if (state.error) {
    const noId = state.error.noId === true;
    const notFound = state.error.status === 404;
    const title = noId ? '缺少预定义任务 ID' : (notFound ? '预定义任务不存在或已删除' : '预定义任务加载失败');
    const message = noId ? '请从预定义任务列表进入详情。' : (notFound ? '请确认链接是否正确，或回到预定义任务列表重新选择。' : errorText(state.error));
    body.innerHTML = DF.empty({ icon: 'warn', title: title, html: '<div class="sub">' + esc(message) + '</div>' }) +
      '<div style="text-align:center;margin-top:8px">' +
        (noId || notFound ? '' : '<button type="button" class="btn sm" data-act="retry">重试</button> ') +
        '<a class="btn" href="predefined-tasks.html">返回预定义任务列表</a>' +
      '</div>';
    return;
  }
  if (!state.task) return;
  body.innerHTML = detailHtml();
  bindPreview();
}

function loadDetail() {
  const seq = ++state.seq;
  if (!state.task) state.loading = true;
  state.error = null;
  render();
  return data.getPredefinedTask(state.id).then(function (task) {
    if (seq !== state.seq) return;
    state.task = task;
    return Promise.allSettled([
      workflows.list({ limit: 200 }),
      API.list('harness', { limit: 200 })
    ]).then(function (results) {
      if (seq !== state.seq) return;
      if (results[0].status === 'fulfilled' && results[0].value) state.wfItems = results[0].value.items || [];
      if (results[1].status === 'fulfilled' && results[1].value) state.harnesses = results[1].value.items || [];
      state.loading = false;
      state.error = null;
      render();
    });
  }).catch(function (err) {
    if (seq !== state.seq) return;
    state.loading = false;
    state.task = null;
    state.error = err;
    render();
  });
}

function editTask() {
  if (!state.task) return;
  openPredefinedTaskForm({
    task: state.task,
    workflows: state.wfItems,
    harnesses: state.harnesses,
    prefs: prefs,
    onSaved: function () { loadDetail(); }
  });
}

function deleteTask() {
  if (!state.task) return;
  const task = state.task;
  DF.modal.confirm({
    title: '删除预定义任务',
    danger: true,
    okText: '删除',
    html: '删除「' + esc(task.name) + '」？<br>仍被任何触发器绑定时不能删除，<b>停用的绑定也算引用</b>；' +
      '不会取消已启动运行。'
  }).then(function (ok) {
    if (!ok) return;
    data.deletePredefinedTask(task.id, task.revision).then(function () {
      location.href = 'predefined-tasks.html';
    }).catch(function (err) {
      if (!openReferenceConflict(err)) DF.toast(errorText(err), 'err');
    });
  });
}

function onBodyClick(e) {
  const el = e.target.closest('[data-act]');
  if (!el || !body.contains(el)) return;
  if (el.getAttribute('data-act') === 'retry') loadDetail();
}

function init() {
  body = DF.renderShell({
    pendingCount: 0,
    active: 'predefined-tasks',
    breadcrumb: [{ label: '运行与运营' }, { label: '预定义任务', href: 'predefined-tasks.html' }, { label: '详情' }],
    title: '预定义任务详情',
    subtitle: '可复用的任务定义与 intent 模板；在触发器里绑定后才会被调度',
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
