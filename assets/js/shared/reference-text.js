/**
 * 409 referenced 的引用文案（纯函数）
 *
 * 触发器 / 预定义任务 / 工作流 / Harness 删除被阻止时，错误 details 里带
 * `references: [{type, id, name}]`。这里只负责把 `predefined_task` 与 `trigger`
 * 变成可读文案；UI 弹层与跳转由 CMP-schedules 的 reference-dialog 负责。
 */

const TYPE_LABELS = {
  predefined_task: '预定义任务',
  trigger: '触发器',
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

function namesOf(refs) {
  const names = refs.slice(0, 3).map(function (ref) { return '「' + (ref.name || ref.id) + '」'; }).join('、');
  return names + (refs.length > 3 ? ' 等 ' + refs.length + ' 个' : '');
}

/** 新模型引用（predefined_task / trigger）的一句话文案；没有这类引用返回 null。 */
export function scheduleReferenceText(err) {
  const refs = referencesOf(err);
  const predefined = refs.filter(function (ref) { return ref.type === 'predefined_task'; });
  const triggers = refs.filter(function (ref) { return ref.type === 'trigger'; });
  const asset = err && err.details && err.details.asset ? err.details.asset : null;
  if (predefined.length) {
    if (asset && asset.type === 'trigger') return '仍有绑定的预定义任务：' + namesOf(predefined) + '；请先在触发器详情解绑全部任务';
    return '仍被预定义任务引用：' + namesOf(predefined) + '；请先修改或删除这些预定义任务';
  }
  if (triggers.length) return '仍被触发器任务绑定引用：' + namesOf(triggers) + '；请先到触发器详情解绑全部任务';
  return null;
}

export function hasScheduleReference(err) {
  return scheduleReferenceText(err) !== null;
}
