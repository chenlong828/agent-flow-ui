/**
 * 触发器任务绑定详情（CMP-schedules）
 *
 * 展示一个 TriggerTaskView（绑定启停 / revision / 所属触发器 / 预定义任务）
 * 与它的自动执行记录（API-87）；立即执行（API-86）不写执行记录。
 */

import { DF } from '../ui.js';
import {
  createScheduleData,
  errorText,
  EXECUTION_STATE,
  ACTIVE_EXECUTION_STATES
} from '../schedule/data.js';
import {
  bindingNextFireText,
  formatZoned,
  formatZonedWithZone
} from '../schedule/model.js';
import { openExecuteDialog, runNoticeHtml } from '../schedule/execute.js';

const { esc, icon, tag } = DF;
const data = createScheduleData();

const state = {
  id: DF.qs('id') || '',
  triggerId: DF.qs('triggerId') || '',
  binding: null,
  trigger: null,
  predef: null,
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
  if (!active || !state.binding) return;
  state.pollTimer = setTimeout(function () {
    state.pollTimer = null;
    if (!state.binding) return;
    loadExecutions(false);
  }, 3000);
}

function zoneOf() {
  return state.trigger && state.trigger.config ? state.trigger.config.timezone : '';
}

function fmtInZone(iso) {
  if (!iso) return '—';
  const tz = zoneOf();
  return tz ? formatZoned(iso, tz) : String(iso).slice(0, 16).replace('T', ' ');
}

function taskName() {
  return state.predef && state.predef.name ? state.predef.name : state.binding.predefinedTaskId;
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
  return '<div class="sched-pager" id="tt-exec-pager">' +
    '<span>共 ' + state.exec.total + ' 条' + (state.exec.total ? ' · 第 ' + from + '–' + to + ' 条' : '') + '</span>' +
    '<button type="button" class="btn sm" data-act="exec-prev"' + (state.exec.offset <= 0 ? ' disabled' : '') + '>上一页</button>' +
    '<button type="button" class="btn sm" data-act="exec-next"' + (state.exec.offset + state.exec.items.length >= state.exec.total ? ' disabled' : '') + '>下一页</button>' +
    '</div>';
}

function execHtml() {
  const e = state.exec;
  if (e.loading && !e.items.length) return '<div class="loading">正在加载自动执行记录…</div>';
  if (e.error) {
    return '<div class="notice warn">自动执行记录加载失败：' + esc(errorText(e.error)) +
      ' <button type="button" class="btn sm" data-act="exec-retry">重试</button></div>';
  }
  if (!e.items.length) {
    return DF.empty({
      icon: 'play',
      title: '暂无自动执行记录',
      html: '<div class="sub">到点触发后会出现在这里；<b>立即执行不会出现在此列表</b>。</div>'
    });
  }
  const waiting = e.items.some(function (ex) { return ACTIVE_EXECUTION_STATES.indexOf(ex.state) >= 0; });
  return (waiting ? '<div class="hint st-waiting">有记录正在等待启动结果：每 3 秒自动刷新，结束后停止。</div>' : '') +
    '<div class="ex-list" id="tt-exec-list">' + e.items.map(executionRowHtml).join('') + '</div>' + execPagerHtml();
}

function infoRow(k, v) {
  return '<span class="st-k">' + esc(k) + '</span><span class="st-v">' + v + '</span>';
}

function detailHtml() {
  const b = state.binding;
  const t = state.trigger;
  const p = state.predef;
  const name = taskName();
  const preLink = p
    ? '<a href="predefined-task-detail.html?id=' + encodeURIComponent(b.predefinedTaskId) + '">' + esc(p.name) + '</a>'
    : '<span class="mono" title="' + esc(b.predefinedTaskId) + '">' + esc(b.predefinedTaskId) + '</span>';
  const triggerLink = '<a href="trigger-detail.html?id=' + encodeURIComponent(t.id) + '">' + esc(t.name) + '</a>';
  return '<div id="tt-run-slot">' + (state.runNotice ? runNoticeHtml(state.runNotice) : '') + '</div>' +
    '<section class="card st-card">' +
      '<div class="st-info-head">' +
        '<div class="st-name-row"><h2 class="st-task-name">' + esc(name) + '</h2>' +
          (b.enabled ? tag('绑定已启用', 'green') : tag('绑定已停用', 'gray')) + '</div>' +
        '<div class="st-next-big"><span class="sched-k">下一次自动触发</span> <strong>' + esc(bindingNextFireText(b, t)) + '</strong></div>' +
      '</div>' +
      (b.enabled ? '' : '<div class="notice warn">本绑定已停用：不会再为它创建新的自动执行记录；<b>仍可立即执行</b>，其他绑定不受影响。</div>') +
      (t.enabled ? '' : '<div class="notice warn">所属触发器已停用：该触发器下所有绑定都不会自动触发；仍可立即执行。</div>') +
      '<div class="st-kv">' +
        infoRow('所属触发器', triggerLink) +
        infoRow('预定义任务', preLink) +
        infoRow('绑定 revision', 'r' + esc(b.revision)) +
        infoRow('触发时区', esc(zoneOf() || '—')) +
        infoRow('绑定创建', esc(fmtInZone(b.createdAt))) +
        infoRow('绑定更新', esc(fmtInZone(b.updatedAt))) +
      '</div>' +
      '<div class="hint" style="margin-top:10px">绑定只保存引用与启停，不覆盖预定义任务的字段；要改任务内容，请到预定义任务详情里编辑。</div>' +
    '</section>' +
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
  if (!state.binding) { if (acts) acts.innerHTML = ''; return; }
  if (h1) h1.textContent = taskName();
  document.title = taskName() + ' · AgentFlow';
  if (!acts) return;
  acts.innerHTML =
    '<button type="button" class="btn primary" id="tt-detail-execute">立即执行</button>' +
    '<button type="button" class="btn" id="tt-detail-toggle">' + (state.binding.enabled ? '停用绑定' : '启用绑定') + '</button>' +
    '<button type="button" class="btn danger" id="tt-detail-unbind">解绑</button>';
  document.getElementById('tt-detail-execute').onclick = executeBinding;
  document.getElementById('tt-detail-toggle').onclick = toggleBinding;
  document.getElementById('tt-detail-unbind').onclick = unbindBinding;
}

