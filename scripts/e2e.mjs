// 빌드 결과를 설치된 Chrome으로 열어 만들기 → 보내기 → 받아 보기 흐름을 확인한다. (npm run build 후 실행)
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { preview } from 'vite';

await mkdir('.shots', { recursive: true });
const server = await preview({ preview: { port: 4180 }, logLevel: 'error' });
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch({ channel: 'chrome' });
const problems = [];

async function open(target, options) {
  const context = await browser.newContext(options);
  const page = await context.newPage();
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && problems.push(m.text()));
  page.on('pageerror', (e) => problems.push(String(e)));
  await page.goto(target);
  await page.waitForFunction(() => performance.getEntriesByName('room-sharp').length > 0);
  await page.waitForTimeout(400);
  return page;
}
const shot = (page, name) => page.screenshot({ path: `.shots/${name}.png` });
const items = (page) => page.evaluate(() => {
  const s = localStorage.getItem('newyear-room-draft').replace(/-/g, '+').replace(/_/g, '/');
  return JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(s), (c) => c.charCodeAt(0))))[3];
});
const guideIs = async (page, text) => {
  await page.waitForTimeout(400);
  assert.ok(await page.locator('#guide').isVisible(), `안내가 보여야 한다: ${text}`);
  assert.match(await page.textContent('#guide-text'), text);
};
const look = async (page, from, to) => {
  await page.mouse.move(from, 200);
  await page.mouse.down();
  await page.mouse.move(to, 200, { steps: 8 });
  await page.mouse.up();
};
const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };

try {
  const desk = await open(url, { viewport: { width: 1280, height: 800 } });
  await shot(desk, '1-empty');
  assert.equal(await desk.locator('#tray button').count(), 4);
  await guideIs(desk, /둘러/);
  await look(desk, 700, 500);
  await guideIs(desk, /골라/);
  await shot(desk, '1-guide-pick');
  await look(desk, 500, 700); // 처음 보던 방향으로 되돌린다.
  assert.equal(await desk.locator('#share').isVisible(), false, '빈 방에는 보내기 버튼이 없어야 한다');

  const messages = { 케이크: '새해 복 많이 받아!\n올해도 맛있는 거 많이 먹자', 램프: '', 화분: '무럭무럭 자라는 한 해', '선물 상자': '<b>열어 봐</b>' };
  for (const [name, message] of Object.entries(messages)) {
    await desk.getByRole('button', { name }).click();
    await desk.fill('#message', message);
    await desk.click('#editor .primary');
  }
  await guideIs(desk, /옮기고/);
  await shot(desk, '2-placed');

  // 첫 소품(케이크)을 끌면 위치가 바뀌고 시점은 그대로여야 한다.
  const before = await items(desk);
  assert.equal(before.length, 4);
  const center = { x: 640, y: 560 };
  let grabbed = null;
  for (let y = 420; y < 740 && !grabbed; y += 20) {
    await desk.mouse.click(center.x, y);
    if (await desk.locator('#editor').isVisible()) grabbed = { x: center.x, y };
    await desk.waitForTimeout(100);
  }
  assert.ok(grabbed, '소품을 눌러 고를 수 있어야 한다');
  await desk.waitForTimeout(700);
  await shot(desk, '3-selected');
  // 고른 소품은 편집 창 위로 올라오므로 창 바로 위를 잡는다.
  grabbed.y = (await desk.locator('#editor').boundingBox()).y - 60;
  await desk.mouse.move(grabbed.x, grabbed.y);
  await desk.mouse.down();
  await desk.mouse.move(grabbed.x + 60, grabbed.y + 20, { steps: 5 });
  await desk.mouse.move(grabbed.x + 120, grabbed.y + 40, { steps: 5 });
  await desk.mouse.up();
  const after = await items(desk);
  assert.equal(after.filter((a, i) => a[1] !== before[i][1] || a[2] !== before[i][2]).length, 1, '끈 소품 하나만 움직여야 한다');
  await desk.locator('#rotation').fill('90');
  assert.ok((await items(desk)).some((i) => i[3] === 90), '회전이 저장되어야 한다');
  await desk.locator('#size').fill('150');
  assert.ok((await items(desk)).some((i) => i[5] === 150), '크기가 저장되어야 한다');
  await desk.waitForTimeout(200);
  await shot(desk, '3-resized');
  await desk.click('#editor .primary');
  await desk.waitForTimeout(400);
  assert.equal(await desk.locator('#guide').isVisible(), false, '옮겨 봤으면 안내가 없어야 한다');

  // 새로고침해도 만들던 방이 남아 있어야 한다.
  await desk.reload();
  assert.equal((await items(desk)).length, 4);

  await desk.click('#share');
  await desk.fill('#to', '지우');
  await desk.fill('#from', '하늘');
  const link = await desk.inputValue('#link');
  await shot(desk, '4-share');

  const friend = await open(link, phone);
  await shot(friend, '5-intro');
  assert.match(await friend.textContent('#intro-title'), /지우에게/);
  assert.equal(await friend.locator('#guide').isVisible(), false, '첫 화면이 닫히기 전에는 안내가 없어야 한다');
  await friend.click('#intro .primary');
  await guideIs(friend, /둘러/);
  await shot(friend, '5-guide');
  assert.equal(await friend.locator('#badges button').count(), 3, '메시지가 있는 소품에만 표식이 있어야 한다');
  const seen = [];
  for (let i = 0; i < 3; i++) {
    await friend.click('#next');
    await friend.waitForTimeout(900);
    seen.push(await friend.textContent('#letter-text'));
    assert.equal(await friend.locator('#guide').isVisible(), false, '안내가 편지를 가리면 안 된다');
    if (i === 0) await shot(friend, '6-letter');
  }
  assert.deepEqual([...seen].sort(), Object.values(messages).filter(Boolean).sort(), '메시지가 글자 그대로 보여야 한다');
  await friend.click('#letter-close');
  // 버튼으로 시점이 돌아간 것은 직접 둘러본 것이 아니므로 안내가 남아 있다가, 끌면 사라진다.
  await guideIs(friend, /둘러/);
  await look(friend, 300, 80);
  await friend.waitForTimeout(600);
  assert.equal(await friend.locator('#guide').isVisible(), false, '둘러보면 안내가 사라져야 한다');
  await shot(friend, '7-room');
  assert.equal(await friend.evaluate(() => localStorage.length), 0, '받은 카드가 내 초안을 덮어쓰면 안 된다');

  const maker = await open(url, phone);
  await maker.getByRole('button', { name: '선물 상자' }).tap();
  await maker.waitForTimeout(900);
  await shot(maker, '8-phone-edit');
  await maker.click('#remove');
  assert.equal((await items(maker)).length, 0);
  await shot(maker, '9-phone-empty');

  const broken = await open(`${url}#abcd`, phone);
  assert.match(await broken.textContent('#toast'), /링크/);

  assert.deepEqual(problems, [], '콘솔 오류가 없어야 한다');
  console.log('통과. 링크 길이:', link.length);
} finally {
  if (problems.length) console.log('콘솔:', [...new Set(problems)]);
  await browser.close();
  await server.close();
}
