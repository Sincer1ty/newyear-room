import * as THREE from 'three';
import { PROP_LABEL } from './props';
import { Room } from './room';
import { decodeCard, emptyCard, encodeCard, MAX_ITEMS, MAX_MESSAGE, MAX_NAME, PROP_TYPES, type Card, type Item } from './state';

const DRAFT_KEY = 'newyear-room-draft';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const params = new URLSearchParams(location.search);

// 해시(#) 뒤는 서버로 전송되지 않는다. 메시지가 접속 기록에 남지 않게 하려고 쿼리 대신 쓴다.
const encoded = location.hash.slice(1);
const received = encoded ? decodeCard(encoded) : null;
const card: Card = received ?? loadDraft();
// 새 링크를 같은 탭에 붙여 넣으면 해시만 바뀌므로 직접 다시 연다.
addEventListener('hashchange', () => location.reload());

let current: Item | null = null;
const badges = new Map<Item, HTMLButtonElement>();
const unread = new Set<Item>();
let view: Room;
let looked = 0;

try {
  const room = new Room($<HTMLCanvasElement>('view'), {
    onTap: (item) => (received ? openLetter(item) : openEditor(item)),
    onMoved: saveDraft,
    onLook: finishGuide,
    onFrame: () => placeBadges(),
  });
  start(room);
} catch (error) {
  console.error(error);
  toast('이 브라우저에서는 3D 화면을 열 수 없어요. 다른 브라우저로 열어 주세요.', true);
}

function start(room: Room) {
  view = room;
  if (received) startViewer();
  else startEditor();
  room.setItems(card.items);
  void loadPanorama();
  if (params.has('stats')) showStats();
  if (encoded && !received) toast('링크가 잘렸거나 깨져서 열 수 없어요. 링크를 다시 받아 주세요.', true);
}

/* ---------- 방 사진 ---------- */

/** 작은 사진(약 13KB)으로 먼저 방을 보여 주고, 선명한 사진은 준비되면 바꿔 끼운다. */
async function loadPanorama() {
  const load = async (name: string) => {
    const texture = await new THREE.TextureLoader().loadAsync(import.meta.env.BASE_URL + name);
    texture.colorSpace = THREE.SRGBColorSpace;
    // 밉맵을 끄면 메모리가 1/4 줄고, 사진 좌우 끝이 만나는 곳에 줄이 생기지 않는다.
    texture.generateMipmaps = false;
    texture.minFilter = THREE.LinearFilter;
    // 화면을 그리는 도중에 압축을 풀면 멈칫하므로 미리 풀어 둔다.
    await (texture.image as HTMLImageElement).decode();
    return texture;
  };

  try {
    const preview = await load('room-preview.webp');
    view.setEnvironment(preview);
    view.setPanorama(preview);
    performance.mark('room-visible');
  } catch (error) {
    console.warn('미리보기 사진을 건너뜁니다.', error);
  }
  try {
    const full = await load('room-4k.webp');
    view.renderer.initTexture(full);
    view.setPanorama(full);
    performance.mark('room-sharp');
  } catch (error) {
    console.error(error);
    toast('방 사진을 다 불러오지 못했어요. 연결을 확인하고 새로고침해 주세요.', true);
  }
}

/* ---------- 만들기 ---------- */

function startEditor() {
  view.editable = true;
  $('edit-top').hidden = $('tray').hidden = $('guide').hidden = false;

  for (const type of PROP_TYPES) {
    const button = document.createElement('button');
    const image = document.createElement('img');
    image.src = view.thumbnail(type);
    image.alt = '';
    button.append(image, PROP_LABEL[type]);
    button.addEventListener('click', () => {
      const item: Item = { type, ...view.spawnPoint(), rot: 0, message: '' };
      card.items.push(item);
      view.add(item);
      openEditor(item);
      changed();
    });
    $('tray').append(button);
  }

  const message = $<HTMLTextAreaElement>('message');
  message.maxLength = MAX_MESSAGE;
  message.addEventListener('input', () => {
    if (current) current.message = message.value;
    saveDraft();
  });
  $('rotation').addEventListener('input', (e) => {
    if (!current) return;
    current.rot = Number((e.target as HTMLInputElement).value);
    view.sync(current);
    saveDraft();
  });
  $('remove').addEventListener('click', () => {
    if (!current) return;
    card.items.splice(card.items.indexOf(current), 1);
    view.remove(current);
    openEditor(null);
    changed();
  });
  $('editor').addEventListener('submit', (e) => {
    e.preventDefault();
    openEditor(null);
  });

  setUpSharing();
  changed();
}

function openEditor(item: Item | null) {
  current = item;
  view.select(item);
  $('editor').hidden = !item;
  $('tray').hidden = !!item;
  if (!item) return;
  $('editor-name').textContent = PROP_LABEL[item.type];
  $<HTMLTextAreaElement>('message').value = item.message;
  $<HTMLInputElement>('rotation').value = String(item.rot);
  view.keepAbove(item, innerHeight - $('editor').getBoundingClientRect().top);
}

