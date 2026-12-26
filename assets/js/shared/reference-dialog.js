/**
 * 删除被计划任务引用的冲突弹层（工作流 / Harness / 触发器共用）
 *
 * 后端 409 referenced 的 details.references 里，scheduled_task 要显示为「计划任务」
 * 并给出计划任务详情链接；没有 scheduled_task 的引用返回 false，保留原有 run 提示。
 */

import { DF } from '../ui.js';
import { referencesOf, referenceLabel, scheduledTaskReferences } from './reference-text.js';

const { esc } = DF;

export function hasScheduledTaskReference(err) {
  return scheduledTaskReferences(err).length > 0;
}

export function openReferenceConflict(err) {
  if (!hasScheduledTaskReference(err)) return false;
  const refs = referencesOf(err);
  const asset = err.details && err.details.asset;
  const assetName = asset && asset.name ? String(asset.name) : '';
  const rows = refs.map(function (ref) {
    const label = referenceLabel(ref.type);
    if (ref.type === 'scheduled_task') {
      const href = 'scheduled-task-detail.html?id=' + encodeURIComponent(ref.id);
      return '<li><span class="tag gray">' + esc(label) + '</span> ' +
        '<a href="' + href + '" target="_blank" rel="noopener">' + esc(ref.name || ref.id) + '</a></li>';
    }
    return '<li><span class="tag gray">' + esc(label) + '</span> ' + esc(ref.name || ref.id) + '</li>';
  }).join('');
  const bodyHtml =
    '<div class="notice warn">' + (assetName ? '「' + esc(assetName) + '」' : '该资产') +
      '仍被引用，不能删除。</div>' +
    '<div style="font-size:12px;line-height:1.8">以下引用需要先解除或删除（停用的计划任务也算引用）：</div>' +
    '<ul class="sched-ref-list" style="margin:8px 0 12px;padding-left:20px;font-size:13px;line-height:2">' + rows + '</ul>' +
    '<div class="hint" style="margin-bottom:10px">删除被引用的计划任务后，再回来删除这个资产。</div>' +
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
