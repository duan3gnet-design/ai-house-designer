import type { FloorFilter, FloorPlan, RoomType } from './types';

// ---------- Hằng số kích thước dùng chung cho renderer 3D ----------
export const WALL_THICKNESS = 0.15;
export const WALL_HEIGHT = 3.0;
export const SLAB_THICKNESS = 0.2;
export const FLOOR_STEP = WALL_HEIGHT + SLAB_THICKNESS;

export const DOOR_HEIGHT = 2.1;
export const WINDOW_SILL_HEIGHT = 1.0;
export const WINDOW_TOP_HEIGHT = 2.1;
export const BATH_WINDOW_SILL_HEIGHT = 1.5;
export const BATH_WINDOW_TOP_HEIGHT = 2.1;
export const GARAGE_DOOR_TOP_HEIGHT = WALL_HEIGHT - 0.3;

/**
 * Tính danh sách tầng đang hiển thị + hàm quy đổi tầng -> toạ độ Y, dùng chung cho cả việc dựng
 * kiến trúc, dựng bộ phận thiết kế, và camera tham quan nhà — tránh lặp lại logic ở nhiều nơi.
 */
export function computeFloorLayout(allFloors: number[], floorFilter: FloorFilter) {
  const visibleFloors = floorFilter === 'all' ? allFloors : [floorFilter];
  const isolating = floorFilter !== 'all';
  const floorY = (floor: number) => (isolating ? 0 : (floor - 1) * FLOOR_STEP);
  return { visibleFloors, isolating, floorY };
}

export interface RoomFloorSlab3D {
  id: string;
  floor: number;
  x: number;
  y: number;
  width: number;
  height: number;
  type: RoomType;
  name: string;
}

/** Tính sàn của từng phòng (dùng để dựng mesh nền nhà) — thuần từ plan.rooms, không liên quan
 *  gì tới tường/cửa/nội thất (những thứ đó giờ là các bộ phận thiết kế độc lập trong plan.elements,
 *  xem shared/designElements.ts). */
export function computeRoomSlabs(plan: FloorPlan): RoomFloorSlab3D[] {
  return plan.rooms.map((r) => ({
    id: r.id, floor: r.floor, x: r.x, y: r.y, width: r.width, height: r.height, type: r.type, name: r.name,
  }));
}
