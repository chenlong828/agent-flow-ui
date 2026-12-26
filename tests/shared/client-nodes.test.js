import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isAvailableClientNode,
  firstAvailableClientNode
} from '../../assets/js/shared/client-nodes.js';

test('可用客户端节点 = 已绑定 client、已启用且在线', () => {
  const base = { clientId: 'client-1', enabled: true, health: 'online' };
  assert.equal(isAvailableClientNode(base), true);
  assert.equal(isAvailableClientNode({ ...base, clientId: null }), false);
  assert.equal(isAvailableClientNode({ ...base, clientId: '' }), false);
  assert.equal(isAvailableClientNode({ ...base, enabled: false }), false);
  assert.equal(isAvailableClientNode({ ...base, health: 'offline' }), false);
  assert.equal(isAvailableClientNode({ ...base, health: 'overloaded' }), false);
  assert.equal(isAvailableClientNode({ ...base, health: 'unknown' }), false);
  assert.equal(isAvailableClientNode(null), false);
});

test('默认节点按 API 返回顺序取第一个可用，跳过停用、离线、高负载与未绑定', () => {
  const nodes = [
    { clientId: 'disabled', enabled: false, health: 'online' },
    { clientId: 'offline', enabled: true, health: 'offline' },
    { clientId: 'busy', enabled: true, health: 'overloaded' },
    { clientId: null, enabled: true, health: 'online' },
    { clientId: 'first-available', enabled: true, health: 'online' },
    { clientId: 'second-available', enabled: true, health: 'online' }
  ];
  assert.equal(firstAvailableClientNode(nodes).clientId, 'first-available');
  assert.equal(firstAvailableClientNode([{ clientId: 'offline', enabled: true, health: 'offline' }]), null);
  assert.equal(firstAvailableClientNode([]), null);
  assert.equal(firstAvailableClientNode(null), null);
});
