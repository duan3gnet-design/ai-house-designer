import type { FloorPlan, RoomType } from './types';

export interface WallSegment3D {
  id: string;
  floor: number;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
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

/**
 * Chuyển mặt bằng 2D (danh sách phòng có x/y/width/height theo từng tầng) thành dữ liệu hình học
 * để dựng 3D: sàn từng phòng + các đoạn tường (đã khử trùng lặp — 2 phòng chung 1 cạnh chỉ sinh
 * ra 1 đoạn tường duy nhất vì thuật toán xếp lưới đảm bảo các cạnh khớp toạ độ chính xác).
 */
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

    const segMap = new Map<string, WallSegment3D>();
    const addSeg = (x1: number, y1: number, x2: number, y2: number) => {
      const key = canonicalKey(x1, y1, x2, y2);
      if (!segMap.has(key)) {
        segMap.set(key, { id: `wall-f${floor}-${segMap.size}`, floor, x1, y1, x2, y2 });
      }
    };

    roomsOnFloor.forEach((r) => {
      addSeg(r.x, r.y, r.x + r.width, r.y); // cạnh trên
      addSeg(r.x, r.y + r.height, r.x + r.width, r.y + r.height); // cạnh dưới
      addSeg(r.x, r.y, r.x, r.y + r.height); // cạnh trái
      addSeg(r.x + r.width, r.y, r.x + r.width, r.y + r.height); // cạnh phải
    });

    wallSegments.push(...segMap.values());
  });

  return {
    floorsList,
    landWidth: plan.landWidth,
    landLength: plan.landLength,
    wallSegments,
    roomSlabs,
  };
}

function canonicalKey(x1: number, y1: number, x2: number, y2: number): string {
  const r = (n: number) => Math.round(n * 100) / 100;
  const a: [number, number] = [r(x1), r(y1)];
  const b: [number, number] = [r(x2), r(y2)];
  const [p1, p2] = a[0] < b[0] || (a[0] === b[0] && a[1] <= b[1]) ? [a, b] : [b, a];
  return `${p1[0]},${p1[1]}-${p2[0]},${p2[1]}`;
}
