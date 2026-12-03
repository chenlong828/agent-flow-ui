'use strict';

/**
 * 专家写契约回归：B1 迁移 0016 后，专家接口只接受白名单字段，未知字段一律 400。
 * 这组测试锁两件事：
 *   1) 种子/导入脚本经 expert-payload 裁剪后不会带已下线字段；
 *   2) 测试替身 fake-b1 与真实后端一样拒绝未知字段，否则场景测试会继续通过旧契约。
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  EXPERT_CREATE_FIELDS,
  EXPERT_PATCH_FIELDS,
  EXPERT_WRITE_FIELDS,
  expertBody,
} from '../../tools/expert-payload.mjs';
import { handle, resetFakeB1 } from '../../tools/fake-b1.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const RETIRED = ['skillOrder', 'verifyOrder', 'notes', 'refs', 'toolIds', 'tools', 'toolCount'];

/** 构造一条带全部已下线字段的写入源，模拟旧脚本会发出的 payload。 */
function legacySource() {
  return {
    name: '契约测试专家',
    color: '#123456',
    role: '仅用于契约回归，覆盖已下线字段的裁剪与拒绝',
    persona: ['严谨'],
    duty: '## 职责\n\n只做契约验证。',
    enabled: true,
    skillIds: [],
    skillOrder: '旧字段',
    verifyOrder: '旧字段',
    notes: '旧字段',
    refs: [{ label: '旧字段', refType: '旧字段' }],
    toolIds: [],
  };
}

test('expertBody 只保留白名单字段', () => {
  const body = expertBody(legacySource(), EXPERT_CREATE_FIELDS);
  assert.deepEqual(Object.keys(body).sort(), [...EXPERT_CREATE_FIELDS].sort());
  for (const key of RETIRED) {
    assert.equal(Object.hasOwn(body, key), false, `不应出现已下线字段 ${key}`);
  }
});

test('PATCH 白名单不带 enabled', () => {
  const body = expertBody(legacySource(), EXPERT_PATCH_FIELDS);
  assert.equal(Object.hasOwn(body, 'enabled'), false);
  assert.deepEqual(body.skillIds, []);
});

test('白名单与 B1 fields.ts 声明的字段一致', () => {
  assert.deepEqual(EXPERT_WRITE_FIELDS, ['name', 'color', 'role', 'persona', 'duty']);
  assert.deepEqual(EXPERT_CREATE_FIELDS, [...EXPERT_WRITE_FIELDS, 'enabled', 'skillIds']);
  assert.deepEqual(EXPERT_PATCH_FIELDS, [...EXPERT_WRITE_FIELDS, 'skillIds']);
});

test('fake-b1 拒绝带已下线字段的创建请求', async () => {
  resetFakeB1();
  const res = await handle('POST', '/experts', legacySource(), {});
  assert.equal(res.status, 400);
  assert.equal(res.body.error.code, 'validation_error');
  assert.match(res.body.error.details.reason, /未知字段/);
  assert.match(res.body.error.details.reason, /skillOrder/);
});

test('fake-b1 接受白名单创建并返回新契约 DTO', async () => {
  resetFakeB1();
  const res = await handle('POST', '/experts', expertBody(legacySource(), EXPERT_CREATE_FIELDS), {});
  assert.equal(res.status, 201);
  const body = res.body;
  for (const key of RETIRED) {
    assert.equal(Object.hasOwn(body, key), false, `详情不应返回已下线字段 ${key}`);
  }
  assert.equal(body.skillCount, 0);
  assert.equal(typeof body.refCount, 'number');
  assert.equal(body.duty, '## 职责\n\n只做契约验证。');
  assert.equal(body.name, '契约测试专家');
});

test('fake-b1 拒绝带已下线字段的 PATCH', async () => {
  resetFakeB1();
  const created = await handle('POST', '/experts', expertBody(legacySource(), EXPERT_CREATE_FIELDS), {});
  assert.equal(created.status, 201);
  const id = created.body.id;
  const headers = { 'if-match': '"' + created.body.revision + '"' };
  const res = await handle('PATCH', '/experts/' + id, { duty: '改', skillOrder: '旧字段' }, headers);
  assert.equal(res.status, 400);
  assert.match(res.body.error.details.reason, /未知字段 skillOrder/);
});

test('种子与导入脚本不再出现已下线字段的载荷键', () => {
  const files = ['tools/demo-seed.mjs', 'tools/import-experts.mjs'];
  for (const rel of files) {
    const text = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    for (const key of ['skillOrder', 'verifyOrder', 'toolIds']) {
      assert.equal(text.includes(key), false, `${rel} 不应再出现已下线字段 ${key}`);
    }
  }
});

test('种子与导入脚本都经 expertBody 裁剪', () => {
  for (const rel of ['tools/demo-seed.mjs', 'tools/import-experts.mjs']) {
    const text = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    assert.match(text, /from '\.\/expert-payload\.mjs'/, `${rel} 必须引用 expert-payload`);
    assert.match(text, /expertBody\(/, `${rel} 必须用 expertBody 构造写入体`);
  }
});
