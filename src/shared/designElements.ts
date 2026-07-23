import type { DesignElement, FurnitureItem, OpeningType, RoomSpec, RoomType } from './types';
import {
  BATH_WINDOW_SILL_HEIGHT, BATH_WINDOW_TOP_HEIGHT, DOOR_HEIGHT, GARAGE_DOOR_TOP_HEIGHT,
  WINDOW_SILL_HEIGHT, WINDOW_TOP_HEIGHT,
} from './houseGeometry';

const HABITABLE_TYPES = new Set<RoomType>(['living_room', 'bedroom', 'kitchen', 'dining_room', 'worship_room']);

export function genId(prefix: string): string {
  const rnd = globalThis.crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2);
  return `${prefix}-${rnd}`;
}

// ---------- Bước 1: dò tường theo bố cục phòng (thuật toán sweep-line) ----------

interface RawEdge {
  roomType: RoomType;
  fixed: number;
  start: number;
  end: number;
  /** -1: phòng nằm ở phía toạ độ nhỏ hơn "fixed"; +1: phòng nằm ở phía toạ độ lớn hơn */
  side: -1 | 1;
}

interface RawWallRun {
  id: string;
  floor: number;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  isExterior: boolean;
  roomTypeNeg?: RoomType;
  roomTypePos?: RoomType;
}

/**
 * Dò các đoạn tường cho 1 tầng bằng thuật toán "sweep line": với mỗi đường thẳng (ngang hoặc dọc)
 * xuất hiện trong danh sách cạnh phòng, gom tất cả các cạnh trùng đường đó lại, cắt theo các điểm
 * gãy (breakpoints) để tạo ra các đoạn con KHÔNG chồng lấn, mỗi đoạn con biết chính xác nó nằm giữa
 * (những) phòng nào — nhờ đó xác định đúng tường trong nhà / tường ngoài.
 */
function detectWallRuns(roomsOnFloor: RoomSpec[], floor: number): RawWallRun[] {
  const hEdges: RawEdge[] = [];
  const vEdges: RawEdge[] = [];

  roomsOnFloor.forEach((r) => {
    hEdges.push({ roomType: r.type, fixed: r.y, start: r.x, end: r.x + r.width, side: 1 });
    hEdges.push({ roomType: r.type, fixed: r.y + r.height, start: r.x, end: r.x + r.width, side: -1 });
    vEdges.push({ roomType: r.type, fixed: r.x, start: r.y, end: r.y + r.height, side: 1 });
    vEdges.push({ roomType: r.type, fixed: r.x + r.width, start: r.y, end: r.y + r.height, side: -1 });
  });

  return [...sweepLine(hEdges, floor, 'h'), ...sweepLine(vEdges, floor, 'v')];

  function sweepLine(edges: RawEdge[], floorNum: number, axis: 'h' | 'v'): RawWallRun[] {
    const groups = new Map<number, RawEdge[]>();
    edges.forEach((e) => {
      const key = round2(e.fixed);
      const arr = groups.get(key);
      if (arr) arr.push(e);
      else groups.set(key, [e]);
    });

    const result: RawWallRun[] = [];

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
        const id = `wallrun-f${floorNum}-${axis}-${fixedVal}-${s}`;

        if (axis === 'h') {
          result.push({ id, floor: floorNum, x1: s, y1: fixedVal, x2: en, y2: fixedVal, isExterior, roomTypeNeg: negEdge?.roomType, roomTypePos: posEdge?.roomType });
        } else {
          result.push({ id, floor: floorNum, x1: fixedVal, y1: s, x2: fixedVal, y2: en, isExterior, roomTypeNeg: negEdge?.roomType, roomTypePos: posEdge?.roomType });
        }
      }
    });

    return result;
  }
}

function runLength(run: RawWallRun): number {
  return Math.hypot(run.x2 - run.x1, run.y2 - run.y1);
}

interface PlannedOpening {
  type: OpeningType;
  /** Vị trí bắt đầu lỗ mở, đo dọc theo đoạn tường tính từ điểm (x1,y1) */
  offset: number;
  width: number;
  sillHeight: number;
  topHeight: number;
}

/**
 * Quyết định đoạn tường nào cần có cửa ra vào / cửa sổ:
 * - Tường ngoài của phòng khách tầng 1 (đoạn dài nhất) => cửa chính.
 * - Tường ngoài của gara => cửa gara lớn.
 * - Tường ngoài của phòng ở được (ngủ/khách/bếp/ăn/thờ) => cửa sổ.
 * - Tường ngoài của WC => cửa sổ nhỏ, đặt cao (kín đáo).
 * - Tường trong nhà (giữa 2 phòng) => cửa thông phòng, để mọi phòng đều liên thông được.
 */
