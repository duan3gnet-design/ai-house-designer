import { Color3, MeshBuilder, Scene, StandardMaterial, TransformNode } from '@babylonjs/core';
import type { FurnitureItem } from '../shared/types';

const materialCache = new Map<string, StandardMaterial>();

function mat(scene: Scene, hex: string, key: string, alpha?: number, glow?: boolean): StandardMaterial {
  const cacheKey = `${key}-${hex}-${alpha ?? 1}-${glow ? 1 : 0}`;
  const cached = materialCache.get(cacheKey);
  if (cached) return cached;
  const m = new StandardMaterial(cacheKey, scene);
  m.diffuseColor = Color3.FromHexString(hex);
  m.specularColor = new Color3(0.05, 0.05, 0.05);
  if (alpha !== undefined) m.alpha = alpha;
  if (glow) m.emissiveColor = Color3.FromHexString(hex);
  materialCache.set(cacheKey, m);
  return m;
}

/** Gọi khi tạo lại scene mới để không giữ tham chiếu vật liệu của scene cũ đã dispose */
export function clearFurnitureMaterialCache(): void {
  materialCache.clear();
}

/**
 * Dựng 1 món nội thất bằng các khối hình học đơn giản (box/cylinder/sphere), nhóm trong 1
 * TransformNode đặt tại tâm món đồ và xoay theo rotationDeg — mọi khối con dùng toạ độ cục bộ
 * nên tự động xoay đúng theo TransformNode cha.
 */
