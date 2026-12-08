#!/usr/bin/env node
/**
 * SCN-0019 工作流编辑器 live 验收（Playwright WebKit + fake B3/B1）。
 * 运行：node tools/verify-workflow-editor.js
 */
import assert from 'node:assert/strict';
import { startStaticServer, launchBrowser, openPage, assertNoPageErrors } from './test-harness.js';
import { fakeB3, prepareUuidExperts } from './fake-b3.js';

const WF = '11111111-1111-4111-8111-111111111111';
const results = [];
function check(name, fn) {
  return Promise.resolve().then(fn).then(function () {
    results.push({ name: name, ok: true });
    console.log('  ✓ ' + name);
  }, function (err) {
    results.push({ name: name, ok: false, err: err });
    console.log('  ✗ ' + name + ' — ' + (err && err.message || err));
    throw err;
  });
}

async function fixtures() {
  prepareUuidExperts();
  fakeB3.reset();
}

function recorder(overrides) {
  const calls = [];
  return {
    calls: calls,
    b3: {
      handle: async function (method, path, body, headers) {
        calls.push({ method: method, path: path, body: body, headers: headers || {} });
        if (overrides) {
          const result = await overrides(method, path, body, headers, calls);
          if (result) return result;
        }
        return fakeB3.handle(method, path, body, headers);
      }
    }
  };
}

async function openEditor(base, browser, b3, id) {
  return openPage(browser, base, 'workflow-editor', 'id=' + encodeURIComponent(id || WF), { b3: b3, setup: fixtures, wait: 600 });
}

/** 打开专家选择弹层，按列表序号选中并确认，返回选中的专家 id。 */
async function pickExpert(page, index) {
  await page.locator('#if-expert-pick').click();
  await page.waitForTimeout(300);
  const row = page.locator('.xp-row').nth(index || 0);
  const expertId = await row.getAttribute('data-xp-id');
  await row.click();
  await page.waitForTimeout(250);
  await page.locator('#xp-ok').click();
  await page.waitForTimeout(350);
  return expertId;
}

async function connect(page, fromId, toId) {
  const from = await page.locator('.cv-node[data-node="' + fromId + '"] .port[data-side="right"]').boundingBox();
  const to = await page.locator('.cv-node[data-node="' + toId + '"] .port[data-side="left"]').boundingBox();
  assert.ok(from && to, '端口不可见');
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 8 });
  await page.mouse.up();
  await page.waitForTimeout(200);
}

async function main() {
  const server = await startStaticServer();
  const browser = await launchBrowser();
  try {
    await scenarioT1(server.base, browser);
    await scenarioT2(server.base, browser);
    await scenarioT3(server.base, browser);
    await scenarioT4(server.base, browser);
    await scenarioT5(server.base, browser);
    await scenarioT6(server.base, browser);
    await scenarioT7(server.base, browser);
    await scenarioT8(server.base, browser);
    await scenarioT9(server.base, browser);
    await scenarioT10(server.base, browser);
    await scenarioT11(server.base, browser);
  } finally {
    await browser.close();
    await server.close();
  }
  const failed = results.filter(function (r) { return !r.ok; }).length;
  console.log('\nSCN-0019 ' + (results.length - failed) + '/' + results.length + ' assertions passed');
  if (failed) process.exit(1);
}

