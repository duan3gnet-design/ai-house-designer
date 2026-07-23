import { Mesh, MeshBuilder, Scene, StandardMaterial, type ShadowGenerator } from '@babylonjs/core';
import { SLAB_THICKNESS, WALL_HEIGHT, WALL_THICKNESS } from '../shared/houseGeometry';
import type { OpeningElement } from '../shared/types';
import { SEAM_GAP } from './wallElementBuilder';

export interface OpeningMaterials {
  glassMat: StandardMaterial;
  doorMat: StandardMaterial;
  doorPanelMat: StandardMaterial;
  frameMat: StandardMaterial;
  hardwareMat: StandardMaterial;
  garageDoorMat: StandardMaterial;
  shadowGen: ShadowGenerator;
  castShadow: boolean;
}

/**
 * Dựng khung/đà/bậu + kính hoặc cánh cửa cho 1 OpeningElement (cửa ra vào/cửa sổ/cửa gara) —
 * hoàn toàn tự chứa, không phụ thuộc bất kỳ đoạn tường nào xung quanh (khác wallBuilder.ts cũ,
 * vốn gắn liền với 1 đoạn tường). Chỉ dùng khi phần tử KHÔNG có model 3D tùy chỉnh; nếu có, xem
 * babylon/customModelLoader.ts thay thế toàn bộ phần này. Trả về mọi mesh đã tạo, đã gắn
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
    const alongLen = alongTo - alongFrom;
    const h = yTo - yFrom;
    if (alongLen <= 0.02 || h <= 0.02) return null;
    const mid = (alongFrom + alongTo) / 2;
    const midX = el.x + dirX * mid;
    const midZ = el.y + dirY * mid;
    const box = MeshBuilder.CreateBox(name, { width: alongLen, depth, height: h }, scene);
    box.position.set(midX, baseY + (yFrom + yTo) / 2, midZ);
    box.rotation.y = -angleRad;
    box.material = material;
    box.receiveShadows = true;
    // Chỉ khung/đà/bậu (không phải kính/cánh cửa/tay nắm) mới cản va chạm khi tham quan — nhờ
    // vậy người tham quan vẫn đi xuyên được qua cửa ra vào đang "mở".
    if (collidable) box.checkCollisions = true;
    box.metadata = { elementId: el.id, elementKind: el.kind };
    created.push(box);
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

  // Đà trên (lintel) từ đỉnh lỗ mở tới trần
  const lintel = boxAlong(-half, half, el.topHeight, WALL_HEIGHT, `opening-${el.id}-lintel`, mats.frameMat, WALL_THICKNESS, true);
  // Bậu dưới (sill) từ sàn tới đáy lỗ mở — chỉ có khi lỗ mở không chạm sàn (cửa sổ)
  let sill: Mesh | null = null;
  if (el.sillHeight > 0) {
    sill = boxAlong(-half, half, 0, el.sillHeight, `opening-${el.id}-sill`, mats.frameMat, WALL_THICKNESS, true);
  }
  if (mats.castShadow) {
    [lintel, sill].forEach((m) => { if (m) mats.shadowGen.addShadowCaster(m); });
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
