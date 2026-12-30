// 원본 파노라마(8192x4096 JPG)를 웹용 두 장으로 줄인다. 원본이 없으면 Poly Haven에서 받는다.
import { existsSync } from 'node:fs';
import { mkdir, stat, writeFile } from 'node:fs/promises';
import sharp from 'sharp';

const SOURCE = 'assets-src/room.jpg';
const URL_ = 'https://dl.polyhaven.org/file/ph-assets/HDRIs/extra/Tonemapped%20JPG/christmas_photo_studio_05.jpg';

if (!existsSync(SOURCE)) {
  const res = await fetch(URL_);
  if (!res.ok) throw new Error(`원본 다운로드 실패: ${res.status}`);
  await mkdir('assets-src', { recursive: true });
  await writeFile(SOURCE, Buffer.from(await res.arrayBuffer()));
}

// 4096은 대부분의 휴대폰 GPU가 지원하는 텍스처 크기다.
await sharp(SOURCE).resize(4096, 2048).webp({ quality: 90, effort: 6 }).toFile('public/room-4k.webp');
await sharp(SOURCE).resize(1024, 512).webp({ quality: 60, effort: 6 }).toFile('public/room-preview.webp');

for (const f of [SOURCE, 'public/room-4k.webp', 'public/room-preview.webp']) {
  console.log(f, `${((await stat(f)).size / 1024).toFixed(0)} KB`);
}