async function scenarioT1(base, browser) {
  console.log('SCN-0019-T1 加载详情/layout/viewport/未知 id');
  fakeB3.reset();
  const rec = recorder();
  const ctx = await openEditor(base, browser, rec.b3);
  const page = ctx.page;
  await check('节点/边/阶段与 DTO 一致', async function () {
    assert.equal(await page.locator('.cv-node').count(), 3);
    assert.equal(await page.locator('path.hit').count(), 2);
    assert.equal(await page.locator('.cv-stage').count(), 1);
    assert.match(await page.locator('.cv-stage .stage-label').textContent(), /阶段一/);
    assert.match(await page.locator('#z-val').textContent(), /80%/);
    assert.equal(await page.locator('.cv-node[data-node="n1"]').evaluate((el) => el.style.left), '80px');
    assert.equal(await page.locator('.cv-node[data-node="n1"]').evaluate((el) => el.style.top), '120px');
  });
  await check('单击只选中，双击打开 90% 属性弹层', async function () {
    assert.equal(await page.locator('.modal-screen').count(), 0);
    await page.locator('.cv-node[data-node="n2"]').click();
    await page.waitForTimeout(150);
    assert.equal(await page.locator('.modal-screen').count(), 0, '单击不应打开属性弹层');
    assert.equal(await page.locator('.cv-node[data-node="n2"].sel').count(), 1);

    await page.locator('.cv-node[data-node="n2"]').dblclick();
    await page.waitForTimeout(250);
    const modal = page.locator('.modal-screen');
    assert.equal(await modal.count(), 1);
    assert.match(await modal.innerText(), /专家节点属性/);
    const box = await modal.boundingBox();
    const vp = page.viewportSize();
    assert.ok(Math.abs(box.width - vp.width * 0.9) <= 2, '弹层宽度应为视口 90%，实际 ' + box.width);
    assert.ok(Math.abs(box.height - vp.height * 0.9) <= 2, '弹层高度应为视口 90%，实际 ' + box.height);

    // 视口变矮后弹层跟随到新视口的 90%，内容超出时在弹层主体内部滚动
    await page.setViewportSize({ width: 1440, height: 500 });
    await page.waitForTimeout(180);
    const small = await modal.boundingBox();
    assert.ok(Math.abs(small.height - 500 * 0.9) <= 2, '尺寸变化后高度应重算，实际 ' + small.height);
    const scroll = await page.locator('.modal-screen .d-body').evaluate(function (el) {
      return { sh: el.scrollHeight, ch: el.clientHeight, overflow: getComputedStyle(el).overflowY };
    });
    assert.ok(scroll.sh > scroll.ch, '内容超高时应由弹层主体滚动');
    assert.equal(scroll.overflow, 'auto');
    await page.keyboard.press('Escape');
    assert.equal(await modal.count(), 0);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.waitForTimeout(150);

    // 阶段分组同样通过双击打开属性弹层
    await page.locator('.cv-stage .stage-label').dblclick();
    await page.waitForTimeout(200);
    assert.match(await page.locator('.modal-screen').innerText(), /阶段属性/);
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('.modal-screen').count(), 0);

    // 连线双击命中透明 path.hit，打开连线属性
    const edgePoint = await page.locator('path.hit').first().evaluate(function (el) {
      const svg = el.ownerSVGElement;
      const rect = svg.getBoundingClientRect();
      const point = el.getPointAtLength(el.getTotalLength() / 2);
      return { x: rect.left + point.x * rect.width / svg.width.baseVal.value, y: rect.top + point.y * rect.height / svg.height.baseVal.value };
    });
    await page.mouse.dblclick(edgePoint.x, edgePoint.y);
    await page.waitForTimeout(200);
    assert.match(await page.locator('.modal-screen').innerText(), /连线属性/);
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('.modal-screen').count(), 0);
  });
  await check('未知 id 显式报错，不回落第一条', async function () {
    const ctx2 = await openPage(browser, base, 'workflow-editor', 'id=not-a-workflow', { b3: rec.b3, setup: fixtures, wait: 400 });
    assert.ok(await ctx2.page.locator('#we-fatal').count());
    assert.equal(await ctx2.page.locator('.cv-node').count(), 0);
    assert.match(await ctx2.page.locator('#we-fatal').textContent(), /不存在|无法连接|失败/);
    await ctx2.page.close();
  });
  assertNoPageErrors(ctx.errors);
}

async function scenarioT2(base, browser) {
  console.log('SCN-0019-T2 编辑后保存/元数据/If-Match/布局');
  fakeB3.reset();
  const rec = recorder();
  const ctx = await openEditor(base, browser, rec.b3);
  const page = ctx.page;
  await check('改名/改专家/新增阶段与节点边后保存完整 graph', async function () {
    await page.locator('.cv-node[data-node="n2"]').dblclick();
    await page.waitForTimeout(200);
    await page.locator('#if-name').fill('需求澄清');
    const expertValue = await pickExpert(page);
    await page.locator('#if-stage').selectOption('s1');
    await page.locator('#we-inspector-close').click();
    await page.waitForTimeout(120);
    await page.locator('#we-name').fill('编辑器改名验收');
    // 新增阶段
    await page.locator('.we-pitem[data-type="stage"]').click();
    await page.waitForTimeout(150);
    // 新增 agent 并用真实端口连线接入主链：n2 → 新节点 → n3
    await page.locator('.we-pitem[data-type="agent"]').click();
    await page.waitForTimeout(200);
    const newNode = await page.locator('.cv-node').last().getAttribute('data-node');
    await connect(page, 'n2', newNode);
    await connect(page, newNode, 'n3');
    await page.locator('#we-save').click();
    await page.waitForTimeout(800);
    const update = rec.calls.find(function (c) { return c.method === 'PUT' && /^\/workflows\/[^/]+$/.test(c.path); });
    const save = rec.calls.find(function (c) { return c.method === 'PUT' && /\/definition$/.test(c.path); });
    assert.ok(update, '缺少元数据 PUT');
    assert.ok(save, '缺少 definition PUT');
    assert.equal(update.headers['If-Match'] || update.headers['if-match'], '"3"');
    assert.equal(save.headers['If-Match'] || save.headers['if-match'], '"4"');
    const graph = save.body.graph;
    assert.equal(graph.nodes.length, 4);
    assert.equal(graph.stages.length, 2);
    assert.equal(graph.nodes.find((n) => n.id === 'n2').name, '需求澄清');
    assert.equal(graph.nodes.find((n) => n.id === 'n2').expertId, expertValue);
    assert.ok(graph.nodes.every((n) => n.layout && typeof n.layout.x === 'number' && typeof n.layout.y === 'number'));
    assert.ok(graph.viewport && typeof graph.viewport.zoom === 'number');
    assert.match(await page.locator('#we-state').textContent(), /已保存 · r5/);
    assert.equal(await page.locator('#we-save').isDisabled(), false);
  });
  await check('DSL 只读预览与导出请求 JSON', async function () {
    await page.locator('#we-tab [data-t="dsl"]').click();
    await page.waitForTimeout(150);
    assert.match(await page.locator('.code-block').textContent(), /"dslVersion": 1/);
    const req = page.waitForRequest(function (r) { return /\/dsl\?format=json/.test(r.url()); });
    await page.locator('#dsl-json').click();
    await req;
    await page.waitForTimeout(250);
    assert.match(await page.locator('.toast').last().textContent(), /已导出/);
  });
  assertNoPageErrors(ctx.errors);
}

