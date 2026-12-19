/**
 * 客户端工作区路径工具（L0）
 *
 * 只做绝对 POSIX 路径的形状校验与拼接；存在性/权限由 client 或编排侧判断。
 * 规则与编排侧契约一致：绝对、规范化、无控制字符；根 `/` 合法；非根不带尾斜杠。
 */

function hasControlChar(value) {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) return true;
  }
  return false;
}

export function isValidAbsolutePosixPath(value) {
  if (typeof value !== 'string') return false;
  if (value.length < 1 || value.length > 1024) return false;
  if (value.charAt(0) !== '/' || hasControlChar(value)) return false;
  if (value === '/') return true;
  if (value.charAt(value.length - 1) === '/') return false;
  return value.slice(1).split('/').every(function (part) {
    return part !== '' && part !== '.' && part !== '..';
  });
}

/** 单个目录名：非空、不含 `/` 与控制字符、不是 `.`/`..`。 */
export function isValidDirectoryName(value) {
  if (typeof value !== 'string') return false;
  if (!value || value === '.' || value === '..') return false;
  if (hasControlChar(value) || value.indexOf('/') >= 0) return false;
  return true;
}

export function joinPath(parent, name) {
  if (!isValidAbsolutePosixPath(parent) || !isValidDirectoryName(name)) return null;
  const base = parent === '/' ? '' : parent;
  const joined = base + '/' + name;
  return isValidAbsolutePosixPath(joined) ? joined : null;
}

export function basename(path) {
  if (typeof path !== 'string' || !path) return '';
  const clean = path.replace(/\/+$/, '');
  if (!clean) return '';
  return clean.slice(clean.lastIndexOf('/') + 1);
}

export function pathSegments(path) {
  if (typeof path !== 'string' || path.charAt(0) !== '/') return [];
  return path.split('/').filter(Boolean);
}
