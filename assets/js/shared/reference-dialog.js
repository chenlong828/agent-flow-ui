/**
 * 删除被新模型引用阻止的冲突弹层（工作流 / Harness / 触发器 / 预定义任务共用）
 *
 * 后端 409 referenced 的 details.references 里，predefined_task 显示为「预定义任务」、
 * trigger 显示为「触发器」并给出对应详情链接；只有 run 等旧引用时返回 false，
 * 保留各页面原有的 run 提示。
 */

import { DF } from '../ui.js';
import { referencesOf, referenceLabel, hasScheduleReference } from './reference-text.js';

const { esc } = DF;

export function openReferenceConflict(err) {
  if (!hasScheduleReference(err)) return false;
  const refs = referencesOf(err);
  const asset = err.details && err.details.asset;
  const assetName = asset && asset.name ? String(asset.name) : '';
  const rows = refs.map(function (ref) {
    const label = referenceLabel(ref.type);
    let href = '';
    if (ref.type === 'predefined_task') href = 'predefined-task-detail.html?id=' + encodeURIComponent(ref.id);
    if (ref.type === 'trigger') href = 'trigger-detail.html?id=' + encodeURIComponent(ref.id);
    if (href) {
      return '<li><span class="tag gray">' + esc(label) + '</span> ' +
        '<a href="' + href + '" target="_blank" rel="noopener">' + esc(ref.name || ref.id) + '</a></li>';
    }
    return '<li><span class="tag gray">' + esc(label) + '</span> ' + esc(ref.name || ref.id) + '</li>';
  }).join('');

  let help = '以下引用需要先解除或删除（停用的绑定也算引用）：';
  if (asset && asset.type === 'trigger') help = '仍有绑定的预定义任务，需先在触发器详情解绑全部任务（停用的绑定也算引用）：';
  if (asset && asset.type === 'predefined_task') help = '该预定义任务仍被触发器绑定引用，需先解绑全部触发器（停用的绑定也算引用）：';
  const assetLink = asset && asset.type === 'trigger' && asset.id
    ? ' <a href="trigger-detail.html?id=' + encodeURIComponent(asset.id) + '">去触发器详情解绑</a>'
    : '';

  const bodyHtml =
    '<div class="notice warn">' + (assetName ? '「' + esc(assetName) + '」' : '该资产') +
      '仍被引用，不能删除。</div>' +
    '<div style="font-size:12px;line-height:1.8">' + help + assetLink + '</div>' +
    '<ul class="sched-ref-list" style="margin:8px 0 12px;padding-left:20px;font-size:13px;line-height:2">' + rows + '</ul>' +
    '<div class="hint" style="margin-bottom:10px">请先处理以上引用，再回来删除这个资产。</div>' +
    '<div style="text-align:right"><button class="btn primary" id="ref-conflict-ok">知道了</button></div>';

  DF.modal.open({
    title: '删除被阻止',
    width: 520,
    body: bodyHtml,
    onMount(body, close) {
      const btn = body.querySelector('#ref-conflict-ok');
      if (btn) btn.onclick = close;
    }
  });
  return true;
}
