import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { PropType } from './state';

/**
 * 소품은 모델 파일 없이 코드로 만든다.
 * 종류마다 도형을 하나로 합치고 색은 정점에 넣어, 소품 하나를 드로우콜 1~2번으로 그린다.
 */

export const PROP_LABEL: Record<PropType, string> = {
  cake: '케이크',
  lamp: '램프',
  plant: '화분',
  gift: '선물 상자',
  pouch: '복주머니',
};

interface PropShape {
  solid: THREE.BufferGeometry;
  /** 조명과 상관없이 밝게 보이는 부분(촛불, 전등갓) */
  glow?: THREE.BufferGeometry;
  height: number;
  radius: number;
}

type Vec3 = [number, number, number];

function part(geometry: THREE.BufferGeometry, color: string, position: Vec3 = [0, 0, 0], rotation: Vec3 = [0, 0, 0]) {
  geometry.rotateX(rotation[0]).rotateY(rotation[1]).rotateZ(rotation[2]);
  geometry.translate(...position);
  geometry.deleteAttribute('uv');
  const c = new THREE.Color(color);
  const colors = new Float32Array(geometry.attributes.position.count * 3);
  for (let i = 0; i < colors.length; i += 3) c.toArray(colors, i);
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geometry;
}

const merge = (parts: THREE.BufferGeometry[]) => mergeGeometries(parts);
const lathe = (points: [number, number][], segments = 32) =>
  new THREE.LatheGeometry(points.map(([x, y]) => new THREE.Vector2(x, y)), segments);
const cylinder = (top: number, bottom: number, height: number, segments = 32) =>
  new THREE.CylinderGeometry(top, bottom, height, segments);

function cake(): PropShape {
  const solid = [
    part(lathe([[0, 0], [0.15, 0], [0.13, 0.02], [0.035, 0.05], [0.03, 0.17], [0.05, 0.19], [0.27, 0.2], [0.28, 0.225], [0, 0.225]]), '#e9e2d6'),
    part(cylinder(0.22, 0.22, 0.15, 40), '#f6e3d3', [0, 0.3, 0]),
    part(cylinder(0.225, 0.225, 0.035, 40), '#fffaf2', [0, 0.385, 0]),
    part(new THREE.TorusGeometry(0.22, 0.016, 8, 40), '#fffaf2', [0, 0.235, 0], [Math.PI / 2, 0, 0]),
  ];
  // 옆으로 흘러내린 크림과 위에 얹은 딸기
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    const drop = 0.03 + 0.025 * Math.abs(Math.sin(i * 2.3));
    solid.push(part(new THREE.CapsuleGeometry(0.022, drop, 4, 8), '#fffaf2', [Math.cos(a) * 0.212, 0.375 - drop / 2, Math.sin(a) * 0.212]));
  }
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    solid.push(part(lathe([[0.012, 0], [0.032, 0.012], [0.03, 0.028], [0.014, 0.052], [0, 0.057]], 14), '#c8322f', [Math.cos(a) * 0.165, 0.4, Math.sin(a) * 0.165]));
  }
  const glow: THREE.BufferGeometry[] = [];
  for (const [x, z] of [[0, 0.055], [0.05, -0.035], [-0.05, -0.035]]) {
    solid.push(part(cylinder(0.009, 0.009, 0.12, 10), '#3f7d6a', [x, 0.46, z]));
    glow.push(part(lathe([[0, 0], [0.012, 0.012], [0.009, 0.028], [0, 0.05]], 10), '#ffc45c', [x, 0.525, z]));
  }
  return { solid: merge(solid), glow: merge(glow), height: 0.6, radius: 0.28 };
}

function lamp(): PropShape {
  return {
    solid: merge([
      part(lathe([[0, 0], [0.16, 0], [0.16, 0.02], [0.03, 0.04], [0, 0.04]]), '#8a6a35'),
      part(cylinder(0.012, 0.012, 1.1, 12), '#a8844a', [0, 0.58, 0]),
      part(new THREE.SphereGeometry(0.022, 12, 8), '#a8844a', [0, 1.42, 0]),
      part(new THREE.TorusGeometry(0.21, 0.006, 6, 40), '#a8844a', [0, 1.08, 0], [Math.PI / 2, 0, 0]),
      part(new THREE.TorusGeometry(0.13, 0.006, 6, 40), '#a8844a', [0, 1.4, 0], [Math.PI / 2, 0, 0]),
    ]),
    glow: merge([
      part(cylinder(0.13, 0.21, 0.32, 40), '#ffe2ae', [0, 1.24, 0]),
    ]),
    height: 1.45,
    radius: 0.21,
  };
}

function plant(): PropShape {
  const parts = [
    part(lathe([[0, 0], [0.12, 0], [0.17, 0.26], [0.18, 0.28], [0.16, 0.28], [0.15, 0.25], [0, 0.25]]), '#b5633f'),
    part(cylinder(0.15, 0.15, 0.01, 24), '#4a372a', [0, 0.25, 0]),
  ];
  const greens = ['#2f6b46', '#3d8055', '#285a3c'];
  // 휘어진 잎: 납작한 원뿔 모양을 높이에 따라 바깥으로 굽힌다.
  for (let i = 0; i < 16; i++) {
    const inner = i % 2;
    const length = inner ? 0.68 : 0.52;
    const bend = inner ? 0.16 : 0.36;
    const leaf = new THREE.SphereGeometry(1, 10, 14);
    leaf.scale(0.048, length / 2, 0.008).translate(0, length / 2, 0);
    const pos = leaf.attributes.position;
    for (let v = 0; v < pos.count; v++) {
      const t = pos.getY(v) / length;
      pos.setZ(v, pos.getZ(v) + bend * t * t);
      pos.setY(v, pos.getY(v) - bend * 0.35 * t * t * t);
    }
    leaf.computeVertexNormals();
    parts.push(part(leaf, greens[i % 3], [0, 0.24, 0], [0, i * 2.4, 0]));
  }
  return { solid: merge(parts), height: 0.9, radius: 0.3 };
}

