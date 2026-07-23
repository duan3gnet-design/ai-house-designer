import type { FurnitureItem, FurnitureType, RoomSpec } from './types';

const MARGIN = 0.15; // khoảng cách tối thiểu từ đồ nội thất tới tường

let counter = 0;
function nextId(prefix: string): string {
  counter += 1;
  return `${prefix}-${counter}`;
}

/** Đảm bảo tâm món đồ (trước khi xoay) không đặt đè lên tường, kể cả khi phòng rất nhỏ */
function clampCenter(px: number, py: number, w: number, d: number, room: RoomSpec): { x: number; y: number } {
  const halfW = w / 2;
  const halfD = d / 2;
  const minX = room.x + Math.min(halfW, room.width / 2);
  const maxX = room.x + room.width - Math.min(halfW, room.width / 2);
  const minY = room.y + Math.min(halfD, room.height / 2);
  const maxY = room.y + room.height - Math.min(halfD, room.height / 2);
  return {
    x: Math.min(Math.max(px, Math.min(minX, maxX)), Math.max(minX, maxX)),
    y: Math.min(Math.max(py, Math.min(minY, maxY)), Math.max(minY, maxY)),
  };
}

export function generateFurniture(rooms: RoomSpec[]): FurnitureItem[] {
  counter = 0;
  const items: FurnitureItem[] = [];
  rooms.forEach((room) => items.push(...furnitureForRoom(room)));
  return items;
}

function furnitureForRoom(room: RoomSpec): FurnitureItem[] {
  const { x, y, width, height, floor, id: roomId, type } = room;
  const items: FurnitureItem[] = [];
  const cx = x + width / 2;
  const cy = y + height / 2;

  const push = (t: FurnitureType, px: number, py: number, w: number, d: number, h: number, rot = 0) => {
    const c = clampCenter(px, py, w, d, room);
    items.push({ id: nextId(t), kind: 'furniture', type: t, roomId, floor, x: c.x, y: c.y, width: w, depth: d, height: h, rotationDeg: rot });
  };

  switch (type) {
    case 'bedroom': {
      const bedW = Math.min(1.6, Math.max(0.9, width - MARGIN * 2));
      const bedD = Math.min(2.0, Math.max(1.5, height * 0.5));
      push('bed_double', cx, y + bedD / 2 + MARGIN, bedW, bedD, 0.55);
      if (width - bedW > 1.0) {
        push('wardrobe', x + width - MARGIN - 0.3, cy, 0.6, Math.min(1.2, height - MARGIN * 2), 2.0, 90);
      }
      push('ceiling_light', cx, cy, 0.4, 0.4, 0.05);
      if (width * height > 12) {
        push('floor_lamp', x + width - MARGIN - 0.2, y + MARGIN + 0.2, 0.3, 0.3, 1.5);
      }
      break;
    }

    case 'living_room': {
      const sofaW = Math.min(2.2, Math.max(1.2, width - MARGIN * 2));
      push('sofa', cx, y + height - 0.5 - MARGIN, sofaW, 0.9, 0.8);
      push('coffee_table', cx, y + height - 0.5 - MARGIN - 0.9, Math.min(1.0, sofaW * 0.5), 0.5, 0.4);
      push('tv_unit', cx, y + MARGIN + 0.2, Math.min(1.4, sofaW * 0.7), 0.4, 0.6);
      push('plant_pot', x + MARGIN + 0.25, y + MARGIN + 0.25, 0.4, 0.4, 1.1);
      push('ceiling_light', cx, cy, 0.5, 0.5, 0.05);
      if (width >= 3.5) {
        push('aquarium', x + MARGIN + 0.6, cy, 1.0, 0.4, 0.6);
      }
      break;
    }

    case 'kitchen': {
      const counterLen = Math.min(width - MARGIN * 2, width * 0.9);
      push('kitchen_counter', cx, y + 0.3 + MARGIN, counterLen, 0.6, 0.9);
      push('refrigerator', x + width - MARGIN - 0.35, y + height - MARGIN - 0.35, 0.7, 0.7, 1.8);
      push('ceiling_light', cx, cy, 0.4, 0.4, 0.05);
      break;
    }

    case 'dining_room': {
      const tableW = Math.min(1.6, width - MARGIN * 2);
      const tableD = Math.min(0.9, height - MARGIN * 2);
      push('dining_table', cx, cy, tableW, tableD, 0.75);

      const chairSize = 0.42;
      const chairGap = 0.12;
      if (height - tableD - MARGIN * 2 > (chairSize + chairGap) * 2) {
        push('dining_chair', cx - tableW * 0.22, cy - tableD / 2 - chairGap - chairSize / 2, chairSize, chairSize, 0.9, 0);
        push('dining_chair', cx + tableW * 0.22, cy - tableD / 2 - chairGap - chairSize / 2, chairSize, chairSize, 0.9, 0);
        push('dining_chair', cx - tableW * 0.22, cy + tableD / 2 + chairGap + chairSize / 2, chairSize, chairSize, 0.9, 180);
        push('dining_chair', cx + tableW * 0.22, cy + tableD / 2 + chairGap + chairSize / 2, chairSize, chairSize, 0.9, 180);
      }

      push('ceiling_light', cx, cy, 0.4, 0.4, 0.05);
      break;
    }

    case 'bathroom': {
      if (width >= 1.6 && height >= 1.6) {
        push('bathtub', x + MARGIN + 0.85, y + MARGIN + 0.4, 1.6, 0.75, 0.55);
      }
      push('sink', x + width - MARGIN - 0.3, y + MARGIN + 0.25, 0.55, 0.45, 0.85);
      push('toilet', x + width - MARGIN - 0.3, y + height - MARGIN - 0.3, 0.4, 0.6, 0.4);
      push('ceiling_light', cx, cy, 0.3, 0.3, 0.05);
      break;
    }

    case 'worship_room': {
      push('altar', cx, y + MARGIN + 0.3, Math.min(1.2, width - MARGIN * 2), 0.5, 1.0);
      push('ceiling_light', cx, cy, 0.3, 0.3, 0.05);
      break;
    }

    case 'garage': {
      push('car', cx, cy, Math.min(1.8, width - MARGIN * 2), Math.min(4.2, height - MARGIN * 2), 1.4);
      break;
    }

    case 'storage': {
      push('storage_shelf', cx, y + MARGIN + 0.25, Math.min(1.2, width - MARGIN * 2), 0.4, 1.8);
      break;
    }

    case 'balcony':
    case 'yard': {
      push('plant_pot', cx, cy, 0.5, 0.5, 1.2);
      break;
    }

    case 'hallway':
    case 'stairs': {
      push('ceiling_light', cx, cy, 0.3, 0.3, 0.05);
      break;
    }

    default:
      break;
  }

  return items;
}
