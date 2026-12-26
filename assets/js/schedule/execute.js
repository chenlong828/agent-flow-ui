/**
 * 触发器任务绑定「立即执行」确认框（绑定详情页）
 *
 * 手动执行创建一次普通运行：进入现有运行队列、人工节点按运行规则等待、
 * 不写 trigger_execution。macroTime 仅用于日期时间宏，不延迟启动。
 */

import { DF } from '../ui.js';
import { createScheduleData, errorText } from './data.js';
import { macroTimeError } from './model.js';

const { esc } = DF;
const data = createScheduleData();

export function runNoticeHtml(runId) {
  return '<div class="notice sched-run-created" id="run-created-notice">' +
    '已创建运行 <span class="mono" title="' + esc(runId) + '">' + esc(String(runId).slice(0, 8)) + '…</span>。' +
    '<a href="instance-detail.html?id=' + encodeURIComponent(runId) + '" id="open-created-run">打开运行</a>' +
    '；<strong>本次手动执行不计入自动执行记录。</strong></div>';
}

export function openExecuteDialog(opts) {
  opts = opts || {};
  let okBtn = null;
  let busy = false;

  DF.modal.form({
    title: '立即执行「' + (opts.taskName || opts.bindingId || '触发器任务绑定') + '」',
    width: 560,
    body:
      '<div class="notice">这会创建一次新运行，进入现有运行队列；人工节点按运行现有规则等待确认。' +
        '<strong>本次手动执行不会出现在自动执行记录中。</strong></div>' +
      '<label class="sched-check"><input type="checkbox" id="exec-macro-enabled"> 指定宏时间（可选）</label>' +
      '<div id="exec-macro-wrap" hidden>' +
        '<div class="field"><label for="exec-macro-time">宏时间</label>' +
          '<input class="inp mono" id="exec-macro-time" placeholder="2026-12-24T09:00:00+08:00" autocomplete="off">' +
          '<div class="hint">必须是带 Z 或偏移的 RFC 3339 时间；只影响日期时间宏，<strong>不会延迟到该时间启动</strong>。' +
          '省略则使用服务端当前时间。</div>' +
        '</div>' +
      '</div>' +
      '<div class="notice warn" id="exec-error" hidden></div>',
    okText: '立即执行',
    onMount(body, close, button) {
      okBtn = button;
      const enabled = body.querySelector('#exec-macro-enabled');
      const wrap = body.querySelector('#exec-macro-wrap');
      enabled.addEventListener('change', function () { wrap.hidden = !enabled.checked; });
    },
    onOk(body, close) {
      if (busy) return;
      const enabled = body.querySelector('#exec-macro-enabled').checked;
      const errorBox = body.querySelector('#exec-error');
      let macroTime;
      if (enabled) {
        const raw = body.querySelector('#exec-macro-time').value.trim();
        const problem = macroTimeError(raw);
        if (problem) {
          errorBox.textContent = problem;
          errorBox.hidden = false;
          body.querySelector('#exec-macro-time').focus();
          return;
        }
        macroTime = raw;
      }
      errorBox.hidden = true;
      busy = true;
      if (okBtn) okBtn.disabled = true;
      data.executeTriggerTask(opts.bindingId, macroTime).then(function (result) {
        busy = false;
        if (okBtn) okBtn.disabled = false;
        close();
        DF.toast('已创建运行；本次手动执行不计入自动执行记录', 'ok');
        if (opts.onSuccess) opts.onSuccess(result && result.runId);
      }).catch(function (err) {
        busy = false;
        if (okBtn) okBtn.disabled = false;
        const text = err && err.message ? err.message : errorText(err);
        errorBox.textContent = text;
        errorBox.hidden = false;
      });
    }
  });
}
