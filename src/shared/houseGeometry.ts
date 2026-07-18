import type { FloorFilter, FloorPlan, OpeningOverride, OpeningType, RoomType } from './types';

export type { OpeningType };

// ---------- Hằng số kích thước dùng chung cho renderer 3D ----------
export const WALL_THICKNESS = 0.15;
export const WALL_HEIGHT = 3.0;
export const SLAB_THICKNESS = 0.2;
export const FLOOR_STEP = WALL_HEIGHT + SLAB_THICKNESS;

/**
 * Tính danh sách tầng đang hiển thị + hàm quy đổi tầng -> toạ độ Y, dùng chung cho cả việc dựng
 * kiến trúc, dựng nội thất, và camera tham quan nhà — tránh lặp lại logic ở nhiều nơi.
 */
export function computeFloorLayout(allFloors: number[], floorFilter: FloorFilter) {
  const visibleFloors = floorFilter === 'all' ? allFloors : [floorFilter];
  const isolating = floorFilter !== 'all';
  const floorY = (floor: number) => (isolating ? 0 : (floor - 1) * FLOOR_STEP);
  return { visibleFloors, isolating, floorY };
}

export const DOOR_HEIGHT = 2.1;
export const WINDOW_SILL_HEIGHT = 1.0;
export const WINDOW_TOP_HEIGHT = 2.1;
export const BATH_WINDOW_SILL_HEIGHT = 1.5;
export const BATH_WINDOW_TOP_HEIGHT = 2.1;
export const GARAGE_DOOR_TOP_HEIGHT = WALL_HEIGHT - 0.3;

const HABITABLE_TYPES = new Set<RoomType>(['living_room', 'bedroom', 'kitchen', 'dining_room', 'worship_room']);

export interface WallOpening {
  type: OpeningType;
  /** Vị trí bắt đầu lỗ mở, đo dọc theo tường tính từ điểm (x1,y1) */
  offset: number;
  width: number;
  sillHeight: number;
  topHeight: number;
}

