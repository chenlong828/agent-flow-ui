/**
 * 409 referenced 的引用文案（纯函数）
 *
 * 触发器 / 工作流 / Harness 删除被计划任务阻止时，错误 details 里带
 * `references: [{type, id, name}]`。这里只负责把 `scheduled_task` 变成
 * 可读的「计划任务」名称；UI 弹层与跳转由调用方负责。
 */

const TYPE_LABELS = {
  scheduled_task: '计划任务',
  run: '运行',
  workflow: '工作流',
  expert: '专家',
  skill: 'Skill',
  tool: '工具',
  harness: 'Harness'
};

export function referencesOf(err) {
  const refs = err && err.details && Array.isArray(err.details.references) ? err.details.references : [];
  return refs.filter(function (ref) { return ref && typeof ref === 'object'; });
}

export function referenceLabel(type) {
  return TYPE_LABELS[type] || type || '引用';
}

export function scheduledTaskReferences(err) {
  return referencesOf(err).filter(function (ref) { return ref.type === 'scheduled_task'; });
}

/** 计划任务引用的一句话文案；没有计划任务引用时返回 null，调用方保留原有 run 提示。 */
export function scheduledTaskReferenceText(err) {
  const refs = scheduledTaskReferences(err);
  if (!refs.length) return null;
  const names = refs.slice(0, 3).map(function (ref) { return '「' + (ref.name || ref.id) + '」'; }).join('、');
  const more = refs.length > 3 ? ' 等 ' + refs.length + ' 个计划任务' : '';
  return '仍被计划任务引用：' + names + more + '；请先删除或改绑这些计划任务（停用的也算引用）';
}
