import type { DesignElement, FurnitureItem, OpeningElement, OpeningType, RoomSpec, RoomType, WallElement } from './types';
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
    // Ghi lại 2 đầu đoạn tường GỐC (trước khi cắt) — để sau này sửa lỗ mở này (vị trí/chiều
    // rộng) có thể tự dựng lại đúng 2 đoạn tường trái/phải khớp theo, xem useDesignStore.ts.
    wallRunX1: run.x1, wallRunY1: run.y1, wallRunX2: run.x2, wallRunY2: run.y2,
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

/**
 * Gọi mỗi khi 1 cửa ra vào/cửa sổ/cửa gara vừa bị sửa đổi vị trí/chiều rộng — tự động dựng
 * lại đúng 2 đoạn tường trái/phải (đã cắt sẵn lúc sinh thiết kế, xem `splitRunIntoElements`
 * ở trên) sao cho "lỗ mở" trong tường luôn khớp đúng vị trí thực của cửa/cửa sổ — thay vì
 * lỗ ở nguyên chỗ cũ trong khi cửa đã di chuyển sang vị trí khác.
 *
 * Lấy đoạn tường gốc (2 đầu) theo thứ tự ưu tiên:
 * 1. `wallRunX1/Y1/X2/Y2` đã lưu sẵn trên chính lỗ mở (thiết kế sinh sau khi có cơ chế này).
 * 2. Nếu chưa có (thiết kế cũ, lưu trước khi thêm cơ chế này) — tự suy ra từ 2 đoạn tường
 *    trái/phải đang có sẵn trong `elements` (dựa vào quy ước id `${baseId}-left`/`-right`) +
 *    vị trí/chiều rộng/góc xoay HIỆN TẠI (trước khi patch) của lỗ mở cho phần không có
 *    đoạn tường bên cạnh (lỗ mở chạm 1 đầu tường). Kết quả sau đó được lưu lại vào
 *    `wallRunX1/Y1/X2/Y2` của lỗ mở để những lần sửa sau không cần suy lại nữa.
 *
 * Trả về toàn bộ mảng `elements` đã cập nhật: bản thân lỗ mở (vị trí/chiều rộng đã
 * được "ghìm" chính xác lên đường thẳng của đoạn tường gốc) + 2 đoạn tường trái/phải
 * (thêm mới, sửa lại, hoặc bỏ đi nếu lỗ mở giờ chiếm hết 1 bên).
 */
export function resyncOpeningWallSegments(
  elements: DesignElement[],
  existingOpening: OpeningElement,
  patch: Partial<OpeningElement>,
): DesignElement[] {
  const baseId = existingOpening.id.endsWith('-opening')
    ? existingOpening.id.slice(0, -'-opening'.length)
    : existingOpening.id;
  const leftId = `${baseId}-left`;
  const rightId = `${baseId}-right`;

  let runX1 = existingOpening.wallRunX1;
  let runY1 = existingOpening.wallRunY1;
  let runX2 = existingOpening.wallRunX2;
  let runY2 = existingOpening.wallRunY2;

  if (runX1 === undefined || runY1 === undefined || runX2 === undefined || runY2 === undefined) {
    // Thiết kế cũ, chưa lưu sẵn đoạn tường gốc — tự suy ra từ 2 đoạn tường trái/phải đang
    // có (nếu có) cộng với vị trí HIỆN TẠI (trước patch) của chính lỗ mở cho đầu còn lại.
    const oldAngleRad = (existingOpening.rotationDeg * Math.PI) / 180;
    const oldDirX = Math.cos(oldAngleRad);
    const oldDirY = Math.sin(oldAngleRad);
    const oldHalf = existingOpening.width / 2;
    const oldStartX = existingOpening.x - oldDirX * oldHalf;
    const oldStartY = existingOpening.y - oldDirY * oldHalf;
    const oldEndX = existingOpening.x + oldDirX * oldHalf;
    const oldEndY = existingOpening.y + oldDirY * oldHalf;

    const leftWallOld = elements.find((el): el is WallElement => el.id === leftId && el.kind === 'wall');
    const rightWallOld = elements.find((el): el is WallElement => el.id === rightId && el.kind === 'wall');

    runX1 = leftWallOld ? leftWallOld.x1 : oldStartX;
    runY1 = leftWallOld ? leftWallOld.y1 : oldStartY;
    runX2 = rightWallOld ? rightWallOld.x2 : oldEndX;
    runY2 = rightWallOld ? rightWallOld.y2 : oldEndY;
  }

  const opening: OpeningElement = { ...existingOpening, ...patch };

  const dx = runX2 - runX1;
  const dy = runY2 - runY1;
  const runLen = Math.hypot(dx, dy);
  if (runLen < 0.02) return elements.map((el) => (el.id === opening.id ? opening : el));
  const dirX = dx / runLen;
  const dirY = dy / runLen;

  // Chiều rộng không thể vượt quá chiều dài đoạn tường gốc
  const width = Math.min(Math.max(opening.width, 0.1), Math.max(0.1, runLen - 0.04));
  const half = width / 2;
  // Chiếu tâm lỗ mở (vị trí mới người dùng nhập) lên đường thẳng của đoạn tường gốc,
  // rồi ghìm lại trong phạm vi đoạn tường đó để luôn cắt đúng chỗ
  const rawAlong = (opening.x - runX1) * dirX + (opening.y - runY1) * dirY;
  const along = Math.min(Math.max(rawAlong, half), runLen - half);
  const openStart = along - half;
  const openEnd = along + half;

  const leftWall: WallElement | null = openStart > 0.02
    ? { id: leftId, kind: 'wall', floor: opening.floor, x1: runX1, y1: runY1, x2: runX1 + dirX * openStart, y2: runY1 + dirY * openStart }
    : null;
  const rightWall: WallElement | null = runLen - openEnd > 0.02
    ? { id: rightId, kind: 'wall', floor: opening.floor, x1: runX1 + dirX * openEnd, y1: runY1 + dirY * openEnd, x2: runX2, y2: runY2 }
    : null;

  const snappedOpening: OpeningElement = {
    ...opening,
    x: runX1 + dirX * along,
    y: runY1 + dirY * along,
    width,
    // Lưu lại (hoặc giữ nguyên) đoạn tường gốc để những lần sửa sau không cần suy lại từ trước nữa
    wallRunX1: runX1, wallRunY1: runY1, wallRunX2: runX2, wallRunY2: runY2,
  };

  const withoutOldSiblings = elements.filter((el) => el.id !== leftId && el.id !== rightId && el.id !== opening.id);
  const result = [...withoutOldSiblings, snappedOpening];
  if (leftWall) result.push(leftWall);
  if (rightWall) result.push(rightWall);
  return result;
}