function changed() {
  const count = card.items.length;
  const full = count >= MAX_ITEMS;
  $('hint').textContent = !count
    ? '아래에서 소품을 골라 방에 놓아 보세요.'
    : full
      ? `소품은 ${MAX_ITEMS}개까지 놓을 수 있어요.`
      : '소품을 끌어 옮기고, 눌러서 메시지를 적으세요.';
  $<HTMLButtonElement>('share').disabled = !count;
  $('share').hidden = !count;
  for (const b of $('tray').querySelectorAll('button')) b.disabled = full;
  saveDraft();
}

function setUpSharing() {
  const dialog = $<HTMLDialogElement>('share-dialog');
  const link = $<HTMLInputElement>('link');
  const send = $<HTMLButtonElement>('send');
  const canShare = !!navigator.share && matchMedia('(pointer: coarse)').matches;
  send.textContent = canShare ? '링크 보내기' : '링크 복사';

  const refresh = () => {
    link.value = `${location.origin}${location.pathname}#${encodeCard(card)}`;
    $<HTMLAnchorElement>('open-link').href = link.value;
    saveDraft();
  };
  for (const key of ['to', 'from'] as const) {
    const input = $<HTMLInputElement>(key);
    input.maxLength = MAX_NAME;
    input.value = card[key];
    input.addEventListener('input', () => {
      card[key] = input.value;
      refresh();
    });
  }
  $('share').addEventListener('click', () => {
    openEditor(null);
    refresh();
    dialog.showModal();
  });
  send.addEventListener('click', async () => {
    try {
      if (canShare) {
        await navigator.share({ title: '새해 방이 도착했어요', url: link.value });
      } else {
        await navigator.clipboard.writeText(link.value);
        send.textContent = '복사했어요';
        setTimeout(() => (send.textContent = '링크 복사'), 1800);
      }
    } catch (error) {
      if ((error as DOMException).name === 'AbortError') return; // 공유 창을 그냥 닫은 경우
      link.select();
      send.textContent = '위 링크를 직접 복사해 주세요';
    }
  });
}

function loadDraft(): Card {
  try {
    return decodeCard(localStorage.getItem(DRAFT_KEY) ?? '') ?? emptyCard();
  } catch {
    return emptyCard(); // 저장소가 막힌 브라우저
  }
}

function saveDraft() {
  try {
    localStorage.setItem(DRAFT_KEY, encodeCard(card));
  } catch {
    // 저장하지 못해도 만들고 보내는 데는 문제가 없다.
  }
}

/* ---------- 받아 보기 ---------- */

function startViewer() {
  $('view-bottom').hidden = false;
  $('intro-title').textContent = card.to ? `${card.to}에게\n새해 방이 도착했어요` : '새해 방이 도착했어요';
  $('intro-from').textContent = card.from ? `${card.from} 보냄` : '';
  $('intro-from').hidden = !card.from;
  $('intro').addEventListener('close', () => ($('guide').hidden = false));
  $<HTMLDialogElement>('intro').showModal();

  for (const item of card.items) {
    if (!item.message.trim()) continue;
    unread.add(item);
    const badge = document.createElement('button');
    badge.setAttribute('aria-label', `${PROP_LABEL[item.type]}의 메시지 열기`);
    badge.addEventListener('click', () => openLetter(item));
    badges.set(item, badge);
    $('badges').append(badge);
  }
  $('letter-close').addEventListener('click', () => openLetter(null));
  $('next').addEventListener('click', () => {
    const items = [...badges.keys()];
    const next = [...unread][0] ?? items[(items.indexOf(current!) + 1) % items.length];
    view.lookAtItem(next);
    openLetter(next);
  });
  updateNext();
}

function openLetter(item: Item | null) {
  const badge = item && badges.get(item);
  current = badge ? item : null;
  $('letter').hidden = !badge;
  if (!item || !badge) return;
  $('letter-text').textContent = item.message;
  badge.classList.add('read');
  unread.delete(item);
  updateNext();
}

function updateNext() {
  $('next').hidden = !badges.size;
  $('next').textContent = unread.size ? `메시지 찾기 (${unread.size}개 남음)` : '메시지 다시 보기';
}

function placeBadges() {
  for (const [item, badge] of badges) {
    const p = view.screenPosition(item);
    badge.hidden = !p;
    if (p) badge.style.transform = `translate(${p.x - 22}px, ${p.y - 40}px)`;
  }
}

/* ---------- 공통 ---------- */

/** 둘러보는 방법을 알 만큼(약 15도) 직접 돌려 보면 안내를 치운다. */
function finishGuide(angle: number) {
  looked += angle;
  if (looked > 0.26) $('guide').classList.add('done');
}

function toast(message: string, stay = false) {
  $('toast').textContent = message;
  $('toast').classList.add('on');
  if (!stay) setTimeout(() => $('toast').classList.remove('on'), 2400);
}

/** 주소에 ?stats를 붙이면 렌더링 비용을 볼 수 있다. */
function showStats() {
  const box = $('stats');
  box.hidden = false;
  let last = performance.now();
  let frames = 0;
  const tick = (now: number) => {
    view.requestRender(); // 측정하는 동안에는 계속 그린다.
    frames++;
    if (now - last >= 1000) {
      const { render, memory } = view.renderer.info;
      box.textContent = `FPS ${Math.round((frames * 1000) / (now - last))}\n드로우콜 ${render.calls}\n삼각형 ${render.triangles}\n텍스처 ${memory.textures}`;
      frames = 0;
      last = now;
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}
