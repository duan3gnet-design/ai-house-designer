import { Mesh, MeshBuilder, Scene, StandardMaterial, type ShadowGenerator } from '@babylonjs/core';
import { SLAB_THICKNESS, WALL_HEIGHT, WALL_THICKNESS } from '../shared/houseGeometry';
import type { OpeningElement } from '../shared/types';
import { SEAM_GAP } from './wallElementBuilder';
import { removeWallBoxEndCaps, wallFaceUV } from './wallTexture';

export interface OpeningMaterials {
  glassMat: StandardMaterial;
  doorMat: StandardMaterial;
  doorPanelMat: StandardMaterial;
  frameMat: StandardMaterial;
  /** Vật liệu tường (giống hệt tường xung quanh, kể cả độ trong suốt `wallOpacity` người
   *  dùng chỉnh) — dùng cho đà trên/bậu dưới của lỗ mở, vì 2 phần đó về bản chất là TƯỜNG,
   *  không phải khung cửa — nếu dùng nhầm `frameMat` (luôn đục 100%) thì khi người dùng
   *  giảm độ đục tường để nhìn xuyên vào nhà, riêng 2 dải này vẫn cứng đục, không
   *  trong suốt theo. */
  wallMat: StandardMaterial;
  hardwareMat: StandardMaterial;
  garageDoorMat: StandardMaterial;
  shadowGen: ShadowGenerator;
  castShadow: boolean;
}

/** Tạo 1 khối hộp đặt "dọc theo" trục của 1 OpeningElement (từ `alongFrom` đến `alongTo`,
 *  tính từ tâm lỗ mở, và từ độ cao `yFrom` đến `yTo`) — dùng chung cho cả khung/đà/bậu
 *  (`buildOpeningWallInfill`) lẫn khối kính/cánh cửa/tay nắm (`buildOpeningElement`).
 *
 *  `wallUV`: true CHỈ với đà trên/bậu dưới (phần TƯỜNG) — khi đó dùng UV theo toạ độ mét
 *  TUYỆT ĐỐI (chiếu tâm lỗ mở + `alongFrom/alongTo` lên chính hướng của lỗ mở), giống hệt công
 *  thức `wallElementBuilder.ts` dùng cho đoạn tường thường — nhờ vậy hoạ tiết nối liền mạch cả
 *  mật độ lẫn pha với đoạn tường liền kề, đồng thời bỏ 2 mặt đầu (áp sát mảnh liền kề) để tránh
 *  chồng 2 lớp mặt trong suốt tại chỗ giáp ranh khi `wallOpacity` thấp. Khung/kính/cánh
 *  cửa/tay nắm không cần việc này (không có vấn đề liền mạch với tường xung quanh) nên giữ
 *  nguyên khối hộp mặc định. */
function createOpeningBox(
  scene: Scene, el: OpeningElement, angleRad: number, dirX: number, dirY: number, baseY: number,
  alongFrom: number, alongTo: number, yFrom: number, yTo: number,
  name: string, material: StandardMaterial, depth: number, collidable: boolean,
  wallUV = false,
): Mesh | null {
  const alongLen = alongTo - alongFrom;
  const h = yTo - yFrom;
  if (alongLen <= 0.02 || h <= 0.02) return null;
  const mid = (alongFrom + alongTo) / 2;
  const midX = el.x + dirX * mid;
  const midZ = el.y + dirY * mid;
  const originU = el.x * dirX + el.y * dirY; // chiếu tâm lỗ mở lên chính hướng của nó
  const box = MeshBuilder.CreateBox(name, {
    width: alongLen, depth, height: h,
    ...(wallUV ? { faceUV: wallFaceUV(originU + alongFrom, originU + alongTo, yFrom, yTo, depth) } : {}),
  }, scene);
  if (wallUV) removeWallBoxEndCaps(box);
  box.position.set(midX, baseY + (yFrom + yTo) / 2, midZ);
  box.rotation.y = -angleRad;
  box.material = material;
  box.receiveShadows = true;
  // Chỉ khung/đà/bậu (không phải kính/cánh cửa/tay nắm) mới cản va chạm khi tham quan — nhờ
  // vậy người tham quan vẫn đi xuyên được qua cửa ra vào đang "mở".
  if (collidable) box.checkCollisions = true;
  box.metadata = { elementId: el.id, elementKind: el.kind };
  return box;
}

/**
 * Dựng đà trên (lintel) + bậu dưới (sill) cho 1 OpeningElement — phần TƯỜNG bao quanh lỗ
 * mở (từ đỉnh lỗ mở tới trần, và từ sàn tới đáy lỗ mở nếu có — tức cửa sổ), dùng
 * `wallMat` (giống tường xung quanh, kể cả độ trong suốt). LUÔN được gọi cho mọi lỗ mở,
 * KỂ CẢ khi lỗ mở đang dùng model 3D tùy chỉnh (`customModelDataUrl`) thay cho cánh
 * cửa/kính mặc định — vì model tùy chỉnh chỉ thay cho phần cánh/kính, không thay được
 * phần tường trên/dưới này (xem hooks/useDesignElementsSync.ts). Không gọi hàm này riêng
 * ở 2 nơi (vừa trong `buildOpeningElement` vừa ở hook) sẽ bị trùng lặp đà/bậu.
 */