function gift(): PropShape {
  const ribbon = '#e8c36a';
  const parts = [
    part(new THREE.BoxGeometry(0.4, 0.28, 0.4), '#1f5a46', [0, 0.14, 0]),
    part(new THREE.BoxGeometry(0.43, 0.07, 0.43), '#256b53', [0, 0.3, 0]),
    part(new THREE.BoxGeometry(0.06, 0.345, 0.436), ribbon, [0, 0.169, 0]),
    part(new THREE.BoxGeometry(0.436, 0.345, 0.06), ribbon, [0, 0.169, 0]),
    part(new THREE.SphereGeometry(0.035, 16, 12), ribbon, [0, 0.365, 0]),
  ];
  for (const angle of [0.5, 0.5 + Math.PI / 2, 0.5 + Math.PI, 0.5 + Math.PI * 1.5]) {
    const loop = new THREE.TorusGeometry(0.06, 0.016, 8, 24);
    loop.scale(1.3, 0.8, 1.5).rotateZ(0.45).translate(0.085, 0.045, 0);
    parts.push(part(loop, ribbon, [0, 0.345, 0], [0, angle, 0]));
  }
  return { solid: merge(parts), height: 0.45, radius: 0.28 };
}

function pouch(): PropShape {
  const gold = '#e3b64f';
  const body = lathe([[0, 0], [0.13, 0.005], [0.21, 0.07], [0.225, 0.15], [0.18, 0.25], [0.085, 0.32], [0.075, 0.34], [0.12, 0.4], [0.16, 0.44], [0.14, 0.43], [0.06, 0.35], [0, 0.34]], 64);
  // 입구로 갈수록 깊어지는 주름
  const pos = body.attributes.position;
  for (let v = 0; v < pos.count; v++) {
    const x = pos.getX(v), z = pos.getZ(v);
    const pleat = 1 + 0.09 * Math.cos(Math.atan2(z, x) * 12) * THREE.MathUtils.smoothstep(pos.getY(v), 0.12, 0.34);
    pos.setX(v, x * pleat);
    pos.setZ(v, z * pleat * 0.8);
  }
  body.computeVertexNormals();
  const parts = [
    part(body, '#b3273a'),
    part(new THREE.TorusGeometry(0.083, 0.012, 8, 32).scale(1, 0.85, 1), gold, [0, 0.335, 0], [Math.PI / 2, 0, 0]),
    // 앞면의 둥근 금장
    part(cylinder(0.062, 0.062, 0.012, 32), gold, [0, 0.16, 0.181], [Math.PI / 2, 0, 0]),
    part(new THREE.TorusGeometry(0.036, 0.006, 8, 24), '#b3273a', [0, 0.16, 0.188]),
  ];
  for (const side of [-1, 1]) {
    const cord = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(side * 0.03, 0.335, 0.075),
      new THREE.Vector3(side * 0.09, 0.31, 0.16),
      new THREE.Vector3(side * 0.11, 0.2, 0.185),
    );
    parts.push(part(new THREE.TubeGeometry(cord, 12, 0.007, 6), gold));
    parts.push(part(new THREE.ConeGeometry(0.02, 0.07, 10), gold, [side * 0.11, 0.175, 0.187]));
  }
  return { solid: merge(parts), height: 0.45, radius: 0.23 };
}

const BUILDERS: Record<PropType, () => PropShape> = { cake, lamp, plant, gift, pouch };
const cache = new Map<PropType, PropShape>();

export function propShape(type: PropType): PropShape {
  let shape = cache.get(type);
  if (!shape) cache.set(type, (shape = BUILDERS[type]()));
  return shape;
}

const solidMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, side: THREE.DoubleSide });
const glowMaterial = new THREE.MeshBasicMaterial({ vertexColors: true });
const hitMaterial = new THREE.MeshBasicMaterial();

export function createProp(type: PropType): THREE.Group {
  const { solid, glow, height, radius } = propShape(type);
  const group = new THREE.Group();
  const body = new THREE.Mesh(solid, solidMaterial);
  body.castShadow = true;
  // 소품은 그림자를 받지 않는다. 얼룩(shadow acne)이 없어지고 휴대폰에서 그리는 비용도 준다.
  group.add(body);
  if (glow) {
    const light = new THREE.Mesh(glow, glowMaterial);
    light.castShadow = true;
    group.add(light);
  }
  return Object.assign(group, { userData: { height, radius } });
}

/** 손가락으로도 잡기 쉽도록 실제 모양보다 넉넉한, 보이지 않는 판정 영역 */
export function createHitArea(type: PropType): THREE.Mesh {
  const { height, radius } = propShape(type);
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius * 1.15, radius * 1.15, height * 1.08, 12), hitMaterial);
  mesh.position.y = height / 2;
  mesh.visible = false; // 그리지는 않지만 Raycaster는 검사한다.
  return mesh;
}