/**
 * Gọi khi xoá 1 cửa ra vào/cửa sổ/cửa gara khỏi thiết kế — thay vì chỉ xoá đúng
 * OpeningElement (để lại lỗ hổng trong tường, vì 2 đoạn tường trái/phải đã bị cắt sẵn từ
 * lúc sinh thiết kế, xem `splitRunIntoElements`), hàm này GỘP LẠI 2 đoạn tường trái/phải
 * (nếu có) thành 1 WallElement liền mạch duy nhất, trải đúng chiều dài đoạn tường gốc
 * trước khi bị cắt (`wallRunX1/Y1/X2/Y2` lưu sẵn trên lỗ mở) — nhờ vậy xoá cửa/cửa sổ thì
 * tường lấp lại đúng chỗ, không còn khoảng trống.
 *
 * Lấy đoạn tường gốc theo thứ tự ưu tiên, giống hệt `resyncOpeningWallSegments`:
 * 1. `wallRunX1/Y1/X2/Y2` lưu sẵn trên chính lỗ mở.
 * 2. Nếu chưa có (thiết kế cũ) — suy ra từ 2 đoạn tường trái/phải đang có sẵn (nếu có)
 *    cộng vị trí HIỆN TẠI của lỗ mở cho đầu không có tường bên cạnh.
 */
