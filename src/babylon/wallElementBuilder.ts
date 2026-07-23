import { Mesh, MeshBuilder, Scene, StandardMaterial } from '@babylonjs/core';
import { SLAB_THICKNESS, WALL_HEIGHT, WALL_THICKNESS } from '../shared/houseGeometry';
import type { WallElement } from '../shared/types';

const SKIRTING_HEIGHT = 0.1;
const CROWN_HEIGHT = 0.05;
/** Khoảng hở rất nhỏ giữa tường và sàn để tránh hiện tượng "z-fighting" nhấp nháy */
export const SEAM_GAP = 0.004;

/**
 * Dựng 1 đoạn tường đặc (WallElement) — hoàn toàn tự chứa, không còn khái niệm "cắt lỗ mở" nữa.
 * Cửa ra vào/cửa sổ giờ là bộ phận độc lập, xem babylon/openingElementBuilder.ts — khoảng trống
 * nơi có cửa/cửa sổ đơn giản là không có WallElement nào ở đó.
 */
export function buildWallElement(scene: Scene, el: WallElement, floorBaseY: number, wallMat: StandardMaterial): Mesh | null {
  const dx = el.x2 - el.x1;
  const dy = el.y2 - el.y1;
  const length = Math.hypot(dx, dy);
  if (length < 0.02) return null;

  const angle = Math.atan2(dy, dx);
  const midX = (el.x1 + el.x2) / 2;
  const midZ = (el.y1 + el.y2) / 2;
  const baseY = floorBaseY + SLAB_THICKNESS + SEAM_GAP;
  const h = WALL_HEIGHT - SKIRTING_HEIGHT - CROWN_HEIGHT;

  const box = MeshBuilder.CreateBox(`wall-${el.id}`, { width: length, depth: WALL_THICKNESS, height: h }, scene);
  box.position.set(midX, baseY + SKIRTING_HEIGHT + h / 2, midZ);
  box.rotation.y = -angle;
  box.material = wallMat;
  box.receiveShadows = true;
  box.checkCollisions = true;
  box.metadata = { elementId: el.id, elementKind: 'wall' };
  return box;
}
