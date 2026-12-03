/**
 * 专家写入体白名单（与 B1 http-gateway 的 EXPERT_*_FIELDS 保持一致）。
 *
 * 后端对白名单外的字段直接返回 400「未知字段」，所以任何写专家的脚本都必须
 * 经过这里裁剪，不要在 payload 里手写字段：新增/下线字段只改这个文件。
 *
 * 已下线（2026-11 迁移 0016）：skillOrder、verifyOrder、notes、refs、toolIds、tools。
 */

export const EXPERT_WRITE_FIELDS = ['name', 'color', 'role', 'persona', 'duty'];

/** POST /experts */
export const EXPERT_CREATE_FIELDS = [...EXPERT_WRITE_FIELDS, 'enabled', 'skillIds'];

/** PATCH /experts/{id} */
export const EXPERT_PATCH_FIELDS = [...EXPERT_WRITE_FIELDS, 'skillIds'];

/**
 * 按白名单裁剪写入体；值为 undefined 的键直接丢弃（不是置空）。
 * @param {Record<string, unknown>} source
 * @param {readonly string[]} allowed
 * @returns {Record<string, unknown>}
 */
export function expertBody(source, allowed) {
  const body = {};
  for (const key of allowed) {
    if (source[key] !== undefined) body[key] = source[key];
  }
  return body;
}