async function scenarioT3(base, browser) {
  console.log('SCN-0019-T3 非法图阻断/红框/校验面板/服务端 400 回填');
  fakeB3.reset();
  let rejectDefinition = true;
  const rec = recorder(async function (method, path) {
    if (rejectDefinition && method === 'PUT' && /\/definition$/.test(path)) {
      rejectDefinition = false;
      return { status: 400, body: { error: { code: 'validation_error', message: '工作流定义不合法', details: { issues: [{ code: 'expert_required', path: 'graph.nodes[0].expertId', message: 'start 节点必须绑定专家' }] } } } };
    }
    return null;
  });
  const ctx = await openEditor(base, browser, rec.b3);
  const page = ctx.page;
  await check('非法图保存置灰、节点红框、图级阻断与面板定位', async function () {
    await page.locator('.cv-node[data-node="n1"]').dblclick();
    await page.waitForTimeout(150);
    await page.locator('#if-type').selectOption('confirm');
    await page.waitForTimeout(250);
    assert.equal(await page.locator('#we-save').isDisabled(), true);
    assert.ok(await page.locator('#we-blocker').isVisible());
    assert.match(await page.locator('#we-blocker').textContent(), /缺少开始节点/);
    await page.locator('#we-inspector-close').click();
    await page.waitForTimeout(120);
    // 增加一个孤立节点，触发节点级错误与红框
    await page.locator('.we-pitem[data-type="agent"]').click();
    await page.waitForTimeout(200);
    const badNode = await page.locator('.cv-node').last().getAttribute('data-node');
    assert.ok(await page.locator('.cv-node[data-node="' + badNode + '"].has-error').count() >= 1);
    const issues = await page.locator('#we-issues').textContent();
    assert.match(issues, /不可达|seq|入边|出边/);
    assert.match(issues, /graph\.nodes\[/);
    // 删除孤立节点，恢复开始节点
    await page.locator('.cv-node[data-node="' + badNode + '"]').dblclick();
    await page.waitForTimeout(120);
    await page.locator('#if-del').click();
    await page.locator('#mc-ok').click();
    await page.waitForTimeout(250);
  });
  await check('修正后恢复可保存', async function () {
    await page.locator('.cv-node[data-node="n1"]').dblclick();
    await page.waitForTimeout(120);
    await page.locator('#if-type').selectOption('start');
    await pickExpert(page);
    await page.waitForTimeout(250);
    assert.equal(await page.locator('#we-save').isDisabled(), false);
    assert.equal(await page.locator('.cv-node.has-error').count(), 0);
  });
  await check('服务端 400 issues 回填定位并保留编辑态', async function () {
    await page.locator('#we-inspector-save').click();
    await page.waitForTimeout(400);
    assert.ok(await page.locator('.cv-node[data-node="n1"].has-error').count() || await page.locator('#we-issues .we-issue').count());
    assert.match(await page.locator('#we-issues').textContent(), /start 节点必须绑定专家/);
    assert.equal(await page.locator('#we-save').isDisabled(), true);
    // 本地修正一次以清除服务端 issue，再保存成功
    await page.locator('#we-inspector-close').click();
    await page.waitForTimeout(120);
    await page.locator('.cv-node[data-node="n2"]').dblclick();
    await page.waitForTimeout(150);
    await page.locator('#if-name').fill('已修正');
    await page.locator('#we-inspector-save').click();
    await page.waitForTimeout(600);
    assert.match(await page.locator('#we-state').textContent(), /已保存/);
  });
  assertNoPageErrors(ctx.errors);
}

async function scenarioT4(base, browser) {
  console.log('SCN-0019-T4 409/428/离开警告/无发布版本运行');
  fakeB3.reset();
  let failMeta = 409;
  const rec = recorder(async function (method, path) {
    if (failMeta && method === 'PUT' && /^\/workflows\/[^/]+$/.test(path)) {
      const status = failMeta;
      failMeta = status === 409 ? 428 : 0;
      return { status: status, body: { error: { code: status === 428 ? 'precondition_required' : 'revision_conflict', message: '版本冲突' } } };
    }
    return null;
  });
  const ctx = await openEditor(base, browser, rec.b3);
  const page = ctx.page;
  await check('409 不覆盖并提示刷新', async function () {
    await page.locator('.cv-node[data-node="n2"]').dblclick();
    await page.waitForTimeout(150);
    await page.locator('#if-name').fill('冲突修改');
    await page.locator('#we-inspector-close').click();
    await page.waitForTimeout(120);
    await page.locator('#we-name').fill('冲突名称');
    await page.locator('#we-save').click();
    await page.waitForTimeout(400);
    assert.match(await page.locator('.toast').last().textContent(), /刷新|冲突/);
    assert.ok(!rec.calls.some(function (c) { return c.method === 'PUT' && /\/definition$/.test(c.path); }), '409 后不得继续保存图');
  });
  await check('428 提示刷新且不覆盖', async function () {
    await page.locator('.cv-node[data-node="n2"]').dblclick();
    await page.waitForTimeout(150);
    await page.locator('#if-name').fill('再次修改');
    await page.locator('#we-inspector-close').click();
    await page.waitForTimeout(120);
    await page.locator('#we-save').click();
    await page.waitForTimeout(400);
    assert.match(await page.locator('.toast').last().textContent(), /缺少版本条件|刷新/);
  });
  await check('离开有未保存修改弹确认', async function () {
    const dialogs = [];
    page.on('dialog', async function (dialog) {
      dialogs.push(dialog.message());
      await dialog.dismiss();
    });
    await page.locator('a[href="workflow-list.html"]').first().click();
    await page.waitForTimeout(250);
    assert.ok(dialogs.length >= 1);
    assert.match(dialogs[0], /未保存/);
    assert.match(page.url(), /workflow-editor\.html/);
  });
  await check('没有发布/版本/运行入口', async function () {
    assert.equal(await page.locator('#we-publish').count(), 0);
    assert.equal(await page.locator('#we-run').count(), 0);
    const text = await page.locator('#page-body').textContent();
    assert.doesNotMatch(text, /发布|运行/);
  });
  assertNoPageErrors(ctx.errors);
}

async function scenarioT5(base, browser) {
  console.log('SCN-0019-T5 拖动可达画布边缘（左上无死区）');
  fakeB3.reset();
  const rec = recorder();
  const ctx = await openEditor(base, browser, rec.b3);
  const page = ctx.page;
  const wrap = await page.locator('#cvWrap').boundingBox();

  async function dragStartNodeToCorner() {
    const node = await page.locator('.cv-node[data-node="n1"]').boundingBox();
    assert.ok(node, '开始节点不可见');
    await page.mouse.move(node.x + 20, node.y + 20);
    await page.mouse.down();
    await page.mouse.move(wrap.x + 1, wrap.y + 1, { steps: 10 });
    await page.mouse.up();
    await page.waitForTimeout(150);
    const after = await page.locator('.cv-node[data-node="n1"]').boundingBox();
    return { gapLeft: Math.round(after.x - wrap.x), gapTop: Math.round(after.y - wrap.y) };
  }

  await check('80% 缩放下开始节点可拖到画布左上边缘', async function () {
    const gap = await dragStartNodeToCorner();
    assert.ok(gap.gapLeft <= 5, '左侧死区 ' + gap.gapLeft + 'px（应可达边缘）');
    assert.ok(gap.gapTop <= 5, '顶部死区 ' + gap.gapTop + 'px（应可达边缘）');
    const pos = await page.locator('.cv-node[data-node="n1"]').evaluate(function (el) {
      return { left: el.style.left, top: el.style.top };
    });
    assert.ok(parseFloat(pos.left) < 0 || parseFloat(pos.top) < 0, '越过画布原点时应使用负坐标，实际 left=' + pos.left + ' top=' + pos.top);
  });

  await check('45% 缩放下仍可拖到左上边缘', async function () {
    for (let i = 0; i < 6; i++) await page.evaluate(function () { document.getElementById('z-out').click(); });
    await page.waitForTimeout(150);
    assert.match(await page.locator('#z-val').textContent(), /45%/);
    const gap = await dragStartNodeToCorner();
    assert.ok(gap.gapLeft <= 5, '45% 左侧死区 ' + gap.gapLeft + 'px（应可达边缘）');
    assert.ok(gap.gapTop <= 5, '45% 顶部死区 ' + gap.gapTop + 'px（应可达边缘）');
  });

  await check('适应画布后负坐标节点仍在可视区', async function () {
    await page.evaluate(function () { document.getElementById('z-fit').click(); });
    await page.waitForTimeout(200);
    const inside = await page.evaluate(function () {
      const wrapRect = document.getElementById('cvWrap').getBoundingClientRect();
      const node = document.querySelector('.cv-node[data-node="n1"]').getBoundingClientRect();
      return node.left >= wrapRect.left - 2 && node.top >= wrapRect.top - 2;
    });
    assert.ok(inside, '负坐标节点被「适应画布」裁到可视区外');
  });

  assertNoPageErrors(ctx.errors);
}

async function scenarioT6(base, browser) {
  console.log('SCN-0019-T6 连线拖拽预览/目标高亮/非法投放');
  fakeB3.reset();
  const rec = recorder();
  const ctx = await openEditor(base, browser, rec.b3);
  const page = ctx.page;

  await check('拖拽端口显示跟随指针的虚线预览', async function () {
    const port = await page.locator('.cv-node[data-node="n2"] .port[data-side="right"]').boundingBox();
    const target = await page.locator('.cv-node[data-node="n3"]').boundingBox();
    const preview = page.locator('path.cv-link-preview');
    const start = { x: port.x + port.width / 2, y: port.y + port.height / 2 };
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(start.x + 50, start.y + 30, { steps: 4 });
    await page.waitForTimeout(80);
    assert.equal(await preview.count(), 1);
    const first = await preview.evaluate(function (el) {
      const end = el.getPointAtLength(el.getTotalLength());
      return { x: end.x, y: end.y, length: el.getTotalLength(), dash: getComputedStyle(el).strokeDasharray };
    });
    assert.ok(first.length > 20, '预览线长度应大于 20，实际 ' + first.length);
    assert.notEqual(first.dash, 'none', '预览线应为虚线');
    assert.match(await preview.getAttribute('d'), /^M [^ ]+ [^ ]+ L [^ ]+ [^ ]+$/, '预览应为直线跟随，不套用边曲线');
    await page.mouse.move(start.x + 120, start.y + 70, { steps: 4 });
    await page.waitForTimeout(80);
    const second = await preview.evaluate(function (el) {
      const end = el.getPointAtLength(el.getTotalLength());
      return { x: end.x, y: end.y };
    });
    assert.ok(second.x > first.x && second.y > first.y, '预览终点未跟随指针');
    await page.mouse.move(target.x + target.width / 2, target.y + target.height / 2, { steps: 6 });
    await page.waitForTimeout(100);
    assert.equal(await page.locator('.cv-node[data-node="n3"].link-ok').count(), 1);
    await page.mouse.up();
    await page.waitForTimeout(120);
    assert.equal(await preview.getAttribute('d'), '');
    assert.equal(await page.locator('.cv-node.link-ok, .cv-node.link-bad').count(), 0);
    assert.equal(await page.locator('path.hit').count(), 2);
  });

  await check('合法目标高亮且松开后建立连线', async function () {
    await page.locator('.we-pitem[data-type="agent"]').click();
    await page.waitForTimeout(150);
    const newNode = await page.locator('.cv-node').last().getAttribute('data-node');

    async function connect(fromId, toId) {
      const fromPort = await page.locator('.cv-node[data-node="' + fromId + '"] .port[data-side="right"]').boundingBox();
      const target = await page.locator('.cv-node[data-node="' + toId + '"]').boundingBox();
      await page.mouse.move(fromPort.x + fromPort.width / 2, fromPort.y + fromPort.height / 2);
      await page.mouse.down();
      await page.mouse.move(target.x + target.width / 2, target.y + target.height / 2, { steps: 8 });
      await page.waitForTimeout(100);
      assert.equal(await page.locator('.cv-node[data-node="' + toId + '"].link-ok').count(), 1, '目标节点未高亮为可投放');
      await page.mouse.up();
      await page.waitForTimeout(150);
    }

    assert.equal(await page.locator('path.hit').count(), 2);
    await connect('n2', newNode);
    assert.equal(await page.locator('path.hit').count(), 2, '替换同源旧边后连线数应保持 2');
    await connect(newNode, 'n3');
    assert.equal(await page.locator('path.hit').count(), 3);
    assert.equal(await page.locator('#we-save').isDisabled(), false);
  });

  await check('非法目标标红并拦截，不新增连线', async function () {
    const before = await page.locator('path.hit').count();
    const fromPort = await page.locator('.cv-node[data-node="n3"] .port[data-side="right"]').boundingBox();
    const target = await page.locator('.cv-node[data-node="n1"]').boundingBox();
    await page.mouse.move(fromPort.x + fromPort.width / 2, fromPort.y + fromPort.height / 2);
    await page.mouse.down();
    await page.mouse.move(target.x + target.width / 2, target.y + target.height / 2, { steps: 8 });
    await page.waitForTimeout(100);
    assert.equal(await page.locator('.cv-node[data-node="n1"].link-bad').count(), 1);
    assert.equal(await page.locator('.cv-node[data-node="n1"].link-ok').count(), 0);
    await page.mouse.up();
    await page.waitForTimeout(150);
    assert.equal(await page.locator('path.hit').count(), before);
    assert.match(await page.locator('.toast').last().textContent(), /结束节点不能有出边/);
    assert.equal(await page.locator('.cv-node.link-ok, .cv-node.link-bad').count(), 0);
    assert.equal(await page.locator('path.cv-link-preview').getAttribute('d'), '');
  });

  assertNoPageErrors(ctx.errors);
}

async function scenarioT7(base, browser) {
  console.log('SCN-0019-T7 四向锚点/选边落库/刷新还原');
  fakeB3.reset();
  const rec = recorder();
  const ctx = await openEditor(base, browser, rec.b3);
  const page = ctx.page;

  await check('四向锚点可拖拽，选边写入节点 layout', async function () {
    for (const id of ['n1', 'n2', 'n3']) {
      assert.equal(await page.locator('.cv-node[data-node="' + id + '"] .port[data-side]').count(), 4, id + ' 应有四向锚点');
    }
    const from = await page.locator('.cv-node[data-node="n2"] .port[data-side="bottom"]').boundingBox();
    const to = await page.locator('.cv-node[data-node="n3"] .port[data-side="top"]').boundingBox();
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 8 });
    await page.waitForTimeout(100);
    assert.equal(await page.locator('.cv-node[data-node="n3"].link-ok').count(), 1);
    await page.mouse.up();
    await page.waitForTimeout(150);
    assert.equal(await page.locator('path.hit').count(), 2, '替换旧出边后仍为 2 条边');
    await page.locator('#we-save').click();
    await page.waitForTimeout(800);
    const save = rec.calls.find(function (c) { return c.method === 'PUT' && /\/definition$/.test(c.path); });
    assert.ok(save, '缺少 definition PUT');
    const nodes = save.body.graph.nodes;
    assert.equal(nodes.find(function (n) { return n.id === 'n2'; }).layout.outSide, 'bottom');
    assert.equal(nodes.find(function (n) { return n.id === 'n3'; }).layout.inSide, 'top');
    assert.equal(nodes.find(function (n) { return n.id === 'n1'; }).layout.outSide, undefined);
  });

  await check('刷新后按 layout 还原选边，旧边仍自动选边', async function () {
    const ctx2 = await openPage(browser, base, 'workflow-editor', 'id=' + encodeURIComponent(WF), { b3: rec.b3, wait: 600 });
    const page2 = ctx2.page;
    const layout = await page2.evaluate(function () {
      const nodes = {};
      document.querySelectorAll('.cv-node').forEach(function (el) {
        nodes[el.getAttribute('data-node')] = { left: parseFloat(el.style.left), top: parseFloat(el.style.top) };
      });
      const paths = Array.prototype.map.call(document.querySelectorAll('path.e-seq'), function (path) {
        const nums = (path.getAttribute('d').match(/-?\d+(?:\.\d+)?/g) || []).map(Number);
        return { start: [nums[0], nums[1]], end: [nums[nums.length - 2], nums[nums.length - 1]] };
      });
      return { nodes: nodes, paths: paths };
    });
    function near(point, x, y) {
      return Math.abs(point[0] - x) <= 1.5 && Math.abs(point[1] - y) <= 1.5;
    }
    const n1 = layout.nodes.n1;
    const n2 = layout.nodes.n2;
    const n3 = layout.nodes.n3;
    assert.ok(layout.paths.some(function (p) {
      return near(p.start, n2.left + 84, n2.top + 58) && near(p.end, n3.left + 84, n3.top);
    }), 'n2 底部 → n3 顶部的选边未还原');
    assert.ok(layout.paths.some(function (p) {
      return near(p.start, n1.left + 168, n1.top + 29) && near(p.end, n2.left, n2.top + 29);
    }), '旧边应回落到右→左自动选边');
    await ctx2.page.close();
  });

  assertNoPageErrors(ctx.errors);
}

