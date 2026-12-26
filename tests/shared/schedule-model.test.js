import test from 'node:test';
import assert from 'node:assert/strict';
import {
  recurrenceSummary,
  recurrenceNote,
  formatZoned,
  formatZonedWithZone,
  triggerNextFireText,
  bindingNextFireText,
  workspacePathError,
  intentByteLength,
  intentTemplateError,
  macroTimeError,
  previewIntent,
  MAX_INTENT_BYTES,
  sameTimerConfig
} from '../../assets/js/schedule/model.js';

test('五种周期摘要：once / daily / weekly / biweekly / monthly', () => {
  assert.equal(recurrenceSummary({ kind: 'once', date: '2026-12-31', time: '10:30' }), '一次性 2026-12-31 10:30');
  assert.equal(recurrenceSummary({ kind: 'daily', time: '09:00' }), '每天 09:00');
  assert.equal(recurrenceSummary({ kind: 'weekly', weekdays: [1, 2, 3, 4, 5], time: '09:00' }), '每周一至周五 09:00');
  assert.equal(recurrenceSummary({ kind: 'weekly', weekdays: [1, 3, 5], time: '08:15' }), '每周一、周三、周五 08:15');
  assert.equal(recurrenceSummary({ kind: 'weekly', weekdays: [1, 2, 3, 4, 5, 6, 7], time: '09:00' }), '每天 09:00');
  assert.equal(recurrenceSummary({ kind: 'biweekly', weekdays: [1, 3], time: '09:00', anchorDate: '2026-12-01' }),
    '每两周 周一、周三 09:00（起始周 2026-12-01）');
  assert.equal(recurrenceSummary({ kind: 'monthly', dayOfMonth: 31, time: '09:00' }), '每月 31 日 09:00');
});

test('sameTimerConfig 语义比较忽略 weekday 顺序，时区/字段不同为 false', () => {
  const a = { timezone: 'Asia/Shanghai', recurrence: { kind: 'weekly', weekdays: [1, 3, 5], time: '09:00' } };
  const b = { timezone: 'Asia/Shanghai', recurrence: { kind: 'weekly', weekdays: [5, 1, 3], time: '09:00' } };
  assert.equal(sameTimerConfig(a, b), true);
  assert.equal(sameTimerConfig(a, { timezone: 'UTC', recurrence: a.recurrence }), false);
  assert.equal(sameTimerConfig(a, { timezone: a.timezone, recurrence: { ...a.recurrence, time: '10:00' } }), false);
});

test('周期语义提示：每月缺日跳过、双周锚点、一次性未来时间', () => {
  assert.match(recurrenceNote({ kind: 'monthly' }), /跳过该月，不顺延/);
  assert.match(recurrenceNote({ kind: 'biweekly' }), /第一活跃周/);
  assert.match(recurrenceNote({ kind: 'once' }), /晚于保存时的当前时间/);
  assert.equal(recurrenceNote({ kind: 'daily' }), '');
});

test('时区格式化显式按 IANA 时区，不依赖浏览器本地时区', () => {
  assert.equal(formatZoned('2026-12-27T01:00:00.000Z', 'Asia/Shanghai'), '2026-12-27 09:00');
  assert.equal(formatZoned('2026-12-27T01:00:00.000Z', 'UTC'), '2026-12-27 01:00');
  assert.equal(formatZoned('2026-03-08T06:30:00.000Z', 'America/New_York'), '2026-03-08 01:30');
  assert.equal(formatZonedWithZone('2026-12-27T01:00:00.000Z', 'Asia/Shanghai'), '2026-12-27 09:00（Asia/Shanghai）');
  assert.equal(formatZoned('not-a-date', 'Asia/Shanghai'), 'not-a-date');
});

