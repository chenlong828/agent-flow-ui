/**
 * 触发器详情里的「绑定预定义任务」弹窗。
 *
 * 只选择预定义任务并调用 POST /triggers/{id}/tasks（API-83）；绑定不保存
 * 工作流 / Harness / 工作区 / intent 模板的副本或覆盖值。
 */

import { DF } from '../ui.js';
import { createScheduleData, errorText } from './data.js';

const { esc } = DF;
const data = createScheduleData();

function candidateHtml(task, bound) {
  const id = task.id;
  return '<label class="bind-candidate' + (bound ? ' is-bound' : '') + '">' +
    '<input type="checkbox" data-bind-task value="' + esc(id) + '"' + (bound ? ' disabled checked' : '') + '>' +
    '<span class="bind-candidate-name">' + esc(task.name || id) + '</span>' +
    (bound ? '<span class="tag gray">已绑定</span>' : '') +
    '<span class="sub mono">' + esc(id) + '</span>' +
  '</label>';
}

/**
 * @param {{triggerId:string, predefTasks:Array, boundIds:Set<string>, onDone:function}} opts
 */
export function openTriggerBindModal(opts) {
  const tasks = opts.predefTasks || [];
  const bound = opts.boundIds || new Set();
  const listHtml = tasks.length
    ? tasks.map(function (task) { return candidateHtml(task, bound.has(task.id)); }).join('')
    : '<div class="empty"><div class="e-ic">＋</div><div>还没有预定义任务</div>' +
      '<div class="sub">请先到 <a href="predefined-tasks.html">预定义任务</a> 页创建。</div></div>';
  let okBtn = null;
  let busy = false;

  DF.modal.form({
    title: '绑定预定义任务',
    width: 620,
    body:
      '<div class="notice">选择要绑定到此触发器的预定义任务；绑定只保存引用与启停，' +
        '不复制或覆盖工作流、Harness、工作区与 intent 模板。</div>' +
      '<div class="hint">已绑定的任务不可重复选择；要改任务内容，请到预定义任务详情里编辑。</div>' +
      '<div class="bind-candidates" id="bind-candidates">' + listHtml + '</div>' +
      '<div class="notice warn" id="bind-error" hidden></div>',
    okText: '绑定所选',
    onMount(body, close, button) {
      okBtn = button;
    },
    onOk(body, close) {
      if (busy) return;
      const selected = Array.from(body.querySelectorAll('[data-bind-task]:checked:not(:disabled)')).map(function (el) { return el.value; });
      const errorBox = body.querySelector('#bind-error');
      if (!selected.length) {
        errorBox.textContent = '请选择至少一个预定义任务';
        errorBox.hidden = false;
        return;
      }
      errorBox.hidden = true;
      busy = true;
      if (okBtn) okBtn.disabled = true;

      let index = 0;
      let succeeded = 0;
      const runNext = function () {
        if (index >= selected.length) {
          busy = false;
          if (okBtn) okBtn.disabled = false;
          close();
          DF.toast('已绑定 ' + succeeded + ' 个预定义任务', 'ok');
          if (opts.onDone) opts.onDone();
          return;
        }
        const predefinedTaskId = selected[index++];
        data.createTriggerTask(opts.triggerId, { predefinedTaskId: predefinedTaskId }).then(function () {
          succeeded++;
          runNext();
        }).catch(function (err) {
          busy = false;
          if (okBtn) okBtn.disabled = false;
          const message = errorText(err);
          if (succeeded > 0) {
            close();
            if (opts.onDone) opts.onDone();
            DF.toast('已绑定 ' + succeeded + ' 个；其余失败：' + message, 'err');
          } else {
            errorBox.textContent = message;
            errorBox.hidden = false;
          }
        });
      };
      runNext();
    }
  });
}