export function buildOpeningWallInfill(
  scene: Scene, el: OpeningElement, floorBaseY: number,
  wallMat: StandardMaterial, shadowGen: ShadowGenerator, castShadow: boolean,
): Mesh[] {
  const angleRad = (el.rotationDeg * Math.PI) / 180;
  const dirX = Math.cos(angleRad);
  const dirY = Math.sin(angleRad);
  const baseY = floorBaseY + SLAB_THICKNESS + SEAM_GAP;
  const half = el.width / 2;

  const lintel = createOpeningBox(
    scene, el, angleRad, dirX, dirY, baseY, -half, half, el.topHeight, WALL_HEIGHT,
    `opening-${el.id}-lintel`, wallMat, WALL_THICKNESS, true, true,
  );
  let sill: Mesh | null = null;
  if (el.sillHeight > 0) {
    sill = createOpeningBox(
      scene, el, angleRad, dirX, dirY, baseY, -half, half, 0, el.sillHeight,
      `opening-${el.id}-sill`, wallMat, WALL_THICKNESS, true, true,
    );
  }
  if (castShadow) {
    [lintel, sill].forEach((m) => { if (m) shadowGen.addShadowCaster(m); });
  }
  return [lintel, sill].filter((m): m is Mesh => m !== null);
}

/**
 * Dựng khung/kính hoặc cánh cửa cho 1 OpeningElement (cửa ra vào/cửa sổ/cửa gara) — hoàn
 * toàn tự chứa, không phụ thuộc bất kỳ đoạn tường nào xung quanh (khác wallBuilder.ts cũ,
 * vốn gắn liền với 1 đoạn tường). KHÔNG còn dựng đà/bậu ở đây nữa (xem
 * `buildOpeningWallInfill` ở trên — luôn được gọi riêng, kể cả khi có model 3D tùy
 * chỉnh). Chỉ dùng khi phần tử KHÔNG có model 3D tùy chỉnh; nếu có, xem
 * babylon/customModelLoader.ts thay thế phần này. Trả về mọi mesh đã tạo, đã gắn
 * metadata để click chọn/tô viền sáng.
 */
export function buildOpeningElement(scene: Scene, el: OpeningElement, floorBaseY: number, mats: OpeningMaterials): Mesh[] {
  const created: Mesh[] = [];
  const angleRad = (el.rotationDeg * Math.PI) / 180;
  const dirX = Math.cos(angleRad);
  const dirY = Math.sin(angleRad);
  const baseY = floorBaseY + SLAB_THICKNESS + SEAM_GAP;
  const half = el.width / 2;

  function boxAlong(
    alongFrom: number, alongTo: number, yFrom: number, yTo: number,
    name: string, material: StandardMaterial, depth: number, collidable: boolean,
  ): Mesh | null {
    const box = createOpeningBox(scene, el, angleRad, dirX, dirY, baseY, alongFrom, alongTo, yFrom, yTo, name, material, depth, collidable);
    if (box) created.push(box);
    return box;
  }

  function sphereAt(along: number, y: number, name: string, material: StandardMaterial, diam: number, outward: number) {
    const midX = el.x + dirX * along;
    const midZ = el.y + dirY * along;
    const normalX = Math.sin(angleRad) * outward;
    const normalZ = -Math.cos(angleRad) * outward;
    const s = MeshBuilder.CreateSphere(name, { diameter: diam, segments: 10 }, scene);
    s.position.set(midX + normalX, baseY + y, midZ + normalZ);
    s.material = material;
    s.metadata = { elementId: el.id, elementKind: el.kind };
    created.push(s);
    return s;
  }

  if (el.kind === 'window') {
    boxAlong(-half, half, el.sillHeight, el.topHeight, `opening-${el.id}-glass`, mats.glassMat, WALL_THICKNESS * 0.25, false);
    // Khung song cửa hình chữ thập (mullion) cho chân thực hơn thay vì tấm kính trơn
    const midHeight = (el.sillHeight + el.topHeight) / 2;
    boxAlong(-0.02, 0.02, el.sillHeight, el.topHeight, `opening-${el.id}-mullionV`, mats.frameMat, WALL_THICKNESS * 0.3, false);
    boxAlong(-half, half, midHeight - 0.02, midHeight + 0.02, `opening-${el.id}-mullionH`, mats.frameMat, WALL_THICKNESS * 0.3, false);
  } else {
    const panelMat = el.kind === 'garage_door' ? mats.garageDoorMat : mats.doorMat;
    boxAlong(-half, half, 0, el.topHeight, `opening-${el.id}-panel`, panelMat, WALL_THICKNESS * 0.3, false);

    if (el.kind === 'door') {
      // 2 panel chìm trang trí trên cánh cửa
      const inset = 0.07;
      const panelWidth = el.width - inset * 2;
      if (panelWidth > 0.12) {
        const gap = 0.05;
        const totalH = el.topHeight - inset * 2 - gap;
        const panelH = totalH / 2;
        boxAlong(-half + inset, half - inset, inset, inset + panelH, `opening-${el.id}-panel1`, mats.doorPanelMat, WALL_THICKNESS * 0.22, false);
        boxAlong(-half + inset, half - inset, inset + panelH + gap, el.topHeight - inset, `opening-${el.id}-panel2`, mats.doorPanelMat, WALL_THICKNESS * 0.22, false);
      }
      // Tay nắm cửa
      sphereAt(half - 0.09, 1.0, `opening-${el.id}-handle`, mats.hardwareMat, 0.05, WALL_THICKNESS * 0.6);
    }
  }

  return created;
}