export function buildFurnitureItem(scene: Scene, item: FurnitureItem, baseY: number): TransformNode {
  const root = new TransformNode(`furniture-${item.id}`, scene);
  root.position.set(item.x, baseY, item.y);
  root.rotation.y = (item.rotationDeg * Math.PI) / 180;

  const w = item.width;
  const d = item.depth;
  const h = item.height;

  function box(name: string, bw: number, bh: number, bd: number, lx: number, ly: number, lz: number, hex: string, alpha?: number, glow?: boolean) {
    const b = MeshBuilder.CreateBox(`${item.id}-${name}`, { width: Math.max(0.02, bw), height: Math.max(0.02, bh), depth: Math.max(0.02, bd) }, scene);
    b.position.set(lx, ly, lz);
    b.parent = root;
    b.material = mat(scene, hex, name, alpha, glow);
    b.receiveShadows = true;
    return b;
  }

  function cyl(name: string, diamTop: number, diamBottom: number, ch: number, lx: number, ly: number, lz: number, hex: string, rotZDeg = 0) {
    const c = MeshBuilder.CreateCylinder(`${item.id}-${name}`, {
      diameterTop: Math.max(0.02, diamTop), diameterBottom: Math.max(0.02, diamBottom), height: Math.max(0.02, ch), tessellation: 16,
    }, scene);
    c.position.set(lx, ly, lz);
    if (rotZDeg) c.rotation.z = (rotZDeg * Math.PI) / 180;
    c.parent = root;
    c.material = mat(scene, hex, name);
    return c;
  }

  function sphere(name: string, diam: number, lx: number, ly: number, lz: number, hex: string) {
    const s = MeshBuilder.CreateSphere(`${item.id}-${name}`, { diameter: Math.max(0.02, diam), segments: 10 }, scene);
    s.position.set(lx, ly, lz);
    s.parent = root;
    s.material = mat(scene, hex, name);
    return s;
  }

  switch (item.type) {
    case 'bed_double':
    case 'bed_single': {
      box('frame', w, 0.25, d, 0, 0.125, 0, '#6b4a35');
      box('mattress', w * 0.94, 0.18, d * 0.94, 0, 0.25 + 0.09, 0, '#f2ede1');
      box('headboard', w, 0.6, 0.08, 0, 0.25 + 0.3, -d / 2 + 0.04, '#6b4a35');
      box('pillow1', w * 0.35, 0.1, 0.35, -w * 0.22, 0.25 + 0.18 + 0.05, -d / 2 + 0.3, '#ffffff');
      box('pillow2', w * 0.35, 0.1, 0.35, w * 0.22, 0.25 + 0.18 + 0.05, -d / 2 + 0.3, '#ffffff');
      break;
    }

    case 'wardrobe': {
      box('body', w, h, d, 0, h / 2, 0, '#8a6a4a');
      box('divider', 0.02, h * 0.9, d * 0.9, 0, h / 2, 0, '#5c432c');
      break;
    }

    case 'sofa': {
      box('seat', w, 0.4, d, 0, 0.2, 0, '#7a8ba3');
      box('back', w, 0.5, 0.18, 0, 0.4 + 0.25, -d / 2 + 0.09, '#6c7d95');
      box('armL', 0.16, 0.5, d, -w / 2 + 0.08, 0.25, 0, '#6c7d95');
      box('armR', 0.16, 0.5, d, w / 2 - 0.08, 0.25, 0, '#6c7d95');
      break;
    }

    case 'coffee_table': {
      box('top', w, 0.05, d, 0, h - 0.025, 0, '#8a6a4a');
      cyl('legA', 0.05, 0.05, h - 0.05, -w / 2 + 0.08, (h - 0.05) / 2, -d / 2 + 0.08, '#5c432c');
      cyl('legB', 0.05, 0.05, h - 0.05, w / 2 - 0.08, (h - 0.05) / 2, -d / 2 + 0.08, '#5c432c');
      cyl('legC', 0.05, 0.05, h - 0.05, -w / 2 + 0.08, (h - 0.05) / 2, d / 2 - 0.08, '#5c432c');
      cyl('legD', 0.05, 0.05, h - 0.05, w / 2 - 0.08, (h - 0.05) / 2, d / 2 - 0.08, '#5c432c');
      break;
    }

    case 'tv_unit': {
      box('stand', w, 0.15, d, 0, 0.075, 0, '#3a3a3a');
      box('screen', w * 0.9, Math.max(0.3, h - 0.15), 0.04, 0, 0.15 + Math.max(0.3, h - 0.15) / 2, 0, '#111111');
      break;
    }

    case 'dining_table': {
      box('top', w, 0.05, d, 0, h - 0.025, 0, '#8a6a4a');
      cyl('legA', 0.06, 0.06, h - 0.05, -w / 2 + 0.1, (h - 0.05) / 2, -d / 2 + 0.1, '#5c432c');
      cyl('legB', 0.06, 0.06, h - 0.05, w / 2 - 0.1, (h - 0.05) / 2, -d / 2 + 0.1, '#5c432c');
      cyl('legC', 0.06, 0.06, h - 0.05, -w / 2 + 0.1, (h - 0.05) / 2, d / 2 - 0.1, '#5c432c');
      cyl('legD', 0.06, 0.06, h - 0.05, w / 2 - 0.1, (h - 0.05) / 2, d / 2 - 0.1, '#5c432c');
      break;
    }

    case 'kitchen_counter': {
      box('base', w, 0.85, d, 0, 0.425, 0, '#d8d3c8');
      box('top', w, 0.05, d + 0.05, 0, 0.85 + 0.025, 0, '#3f3f3f');
      box('upperCabinet', w * 0.9, 0.5, d * 0.7, 0, 1.65, -d * 0.15, '#e8e4da');
      break;
    }

    case 'refrigerator': {
      box('body', w, h, d, 0, h / 2, 0, '#e5e7eb');
      box('handle', 0.03, h * 0.4, 0.03, w / 2 - 0.05, h * 0.55, d / 2 + 0.02, '#9ca3af');
      break;
    }

    case 'bathtub': {
      box('outer', w, h, d, 0, h / 2, 0, '#f5f5f5');
      box('basin', w * 0.86, h * 0.6, d * 0.7, 0, h * 0.6, 0, '#cfe8f2');
      break;
    }

    case 'sink': {
      box('basin', w, 0.15, d, 0, h - 0.075, 0, '#f5f5f5');
      cyl('pedestal', 0.12, 0.16, Math.max(0.1, h - 0.15), 0, Math.max(0.1, h - 0.15) / 2, 0, '#e5e7eb');
      break;
    }

    case 'toilet': {
      box('tank', w * 0.8, 0.35, d * 0.35, 0, h * 0.75, -d * 0.32, '#f5f5f5');
      cyl('bowl', w * 0.9, w * 0.7, h * 0.55, 0, h * 0.28, d * 0.05, '#f5f5f5');
      break;
    }

    case 'aquarium': {
      box('stand', w, 0.45, d, 0, 0.225, 0, '#3a2f28');
      box('glass', w * 0.95, Math.max(0.2, h - 0.45), d * 0.9, 0, 0.45 + Math.max(0.2, h - 0.45) / 2, 0, '#bfe3f5', 0.55);
      break;
    }

    case 'plant_pot': {
      cyl('pot', w * 0.55, w * 0.75, 0.35, 0, 0.175, 0, '#a0522d');
      sphere('foliage', w * 1.1, 0, 0.35 + w * 0.5, 0, '#3f7d46');
      break;
    }

    case 'floor_lamp': {
      cyl('pole', 0.05, 0.08, h * 0.85, 0, h * 0.425, 0, '#3a3a3a');
      cyl('shade', w * 0.7, w * 0.5, h * 0.2, 0, h * 0.85 + h * 0.1, 0, '#f2e6c9');
      sphere('bulb', w * 0.25, 0, h * 0.85 + h * 0.05, 0, '#fff3d6');
      const bulbMat = mat(scene, '#fff3d6', 'bulbGlow', undefined, true);
      const bulb = root.getChildren().find((c) => c.name === `${item.id}-bulb`);
      if (bulb && 'material' in bulb) (bulb as any).material = bulbMat;
      break;
    }

    case 'ceiling_light': {
      cyl('shade', w, w * 0.6, 0.06, 0, 0, 0, '#f5f0dd');
      sphere('bulb', w * 0.4, 0, -0.06, 0, '#fff3d6');
      const bulbMat = mat(scene, '#fff3d6', 'bulbGlow', undefined, true);
      const bulb = root.getChildren().find((c) => c.name === `${item.id}-bulb`);
      if (bulb && 'material' in bulb) (bulb as any).material = bulbMat;
      break;
    }

    case 'altar': {
      box('table', w, h * 0.7, d, 0, h * 0.35, 0, '#6b3f2a');
      box('statue', w * 0.2, h * 0.3, d * 0.4, 0, h * 0.7 + h * 0.15, 0, '#d4af37');
      break;
    }

    case 'car': {
      box('body', w, h * 0.5, d, 0, h * 0.25, 0, '#2b4b7a');
      box('cabin', w * 0.75, h * 0.4, d * 0.55, 0, h * 0.5 + h * 0.2, -d * 0.05, '#1c2f4a');
      const wheelY = 0.18;
      cyl('wheelFL', 0.35, 0.35, 0.18, -w / 2 + 0.05, wheelY, -d / 2 + 0.4, '#1a1a1a', 90);
      cyl('wheelFR', 0.35, 0.35, 0.18, w / 2 - 0.05, wheelY, -d / 2 + 0.4, '#1a1a1a', 90);
      cyl('wheelRL', 0.35, 0.35, 0.18, -w / 2 + 0.05, wheelY, d / 2 - 0.4, '#1a1a1a', 90);
      cyl('wheelRR', 0.35, 0.35, 0.18, w / 2 - 0.05, wheelY, d / 2 - 0.4, '#1a1a1a', 90);
      break;
    }

    case 'storage_shelf': {
      box('body', w, h, d, 0, h / 2, 0, '#8a6a4a');
      box('shelf1', w * 0.95, 0.03, d * 0.9, 0, h * 0.35, 0, '#5c432c');
      box('shelf2', w * 0.95, 0.03, d * 0.9, 0, h * 0.65, 0, '#5c432c');
      break;
    }

    default:
      box('generic', w, h, d, 0, h / 2, 0, '#a0a0a0');
  }

  return root;
}
