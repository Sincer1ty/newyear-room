// 파노라마 최적화 전후의 첫 방문 로딩을 비교한다. (npm run build 후 실행)
// 전: 8K 사진 JPG 한 장 / 후: 지금 배경의 미리보기 + 4096px WebP. 나머지 코드는 같다. (전후의 그림은 서로 다르다)
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';
import { chromium } from 'playwright-core';

// 비교용 8K 사진. git에 올리지 않으므로 없으면 Poly Haven에서 받는다.
const PHOTO = 'assets-src/room.jpg';
const PHOTO_URL = 'https://dl.polyhaven.org/file/ph-assets/HDRIs/extra/Tonemapped%20JPG/christmas_photo_studio_05.jpg';
if (!existsSync(PHOTO)) {
  const res = await fetch(PHOTO_URL);
  if (!res.ok) throw new Error(`비교용 사진 다운로드 실패: ${res.status}`);
  await mkdir('assets-src', { recursive: true });
  await writeFile(PHOTO, Buffer.from(await res.arrayBuffer()));
}

const RUNS = 3;
const NETWORK = { offline: false, latency: 60, downloadThroughput: (9e6 / 8), uploadThroughput: (3e6 / 8) };
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.jpg': 'image/jpeg' };

let mode = 'after';
const server = createServer(async (req, res) => {
  const path = normalize(new URL(req.url, 'http://x').pathname);
  let file = join('dist', path.endsWith('/') || path.endsWith('\\') ? 'index.html' : path);
  if (mode === 'before') {
    if (file.endsWith('room-lowpoly-preview.webp')) return res.writeHead(404).end();
    if (file.endsWith('room-lowpoly-4k.webp')) file = PHOTO;
  }
  try {
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(body);
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise((r) => server.listen(4181, '127.0.0.1', r));
const browser = await chromium.launch({ channel: 'chrome' });

const median = (list) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];
const table = {};
for (mode of ['before', 'after']) {
  const runs = [];
  for (let i = 0; i < RUNS; i++) {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    let bytes = 0;
    cdp.on('Network.loadingFinished', (e) => (bytes += e.encodedDataLength));
    await cdp.send('Network.enable');
    await cdp.send('Network.emulateNetworkConditions', NETWORK);
    await page.goto('http://127.0.0.1:4181/');
    await page.waitForFunction(() => performance.getEntriesByName('room-sharp').length, null, { timeout: 120000 });
    const marks = await page.evaluate(() => ['room-visible', 'room-sharp'].map((n) => performance.getEntriesByName(n)[0]?.startTime));
    runs.push({ visible: marks[0] ?? marks[1], sharp: marks[1], bytes });
    await context.close();
  }
  table[mode] = {
    '방이 보이기까지(초)': (median(runs.map((r) => r.visible)) / 1000).toFixed(2),
    '선명해지기까지(초)': (median(runs.map((r) => r.sharp)) / 1000).toFixed(2),
    '전송 용량(KB)': Math.round(median(runs.map((r) => r.bytes)) / 1024),
  };
}
console.log(`하향 9Mbps, 지연 60ms, 캐시 없음, ${RUNS}회 중앙값`);
console.table(table);
await browser.close();
server.close();