export function removeOpeningAndMergeWall(
  elements: DesignElement[],
  opening: OpeningElement,
): DesignElement[] {
  const baseId = opening.id.endsWith('-opening')
    ? opening.id.slice(0, -'-opening'.length)
    : opening.id;
  const leftId = `${baseId}-left`;
  const rightId = `${baseId}-right`;

  let runX1 = opening.wallRunX1;
  let runY1 = opening.wallRunY1;
  let runX2 = opening.wallRunX2;
  let runY2 = opening.wallRunY2;

  if (runX1 === undefined || runY1 === undefined || runX2 === undefined || runY2 === undefined) {
    const angleRad = (opening.rotationDeg * Math.PI) / 180;
    const dirX = Math.cos(angleRad);
    const dirY = Math.sin(angleRad);
    const half = opening.width / 2;
    const startX = opening.x - dirX * half;
    const startY = opening.y - dirY * half;
    const endX = opening.x + dirX * half;
    const endY = opening.y + dirY * half;

    const leftWall = elements.find((el): el is WallElement => el.id === leftId && el.kind === 'wall');
    const rightWall = elements.find((el): el is WallElement => el.id === rightId && el.kind === 'wall');

    runX1 = leftWall ? leftWall.x1 : startX;
    runY1 = leftWall ? leftWall.y1 : startY;
    runX2 = rightWall ? rightWall.x2 : endX;
    runY2 = rightWall ? rightWall.y2 : endY;
  }

  const withoutOldPieces = elements.filter((el) => el.id !== leftId && el.id !== rightId && el.id !== opening.id);

  const mergedLength = Math.hypot(runX2 - runX1, runY2 - runY1);
  if (mergedLength < 0.02) return withoutOldPieces;

  const mergedWall: WallElement = {
    id: baseId, kind: 'wall', floor: opening.floor, x1: runX1, y1: runY1, x2: runX2, y2: runY2,
  };
  return [...withoutOldPieces, mergedWall];
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/** Chiều rộng mặc định khi chèn 1 loại cửa MỚI vào giữa 1 đoạn tường đặc đang có sẵn (xem
 *  `insertOpeningIntoWall` bên dưới) — tự thu nhỏ nếu tường quá ngắn không đủ chỗ. */
const NEW_OPENING_DEFAULTS: Record<OpeningType, { width: number; sillHeight: number; topHeight: number }> = {
  door: { width: 0.9, sillHeight: 0, topHeight: DOOR_HEIGHT },
  window: { width: 1.2, sillHeight: WINDOW_SILL_HEIGHT, topHeight: WINDOW_TOP_HEIGHT },
  garage_door: { width: 2.4, sillHeight: 0, topHeight: GARAGE_DOOR_TOP_HEIGHT },
};

/**
 * Chèn 1 cửa ra vào/cửa sổ/cửa gara MỚI vào đúng GIỮA 1 đoạn tường đặc đang có sẵn (do
 * người dùng chọn bằng cách click vào đúng tường đó trong khung 3D — xem
 * components/AddElementsPanel.tsx + hooks liên quan trong components/HouseView3D.tsx) — cắt
 * đoạn tường đó thành trái/phải + lỗ mở mới, giống hệt cách 1 đoạn tường được cắt lúc
 * sinh thiết kế ban đầu (xem `splitRunIntoElements` ở trên). Chiều rộng mặc định theo
 * loại cửa, tự thu nhỏ nếu tường quá ngắn; đặt ngay giữa tường đã chọn.
 *
 * Trả về `elements` đã cập nhật (thay tường cũ bằng trái/phải + lỗ mở) cùng
 * `openingId` để tự động chọn ngay lỗ mở vừa tạo.
 */
export function insertOpeningIntoWall(
  elements: DesignElement[],
  wall: WallElement,
  type: OpeningType,
  customModelDataUrl?: string,
  /** Vị trí dọc theo tường (mét, tính từ đầu `wall.x1,y1`) mà người dùng đã thả model vào —
   *  đặt tâm cửa đúng tại đó (ghìm trong phạm vi tường) thay vì luôn đặt giữa tường — nếu
   *  không, người dùng thả gần đầu tường nhưng cửa lại hiện ở giữa (có khi cách xa chỗ thả),
   *  click đúng chỗ vừa thả sẽ trúng đoạn tường `-left`/`-right` chứ không phải cửa. */
  dropAlong?: number,
): { elements: DesignElement[]; openingId: string } {
  const dx = wall.x2 - wall.x1;
  const dy = wall.y2 - wall.y1;
  const length = Math.hypot(dx, dy);
  const dirX = length > 0.001 ? dx / length : 1;
  const dirY = length > 0.001 ? dy / length : 0;

  const defaults = NEW_OPENING_DEFAULTS[type];
  const width = Math.min(defaults.width, Math.max(0.5, length - 0.1));
  const half = width / 2;
  const mid = dropAlong === undefined
    ? length / 2
    : Math.min(Math.max(dropAlong, half), Math.max(half, length - half));
  const openStart = mid - half;
  const openEnd = mid + half;

  const withoutOldWall = elements.filter((el) => el.id !== wall.id);
  const baseId = genId(type);

  if (openStart > 0.02) {
    withoutOldWall.push({
      id: `${baseId}-left`, kind: 'wall', floor: wall.floor,
      x1: wall.x1, y1: wall.y1,
      x2: wall.x1 + dirX * openStart, y2: wall.y1 + dirY * openStart,
    });
  }
  if (length - openEnd > 0.02) {
    withoutOldWall.push({
      id: `${baseId}-right`, kind: 'wall', floor: wall.floor,
      x1: wall.x1 + dirX * openEnd, y1: wall.y1 + dirY * openEnd,
      x2: wall.x2, y2: wall.y2,
    });
  }

  const openingId = `${baseId}-opening`;
  const opening: OpeningElement = {
    id: openingId, kind: type, floor: wall.floor,
    x: wall.x1 + dirX * mid, y: wall.y1 + dirY * mid,
    rotationDeg: (Math.atan2(dy, dx) * 180) / Math.PI,
    width, sillHeight: defaults.sillHeight, topHeight: defaults.topHeight,
    wallRunX1: wall.x1, wallRunY1: wall.y1, wallRunX2: wall.x2, wallRunY2: wall.y2,
    ...(customModelDataUrl ? { customModelDataUrl } : {}),
  };
  withoutOldWall.push(opening);

  return { elements: withoutOldWall, openingId };
}