async function scenarioT10(base, browser) {
  console.log('SCN-0019-T10 连线终点箭头');
  fakeB3.reset();
  const rec = recorder();
  const ctx = await openEditor(base, browser, rec.b3);
  const page = ctx.page;

  await check('seq/rollback 连线带可见箭头', async function () {
    assert.equal(await page.locator('path.e-seq').count(), 2);
    const markers = await page.locator('path.e-seq').evaluateAll(function (nodes) {
      return nodes.map(function (n) { return n.getAttribute('marker-end'); });
    });
    assert.deepEqual(markers, ['url(#arw)', 'url(#arw)']);
    const seqFill = await page.locator('marker#arw path').evaluate(function (el) { return getComputedStyle(el).fill; });
    assert.equal(seqFill, 'rgb(148, 163, 184)');
    const rbFill = await page.locator('marker#arw-rb path').evaluate(function (el) { return getComputedStyle(el).fill; });
    assert.equal(rbFill, 'rgb(124, 58, 237)');
  });

  assertNoPageErrors(ctx.errors);
}

async function scenarioT11(base, browser) {
  console.log('SCN-0019-T11 专家绑定卡片与选择弹层');
  fakeB3.reset();
  const rec = recorder();
  const ctx = await openEditor(base, browser, rec.b3);
  const page = ctx.page;

  await check('绑定卡片回显姓名与角色；confirm 节点不提供绑定入口', async function () {
    await page.locator('.cv-node[data-node="n2"]').dblclick();
    await page.waitForTimeout(250);
    const card = page.locator('.modal-screen .xcard');
    assert.equal(await card.count(), 1);
    const text = await card.innerText();
    assert.match(text, /需求分析专家/);
    assert.match(text, /厘清客户真实需求/);
    assert.equal(await card.locator('#if-expert-pick').innerText(), '更换');

    await page.locator('#if-type').selectOption('confirm');
    await page.waitForTimeout(250);
    assert.equal(await page.locator('#if-expert-pick').count(), 0);
    assert.match(await page.locator('.modal-screen').innerText(), /人工确认节点不绑定专家/);

    await page.locator('#if-type').selectOption('agent');
    await page.waitForTimeout(250);
    assert.match(await page.locator('.modal-screen .xcard').innerText(), /未绑定专家/);
  });

  await check('选择弹层：搜索过滤、无结果文案与 ↑↓/Enter 绑定', async function () {
    await page.locator('#if-expert-pick').click();
    await page.waitForTimeout(350);
    assert.equal(await page.locator('.modal-screen').count(), 0, '选择弹层打开时属性弹层应已让位');
    assert.equal(await page.locator('.xp-row').count(), 8);

    await page.locator('#xp-q').fill('评审');
    await page.waitForTimeout(150);
    assert.equal(await page.locator('.xp-row').count(), 1);
    assert.match(await page.locator('.xp-row').innerText(), /评审专家/);

    await page.locator('#xp-q').fill('不存在的角色');
    await page.waitForTimeout(150);
    assert.equal(await page.locator('.xp-row').count(), 0);
    assert.match(await page.locator('#xp-list').innerText(), /没有匹配/);

    await page.locator('#xp-q').fill('');
    await page.waitForTimeout(150);
    await page.locator('#xp-q').press('ArrowDown');
    await page.waitForTimeout(150);
    assert.equal(await page.locator('.xp-row.on').count(), 1);
    await page.keyboard.press('Enter');
    await page.waitForTimeout(350);
    const card = page.locator('.modal-screen .xcard');
    assert.equal(await card.count(), 1);
    assert.match(await card.innerText(), /需求分析专家/);
    assert.match(await card.innerText(), /厘清客户真实需求/);
  });

  await check('详情区渲染职责与技能组合；Esc 取消不改绑定', async function () {
    await page.locator('#if-expert-pick').click();
    await page.waitForTimeout(300);
    await page.locator('#xp-q').fill('评审');
    await page.waitForTimeout(150);
    // 已选中的当前专家被搜索过滤后必须清空，避免确认绑定到看不见的行
    assert.equal(await page.locator('#xp-ok').isDisabled(), true);
    await page.locator('.xp-row').click();
    await page.waitForTimeout(350);
    assert.equal(await page.locator('#xp-ok').isDisabled(), false);
    const detail = page.locator('#xp-detail');
    assert.match(await detail.innerText(), /职责/);
    assert.match(await detail.innerText(), /输出通过\/回退指令/);
    assert.match(await detail.innerText(), /技能组合（2）/);
    assert.match(await detail.innerText(), /否决视角/);

    await page.keyboard.press('Escape');
    await page.waitForTimeout(350);
    const card = page.locator('.modal-screen .xcard');
    assert.equal(await card.count(), 1);
    assert.match(await card.innerText(), /需求分析专家/);
  });

  await check('详情请求失败显示错误并可重试，仍能完成绑定', async function () {
    await page.route('**/api/v1/experts/*', async function (route) {
      await route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({ error: { code: 'downstream_error', message: '上游不可用' } })
      });
    });
    await page.locator('#if-expert-pick').click();
    await page.waitForTimeout(300);
    await page.locator('.xp-row').nth(1).click();
    await page.waitForTimeout(400);
    assert.match(await page.locator('#xp-detail').innerText(), /专家详情加载失败/);

    await page.unroute('**/api/v1/experts/*');
    await page.locator('#xp-retry').click();
    await page.waitForTimeout(400);
    assert.match(await page.locator('#xp-detail').innerText(), /职责/);
    await page.locator('#xp-ok').click();
    await page.waitForTimeout(350);
    assert.match(await page.locator('.modal-screen .xcard').innerText(), /方案设计专家/);
  });

  assertNoPageErrors(ctx.errors);
}

