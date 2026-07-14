import { Color3, MeshBuilder, Scene, SceneLoader, StandardMaterial, Texture, TransformNode, type AbstractMesh, type Node } from '@babylonjs/core';
import '@babylonjs/loaders/glTF';
import type { FurnitureItem } from '../shared/types';

const materialCache = new Map<string, StandardMaterial>();

// Cache material có texture quét từ ngoài, key theo data URL để không tạo lại texture mỗi lần build 1 món đồ
const textureMaterialCache = new Map<string, StandardMaterial>();

function mat(scene: Scene, hex: string, key: string, alpha?: number, glow?: boolean, specular?: number): StandardMaterial {
  const cacheKey = `${key}-${hex}-${alpha ?? 1}-${glow ? 1 : 0}-${specular ?? 0.05}`;
  const cached = materialCache.get(cacheKey);
  if (cached) return cached;
  const m = new StandardMaterial(cacheKey, scene);
  m.diffuseColor = Color3.FromHexString(hex);
  m.specularColor = new Color3(specular ?? 0.05, specular ?? 0.05, specular ?? 0.05);
  if (alpha !== undefined) m.alpha = alpha;
  if (glow) m.emissiveColor = Color3.FromHexString(hex);
  materialCache.set(cacheKey, m);
  return m;
}

/** Gọi khi tạo lại scene mới để không giữ tham chiếu vật liệu của scene cũ đã dispose */
export function clearFurnitureMaterialCache(): void {
  materialCache.clear();
  textureMaterialCache.clear();
}

/** Đi ngược lên chuỗi cha của 1 mesh để tìm TransformNode gốc có gắn metadata.furnitureId, dùng khi
 *  người dùng click chọn 1 món nội thất trực tiếp trong khung 3D. */
export function findFurnitureId(mesh: AbstractMesh): string | null {
  let node: Node | null = mesh;
  while (node) {
    const meta = (node as { metadata?: { furnitureId?: string } }).metadata;
    if (meta?.furnitureId) return meta.furnitureId;
    node = node.parent;
  }
  return null;
}

