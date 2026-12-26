/**
 * 触发器列表与触发器详情共用的启停 / 删除确认。
 */
import { DF } from '../ui.js';
import { createScheduleData, errorText } from './data.js';
import { openReferenceConflict } from '../shared/reference-dialog.js';

const { esc } = DF;
const data = createScheduleData();

export function toggleTrigger(trigger, onDone) {
  const next = !trigger.enabled;
  const run = function () {
    data.setTriggerEnabled(trigger.id, trigger.revision, next).then(function () {
      DF.toast(next ? '触发器已启用' : '触发器已停用', 'ok');
      if (onDone) onDone();
    }).catch(function (err) {
      DF.toast(errorText(err), 'err');
      if (onDone) onDone();
    });
  };
  if (next) { run(); return; }
  DF.modal.confirm({
    title: '停用触发器',
    html: '停用「' + esc(trigger.name) + '」后，它当前及以后绑定的预定义任务都不会再自动触发；<b>不会取消已有运行</b>。',
    okText: '停用',
    danger: false
  }).then(function (ok) { if (ok) run(); });
}

export function deleteTrigger(trigger, onDone) {
  DF.modal.confirm({
    title: '删除触发器',
    danger: true,
    okText: '删除',
    html: '删除「' + esc(trigger.name) + '」？<br>仍被预定义任务绑定引用时不能删除，<b>停用的绑定也算引用</b>。' +
      '需先在触发器详情解绑全部任务；删除不会取消已启动运行。'
  }).then(function (ok) {
    if (!ok) return;
    data.deleteTrigger(trigger.id, trigger.revision).then(function () {
      DF.toast('已删除触发器', 'ok');
      if (onDone) onDone(true);
    }).catch(function (err) {
      if (!openReferenceConflict(err)) DF.toast(errorText(err), 'err');
      if (onDone) onDone(false);
    });
  });
}
