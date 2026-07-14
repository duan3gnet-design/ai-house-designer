import { Mesh, MeshBuilder, Scene, StandardMaterial, type ShadowGenerator } from '@babylonjs/core';
import { WALL_THICKNESS, WALL_HEIGHT, SLAB_THICKNESS, type WallSegment3D } from '../shared/houseGeometry';

/** Khoảng hở rất nhỏ giữa các mặt tiếp giáp (sàn/tường/mái) để tránh hiện tượng "z-fighting" nhấp nháy */
export const SEAM_GAP = 0.004;
const WALL_TRIM = WALL_THICKNESS / 2;
const SKIRTING_HEIGHT = 0.1;
const CROWN_HEIGHT = 0.05;

export interface WallMaterials {
  wallMat: StandardMaterial;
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
 * Dựng 3D cho 1 đoạn tường: nếu không có lỗ mở thì dựng 1 tường đặc; nếu có (cửa ra vào/cửa sổ/cửa
 * gara) thì dựng 2 mảng tường 2 bên + đà trên (lintel) + bậu dưới (sill nếu là cửa sổ), kèm
 * kính + khung song cửa (cửa sổ) hoặc cánh cửa + tay nắm (cửa ra vào/gara).
 */
export function buildWallSegment(
  scene: Scene,
  seg: WallSegment3D,
  floorBaseY: number,
  mats: WallMaterials,
): void {
  const dx = seg.x2 - seg.x1;
  const dy = seg.y2 - seg.y1;
  const rawLength = Math.hypot(dx, dy);
  if (rawLength < 0.05) return;

  const angle = Math.atan2(dy, dx);
  const dirX = dx / rawLength;
  const dirY = dy / rawLength;
  const baseY = floorBaseY + SLAB_THICKNESS + SEAM_GAP;

  const usableStart = WALL_TRIM;
  const usableEnd = rawLength - WALL_TRIM;
  if (usableEnd <= usableStart) return;

  function boxAlong(
    startAlong: number, endAlong: number, yFrom: number, yTo: number,
    name: string, material: StandardMaterial, depth = WALL_THICKNESS, collidable = false,
  ): Mesh | null {
    const segLen = endAlong - startAlong;
    const h = yTo - yFrom;
    if (segLen <= 0.02 || h <= 0.02) return null;
    const mid = (startAlong + endAlong) / 2;
    const midX = seg.x1 + dirX * mid;
    const midZ = seg.y1 + dirY * mid;
    const box = MeshBuilder.CreateBox(name, { width: segLen, depth, height: h }, scene);
    box.position.set(midX, baseY + (yFrom + yTo) / 2, midZ);
    box.rotation.y = -angle;
    box.material = material;
    box.receiveShadows = true;
    // Chỉ các mảng tường đặc (không phải kính/cánh cửa/khung trang trí) mới cản va chạm khi tham
    // quan — nhờ vậy người tham quan vẫn đi xuyên được qua các lỗ cửa ra vào đang mở.
    if (collidable) box.checkCollisions = true;
    return box;
  }

  function sphereAt(along: number, yPos: number, name: string, material: StandardMaterial, diam: number, outward: number) {
    const midX = seg.x1 + dirX * along;
    const midZ = seg.y1 + dirY * along;
    // đẩy tay nắm nhô ra khỏi mặt tường 1 chút theo phương pháp tuyến của tường
    const normalX = Math.sin(angle) * outward;
    const normalZ = -Math.cos(angle) * outward;
    const s = MeshBuilder.CreateSphere(name, { diameter: diam, segments: 10 }, scene);
    s.position.set(midX + normalX, baseY + yPos, midZ + normalZ);
    s.material = material;
    return s;
  }

  const opening = seg.opening;

  if (!opening) {
    const wall = boxAlong(usableStart, usableEnd, SKIRTING_HEIGHT, WALL_HEIGHT - CROWN_HEIGHT, `wall-${seg.id}`, mats.wallMat, WALL_THICKNESS, true);
    if (wall && mats.castShadow) mats.shadowGen.addShadowCaster(wall);
    return;
  }

  const openStart = clamp(opening.offset, usableStart, usableEnd);
  const openEnd = clamp(opening.offset + opening.width, usableStart, usableEnd);
  const trimMat = opening.type === 'garage_door' ? mats.wallMat : mats.frameMat;

  const leftWall = boxAlong(usableStart, openStart, SKIRTING_HEIGHT, WALL_HEIGHT - CROWN_HEIGHT, `wall-${seg.id}-left`, mats.wallMat, WALL_THICKNESS, true);
  const rightWall = boxAlong(openEnd, usableEnd, SKIRTING_HEIGHT, WALL_HEIGHT - CROWN_HEIGHT, `wall-${seg.id}-right`, mats.wallMat, WALL_THICKNESS, true);
  const lintel = boxAlong(openStart, openEnd, opening.topHeight, WALL_HEIGHT, `wall-${seg.id}-lintel`, trimMat, WALL_THICKNESS, true);
  let sill: Mesh | null = null;
  if (opening.sillHeight > 0) {
    sill = boxAlong(openStart, openEnd, 0, opening.sillHeight, `wall-${seg.id}-sill`, trimMat, WALL_THICKNESS, true);
  }

  if (mats.castShadow) {
    [leftWall, rightWall, lintel, sill].forEach((m) => {
      if (m) mats.shadowGen.addShadowCaster(m);
    });
  }

  if (opening.type === 'window') {
    boxAlong(openStart, openEnd, opening.sillHeight, opening.topHeight, `glass-${seg.id}`, mats.glassMat, WALL_THICKNESS * 0.25);

    // Khung song cửa hình chữ thập (mullion) cho chân thực hơn thay vì tấm kính trơn
    const midAlong = (openStart + openEnd) / 2;
    const midHeight = (opening.sillHeight + opening.topHeight) / 2;
    boxAlong(midAlong - 0.02, midAlong + 0.02, opening.sillHeight, opening.topHeight, `mullionV-${seg.id}`, mats.frameMat, WALL_THICKNESS * 0.3);
    boxAlong(openStart, openEnd, midHeight - 0.02, midHeight + 0.02, `mullionH-${seg.id}`, mats.frameMat, WALL_THICKNESS * 0.3);
  } else {
    const panelMat = opening.type === 'garage_door' ? mats.garageDoorMat : mats.doorMat;
    boxAlong(openStart, openEnd, 0, opening.topHeight, `door-${seg.id}`, panelMat, WALL_THICKNESS * 0.3);

    if (opening.type === 'door') {
      // 2 panel chìm trang trí trên cánh cửa
      const inset = 0.07;
      const panelWidth = openEnd - openStart - inset * 2;
      if (panelWidth > 0.12) {
        const gap = 0.05;
        const totalH = opening.topHeight - inset * 2 - gap;
        const panelH = totalH / 2;
        boxAlong(openStart + inset, openEnd - inset, inset, inset + panelH, `doorPanel1-${seg.id}`, mats.doorPanelMat, WALL_THICKNESS * 0.22);
        boxAlong(openStart + inset, openEnd - inset, inset + panelH + gap, opening.topHeight - inset, `doorPanel2-${seg.id}`, mats.doorPanelMat, WALL_THICKNESS * 0.22);
      }
      // Tay nắm cửa
      const handleAlong = openEnd - 0.09;
      sphereAt(handleAlong, 1.0, `handle-${seg.id}`, mats.hardwareMat, 0.05, WALL_THICKNESS * 0.6);
    }
  }
}

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}
