import { describe, expect, it } from 'vitest';
import { azimuthToU, clampToFloor, maxRadius } from '../src/floor';

describe('바닥 범위', () => {
  it('사진 가운데가 +x 방향이다', () => {
    expect(azimuthToU(0)).toBe(0.5);
    expect(azimuthToU(-Math.PI / 2)).toBe(0.25);
  });

  it('탁자 쪽은 벽난로 쪽보다 가깝게 막는다', () => {
    expect(maxRadius(-Math.PI / 2)).toBeLessThan(maxRadius(0));
  });

  it('모든 방향에서 놓을 수 있는 공간이 있다', () => {
    for (let a = -Math.PI; a <= Math.PI; a += 0.01) {
      expect(maxRadius(a)).toBeGreaterThan(1);
      expect(maxRadius(a)).toBeLessThanOrEqual(4);
    }
  });

  it('범위 밖은 같은 방향의 경계로 옮기고, 안쪽은 그대로 둔다', () => {
    const far = clampToFloor(100, 0);
    expect(far.x).toBeCloseTo(maxRadius(0));
    expect(far.z).toBeCloseTo(0);
    expect(clampToFloor(2, 0.5).x).toBeCloseTo(2);
    expect(Math.hypot(...Object.values(clampToFloor(0, 0)))).toBeCloseTo(0.9);
  });
});