function planOpenings(runs: RawWallRun[]): Map<string, PlannedOpening> {
  const plans = new Map<string, PlannedOpening>();

  const groundFloorLivingExt = runs
    .filter((r) => r.floor === 1 && r.isExterior && runLength(r) >= 1.0
      && (r.roomTypeNeg === 'living_room' || r.roomTypePos === 'living_room'))
    .sort((a, b) => runLength(b) - runLength(a));
  const mainDoorRunId = groundFloorLivingExt[0]?.id;

  runs.forEach((run) => {
    const length = runLength(run);
    if (length < 0.9) return;

    if (run.id === mainDoorRunId) {
      const w = Math.min(1.0, length * 0.6);
      plans.set(run.id, { type: 'door', offset: (length - w) / 2, width: w, sillHeight: 0, topHeight: DOOR_HEIGHT });
      return;
    }

    if (run.isExterior) {
      const roomType = run.roomTypeNeg ?? run.roomTypePos;
      if (!roomType) return;

      if (roomType === 'garage' && length >= 2.0) {
        const w = Math.min(2.4, length * 0.75);
        plans.set(run.id, { type: 'garage_door', offset: (length - w) / 2, width: w, sillHeight: 0, topHeight: GARAGE_DOOR_TOP_HEIGHT });
        return;
      }
      if (HABITABLE_TYPES.has(roomType) && length >= 1.0) {
        const w = Math.min(1.4, length * 0.5);
        plans.set(run.id, { type: 'window', offset: (length - w) / 2, width: w, sillHeight: WINDOW_SILL_HEIGHT, topHeight: WINDOW_TOP_HEIGHT });
        return;
      }
      if (roomType === 'bathroom' && length >= 0.8) {
        const w = Math.min(0.7, length * 0.4);
        plans.set(run.id, { type: 'window', offset: (length - w) / 2, width: w, sillHeight: BATH_WINDOW_SILL_HEIGHT, topHeight: BATH_WINDOW_TOP_HEIGHT });
      }
      return;
    }

    // Tường trong nhà: luôn mở cửa thông phòng
    const w = Math.min(0.9, length * 0.6);
    plans.set(run.id, { type: 'door', offset: (length - w) / 2, width: w, sillHeight: 0, topHeight: DOOR_HEIGHT });
  });

  return plans;
}

/**
 * Cắt 1 đoạn tường dò được thành các bộ phận độc lập: nếu không có cửa/cửa sổ thì thành 1
 * WallElement duy nhất; nếu có, thành 2 WallElement (2 bên) + 1 OpeningElement (cửa/cửa sổ) —
 * cửa/cửa sổ mang vị trí (x, y, góc xoay) riêng, không còn phụ thuộc đoạn tường nữa.
 */
function splitRunIntoElements(run: RawWallRun, opening: PlannedOpening | undefined): DesignElement[] {
  const dx = run.x2 - run.x1;
  const dy = run.y2 - run.y1;
  const length = Math.hypot(dx, dy);
  if (length < 0.02) return [];
  const dirX = dx / length;
  const dirY = dy / length;

  if (!opening) {
    return [{ id: run.id, kind: 'wall', floor: run.floor, x1: run.x1, y1: run.y1, x2: run.x2, y2: run.y2 }];
  }

  const elements: DesignElement[] = [];
  const openStart = opening.offset;
  const openEnd = opening.offset + opening.width;

  if (openStart > 0.02) {
    elements.push({
      id: `${run.id}-left`, kind: 'wall', floor: run.floor,
      x1: run.x1, y1: run.y1,
      x2: run.x1 + dirX * openStart, y2: run.y1 + dirY * openStart,
    });
  }
  if (length - openEnd > 0.02) {
    elements.push({
      id: `${run.id}-right`, kind: 'wall', floor: run.floor,
      x1: run.x1 + dirX * openEnd, y1: run.y1 + dirY * openEnd,
      x2: run.x2, y2: run.y2,
    });
  }

  const mid = opening.offset + opening.width / 2;
  elements.push({
    id: `${run.id}-opening`, kind: opening.type, floor: run.floor,
    x: run.x1 + dirX * mid, y: run.y1 + dirY * mid,
    rotationDeg: (Math.atan2(dy, dx) * 180) / Math.PI,
    width: opening.width, sillHeight: opening.sillHeight, topHeight: opening.topHeight,
  });

  return elements;
}

/**
 * Sinh danh sách tường + cửa ra vào/cửa sổ cho TOÀN BỘ thiết kế, dựa trên bố cục phòng — gọi
 * MỘT LẦN duy nhất lúc tạo thiết kế (hoặc khi bố cục phòng thay đổi), rồi lưu kết quả vào
 * plan.elements. Không gọi lại mỗi lần render.
 */
export function generateWallAndOpeningElements(rooms: RoomSpec[]): DesignElement[] {
  const floors = Array.from(new Set(rooms.map((r) => r.floor))).sort((a, b) => a - b);
  const elements: DesignElement[] = [];

  floors.forEach((floor) => {
    const roomsOnFloor = rooms.filter((r) => r.floor === floor);
    const runs = detectWallRuns(roomsOnFloor, floor);
    const openings = planOpenings(runs);
    runs.forEach((run) => {
      elements.push(...splitRunIntoElements(run, openings.get(run.id)));
    });
  });

  return elements;
}

/** Gắn `kind: 'furniture'` cho 1 danh sách FurnitureItem sinh từ shared/furnitureLayout.ts, để
 *  đưa vào chung mảng `elements`. */
export function tagAsFurnitureElements(items: Omit<FurnitureItem, 'kind'>[]): FurnitureItem[] {
  return items.map((item) => ({ ...item, kind: 'furniture' as const }));
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
