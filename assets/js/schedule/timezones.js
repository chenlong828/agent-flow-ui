/**
 * 触发器 / 预定义任务预览使用的 IANA 时区选项。
 * 没有后端时区接口；用浏览器 Intl 的 IANA 列表，当前浏览器时区显式标注。
 */
import { DF } from '../ui.js';

const { esc } = DF;

export function browserTimeZone() {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch { return 'UTC'; }
}

export function timeZoneOptionsHtml(selected) {
  const browserTz = browserTimeZone();
  let zones = [];
  try {
    if (typeof Intl.supportedValuesOf === 'function') zones = Intl.supportedValuesOf('timeZone');
  } catch { zones = []; }
  if (!Array.isArray(zones) || !zones.length) {
    zones = ['UTC', 'Asia/Shanghai', 'Asia/Tokyo', 'Asia/Singapore', 'Europe/London', 'Europe/Berlin', 'America/New_York', 'America/Los_Angeles'];
  }
  const all = Array.from(new Set(zones.concat([browserTz])));
  if (selected && all.indexOf(selected) < 0) all.push(selected);
  return all.sort().map(function (z) {
    return '<option value="' + esc(z) + '"' + (z === selected ? ' selected' : '') + '>' +
      esc(z + (z === browserTz ? '（当前浏览器时区）' : '')) + '</option>';
  }).join('');
}
