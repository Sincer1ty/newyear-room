// 원본 그림을 웹용 배경 두 장(4K, 미리보기)으로 만든다.
import { stat } from 'node:fs/promises';
import { lowpoly } from './lowpoly.mjs';

// 다시 구할 수 없는 그림이라 git에 함께 올린다. (.gitignore의 예외)
const SOURCE = 'assets-src/room_lowpoly_8192x4096.jpg';

// 4096은 대부분의 휴대폰 GPU가 지원하는 텍스처 크기다.
const room = await lowpoly(SOURCE);
await room.clone().webp({ quality: 90, effort: 6 }).toFile('public/room-lowpoly-4k.webp');
await room.clone().resize(1024, 512).webp({ quality: 60, effort: 6 }).toFile('public/room-lowpoly-preview.webp');
for (const f of [SOURCE, 'public/room-lowpoly-4k.webp', 'public/room-lowpoly-preview.webp']) {
  console.log(f, `${((await stat(f)).size / 1024).toFixed(0)} KB`);
}
