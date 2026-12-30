import { describe, expect, it } from 'vitest';
import { decodeCard, encodeCard, MAX_ITEMS, MAX_MESSAGE, type Card } from '../src/state';

const raw = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');

describe('카드 링크', () => {
  const card: Card = {
    to: '지우',
    from: '하늘',
    items: [
      { type: 'cake', x: 2.13, z: -0.4, rot: 90, size: 150, message: '새해 복 많이 받아 🎂\n"올해도" 잘 부탁해' },
      { type: 'gift', x: -1.5, z: 1.25, rot: 0, size: 100, message: '' },
    ],
  };

  it('한글, 이모지, 줄바꿈을 그대로 복원한다', () => {
    expect(decodeCard(encodeCard(card))).toEqual(card);
  });

  it('크기가 없는 링크는 원래 크기로 열고, 범위를 벗어난 크기는 제한한다', () => {
    const items = decodeCard(raw([1, '', '', [[0, 200, 0, 0, ''], [0, 200, 0, 0, '', 9999], [0, 200, 0, 0, '', -5], [0, 200, 0, 0, '', 'x']]]))!.items;
    expect(items.map((i) => i.size)).toEqual([100, 150, 50, 100]);
  });

  it('URL에 안전한 문자만 쓴다', () => {
    expect(encodeCard(card)).toMatch(/^[A-Za-z0-9_-]+$/);
  });

  it('가득 채운 카드도 4,000자를 넘지 않는다', () => {
    const items = Array.from({ length: MAX_ITEMS }, () => ({
      ...card.items[0], message: '가'.repeat(MAX_MESSAGE),
    }));
    expect(encodeCard({ ...card, items }).length).toBeLessThan(4000);
  });

  it('깨진 링크는 null을 돌려준다', () => {
    const cut = encodeCard(card).slice(0, -7);
    for (const bad of ['', '%%%', 'abcd', cut, raw({ a: 1 }), raw([2, '', '', []])]) {
      expect(decodeCard(bad)).toBeNull();
    }
  });

  it('모르는 소품과 잘못된 숫자는 버리고, 개수와 글자 수를 제한한다', () => {
    const ok = [0, 100, 100, -30, 'x'.repeat(500)];
    const result = decodeCard(raw([1, 5, 'f', [[99, 0, 0, 0, ''], [0, null, 0, 0, ''], 'no', ...Array(30).fill(ok)]]))!;
    expect(result.to).toBe('');
    expect(result.items.length).toBeLessThanOrEqual(MAX_ITEMS);
    expect(result.items.length).toBeGreaterThan(0);
    expect(result.items[0].rot).toBe(330);
    expect(result.items[0].message.length).toBe(MAX_MESSAGE);
  });
});