function render() {
  if (!body) return;
  renderHeader();
  if (state.loading) {
    body.innerHTML = state.binding ? detailHtml() : '<div class="loading">正在加载绑定…</div>';
    return;
  }
  if (state.error) {
    const noId = state.error.noId === true;
    const notFound = state.error.status === 404;
    const title = noId ? '缺少绑定参数' : (notFound ? '绑定不存在或已解绑' : '绑定加载失败');
    const message = noId ? '请从触发器详情进入绑定详情。' : (notFound ? '请回到触发器详情确认该绑定是否还在。' : errorText(state.error));
    body.innerHTML = DF.empty({ icon: 'warn', title: title, html: '<div class="sub">' + esc(message) + '</div>' }) +
      '<div style="text-align:center;margin-top:8px">' +
        (noId || notFound ? '' : '<button type="button" class="btn sm" data-act="detail-retry">重试</button> ') +
        '<a class="btn" href="triggers.html">返回触发器列表</a>' +
      '</div>';
    return;
  }
  if (!state.binding) return;
  body.innerHTML = detailHtml();
}

function loadExecutions(reset) {
  if (reset) state.exec.offset = 0;
  const seq = ++state.execSeq;
  stopPoll();
  state.exec.loading = true;
  state.exec.error = null;
  render();
  return data.listTriggerExecutions(state.id, { limit: state.exec.limit, offset: state.exec.offset }).then(function (page) {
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
  if (!state.binding) state.loading = true;
  state.error = null;
  render();
  return data.getTrigger(state.triggerId).then(function (trigger) {
    if (seq !== state.seq) return;
    state.trigger = trigger;
    return data.listAllTriggerTasks(state.triggerId);
  }).then(function (bindings) {
    if (seq !== state.seq) return;
    const binding = bindings.find(function (b) { return b.id === state.id; });
    if (!binding) {
      const err = new Error('binding not found');
      err.status = 404;
      throw err;
    }
    state.binding = binding;
    return data.getPredefinedTask(binding.predefinedTaskId).catch(function () { return null; });
  }).then(function (predef) {
    if (seq !== state.seq) return;
    state.predef = predef || null;
    state.loading = false;
    state.error = null;
    render();
    loadExecutions(true);
  }).catch(function (err) {
    if (seq !== state.seq) return;
    state.loading = false;
    state.binding = null;
    state.trigger = null;
    state.error = err;
    stopPoll();
    render();
  });
}

function executeBinding() {
  if (!state.binding) return;
  openExecuteDialog({
    bindingId: state.binding.id,
    taskName: taskName(),
    onSuccess: function (runId) {
      state.runNotice = runId;
      render();
      const notice = document.getElementById('run-created-notice');
      if (notice && notice.scrollIntoView) notice.scrollIntoView({ block: 'center' });
    }
  });
}

function toggleBinding() {
  if (!state.binding) return;
  const binding = state.binding;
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
    html: '停用「' + esc(taskName()) + '」这个绑定后，不会再为它创建新的自动执行记录；' +
      '<b>不会取消已建档的执行或已启动的运行</b>，同一触发器的其他绑定不受影响。',
    okText: '停用'
  }).then(function (ok) { if (ok) run(); });
}

function unbindBinding() {
  if (!state.binding) return;
  const binding = state.binding;
  DF.modal.confirm({
    title: '解绑预定义任务',
    danger: true,
    okText: '解绑',
    html: '解绑「' + esc(taskName()) + '」？<br><b>会删除该绑定的自动执行记录</b>；不删除预定义任务或触发器，也不取消已启动运行。'
  }).then(function (ok) {
    if (!ok) return;
    data.deleteTriggerTask(binding.id, binding.revision).then(function () {
      stopPoll();
      location.href = 'trigger-detail.html?id=' + encodeURIComponent(state.triggerId);
    }).catch(function (err) {
      DF.toast(errorText(err), 'err');
    });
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
    active: 'triggers',
    breadcrumb: [{ label: '运行与运营' }, { label: '触发器', href: 'triggers.html' }, { label: '绑定详情' }],
    title: '绑定详情',
    subtitle: '触发器任务绑定与自动执行记录；运行状态请打开运行查看',
    actions: ''
  });
  body.addEventListener('click', onBodyClick);
  window.addEventListener('pagehide', stopPoll);

  if (!state.id || !state.triggerId) {
    state.loading = false;
    state.error = { noId: true };
    render();
    return;
  }
  loadDetail();
}

init();