test('绑定下一次自动触发：绑定与触发器都启用且有 nextFireAt 才显示时间', () => {
  const trigger = { enabled: true, nextFireAt: '2026-12-27T01:00:00.000Z', config: { timezone: 'Asia/Shanghai' } };
  assert.equal(bindingNextFireText({ enabled: true }, trigger), '2026-12-27 09:00（Asia/Shanghai）');
  assert.equal(bindingNextFireText({ enabled: false }, trigger), '绑定已停用');
  assert.equal(bindingNextFireText({ enabled: true }, { enabled: false, nextFireAt: null, config: { timezone: 'Asia/Shanghai' } }), '触发器已停用');
  assert.equal(bindingNextFireText({ enabled: false }, { enabled: false, nextFireAt: null, config: { timezone: 'Asia/Shanghai' } }), '绑定已停用');
  assert.equal(bindingNextFireText({ enabled: true }, { enabled: true, nextFireAt: null, config: { timezone: 'Asia/Shanghai' } }), '无下一次触发');
  assert.equal(bindingNextFireText({ enabled: true }, null), '触发器不可用');
});

test('触发器下一次触发：停用显示「已停用 · 无下一次触发」，启用显示服务端时间', () => {
  assert.equal(triggerNextFireText({ enabled: false, nextFireAt: null, config: { timezone: 'Asia/Shanghai' } }), '已停用 · 无下一次触发');
  assert.equal(triggerNextFireText({ enabled: true, nextFireAt: null, config: { timezone: 'Asia/Shanghai' } }), '无下一次触发');
  assert.equal(triggerNextFireText({ enabled: true, nextFireAt: '2026-12-27T01:00:00.000Z', config: { timezone: 'Asia/Shanghai' } }),
    '2026-12-27 09:00（Asia/Shanghai）');
});

test('工作区路径只做形状校验：允许根 /，拒绝相对路径、尾斜杠、空段与 . / ..', () => {
  assert.equal(workspacePathError('/'), null);
  assert.equal(workspacePathError('/Users/dev/app'), null);
  assert.match(workspacePathError('Users/dev/app'), /绝对路径/);
  assert.match(workspacePathError('/Users/dev/app/'), /不能以 \/ 结尾/);
  assert.match(workspacePathError('/Users//dev'), /规范化/);
  assert.match(workspacePathError('/Users/./dev'), /规范化/);
  assert.match(workspacePathError('/Users/../dev'), /规范化/);
  assert.match(workspacePathError('/' + 'a'.repeat(1024)), /1024/);
  assert.match(workspacePathError(''), /不能为空/);
});

test('intent 模板按 UTF-8 字节数校验且要求非空白', () => {
  assert.equal(intentByteLength('中文'), 6);
  assert.equal(intentTemplateError('   '), '意图模板不能为空');
  assert.equal(intentTemplateError('a'.repeat(MAX_INTENT_BYTES)), null);
  assert.equal(intentTemplateError('a'.repeat(MAX_INTENT_BYTES + 1)), '意图模板不能超过 262144 字节');
});

test('macroTime 必须是带 Z 或偏移的 RFC 3339 时间', () => {
  assert.equal(macroTimeError('2026-12-24T09:00:00+08:00'), null);
  assert.equal(macroTimeError('2026-12-24T01:00:00Z'), null);
  assert.match(macroTimeError(''), /请填写宏时间/);
  assert.match(macroTimeError('2026-12-24 09:00'), /RFC 3339/);
  assert.match(macroTimeError('2026-12-24T09:00:00'), /RFC 3339/);
});

test('previewIntent 只替换四个大小写敏感的宏，其他 {{...}} 原样保留', () => {
  const out = previewIntent('日期 {{date}} 时间 {{time}} ISO {{datetime}} 路径 {{workspacePath}} 未知 {{DATE}} {{ date }}',
    { timeZone: 'Asia/Shanghai', at: '2026-12-24T01:00:00.000Z', workspacePath: '/Users/dev/app' });
  assert.equal(out, '日期 2026-12-24 时间 09:00:00 ISO 2026-12-24T09:00:00+08:00 路径 /Users/dev/app 未知 {{DATE}} {{ date }}');
  assert.equal(previewIntent('原样 {{other}}', { timeZone: 'Asia/Shanghai', at: '2026-12-24T01:00:00.000Z' }), '原样 {{other}}');
});
