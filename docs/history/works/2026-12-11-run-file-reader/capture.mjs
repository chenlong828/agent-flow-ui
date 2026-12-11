/**
 * 工序截图脚本（过程文件）：全窗口阅读入口、全窗口阅读、折叠列表。
 * 用法：node docs/history/works/2026-12-11-run-file-reader/capture.mjs
 */
import { startStaticServer, launchBrowser, openPage } from '../../../tools/test-harness.js';
import { fakeB3, prepareUuidExperts } from '../../../tools/fake-b3.js';
import { MOCK } from '../../../assets/js/mock-data.js';

const RUN_WAIT = 'aaaaaaaa-0000-4000-8000-000000000002';
const OUT = 'docs/history/works/2026-12-11-run-file-reader/assets/';

const server = await startStaticServer();
const browser = await launchBrowser();
try {
  prepareUuidExperts();
  fakeB3.reset();
  MOCK.harnesses[0].clientId = 'client-stub-01';
  const ctx = await openPage(browser, server.base, 'instance-detail', 'id=' + RUN_WAIT, { b3: fakeB3, wait: 900 });
  const page = ctx.page;
  await page.locator('.cv-node[data-node="n1"]').dblclick();
  await page.waitForSelector('.modal-screen #id-modal-body');
  await page.locator('.modal-screen #id-tabs .tab[data-t="files"]').click();
  await page.waitForSelector('.modal-screen .rf-item');
  await page.locator('.modal-screen .rf-item', { hasText: 'big.log' }).click();
  await page.waitForSelector('.modal-screen .rf-pre');
  await page.waitForTimeout(200);
  await page.screenshot({ path: OUT + 'reader-entry.png' });

  await page.locator('.modal-screen .rf-reader-open').click();
  await page.waitForSelector('.modal.id-fullmode');
  await page.waitForTimeout(320);
  await page.screenshot({ path: OUT + 'reader-full.png' });

  await page.locator('.modal.id-fullmode [data-act="toggle-list"]').click();
  await page.waitForTimeout(200);
  await page.screenshot({ path: OUT + 'reader-full-collapsed.png' });

  console.log('page errors:', ctx.errors);
} finally {
  await browser.close();
  await server.close();
}
