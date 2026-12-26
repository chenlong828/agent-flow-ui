/**
 * 计划任务领域展示与表单校验（纯函数）
 *
 * 无 DOM、无网络、无日期库。所有时间展示都显式传触发器的 IANA 时区；
 * 不计算 nextFireAt（那是后端的事），只格式化后端给的值。
 */

export const RECURRENCE_KINDS = [
  { kind: 'once', label: '一次性' },
  { kind: 'daily', label: '每天' },
  { kind: 'weekly', label: '每周' },
  { kind: 'biweekly', label: '每两周' },
  { kind: 'monthly', label: '每月' }
];

export const WEEKDAYS = [
  { value: 1, label: '周一' },
  { value: 2, label: '周二' },
  { value: 3, label: '周三' },
  { value: 4, label: '周四' },
  { value: 5, label: '周五' },
  { value: 6, label: '周六' },
  { value: 7, label: '周日' }
];

const WEEKDAY_LABEL = { 1: '周一', 2: '周二', 3: '周三', 4: '周四', 5: '周五', 6: '周六', 7: '周日' };
export const MAX_INTENT_BYTES = 262144;

function pad(n) {
  return String(n).padStart(2, '0');
}

function weekdayListText(weekdays) {
  const days = Array.from(new Set(Array.isArray(weekdays) ? weekdays : []))
    .filter(function (d) { return Number.isInteger(d) && d >= 1 && d <= 7; })
    .sort(function (a, b) { return a - b; });
  if (!days.length) return '未选星期';
  const chunks = [];
  let start = days[0];
  let prev = days[0];
  for (let i = 1; i <= days.length; i++) {
    const cur = days[i];
    if (cur === prev + 1) { prev = cur; continue; }
    const a = WEEKDAY_LABEL[start];
    const b = WEEKDAY_LABEL[prev];
    chunks.push(start === prev ? a : a + '至' + b);
    start = prev = cur;
  }
  return chunks.join('、');
}

/** 触发器列表的周期摘要（不含时区；时区单独显示）。 */
export function recurrenceSummary(recurrence) {
  const rec = recurrence || {};
  const time = rec.time || '--:--';
  switch (rec.kind) {
    case 'once':
      return '一次性 ' + (rec.date || '—') + ' ' + time;
    case 'daily':
      return '每天 ' + time;
    case 'weekly':
      if (Array.isArray(rec.weekdays) && rec.weekdays.length === 7) return '每天 ' + time;
      return '每' + weekdayListText(rec.weekdays) + ' ' + time;
    case 'biweekly':
      return '每两周 ' + weekdayListText(rec.weekdays) + ' ' + time + '（起始周 ' + (rec.anchorDate || '—') + '）';
    case 'monthly':
      return '每月 ' + (rec.dayOfMonth == null ? '—' : rec.dayOfMonth) + ' 日 ' + time;
    default:
      return rec.kind ? String(rec.kind) : '—';
  }
}

/** 周期字段下的语义提示；与后端规则一致。 */
export function recurrenceNote(recurrence) {
  const kind = recurrence && recurrence.kind;
  if (kind === 'monthly') return '当月没有该日（如 2 月 31 日）时跳过该月，不顺延到月末。';
  if (kind === 'biweekly') return '起始周日期所在的周一至周日为第一活跃周，之后每两周；只触发该日期当天及之后的所选星期。';
  if (kind === 'once') return '一次性触发时间必须晚于保存时的当前时间；触发后自动停用。';
  return '';
}

/** 判断两份 TimerConfig 是否语义相同；用于编辑时只提交真正变化的字段。 */
export function sameTimerConfig(a, b) {
  const left = a || {};
  const right = b || {};
  if (left.timezone !== right.timezone) return false;
  const ra = left.recurrence || {};
  const rb = right.recurrence || {};
  if (ra.kind !== rb.kind || ra.time !== rb.time) return false;
  const sameDays = function (x, y) {
    const a2 = Array.isArray(x) ? x.slice().sort(function (m, n) { return m - n; }) : [];
    const b2 = Array.isArray(y) ? y.slice().sort(function (m, n) { return m - n; }) : [];
    return a2.length === b2.length && a2.every(function (v, i) { return v === b2[i]; });
  };
  if (ra.kind === 'once') return ra.date === rb.date;
  if (ra.kind === 'weekly') return sameDays(ra.weekdays, rb.weekdays);
  if (ra.kind === 'biweekly') return ra.anchorDate === rb.anchorDate && sameDays(ra.weekdays, rb.weekdays);
  if (ra.kind === 'monthly') return Number(ra.dayOfMonth) === Number(rb.dayOfMonth);
  return true;
}

function intlParts(ms, timeZone) {
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone: timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23'
  });
  const out = {};
  fmt.formatToParts(new Date(ms)).forEach(function (part) {
    if (part.type !== 'literal') out[part.type] = part.value;
  });
  return {
    year: out.year,
    month: out.month,
    day: out.day,
    hour: out.hour,
    minute: out.minute,
    second: out.second
  };
}