async function scenarioT9(base, browser) {
  console.log('SCN-0019-T9 旧数据同侧进出加载后自动拆开');
  fakeB3.reset();
  prepareUuidExperts();
  const detail = (await fakeB3.handle('GET', '/workflows/' + WF)).body;
  const n2 = detail.graph.nodes.find(function (n) { return n.id === 'n2'; });
  n2.layout.inSide = 'top';
  n2.layout.outSide = 'top';
  const rec = recorder(async function (method, path) {
    if (method === 'GET' && path === '/workflows/' + WF) return { status: 200, body: detail };
    return null;
  });
  const ctx = await openPage(browser, base, 'workflow-editor', 'id=' + WF, {
    b3: rec.b3, setup: prepareUuidExperts, wait: 600
  });
  const page = ctx.page;

  await check('同侧旧数据加载后清空出口并恢复可保存', async function () {
    assert.equal(await page.locator('#we-save').isDisabled(), false);
    await page.locator('#we-save').click();
    await page.waitForTimeout(800);
    const save = rec.calls.find(function (c) { return c.method === 'PUT' && /\/definition$/.test(c.path); });
    assert.ok(save, '缺少 definition PUT');
    const saved = save.body.graph.nodes.find(function (n) { return n.id === 'n2'; });
    assert.equal(saved.layout.inSide, 'top');
    assert.equal(saved.layout.outSide, undefined);
  });

  assertNoPageErrors(ctx.errors);
}