/** Tạo (hoặc lấy từ cache) 1 material dùng ảnh quét từ ngoài (data URL) làm diffuse texture */
function getFurnitureTextureMaterial(scene: Scene, dataUrl: string): StandardMaterial {
  const cached = textureMaterialCache.get(dataUrl);
  if (cached) return cached;
  const m = new StandardMaterial(`furnitureCustomTex-${textureMaterialCache.size}`, scene);
  const tex = new Texture(dataUrl, scene);
  tex.uScale = 2;
  tex.vScale = 2;
  m.diffuseTexture = tex;
  m.specularColor = new Color3(0.05, 0.05, 0.05);
  textureMaterialCache.set(dataUrl, m);
  return m;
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
  // Gắn metadata để nhận diện món đồ khi người dùng click chọn trực tiếp trong khung 3D
  root.metadata = { furnitureId: item.id };

  const w = item.width;
  const d = item.depth;
  const h = item.height;

  function box(name: string, bw: number, bh: number, bd: number, lx: number, ly: number, lz: number, hex: string, alpha?: number, glow?: boolean, specular?: number) {
    const b = MeshBuilder.CreateBox(`${item.id}-${name}`, { width: Math.max(0.02, bw), height: Math.max(0.02, bh), depth: Math.max(0.02, bd) }, scene);
    b.position.set(lx, ly, lz);
    b.parent = root;
    b.material = mat(scene, hex, name, alpha, glow, specular);
    b.receiveShadows = true;
    return b;
  }

  function cyl(name: string, diamTop: number, diamBottom: number, ch: number, lx: number, ly: number, lz: number, hex: string, rotZDeg = 0, specular?: number) {
    const c = MeshBuilder.CreateCylinder(`${item.id}-${name}`, {
      diameterTop: Math.max(0.02, diamTop), diameterBottom: Math.max(0.02, diamBottom), height: Math.max(0.02, ch), tessellation: 16,
    }, scene);
    c.position.set(lx, ly, lz);
    if (rotZDeg) c.rotation.z = (rotZDeg * Math.PI) / 180;
    c.parent = root;
    c.material = mat(scene, hex, name, undefined, undefined, specular);
    return c;
  }

  function sphere(name: string, diam: number, lx: number, ly: number, lz: number, hex: string, scaleY = 1, glow?: boolean) {
    const s = MeshBuilder.CreateSphere(`${item.id}-${name}`, { diameter: Math.max(0.02, diam), segments: 10 }, scene);
    s.position.set(lx, ly, lz);
    s.scaling.y = scaleY;
    s.parent = root;
    s.material = mat(scene, hex, name, undefined, glow);
    return s;
  }

  switch (item.type) {
    case 'bed_double':
    case 'bed_single': {
      box('frame', w, 0.25, d, 0, 0.125, 0, '#6b4a35');
      box('mattress', w * 0.94, 0.18, d * 0.94, 0, 0.25 + 0.09, 0, '#f2ede1');
      box('blanket', w * 0.94, 0.06, d * 0.55, 0, 0.25 + 0.18 + 0.03, d * 0.12, '#8fa8c9');
      box('headboard', w, 0.6, 0.08, 0, 0.25 + 0.3, -d / 2 + 0.04, '#6b4a35');
      box('pillow1', w * 0.35, 0.1, 0.35, -w * 0.22, 0.25 + 0.18 + 0.05, -d / 2 + 0.3, '#ffffff');
      box('pillow2', w * 0.35, 0.1, 0.35, w * 0.22, 0.25 + 0.18 + 0.05, -d / 2 + 0.3, '#ffffff');
      break;
    }

    case 'wardrobe': {
      box('body', w, h, d, 0, h / 2, 0, '#8a6a4a');
      box('divider', 0.02, h * 0.9, d * 0.9, 0, h / 2, 0, '#5c432c');
      box('panelL', w * 0.42, h * 0.85, 0.015, -w * 0.24, h / 2, -d / 2 - 0.008, '#7a5a3d');
      box('panelR', w * 0.42, h * 0.85, 0.015, w * 0.24, h / 2, -d / 2 - 0.008, '#7a5a3d');
      cyl('handleL', 0.03, 0.03, 0.14, -0.06, h * 0.5, -d / 2 - 0.03, '#c7c9cc', 90, 0.5);
      cyl('handleR', 0.03, 0.03, 0.14, 0.06, h * 0.5, -d / 2 - 0.03, '#c7c9cc', 90, 0.5);
      break;
    }

    case 'sofa': {
      box('seat', w, 0.4, d, 0, 0.2, 0, '#7a8ba3');
      box('cushionL', w * 0.46, 0.1, d * 0.85, -w * 0.24, 0.45, 0.02, '#8798af');
      box('cushionR', w * 0.46, 0.1, d * 0.85, w * 0.24, 0.45, 0.02, '#8798af');
      box('back', w, 0.5, 0.18, 0, 0.4 + 0.25, -d / 2 + 0.09, '#6c7d95');
      box('armL', 0.16, 0.5, d, -w / 2 + 0.08, 0.25, 0, '#6c7d95');
      box('armR', 0.16, 0.5, d, w / 2 - 0.08, 0.25, 0, '#6c7d95');
      cyl('legFL', 0.05, 0.05, 0.12, -w / 2 + 0.1, 0.06, -d / 2 + 0.1, '#3a2f28');
      cyl('legFR', 0.05, 0.05, 0.12, w / 2 - 0.1, 0.06, -d / 2 + 0.1, '#3a2f28');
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
      box('screen', w * 0.9, Math.max(0.3, h - 0.15), 0.04, 0, 0.15 + Math.max(0.3, h - 0.15) / 2, 0, '#0c0c0c', undefined, undefined, 0.4);
      box('bezel', w * 0.94, Math.max(0.34, h - 0.11), 0.02, 0, 0.15 + Math.max(0.3, h - 0.15) / 2, -0.01, '#1c1c1c');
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

    case 'dining_chair': {
      box('seat', w, 0.05, d, 0, h * 0.5, 0, '#8a6a4a');
      box('back', w, h * 0.5, 0.04, 0, h * 0.5 + h * 0.25, -d / 2 + 0.02, '#6b4a35');
      cyl('legA', 0.03, 0.03, h * 0.5, -w / 2 + 0.04, h * 0.25, -d / 2 + 0.04, '#5c432c');
      cyl('legB', 0.03, 0.03, h * 0.5, w / 2 - 0.04, h * 0.25, -d / 2 + 0.04, '#5c432c');
      cyl('legC', 0.03, 0.03, h * 0.5, -w / 2 + 0.04, h * 0.25, d / 2 - 0.04, '#5c432c');
      cyl('legD', 0.03, 0.03, h * 0.5, w / 2 - 0.04, h * 0.25, d / 2 - 0.04, '#5c432c');
      break;
    }

    case 'kitchen_counter': {
      box('base', w, 0.85, d, 0, 0.425, 0, '#d8d3c8');
      box('top', w, 0.05, d + 0.05, 0, 0.85 + 0.025, 0, '#3f3f3f');
      box('sinkCutout', w * 0.22, 0.03, d * 0.5, w * 0.28, 0.85 + 0.03, 0, '#1c1c1c');
      cyl('burner1', 0.12, 0.12, 0.02, -w * 0.2, 0.85 + 0.035, -d * 0.15, '#111111');
      cyl('burner2', 0.12, 0.12, 0.02, -w * 0.05, 0.85 + 0.035, -d * 0.15, '#111111');
      box('upperCabinet', w * 0.9, 0.5, d * 0.7, 0, 1.65, -d * 0.15, '#e8e4da');
      break;
    }

    case 'refrigerator': {
      box('body', w, h, d, 0, h / 2, 0, '#e5e7eb');
      box('splitLine', w * 0.98, 0.015, d * 0.98, 0, h * 0.68, 0, '#c3c7cc');
      box('handle', 0.03, h * 0.28, 0.03, w / 2 - 0.05, h * 0.78, d / 2 + 0.02, '#9ca3af');
      box('handleLower', 0.03, h * 0.2, 0.03, w / 2 - 0.05, h * 0.4, d / 2 + 0.02, '#9ca3af');
      break;
    }

    case 'bathtub': {
      box('outer', w, h, d, 0, h / 2, 0, '#f5f5f5');
      box('basin', w * 0.86, h * 0.6, d * 0.7, 0, h * 0.6, 0, '#cfe8f2');
      cyl('faucet', 0.03, 0.03, 0.18, 0, h + 0.09, -d / 2 + 0.06, '#c7c9cc', 0, 0.5);
      break;
    }

    case 'sink': {
      box('basin', w, 0.15, d, 0, h - 0.075, 0, '#f5f5f5');
      cyl('pedestal', 0.12, 0.16, Math.max(0.1, h - 0.15), 0, Math.max(0.1, h - 0.15) / 2, 0, '#e5e7eb');
      cyl('faucetBase', 0.025, 0.025, 0.14, 0, h + 0.07, -d / 2 + 0.06, '#c7c9cc', 0, 0.5);
      cyl('faucetSpout', 0.02, 0.02, 0.1, 0, h + 0.14, -d / 2 + 0.12, '#c7c9cc', 75, 0.5);
      break;
    }

    case 'toilet': {
      box('tank', w * 0.8, 0.35, d * 0.35, 0, h * 0.75, -d * 0.32, '#f5f5f5');
      cyl('bowl', w * 0.9, w * 0.7, h * 0.55, 0, h * 0.28, d * 0.05, '#f5f5f5');
      cyl('seat', w * 0.75, w * 0.75, 0.03, 0, h * 0.56, d * 0.05, '#e9e9e9');
      break;
    }

    case 'aquarium': {
      box('stand', w, 0.45, d, 0, 0.225, 0, '#3a2f28');
      box('glass', w * 0.95, Math.max(0.2, h - 0.45), d * 0.9, 0, 0.45 + Math.max(0.2, h - 0.45) / 2, 0, '#bfe3f5', 0.5);
      box('gravel', w * 0.88, 0.04, d * 0.82, 0, 0.47, 0, '#8a7a5c');
      sphere('plant', 0.1, -w * 0.25, 0.6, d * 0.2, '#2f6d3f', 1.6);
      sphere('fish1', 0.07, w * 0.1, 0.65, -d * 0.15, '#ff8a3d', 0.6);
      sphere('fish2', 0.06, -w * 0.05, 0.55, d * 0.05, '#ffb347', 0.6);
      break;
    }

    case 'plant_pot': {
      cyl('pot', w * 0.55, w * 0.75, 0.35, 0, 0.175, 0, '#a0522d');
      sphere('foliage1', w * 1.05, 0, 0.35 + w * 0.45, 0, '#3f7d46');
      sphere('foliage2', w * 0.7, w * 0.28, 0.35 + w * 0.3, w * 0.1, '#4d8f54');
      sphere('foliage3', w * 0.65, -w * 0.25, 0.35 + w * 0.35, -w * 0.15, '#356a3b');
      break;
    }

    case 'floor_lamp': {
      cyl('base', w * 0.5, w * 0.6, 0.04, 0, 0.02, 0, '#2f2f2f');
      cyl('pole', 0.05, 0.08, h * 0.8, 0, h * 0.42, 0, '#3a3a3a');
      cyl('shade', w * 0.7, w * 0.5, h * 0.2, 0, h * 0.85 + h * 0.1, 0, '#f2e6c9');
      sphere('bulb', w * 0.25, 0, h * 0.85 + h * 0.05, 0, '#fff3d6', 1, true);
      break;
    }

    case 'ceiling_light': {
      cyl('mount', w * 0.2, w * 0.2, 0.1, 0, 0.05, 0, '#c7c9cc');
      cyl('shade', w, w * 0.6, 0.06, 0, 0, 0, '#f5f0dd');
      sphere('bulb', w * 0.4, 0, -0.06, 0, '#fff3d6', 1, true);
      break;
    }

    case 'altar': {
      box('table', w, h * 0.7, d, 0, h * 0.35, 0, '#6b3f2a');
      box('trim', w * 1.02, 0.03, d * 1.02, 0, h * 0.7, 0, '#c9a24a');
      box('statue', w * 0.2, h * 0.3, d * 0.4, 0, h * 0.7 + h * 0.15, 0, '#d4af37');
      break;
    }

    case 'car': {
      box('body', w, h * 0.5, d, 0, h * 0.25, 0, '#2b4b7a');
      box('cabin', w * 0.75, h * 0.4, d * 0.55, 0, h * 0.5 + h * 0.2, -d * 0.05, '#1c2f4a');
      box('windshield', w * 0.7, h * 0.28, 0.02, 0, h * 0.5 + h * 0.22, -d * 0.05 + d * 0.275, '#8fb8d6', 0.6);
      box('mirrorL', 0.04, 0.05, 0.1, -w / 2 - 0.02, h * 0.55, -d * 0.15, '#1c2f4a');
      box('mirrorR', 0.04, 0.05, 0.1, w / 2 + 0.02, h * 0.55, -d * 0.15, '#1c2f4a');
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

  // Nếu người dùng đã quét/chọn ảnh riêng cho món đồ này, phủ texture lên tất cả các khối “thân chính”
  // (bỏ qua phần kính trong suốt và phần phát sáng như bóng đèn, màn hình tivi... để giữ hiệu ứng đúng).
  if (item.customTextureDataUrl) {
    const texMat = getFurnitureTextureMaterial(scene, item.customTextureDataUrl);
    root.getChildMeshes().forEach((mesh) => {
      const meshMat = mesh.material as StandardMaterial | null;
      if (!meshMat) return;
      const isGlassLike = meshMat.alpha < 0.99;
      const isGlow = !meshMat.emissiveColor.equals(Color3.Black());
      if (!isGlassLike && !isGlow) {
        mesh.material = texMat;
      }
    });
  }

  return root;
}

/**
 * Nạp 1 model 3D thật (.glb, dạng data URL) do AI dựng từ ảnh, thay cho việc dựng hình khối
 * đơn giản ở trên. Model được co giãn cho khớp kích thước width/height/depth của món đồ, và
 * canh giữa theo trục ngang + đặt đáy nằm trên mặt sàn, trước khi áp vị trí + góc xoay thật.
 */
export async function loadCustomFurnitureModel(scene: Scene, item: FurnitureItem, baseY: number): Promise<TransformNode> {
  const root = new TransformNode(`furniture-${item.id}`, scene);
  root.metadata = { furnitureId: item.id };

  const result = await SceneLoader.ImportMeshAsync(null, '', item.customModelDataUrl!, scene, undefined, '.glb');
  result.meshes.forEach((m) => {
    if (!m.parent) m.parent = root;
    m.receiveShadows = true;
  });

  // Đo kích thước gốc của model (lúc root chưa có vị trí/xoay gì) để tính hệ số scale khớp với
  // kích thước món đồ (width/height/depth) đã khai báo trong thiết kế.
  const initial = root.getHierarchyBoundingVectors(true);
  const size = initial.max.subtract(initial.min);
  root.scaling.set(
    size.x > 1e-4 ? item.width / size.x : 1,
    size.y > 1e-4 ? item.height / size.y : 1,
    size.z > 1e-4 ? item.depth / size.z : 1,
  );

  // Canh giữa theo trục ngang (X/Z) và đặt đáy model nằm đúng tại gốc (y=0) của root — tất cả
  // vẫn ở khung toạ độ cục bộ của root (chưa có vị trí/xoay thật), nên chỉ cần bù trừ ngay trên
  // position của từng mesh con — nhưng đơn giản hơn là bọc thêm 1 TransformNode trung gian.
  const inner = new TransformNode(`furniture-${item.id}-inner`, scene);
  result.meshes.forEach((m) => {
    if (m.parent === root) m.parent = inner;
  });
  inner.parent = root;

  const rescaled = root.getHierarchyBoundingVectors(true);
  const centerX = (rescaled.min.x + rescaled.max.x) / 2;
  const centerZ = (rescaled.min.z + rescaled.max.z) / 2;
  // Bù trừ theo đơn vị đã scale của root: vị trí của `inner` nằm trong không gian cục bộ của root
  // (bị nhân thêm với root.scaling khi tính world), nên chia ngược lại để ra đúng độ dịch mong muốn.
  inner.position.set(
    root.scaling.x !== 0 ? -centerX / root.scaling.x : 0,
    root.scaling.y !== 0 ? -rescaled.min.y / root.scaling.y : 0,
    root.scaling.z !== 0 ? -centerZ / root.scaling.z : 0,
  );

  root.position.set(item.x, baseY, item.y);
  root.rotation.y = (item.rotationDeg * Math.PI) / 180;

  return root;
}
