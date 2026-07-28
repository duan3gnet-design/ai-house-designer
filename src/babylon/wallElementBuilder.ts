import { Mesh, MeshBuilder, Scene, StandardMaterial } from '@babylonjs/core';
import { SLAB_THICKNESS, WALL_HEIGHT, WALL_THICKNESS } from '../shared/houseGeometry';
import type { WallElement } from '../shared/types';
import { removeWallBoxEndCaps, wallFaceUV } from './wallTexture';

/** Khoảng hở rất nhỏ giữa tường và sàn để tránh hiện tượng "z-fighting" nhấp nháy */
export const SEAM_GAP = 0.004;

/**
 * Dựng 1 đoạn tường đặc (WallElement) — hoàn toàn tự chứa, không còn khái niệm "cắt lỗ mở" nữa.
 * Cửa ra vào/cửa sổ giờ là bộ phận độc lập, xem babylon/openingElementBuilder.ts — khoảng trống
 * nơi có cửa/cửa sổ đơn giản là không có WallElement nào ở đó.
 *
 * Tường cao ĐẦY ĐỦ từ sàn (baseY) tới mái/trần (baseY + WALL_HEIGHT) — không chừa khoảng trống
 * nào ở 2 đầu, để: (1) không hở khe nhìn xuyên được giữa tường với sàn/mái, và (2) khớp đúng
 * chiều cao với đà trên/bậu dưới của cửa/cửa sổ (`buildOpeningWallInfill` trong
 * openingElementBuilder.ts cũng dựng từ 0 tới WALL_HEIGHT tính từ baseY) — nhờ vậy 2 bên liền
 * mạch với nhau, không bị lệch bậc ngay chỗ giáp ranh.
 *
 * Dùng `wallFaceUV()` với toạ độ U TUYỆT ĐỐI (chiếu (x1,y1)/(x2,y2) lên chính hướng của tường)
 * thay vì luôn bắt đầu từ 0 — nhờ vậy hoạ tiết khớp cả mật độ lẫn PHA với đà trên/bậu dưới
 * cửa/cửa sổ kế bên. Đồng thời bỏ 2 mặt đầu (`removeWallBoxEndCaps`) — 2 mặt luôn áp sát vào
 * mảnh liền kề — để tránh chồng 2 lớp mặt trong suốt tại chỗ giáp ranh khi `wallOpacity` thấp.
 */
export function buildWallElement(scene: Scene, el: WallElement, floorBaseY: number, wallMat: StandardMaterial): Mesh | null {
  const dx = el.x2 - el.x1;
  const dy = el.y2 - el.y1;
  const length = Math.hypot(dx, dy);
  if (length < 0.02) return null;

  const angle = Math.atan2(dy, dx);
  const dirX = dx / length;
  const dirY = dy / length;
  const midX = (el.x1 + el.x2) / 2;
  const midZ = (el.y1 + el.y2) / 2;
  const baseY = floorBaseY + SLAB_THICKNESS + SEAM_GAP;
  // Chiếu điểm đầu tường lên chính hướng của nó -> toạ độ U tuyệt đối, dùng chung hệ quy chiếu
  // với đà trên/bậu dưới của bất kỳ cửa/cửa sổ nào nằm trên cùng đường thẳng này.
  const u0 = el.x1 * dirX + el.y1 * dirY;

  const box = MeshBuilder.CreateBox(`wall-${el.id}`, {
    width: length, depth: WALL_THICKNESS, height: WALL_HEIGHT,
    faceUV: wallFaceUV(u0, u0 + length, 0, WALL_HEIGHT, WALL_THICKNESS),
  }, scene);
  removeWallBoxEndCaps(box);
  box.position.set(midX, baseY + WALL_HEIGHT / 2, midZ);
  box.rotation.y = -angle;
  box.material = wallMat;
  box.receiveShadows = true;
  box.checkCollisions = true;
  box.metadata = { elementId: el.id, elementKind: 'wall' };
  return box;
}
