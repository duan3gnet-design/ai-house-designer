import type { RoomSpec } from './types';

interface WeightedRoom {
  id: string;
  weight: number;
}

const MIN_WEIGHT = 1;

/**
 * Sắp xếp danh sách phòng (mỗi phòng chỉ cần type/name + width*height mang tính TRỌNG SỐ diện tích
 * tương đối) thành một lưới các hàng lấp đầy trọn vẹn một VÙNG hình chữ nhật cho trước
 * (areaX, areaY, areaWidth, areaHeight), không chồng lấn, không khoảng trống.
 *
 * Thuật toán:
 * 1. Chia các phòng vào N hàng sao cho tổng trọng số mỗi hàng cân bằng nhau nhất có thể
 *    (kiểu Longest-Processing-Time-first: phòng lớn nhất luôn được xếp vào hàng đang "nhẹ" nhất).
 * 2. Chiều cao mỗi hàng = areaHeight * (tổng trọng số hàng đó / tổng trọng số tất cả các phòng).
 * 3. Trong mỗi hàng, chiều rộng mỗi phòng = areaWidth * (trọng số phòng / tổng trọng số hàng).
 */
export function packRoomsIntoGridArea(
  rooms: RoomSpec[],
  areaX: number,
  areaY: number,
  areaWidth: number,
  areaHeight: number,
): RoomSpec[] {
  if (rooms.length === 0) return [];

  const weighted: WeightedRoom[] = rooms.map((r) => ({
    id: r.id,
    weight: Math.max(MIN_WEIGHT, (r.width || 0) * (r.height || 0) || MIN_WEIGHT),
  }));
  const weightById = new Map(weighted.map((w) => [w.id, w.weight]));

  const rowCount = Math.max(1, Math.min(rooms.length, Math.round(Math.sqrt(rooms.length))));
  const rowIds: string[][] = Array.from({ length: rowCount }, () => []);
  const rowWeights = new Array(rowCount).fill(0);

  const sortedByWeightDesc = [...weighted].sort((a, b) => b.weight - a.weight);
  for (const item of sortedByWeightDesc) {
    let minIdx = 0;
    for (let i = 1; i < rowCount; i++) {
      if (rowWeights[i] < rowWeights[minIdx]) minIdx = i;
    }
    rowIds[minIdx].push(item.id);
    rowWeights[minIdx] += item.weight;
  }

  const totalWeight = rowWeights.reduce((a, b) => a + b, 0) || 1;
  const result: RoomSpec[] = [];

  let cursorY = areaY;
  rowIds.forEach((idsInRow, idx) => {
    if (idsInRow.length === 0) return;

    const rowHeight = (rowWeights[idx] / totalWeight) * areaHeight;
    const rowWeightSum = rowWeights[idx] || 1;

    const orderedRoomsInRow = rooms.filter((r) => idsInRow.includes(r.id));

    let cursorX = areaX;
    orderedRoomsInRow.forEach((room) => {
      const weight = weightById.get(room.id) ?? MIN_WEIGHT;
      const roomWidth = (weight / rowWeightSum) * areaWidth;
      result.push({
        ...room,
        x: round2(cursorX),
        y: round2(cursorY),
        width: round2(roomWidth),
        height: round2(rowHeight),
      });
      cursorX += roomWidth;
    });

    cursorY += rowHeight;
  });

  return result;
}

export interface FloorRoomsInput {
  floor: number;
  rooms: RoomSpec[];
}

const MIN_STAIR_WIDTH = 1.2;
const MAX_STAIR_WIDTH = 2.6;

/**
 * Bố trí phòng cho TOÀN BỘ các tầng, đảm bảo cầu thang (type "stairs") nằm ĐÚNG CÙNG một vị trí
 * và kích thước ở mọi tầng (thẳng cột), giống cách nhà thực tế xây cầu thang xuyên suốt các tầng.
 *
 * Cách làm: cầu thang được đặt cố định thành một CỘT dọc theo cạnh trái của khu đất, chạy suốt
 * chiều sâu (landLength) ở mọi tầng. Phần diện tích còn lại (bên phải cột cầu thang) mới được
 * dùng thuật toán lưới (packRoomsIntoGridArea) để xếp các phòng khác của từng tầng.
 *
 * Nếu nhà chỉ có 1 tầng, không cần cố định cột cầu thang — xếp toàn bộ phòng vào trọn khu đất.
 */
export function layoutFloorsWithStairColumn(
  floorsInput: FloorRoomsInput[],
  landWidth: number,
  landLength: number,
): RoomSpec[] {
  if (floorsInput.length <= 1) {
    return floorsInput.flatMap(({ rooms }) => packRoomsIntoGridArea(rooms, 0, 0, landWidth, landLength));
  }

  const allStairRooms = floorsInput.flatMap((f) => f.rooms.filter((r) => r.type === 'stairs'));
  const avgStairWidth = allStairRooms.length > 0
    ? allStairRooms.reduce((sum, r) => sum + r.width, 0) / allStairRooms.length
    : 1.6;
  const stairWidth = clamp(avgStairWidth, MIN_STAIR_WIDTH, Math.min(MAX_STAIR_WIDTH, landWidth * 0.35));

  const result: RoomSpec[] = [];

  floorsInput.forEach(({ floor, rooms }) => {
    const stairTemplate = rooms.find((r) => r.type === 'stairs');
    const otherRooms = rooms.filter((r) => r.type !== 'stairs');

    // Cột cầu thang: cùng x=0, y=0, cùng width/height ở mọi tầng => luôn thẳng cột
    result.push({
      id: stairTemplate?.id ?? `stairs-floor-${floor}`,
      name: stairTemplate?.name ?? 'Cầu thang',
      type: 'stairs',
      floor,
      x: 0,
      y: 0,
      width: round2(stairWidth),
      height: round2(landLength),
      notes: stairTemplate?.notes,
    });

    const remainingWidth = landWidth - stairWidth;
    const placedOthers = packRoomsIntoGridArea(otherRooms, stairWidth, 0, remainingWidth, landLength);
    result.push(...placedOthers);
  });

  return result;
}

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
