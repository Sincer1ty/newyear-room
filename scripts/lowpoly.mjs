// 8192x4096 로우폴리 방 그림을 4096x2048 배경으로 줄인다. 그림체를 바꾸는 효과는 넣지 않는다.
import sharp from 'sharp';

const WIDTH = 4096, HEIGHT = 2048;

/** 좌우 끝의 밝기 차이를 양쪽에 나눠 풀어 이음매 줄을 없앤다. */
function closeSeam(data) {
  const REACH = 320, EDGE = 8, SPAN = 24;
  const diff = Array.from({ length: HEIGHT }, (_, y) => [0, 1, 2].map((c) => {
    let d = 0;
    for (let x = 0; x < EDGE; x++) d += data[(y * WIDTH + WIDTH - 1 - x) * 3 + c] - data[(y * WIDTH + x) * 3 + c];
    return d / EDGE;
  }));
  const out = Buffer.from(data);
  for (let y = 0; y < HEIGHT; y++) {
    for (let c = 0; c < 3; c++) {
      let d = 0, n = 0;
      for (let k = Math.max(0, y - SPAN); k <= Math.min(HEIGHT - 1, y + SPAN); k++) { d += diff[k][c]; n++; }
      // 큰 차이는 밝기가 아니라 무늬가 다른 것이므로 조금만 고친다.
      const half = Math.max(-8, Math.min(8, d / n / 2));
      for (let x = 0; x < REACH; x++) {
        const t = 1 - x / REACH;
        const l = (y * WIDTH + x) * 3 + c, r = (y * WIDTH + WIDTH - 1 - x) * 3 + c;
        out[l] = Math.max(0, Math.min(255, Math.round(data[l] + half * t)));
        out[r] = Math.max(0, Math.min(255, Math.round(data[r] - half * t)));
      }
    }
  }
  return out;
}

export async function lowpoly(source) {
  const image = await sharp(source).resize(WIDTH, HEIGHT).removeAlpha().raw().toBuffer();
  return sharp(closeSeam(image), { raw: { width: WIDTH, height: HEIGHT, channels: 3 } });
}
