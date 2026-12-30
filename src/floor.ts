/**
 * 파노라마 사진 속 바닥과 3D 바닥을 맞추는 계산.
 *
 * 등장방형(equirectangular) 사진에서 세로 위치는 곧 내려다보는 각도다.
 * 카메라 높이를 알면 바닥 위 한 점까지의 거리는 높이 / tan(각도)로 구할 수 있다.
 */

/** 사진 속 탁자 높이를 0.75m로 가정하고, 다리 끝(38°)과 윗면(20°)의 각도로 역산한 값(m). */
export const CAMERA_HEIGHT = 1.4;

const MIN_RADIUS = 0.9;
const MAX_RADIUS = 4;
/** 소품이 벽이나 가구에 파묻히지 않도록 두는 여유(m) */
const MARGIN = 0.25;

/**
 * [가로 위치(0~1), 바닥이 끝나는 지점을 내려다보는 각도(°)]
 * 2000x1000으로 줄인 사진에서 벽, 탁자, 소파가 바닥에 닿는 선을 읽었다. (각도 = (y - 500) * 0.18)
 * 지금 배경(room-lowpoly)은 처음 쓰던 사진과 구도가 같아 같은 값을 쓴다.
 */
const FLOOR_EDGE: ReadonlyArray<readonly [number, number]> = [
  [0.0, 25.2],
  [0.12, 27],
  [0.165, 30],
  [0.175, 40.5], // 탁자
  [0.3, 40.5],
  [0.31, 37.8], // 안락의자
  [0.358, 37.8],
  [0.375, 24],
  [0.41, 25.7], // 트리 앞 러그
  [0.475, 25.7],
  [0.485, 18], // 벽난로
  [0.545, 18],
  [0.555, 24.5], // 소파
  [0.63, 25.2],
  [0.64, 28.5], // 기둥
  [0.67, 28.5],
  [0.68, 24.5], // 문
  [0.72, 24.5],
  [0.727, 32], // 기둥
  [0.758, 32],
  [0.77, 27],
  [0.85, 31],
  [0.885, 34.5],
  [0.925, 35],
  [0.95, 29],
  [1.0, 25.2],
];

/** 방위각(rad) → 사진 가로 위치(0~1). three.js의 equirect 규칙과 같다. */
export function azimuthToU(azimuth: number): number {
  const u = azimuth / (Math.PI * 2) + 0.5;
  return u - Math.floor(u);
}

/** 그 방향으로 소품을 놓을 수 있는 가장 먼 거리(m) */
export function maxRadius(azimuth: number): number {
  const u = azimuthToU(azimuth);
  let i = 1;
  while (i < FLOOR_EDGE.length - 1 && FLOOR_EDGE[i][0] < u) i++;
  const [u0, a0] = FLOOR_EDGE[i - 1];
  const [u1, a1] = FLOOR_EDGE[i];
  const angle = a0 + ((a1 - a0) * (u - u0)) / (u1 - u0);
  const radius = CAMERA_HEIGHT / Math.tan((angle * Math.PI) / 180) - MARGIN;
  return Math.min(MAX_RADIUS, radius);
}

/** 바닥 위 위치를 놓을 수 있는 범위 안으로 옮긴다. */
export function clampToFloor(x: number, z: number): { x: number; z: number } {
  const azimuth = Math.atan2(z, x);
  const radius = Math.min(maxRadius(azimuth), Math.max(MIN_RADIUS, Math.hypot(x, z)));
  return { x: Math.cos(azimuth) * radius, z: Math.sin(azimuth) * radius };
}
