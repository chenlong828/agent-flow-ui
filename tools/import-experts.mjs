// 批量导入专家：读 JSON 卡 → 校验 → 解析 Skill ID → POST/PATCH /experts。
// 只提交白名单字段；工具装配与参考知识已随 B1 迁移 0016 下线，提交会被 400 拒绝。
// 用法：node tools/import-experts.mjs [--dry-run] [--update]
import { EXPERT_CREATE_FIELDS, EXPERT_PATCH_FIELDS, expertBody } from './expert-payload.mjs';

const BASE = process.env.API_BASE || 'http://127.0.0.1:3100';
const files = ['tools/experts-tx.json', 'tools/experts-web.json'];
const args = new Set(process.argv.slice(2));
const dryRun = args.has('--dry-run');
const update = args.has('--update');

async function call(method, path, body, headers) {
  const res = await fetch(BASE + path, {
    method,
    headers: Object.assign({ 'content-type': 'application/json' }, headers || {}),
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = text; }
  if (!res.ok) throw new Error(method + ' ' + path + ' -> ' + res.status + ' ' + text.slice(0, 300));
  return json;
}

async function main() {
  const fs = await import('node:fs/promises');
  const cards = [];
  for (const f of files) {
    const raw = JSON.parse(await fs.readFile(f, 'utf8'));
    for (const c of raw) cards.push(Object.assign({ _file: f }, c));
  }

  const skills = (await call('GET', '/api/v1/skills?limit=200')).items;
  const skillByName = new Map(skills.map(s => [s.name, s.id]));

  const errors = [];
  const seen = new Set();
  const usedSkills = new Set();
  for (const c of cards) {
    if (!c.name || seen.has(c.name)) errors.push('名称缺失或重复: ' + c.name);
    seen.add(c.name);
    if (!/^#[0-9a-fA-F]{6}$/.test(c.color || '')) errors.push(c.name + ' 色值非法');
    if (!c.role || c.role.length < 15) errors.push(c.name + ' role 过短');
    if (!Array.isArray(c.skillNames)) errors.push(c.name + ' skillNames 必须是数组');
    if (!Array.isArray(c.persona) || c.persona.length !== 3) errors.push(c.name + ' persona 应为 3 个');
    for (const n of c.skillNames || []) {
      if (!skillByName.has(n)) errors.push(c.name + ' 技能不存在: ' + n);
      usedSkills.add(n);
    }
    if (new Set(c.skillNames || []).size !== (c.skillNames || []).length) errors.push(c.name + ' 技能重复');
  }
  if (errors.length) {
    console.error('校验失败:\n' + errors.join('\n'));
    process.exit(1);
  }
  console.log('校验通过：' + cards.length + ' 个专家，引用技能 ' + usedSkills.size + ' 条');
  if (usedSkills.size !== skills.length) {
    const missing = skills.map(s => s.name).filter(n => !usedSkills.has(n));
    console.error('覆盖不全，未覆盖: ' + missing.join('、'));
    process.exit(1);
  }
  if (dryRun) { console.log('dry-run，不写入'); return; }

  const existing = (await call('GET', '/api/v1/experts?limit=200')).items;
  const existingByName = new Map(existing.map(e => [e.name, e]));

  for (const c of cards) {
    const skillIds = c.skillNames.map(n => skillByName.get(n));
    const fields = {
      name: c.name,
      color: c.color,
      role: c.role,
      persona: c.persona,
      duty: c.duty,
      skillIds
    };
    const old = existingByName.get(c.name);
    if (old && update) {
      const detail = await call('GET', '/api/v1/experts/' + old.id);
      await call('PATCH', '/api/v1/experts/' + old.id, expertBody(fields, EXPERT_PATCH_FIELDS), { 'If-Match': '"' + detail.revision + '"' });
      console.log('↻ 更新 ' + c.name);
    } else if (old) {
      console.log('= 已存在，跳过 ' + c.name);
    } else {
      await call('POST', '/api/v1/experts', expertBody(fields, EXPERT_CREATE_FIELDS));
      console.log('+ 新建 ' + c.name + '（技能 ' + skillIds.length + '）');
    }
  }
}

main().catch(err => { console.error('FAIL:', err.message); process.exit(1); });