async function scenarioT8(base, browser) {
  console.log('SCN-0019-T8 同一节点进出锚点不能相同');
  fakeB3.reset();
  const rec = recorder();
  const ctx = await openEditor(base, browser, rec.b3);
  const page = ctx.page;

  async function drag(fromId, fromSide, toId, toSide) {
    const from = await page.locator('.cv-node[data-node="' + fromId + '"] .port[data-side="' + fromSide + '"]').boundingBox();
    const to = await page.locator('.cv-node[data-node="' + toId + '"] .port[data-side="' + toSide + '"]').boundingBox();
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 8 });
    await page.waitForTimeout(100);
    return { from: from, to: to };
  }

  await check('源节点出口与已有入口相同时拦截', async function () {
    await drag('n1', 'right', 'n2', 'left');
    await page.mouse.up();
    await page.waitForTimeout(150);
    const before = await page.locator('path.hit').count();
    await drag('n2', 'left', 'n3', 'top');
    assert.equal(await page.locator('.cv-node[data-node="n3"].link-bad').count(), 1);
    assert.equal(await page.locator('.cv-node[data-node="n3"].link-ok').count(), 0);
    await page.mouse.up();
    await page.waitForTimeout(150);
    assert.equal(await page.locator('path.hit').count(), before);
    assert.match(await page.locator('.toast').last().textContent(), /不能使用同一个锚点/);
  });

  await check('目标节点入口与已有出口相同时拦截', async function () {
    await drag('n2', 'right', 'n3', 'left');
    await page.mouse.up();
    await page.waitForTimeout(150);
    const before = await page.locator('path.hit').count();
    await drag('n1', 'right', 'n2', 'right');
    assert.equal(await page.locator('.cv-node[data-node="n2"].link-bad').count(), 1);
    assert.equal(await page.locator('.cv-node[data-node="n2"].link-ok').count(), 0);
    await page.mouse.up();
    await page.waitForTimeout(150);
    assert.equal(await page.locator('path.hit').count(), before);
    assert.match(await page.locator('.toast').last().textContent(), /不能使用同一个锚点/);
  });

  assertNoPageErrors(ctx.errors);
}

main().catch(function (err) {
  console.error(err && err.stack || err);
  process.exit(1);
});