/** 按指定 IANA 时区格式化 YYYY-MM-DD HH:mm（不跟随浏览器本地时区）。 */
export function formatZoned(iso, timeZone) {
  if (!iso) return '—';
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return String(iso);
  try {
    const p = intlParts(ms, timeZone);
    return p.year + '-' + p.month + '-' + p.day + ' ' + p.hour + ':' + p.minute;
  } catch {
    return String(iso);
  }
}

export function formatZonedWithZone(iso, timeZone) {
  return formatZoned(iso, timeZone) + '（' + (timeZone || '未知时区') + '）';
}

/** 触发器列表的「下一次触发」显示。 */
export function triggerNextFireText(trigger) {
  if (!trigger) return '—';
  if (!trigger.enabled) return '已停用 · 无下一次触发';
  if (!trigger.nextFireAt) return '无下一次触发';
  const tz = trigger.config && trigger.config.timezone;
  return formatZonedWithZone(trigger.nextFireAt, tz);
}

/** 计划任务列表的「下一次自动触发」显示；任务与触发器都启用才有时间。 */
export function taskNextFireText(task, trigger) {
  if (!trigger) return '触发器不可用';
  const taskOn = !task || task.enabled !== false;
  const triggerOn = trigger.enabled === true;
  if (!taskOn && !triggerOn) return '任务与触发器均已停用';
  if (!taskOn) return '任务已停用';
  if (!triggerOn) return '触发器已停用';
  if (!trigger.nextFireAt) return '无下一次触发';
  const tz = trigger.config && trigger.config.timezone;
  return formatZonedWithZone(trigger.nextFireAt, tz);
}

/** 工作区路径只做形状校验；不检查目录存在性，也不查 Harness 绑定。 */
export function workspacePathError(path) {
  if (typeof path !== 'string' || path.length === 0) return '工作区路径不能为空';
  if (path.length > 1024) return '工作区路径不能超过 1024 个字符';
  if (path.charAt(0) !== '/') return '工作区路径必须是绝对路径';
  for (let i = 0; i < path.length; i++) {
    const c = path.charCodeAt(i);
    if (c <= 0x1f || c === 0x7f) return '工作区路径不能包含控制字符';
  }
  if (path === '/') return null;
  if (path.charAt(path.length - 1) === '/') return '除根目录外，工作区路径不能以 / 结尾';
  const segments = path.split('/');
  for (let i = 1; i < segments.length; i++) {
    if (segments[i] === '' || segments[i] === '.' || segments[i] === '..') {
      return '工作区路径必须规范化，不能有空段、. 或 ..';
    }
  }
  return null;
}

export function intentByteLength(text) {
  return new TextEncoder().encode(String(text == null ? '' : text)).byteLength;
}

export function intentTemplateError(text) {
  if (typeof text !== 'string' || text.trim() === '') return '意图模板不能为空';
  if (intentByteLength(text) > MAX_INTENT_BYTES) return '意图模板不能超过 262144 字节';
  return null;
}

/** 立即执行的 macroTime：带 Z 或偏移的 RFC 3339 时间。 */
export function macroTimeError(value) {
  const text = typeof value === 'string' ? value.trim() : '';
  if (!text) return '请填写宏时间，或取消勾选「指定宏时间」';
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/.test(text)) {
    return '宏时间必须是带时区的 RFC 3339 时间，例如 2026-12-24T09:00:00+08:00';
  }
  if (Number.isNaN(Date.parse(text))) return '宏时间不是有效时间';
  return null;
}

function offsetOf(ms, timeZone) {
  const p = intlParts(ms, timeZone);
  const asUtc = Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day), Number(p.hour), Number(p.minute), Number(p.second));
  const minutes = Math.round((asUtc - ms) / 60000);
  const sign = minutes < 0 ? '-' : '+';
  const abs = Math.abs(minutes);
  return sign + pad(Math.floor(abs / 60)) + ':' + pad(abs % 60);
}

/**
 * 本地 intent 预览：只识别四个大小写敏感、无空格的宏，其他 {{...}} 原样保留。
 * 最终以后端渲染为准；本函数仅用于详情/表单的边界展示。
 */
export function previewIntent(template, opts) {
  opts = opts || {};
  const at = opts.at ? new Date(opts.at) : new Date();
  const ms = at.getTime();
  if (Number.isNaN(ms)) return String(template == null ? '' : template);
  try {
    const p = intlParts(ms, opts.timeZone);
    const date = p.year + '-' + p.month + '-' + p.day;
    const time = p.hour + ':' + p.minute + ':' + p.second;
    const datetime = date + 'T' + time + offsetOf(ms, opts.timeZone);
    return String(template == null ? '' : template)
      .replace(/\{\{date\}\}/g, date)
      .replace(/\{\{time\}\}/g, time)
      .replace(/\{\{datetime\}\}/g, datetime)
      .replace(/\{\{workspacePath\}\}/g, opts.workspacePath == null ? '' : String(opts.workspacePath));
  } catch {
    return String(template == null ? '' : template);
  }
}
