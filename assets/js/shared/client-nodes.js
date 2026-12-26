/**
 * 客户端节点（Harness）可用性判定（L0）
 *
 * 「可用」沿用 CMP-harnesses 的在线口径：已绑定 client、已启用且 health=online。
 * 页面只负责按 API 返回顺序取第一个可用节点，不探测健康、不改写节点状态。
 */

export function isAvailableClientNode(node) {
  return Boolean(node && node.clientId && node.enabled === true && node.health === 'online');
}

export function firstAvailableClientNode(nodes) {
  if (!Array.isArray(nodes)) return null;
  for (let i = 0; i < nodes.length; i++) {
    if (isAvailableClientNode(nodes[i])) return nodes[i];
  }
  return null;
}