export interface WallSegment3D {
  id: string;
  floor: number;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  isExterior: boolean;
  roomTypeNeg?: RoomType;
  roomTypePos?: RoomType;
  opening?: WallOpening;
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

export interface HouseGeometry {
  floorsList: number[];
  landWidth: number;
  landLength: number;
  wallSegments: WallSegment3D[];
  roomSlabs: RoomFloorSlab3D[];
}

interface RawEdge {
  roomId: string;
  roomType: RoomType;
  fixed: number;
  start: number;
  end: number;
  /** -1: phòng nằm ở phía toạ độ nhỏ hơn "fixed"; +1: phòng nằm ở phía toạ độ lớn hơn */
  side: -1 | 1;
}

export function buildHouseGeometry(plan: FloorPlan): HouseGeometry {
  const floorsList = Array.from(new Set(plan.rooms.map((r) => r.floor))).sort((a, b) => a - b);

  const wallSegments: WallSegment3D[] = [];
  const roomSlabs: RoomFloorSlab3D[] = [];

  floorsList.forEach((floor) => {
    const roomsOnFloor = plan.rooms.filter((r) => r.floor === floor);

    roomsOnFloor.forEach((r) => {
      roomSlabs.push({
        id: r.id, floor, x: r.x, y: r.y, width: r.width, height: r.height, type: r.type, name: r.name,
      });
    });

    const floorWalls = buildFloorWalls(roomsOnFloor, floor, plan.landWidth, plan.landLength);
    wallSegments.push(...floorWalls);
  });

  assignOpenings(wallSegments);
  applyOpeningOverrides(wallSegments, plan.openingOverrides);

  return { floorsList, landWidth: plan.landWidth, landLength: plan.landLength, wallSegments, roomSlabs };
}

/**
 * Sinh các đoạn tường cho 1 tầng bằng thuật toán "sweep line": với mỗi đường thẳng (ngang hoặc dọc)
 * xuất hiện trong danh sách cạnh phòng, gom tất cả các cạnh trùng đường đó lại, cắt theo các điểm gãy
 * (breakpoints) để tạo ra các đoạn con KHÔNG chồng lấn, mỗi đoạn con biết chính xác nó nằm giữa
 * (những) phòng nào — nhờ đó xác định đúng tường trong nhà / tường ngoài, kể cả khi 2 hàng phòng liền
 * kề có cách chia cột khác nhau (không thẳng hàng tuyệt đối).
 */
function buildFloorWalls(
  roomsOnFloor: { id: string; type: RoomType; x: number; y: number; width: number; height: number }[],
  floor: number,
  landWidth: number,
  landLength: number,
): WallSegment3D[] {
  const hEdges: RawEdge[] = [];
  const vEdges: RawEdge[] = [];

  roomsOnFloor.forEach((r) => {
    // Cạnh trên (y = r.y): phòng trải xuống dưới => phía toạ độ lớn hơn
    hEdges.push({ roomId: r.id, roomType: r.type, fixed: r.y, start: r.x, end: r.x + r.width, side: 1 });
    // Cạnh dưới (y = r.y + height): phòng ở phía toạ độ nhỏ hơn
    hEdges.push({ roomId: r.id, roomType: r.type, fixed: r.y + r.height, start: r.x, end: r.x + r.width, side: -1 });
    // Cạnh trái (x = r.x): phòng trải sang phải => phía toạ độ lớn hơn
    vEdges.push({ roomId: r.id, roomType: r.type, fixed: r.x, start: r.y, end: r.y + r.height, side: 1 });
    // Cạnh phải (x = r.x + width): phòng ở phía toạ độ nhỏ hơn
    vEdges.push({ roomId: r.id, roomType: r.type, fixed: r.x + r.width, start: r.y, end: r.y + r.height, side: -1 });
  });

  const hWalls = sweepLine(hEdges, floor, 'h');
  const vWalls = sweepLine(vEdges, floor, 'v');
  return [...hWalls, ...vWalls];

  function sweepLine(edges: RawEdge[], floorNum: number, axis: 'h' | 'v'): WallSegment3D[] {
    const groups = new Map<number, RawEdge[]>();
    edges.forEach((e) => {
      const key = round2(e.fixed);
      const arr = groups.get(key);
      if (arr) arr.push(e);
      else groups.set(key, [e]);
    });

    const result: WallSegment3D[] = [];

    groups.forEach((groupEdges, fixedVal) => {
      const points = new Set<number>();
      groupEdges.forEach((e) => {
        points.add(round2(e.start));
        points.add(round2(e.end));
      });
      const sorted = Array.from(points).sort((a, b) => a - b);

      for (let i = 0; i < sorted.length - 1; i++) {
        const s = sorted[i];
        const en = sorted[i + 1];
        if (en - s < 0.02) continue;
        const mid = (s + en) / 2;

        const negEdge = groupEdges.find((e) => e.side === -1 && e.start <= mid && e.end >= mid);
        const posEdge = groupEdges.find((e) => e.side === 1 && e.start <= mid && e.end >= mid);
        if (!negEdge && !posEdge) continue;

        const isExterior = !negEdge || !posEdge;
        const id = `wall-f${floorNum}-${axis}-${fixedVal}-${s}`;

        if (axis === 'h') {
          result.push({
            id, floor: floorNum, x1: s, y1: fixedVal, x2: en, y2: fixedVal,
            isExterior, roomTypeNeg: negEdge?.roomType, roomTypePos: posEdge?.roomType,
          });
        } else {
          result.push({
            id, floor: floorNum, x1: fixedVal, y1: s, x2: fixedVal, y2: en,
            isExterior, roomTypeNeg: negEdge?.roomType, roomTypePos: posEdge?.roomType,
          });
        }
      }
    });

    return result;
  }
}

function segmentLength(seg: WallSegment3D): number {
  return Math.hypot(seg.x2 - seg.x1, seg.y2 - seg.y1);
}

/**
 * Quyết định vị trí cửa ra vào / cửa sổ cho từng đoạn tường:
 * - Tường ngoài của phòng khách tầng 1 (đoạn dài nhất) => cửa chính.
 * - Tường ngoài của gara => cửa gara lớn.
 * - Tường ngoài của phòng ở được (ngủ/khách/bếp/ăn/thờ) => cửa sổ.
 * - Tường ngoài của WC => cửa sổ nhỏ, đặt cao (kín đáo).
 * - Tường trong nhà (giữa 2 phòng) => cửa thông phòng, để mọi phòng đều liên thông được.
 */
function assignOpenings(wallSegments: WallSegment3D[]): void {
  const groundFloorLivingExt = wallSegments
    .filter((s) => s.floor === 1 && s.isExterior && segmentLength(s) >= 1.0
      && (s.roomTypeNeg === 'living_room' || s.roomTypePos === 'living_room'))
    .sort((a, b) => segmentLength(b) - segmentLength(a));
  const mainDoorSegId = groundFloorLivingExt[0]?.id;

  wallSegments.forEach((seg) => {
    const length = segmentLength(seg);
    if (length < 0.9) return;

    if (seg.id === mainDoorSegId) {
      const w = Math.min(1.0, length * 0.6);
      seg.opening = { type: 'door', offset: (length - w) / 2, width: w, sillHeight: 0, topHeight: DOOR_HEIGHT };
      return;
    }

    if (seg.isExterior) {
      const roomType = seg.roomTypeNeg ?? seg.roomTypePos;
      if (!roomType) return;

      if (roomType === 'garage' && length >= 2.0) {
        const w = Math.min(2.4, length * 0.75);
        seg.opening = {
          type: 'garage_door', offset: (length - w) / 2, width: w, sillHeight: 0, topHeight: GARAGE_DOOR_TOP_HEIGHT,
        };
        return;
      }

      if (HABITABLE_TYPES.has(roomType) && length >= 1.0) {
        const w = Math.min(1.4, length * 0.5);
        seg.opening = {
          type: 'window', offset: (length - w) / 2, width: w, sillHeight: WINDOW_SILL_HEIGHT, topHeight: WINDOW_TOP_HEIGHT,
        };
        return;
      }

      if (roomType === 'bathroom' && length >= 0.8) {
        const w = Math.min(0.7, length * 0.4);
        seg.opening = {
          type: 'window', offset: (length - w) / 2, width: w, sillHeight: BATH_WINDOW_SILL_HEIGHT, topHeight: BATH_WINDOW_TOP_HEIGHT,
        };
      }
      return;
    }

    // Tường trong nhà: luôn mở cửa thông phòng
    const w = Math.min(0.9, length * 0.6);
    seg.opening = { type: 'door', offset: (length - w) / 2, width: w, sillHeight: 0, topHeight: DOOR_HEIGHT };
  });
}

/**
 * Áp các tùy chỉnh của người dùng (nếu có) lên kết quả tự động sinh ở trên — cho phép xóa 1 lỗ
 * mở đang có, đổi loại/kích thước/vị trí 1 lỗ mở, hoặc thêm mới 1 lỗ mở vào đoạn tường đang
 * không có cửa/cửa sổ. Chỉ đổi những đoạn tường có override tương ứng (khoá theo id), các đoạn
 * khác giữ nguyên kết quả tự động sinh.
 */
function applyOpeningOverrides(wallSegments: WallSegment3D[], overrides?: Record<string, OpeningOverride>): void {
  if (!overrides) return;
  wallSegments.forEach((seg) => {
    const override = overrides[seg.id];
    if (!override) return;

    if (override.removed) {
      seg.opening = undefined;
      return;
    }

    const length = segmentLength(seg);
    const base: WallOpening = seg.opening ?? {
      type: 'door',
      offset: Math.max(0, (length - 0.9) / 2),
      width: Math.min(0.9, length),
      sillHeight: 0,
      topHeight: DOOR_HEIGHT,
    };
    seg.opening = {
      type: override.type ?? base.type,
      offset: override.offset ?? base.offset,
      width: override.width ?? base.width,
      sillHeight: override.sillHeight ?? base.sillHeight,
      topHeight: override.topHeight ?? base.topHeight,
    };
  });
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
