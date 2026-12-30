/** 카드 한 장의 상태와 URL 해시 변환. 서버가 없으므로 링크가 곧 저장소다. */

// 링크에는 배열의 순서(index)가 저장된다. 순서를 바꾸면 이미 보낸 링크가 깨지므로 뒤에만 추가한다.
export const PROP_TYPES = ['cake', 'lamp', 'plant', 'gift'] as const;
export type PropType = (typeof PROP_TYPES)[number];

export const MAX_ITEMS = 8;
export const MAX_MESSAGE = 80;
export const MAX_NAME = 12;
/** 소품 크기(%) */
export const MIN_SIZE = 50;
export const MAX_SIZE = 150;

export interface Item {
  type: PropType;
  /** 바닥 위 위치(m). 카메라가 원점이다. */
  x: number;
  z: number;
  /** 회전(도, 0~359) */
  rot: number;
  /** 크기(%, MIN_SIZE~MAX_SIZE) */
  size: number;
  message: string;
}

export interface Card {
  to: string;
  from: string;
  items: Item[];
}

export const emptyCard = (): Card => ({ to: '', from: '', items: [] });

const text = (value: unknown, max: number) =>
  typeof value === 'string' ? Array.from(value).slice(0, max).join('') : '';

const wrapDegrees = (deg: number) => ((Math.round(deg) % 360) + 360) % 360;

// 크기를 넣기 전에 만든 링크와 초안에는 값이 없으므로 원래 크기로 본다.
const toSize = (value: unknown) =>
  Number.isFinite(value) ? Math.min(MAX_SIZE, Math.max(MIN_SIZE, Math.round(value as number))) : 100;

export function encodeCard(card: Card): string {
  const compact = [
    1, // 형식 버전
    card.to,
    card.from,
    // 위치는 cm 정수로 줄여 링크를 짧게 만든다.
    card.items.map((i) => [
      PROP_TYPES.indexOf(i.type),
      Math.round(i.x * 100),
      Math.round(i.z * 100),
      wrapDegrees(i.rot),
      i.message,
      toSize(i.size),
    ]),
  ];
  const bytes = new TextEncoder().encode(JSON.stringify(compact));
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** 링크는 누구나 고칠 수 있으므로 모든 값을 검사한다. 해석할 수 없으면 null. */
export function decodeCard(encoded: string): Card | null {
  try {
    const binary = atob(encoded.replace(/-/g, '+').replace(/_/g, '/'));
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    const data: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    if (!Array.isArray(data) || data[0] !== 1 || !Array.isArray(data[3])) return null;

    const items: Item[] = [];
    for (const raw of data[3].slice(0, MAX_ITEMS)) {
      if (!Array.isArray(raw)) continue;
      const type = PROP_TYPES[raw[0] as number];
      if (!type || ![raw[1], raw[2], raw[3]].every(Number.isFinite)) continue;
      items.push({
        type,
        x: raw[1] / 100,
        z: raw[2] / 100,
        rot: wrapDegrees(raw[3]),
        message: text(raw[4], MAX_MESSAGE),
        size: toSize(raw[5]),
      });
    }
    return { to: text(data[1], MAX_NAME), from: text(data[2], MAX_NAME), items };
  } catch {
    return null;
  }
}
