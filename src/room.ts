import * as THREE from 'three';
import { CAMERA_HEIGHT, clampToFloor } from './floor';
import { createHitArea, createProp } from './props';
import type { Item, PropType } from './state';

const PITCH_LIMIT = THREE.MathUtils.degToRad(80);
const TAP_SLOP = 8; // px. 이보다 적게 움직이면 탭으로 본다.

interface Placed {
  item: Item;
  root: THREE.Group;
}

export interface RoomEvents {
  onTap(item: Item | null): void;
  onMoved(): void;
  /** 사용자가 직접 시점을 돌릴 때 호출된다. angle은 돌린 각도(라디안). */
  onLook(angle: number): void;
  /** 프레임을 그릴 때마다 호출된다. 화면 위 HTML 표식의 위치를 맞추는 데 쓴다. */
  onFrame(): void;
}

export class Room {
  readonly renderer: THREE.WebGLRenderer;
  editable = false;

  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(65, 1, 0.05, 30);
  private sphere: THREE.Mesh<THREE.SphereGeometry, THREE.MeshBasicMaterial>;
  private ring: THREE.Mesh;
  private contactTexture = makeContactTexture();
  private placed: Placed[] = [];
  private selected: Item | null = null;
  // 트리와 벽난로가 함께 보이는 방향에서 시작한다.
  private yaw = -0.08;
  private pitch = -0.2;
  private turn: { yaw: number; pitch: number } | null = null;
  private frame = 0;
  private raycaster = new THREE.Raycaster();
  private floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), CAMERA_HEIGHT);

  constructor(private canvas: HTMLCanvasElement, private events: RoomEvents) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    // 배율 3 이상의 휴대폰에서 픽셀 수가 급격히 늘어나지 않게 막는다.
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    // 그림자는 소품이 바뀔 때만 다시 그린다. 시점만 돌릴 때는 이전 결과를 쓴다.
    this.renderer.shadowMap.autoUpdate = false;

    // 안쪽에서 바라보는 구. x축을 뒤집어 사진의 좌우를 맞추고, 반 바퀴 돌려 사진 가운데를 +x로 둔다.
    this.sphere = new THREE.Mesh(
      new THREE.SphereGeometry(20, 64, 32).scale(-1, 1, 1).rotateY(Math.PI),
      new THREE.MeshBasicMaterial({ color: '#d3a57c', depthWrite: false }),
    );
    this.sphere.renderOrder = -1;
    this.scene.add(this.sphere);

    // 사진의 창문 쪽에서 들어오는 빛
    const sun = new THREE.DirectionalLight('#fff4e6', 1.5);
    sun.position.set(1.6, 5, -5);
    sun.target.position.set(0, -CAMERA_HEIGHT, 0);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.radius = 5;
    sun.shadow.normalBias = 0.02;
    Object.assign(sun.shadow.camera, { left: -4.8, right: 4.8, top: 4.8, bottom: -4.8, near: 0.5, far: 14 });
    this.scene.add(sun, sun.target);

    // 그림자만 보이는 투명한 바닥
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(12, 12).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ opacity: 0.24 }));
    floor.position.y = -CAMERA_HEIGHT;
    floor.receiveShadow = true;

    this.ring = new THREE.Mesh(
      new THREE.RingGeometry(0.94, 1, 64).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: '#c4482a', transparent: true, depthWrite: false }),
    );
    this.ring.visible = false;
    this.scene.add(floor, this.ring);

    this.bindInput();
    new ResizeObserver(() => this.resize()).observe(canvas);
    this.resize();
  }

  setPanorama(texture: THREE.Texture) {
    const old = this.sphere.material.map;
    this.sphere.material.map = texture;
    this.sphere.material.color.set('#ffffff');
    this.sphere.material.needsUpdate = true;
    if (old && old !== this.scene.environment) old.dispose();
    this.requestRender();
  }

  /** 방 사진을 조명으로도 써서 소품의 색감을 방에 맞춘다. */
  setEnvironment(texture: THREE.Texture) {
    texture.mapping = THREE.EquirectangularReflectionMapping;
    this.scene.environment = texture;
    this.scene.environmentIntensity = 1.5;
    this.requestRender();
  }

  setItems(items: Item[]) {
    for (const p of this.placed) this.discard(p);
    this.placed = [];
    for (const item of items) this.add(item);
    this.select(null);
  }

  add(item: Item) {
    Object.assign(item, clampToFloor(item.x, item.z));
    const root = createProp(item.type);
    const { radius } = root.userData;
    // 바닥과 맞닿은 부분의 어두운 그늘. 이것이 없으면 소품이 떠 보인다.
    const contact = new THREE.Mesh(
      new THREE.PlaneGeometry(radius * 3, radius * 3).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ map: this.contactTexture, transparent: true, depthWrite: false }),
    );
    contact.position.y = 0.003;
    const hit = createHitArea(item.type);
    hit.userData.item = item;
    root.add(contact, hit);
    this.scene.add(root);
    this.placed.push({ item, root });
    this.sync(item);
  }

  remove(item: Item) {
    const index = this.placed.findIndex((p) => p.item === item);
    if (index < 0) return;
    this.discard(this.placed[index]);
    this.placed.splice(index, 1);
    if (this.selected === item) this.select(null);
    this.invalidateShadow();
  }

  /** item의 위치, 회전, 크기를 화면에 반영한다. */
  sync(item: Item) {
    const p = this.placed.find((q) => q.item === item);
    if (!p) return;
    p.root.position.set(item.x, -CAMERA_HEIGHT, item.z);
    // rot 0이면 앞면(+z)이 카메라를 향한다.
    p.root.rotation.y = Math.atan2(-item.x, -item.z) + THREE.MathUtils.degToRad(item.rot);
    p.root.scale.setScalar(item.size / 100);
    if (item === this.selected) {
      this.ring.position.set(item.x, -CAMERA_HEIGHT + 0.006, item.z);
      this.ring.scale.setScalar(p.root.userData.radius * 1.35 * p.root.scale.x);
    }
    this.invalidateShadow();
  }

  select(item: Item | null) {
    this.selected = item;
    const p = this.placed.find((q) => q.item === item);
    this.ring.visible = !!p;
    if (p) this.sync(p.item);
    this.requestRender();
  }

  /** 지금 보는 방향의 바닥 위 빈 자리 */
  spawnPoint(): { x: number; z: number } {
    const taken = (x: number, z: number) => this.placed.some((p) => Math.hypot(p.item.x - x, p.item.z - z) < 0.6);
    let first: { x: number; z: number } | null = null;
    for (const radius of [2.3, 1.8, 2.9]) {
      for (const offset of [0, 0.3, -0.3, 0.6, -0.6]) {
        const spot = clampToFloor(Math.cos(this.yaw + offset) * radius, Math.sin(this.yaw + offset) * radius);
        first ??= spot;
        if (!taken(spot.x, spot.z)) return spot;
      }
    }
    return first!;
  }

  lookAtItem(item: Item) {
    const yaw = Math.atan2(item.z, item.x);
    // 가까운 쪽으로 돌도록 각도 차이를 -π~π로 맞춘다.
    const delta = THREE.MathUtils.euclideanModulo(yaw - this.yaw + Math.PI, Math.PI * 2) - Math.PI;
    // 키 큰 소품은 가운데를 바라봐야 위쪽 표식이 화면 밖으로 나가지 않는다.
    const height = this.placed.find((p) => p.item === item)?.root.userData.height ?? 0;
    const aim = Math.max(0.5, (height * item.size) / 200);
    const target = { yaw: this.yaw + delta, pitch: -Math.atan2(CAMERA_HEIGHT - aim, Math.hypot(item.x, item.z)) };
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      this.yaw = target.yaw;
      this.pitch = target.pitch;
    } else {
      this.turn = target;
    }
    this.requestRender();
  }

  /** 소품이 화면 아래쪽 창(높이 bottom px)에 가리면 시점을 내려 창 위로 올린다. */
  keepAbove(item: Item, bottom: number) {
    const base = new THREE.Vector3(item.x, -CAMERA_HEIGHT, item.z).project(this.camera);
    const height = this.canvas.clientHeight;
    const hidden = ((1 - base.y) / 2) * height - (height - bottom - 40);
    if (base.z > 1 || hidden <= 0) return;
    const pitch = this.pitch - (hidden / height) * THREE.MathUtils.degToRad(this.camera.fov);
    this.turn = { yaw: this.yaw, pitch: Math.max(-PITCH_LIMIT, pitch) };
    this.requestRender();
  }

  /** 소품 머리 위 지점의 화면 좌표(px). 카메라 뒤에 있으면 null. */
  screenPosition(item: Item): { x: number; y: number } | null {
    const p = this.placed.find((q) => q.item === item);
    if (!p) return null;
    const v = p.root.position.clone();
    v.y += p.root.userData.height * p.root.scale.y + 0.06;
    v.project(this.camera);
    if (v.z > 1) return null;
    return { x: ((v.x + 1) / 2) * this.canvas.clientWidth, y: ((1 - v.y) / 2) * this.canvas.clientHeight };
  }

  requestRender() {
    // 변화가 있을 때만 그려 휴대폰의 배터리와 발열을 줄인다.
    this.frame ||= requestAnimationFrame(() => {
      this.frame = 0;
      this.render();
    });
  }

  /** 실제 모델로 버튼용 그림을 만든다. */
  thumbnail(type: PropType, size = 144): string {
    const target = document.createElement('canvas');
    target.width = target.height = size;
    const prop = createProp(type);
    const { height, radius } = prop.userData;
    const scene = new THREE.Scene();
    scene.add(prop, new THREE.HemisphereLight('#ffffff', '#cbb9a4', 2.4));
    const key = new THREE.DirectionalLight('#fff4e6', 2);
    key.position.set(-2, 3, 3);
    scene.add(key);
    const reach = Math.max(height / 2, radius) * 1.12;
    const camera = new THREE.OrthographicCamera(-reach, reach, reach, -reach, 0.1, 10);
    camera.position.set(0.6, height / 2 + 0.9, 3);
    camera.lookAt(0, height / 2, 0);

    const ratio = this.renderer.getPixelRatio();
    const old = this.renderer.getSize(new THREE.Vector2());
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(size, size, false);
    this.renderer.setClearColor('#000000', 0);
    this.renderer.render(scene, camera);
    target.getContext('2d')!.drawImage(this.canvas, 0, 0);
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(old.x, old.y, false);
    this.requestRender();
    return target.toDataURL('image/png');
  }

  private render() {
    if (this.turn) {
      this.yaw += (this.turn.yaw - this.yaw) * 0.14;
      this.pitch += (this.turn.pitch - this.pitch) * 0.14;
      if (Math.abs(this.turn.yaw - this.yaw) + Math.abs(this.turn.pitch - this.pitch) < 0.002) this.turn = null;
      else this.requestRender();
    }
    const c = Math.cos(this.pitch);
    this.camera.lookAt(Math.cos(this.yaw) * c, Math.sin(this.pitch), Math.sin(this.yaw) * c);
    this.camera.updateMatrixWorld();
    this.renderer.render(this.scene, this.camera);
    this.events.onFrame();
  }

  private invalidateShadow() {
    this.renderer.shadowMap.needsUpdate = true;
    this.requestRender();
  }

  private discard({ root }: Placed) {
    this.scene.remove(root);
    // 소품 도형과 재질은 종류별로 공유하므로 그늘과 판정 영역만 해제한다.
    for (const child of root.children.slice(-2) as THREE.Mesh[]) child.geometry.dispose();
  }

  private resize() {
    const { clientWidth: w, clientHeight: h } = this.canvas;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.zoom(this.camera.fov);
    // 크기를 바꾸면 캔버스가 지워지므로 깜빡이지 않게 바로 그린다.
    this.render();
  }

  private zoom(fov: number) {
    this.camera.fov = THREE.MathUtils.clamp(fov, 35, 80);
    this.camera.updateProjectionMatrix();
    this.requestRender();
  }

  private look(dx: number, dy: number) {
    this.turn = null;
    this.yaw += dx;
    this.pitch = THREE.MathUtils.clamp(this.pitch + dy, -PITCH_LIMIT, PITCH_LIMIT);
    this.events.onLook(Math.hypot(dx, dy));
    this.requestRender();
  }

  private cast(e: PointerEvent) {
    const r = this.canvas.getBoundingClientRect();
    this.raycaster.setFromCamera(
      new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2),
      this.camera,
    );
    return this.raycaster;
  }

  private itemAt(e: PointerEvent): Item | null {
    const targets = this.placed.map((p) => p.root.children.at(-1)!);
    return this.cast(e).intersectObjects(targets, false)[0]?.object.userData.item ?? null;
  }

  private bindInput() {
    const pointers = new Map<number, { x: number; y: number }>();
    let travelled = 0;
    let pinched = false;
    let pressed: Item | null = null;
    let grab: { dx: number; dz: number } | null = null;

    const spread = () => {
      const [a, b] = [...pointers.values()];
      return Math.hypot(a.x - b.x, a.y - b.y);
    };

    this.canvas.addEventListener('pointerdown', (e) => {
      this.canvas.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      this.turn = null;
      if (pointers.size > 1) {
        pinched = true;
        grab = null;
        return;
      }
      travelled = 0;
      pinched = false;
      grab = null;
      pressed = this.itemAt(e);
      const hit = pressed && this.editable && this.raycaster.ray.intersectPlane(this.floor, new THREE.Vector3());
      // 잡은 지점과 소품 중심의 차이를 기억해야 끌기 시작할 때 소품이 튀지 않는다.
      if (pressed && hit) grab = { dx: pressed.x - hit.x, dz: pressed.z - hit.z };
    });

    this.canvas.addEventListener('pointermove', (e) => {
      const last = pointers.get(e.pointerId);
      if (!last) return;
      if (pointers.size === 2) {
        const before = spread();
        pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        this.zoom((this.camera.fov * before) / Math.max(1, spread()));
        return;
      }
      const dx = e.clientX - last.x;
      const dy = e.clientY - last.y;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      travelled += Math.hypot(dx, dy);
      if (travelled < TAP_SLOP) return;

      if (grab && pressed) {
        const hit = this.cast(e).ray.intersectPlane(this.floor, new THREE.Vector3());
        if (!hit) return; // 지평선 위로 끌면 마지막 위치에 머문다.
        Object.assign(pressed, clampToFloor(hit.x + grab.dx, hit.z + grab.dz));
        if (this.selected !== pressed) this.select(pressed);
        this.sync(pressed);
      } else if (!pinched) {
        // 손가락 아래의 풍경이 손가락을 따라오는 속도
        const perPixel = THREE.MathUtils.degToRad(this.camera.fov) / this.canvas.clientHeight;
        this.look(-dx * perPixel, dy * perPixel);
      }
    });

    const release = (e: PointerEvent) => {
      if (!pointers.delete(e.pointerId) || pointers.size) return;
      if (e.type === 'pointerup' && !pinched && travelled < TAP_SLOP) this.events.onTap(pressed);
      else if (grab && travelled >= TAP_SLOP) {
        this.events.onMoved();
        this.events.onTap(pressed);
      }
      grab = pressed = null;
    };
    this.canvas.addEventListener('pointerup', release);
    this.canvas.addEventListener('pointercancel', release);

    this.canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.zoom(this.camera.fov + e.deltaY * 0.03);
    }, { passive: false });

    this.canvas.addEventListener('keydown', (e) => {
      const step = 0.08;
      const move: Record<string, [number, number]> = {
        ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, step], ArrowDown: [0, -step],
      };
      if (!move[e.key]) return;
      e.preventDefault();
      this.look(...move[e.key]);
    });
  }
}

function makeContactTexture(): THREE.Texture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(64, 64, 10, 64, 64, 64);
  g.addColorStop(0, 'rgba(40,30,24,.5)');
  g.addColorStop(0.55, 'rgba(40,30,24,.2)');
  g.addColorStop(1, 'rgba(40,30,24,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}
