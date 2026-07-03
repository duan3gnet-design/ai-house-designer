import { useMemo, useState } from 'react';
import type { FloorPlan, RoomSpec } from '../shared/types';

const ROOM_COLORS: Record<string, string> = {
  living_room: '#fde68a',
  kitchen: '#fca5a5',
  bedroom: '#93c5fd',
  bathroom: '#a5f3fc',
  dining_room: '#fdba74',
  garage: '#d1d5db',
  balcony: '#bbf7d0',
  stairs: '#e9d5ff',
  hallway: '#e5e7eb',
  yard: '#86efac',
  worship_room: '#fecaca',
  storage: '#fef08a',
  other: '#f3f4f6',
};

const ROOM_LABELS: Record<string, string> = {
  living_room: 'Phòng khách',
  kitchen: 'Bếp',
  bedroom: 'Phòng ngủ',
  bathroom: 'WC',
  dining_room: 'Phòng ăn',
  garage: 'Gara',
  balcony: 'Ban công',
  stairs: 'Cầu thang',
  hallway: 'Hành lang',
  yard: 'Sân',
  worship_room: 'Phòng thờ',
  storage: 'Kho',
  other: 'Khác',
};

const PADDING = 24;
const SCALE = 28; // px trên mỗi mét

export default function FloorPlanCanvas({ plan }: { plan: FloorPlan }) {
  const floors = useMemo(() => {
    const set = new Set(plan.rooms.map((r) => r.floor));
    if (set.size === 0) set.add(1);
    return Array.from(set).sort((a, b) => a - b);
  }, [plan.rooms]);

  const [activeFloor, setActiveFloor] = useState(floors[0]);

  const roomsOnFloor = plan.rooms.filter((r) => r.floor === activeFloor);
  const svgWidth = plan.landWidth * SCALE + PADDING * 2;
  const svgHeight = plan.landLength * SCALE + PADDING * 2;

  const usedTypes = useMemo(() => Array.from(new Set(plan.rooms.map((r) => r.type))), [plan.rooms]);

  return (
    <div className="floorplan-canvas">
      {floors.length > 1 && (
        <div className="floor-tabs">
          {floors.map((f) => (
            <button
              key={f}
              className={f === activeFloor ? 'active' : ''}
              onClick={() => setActiveFloor(f)}
              type="button"
            >
              Tầng {f}
            </button>
          ))}
        </div>
      )}

      <div className="svg-wrapper">
        <svg width={svgWidth} height={svgHeight} viewBox={`0 0 ${svgWidth} ${svgHeight}`}>
          <rect
            x={PADDING} y={PADDING}
            width={plan.landWidth * SCALE} height={plan.landLength * SCALE}
            fill="#ffffff" stroke="#9ca3af" strokeDasharray="4 4" strokeWidth={1}
          />
          {roomsOnFloor.map((room) => (
            <RoomBlock key={room.id} room={room} />
          ))}
        </svg>
      </div>

      <div className="legend">
        {usedTypes.map((type) => (
          <span key={type} className="legend-item">
            <i style={{ background: ROOM_COLORS[type] ?? ROOM_COLORS.other }} />
            {ROOM_LABELS[type] ?? type}
          </span>
        ))}
      </div>
    </div>
  );
}

function RoomBlock({ room }: { room: RoomSpec }) {
  const x = PADDING + room.x * SCALE;
  const y = PADDING + room.y * SCALE;
  const w = room.width * SCALE;
  const h = room.height * SCALE;
  const color = ROOM_COLORS[room.type] ?? ROOM_COLORS.other;

  return (
    <g>
      <rect x={x} y={y} width={w} height={h} fill={color} stroke="#374151" strokeWidth={1} />
      <text x={x + w / 2} y={y + h / 2 - 4} textAnchor="middle" fontSize={11} fill="#111827">
        {room.name}
      </text>
      <text x={x + w / 2} y={y + h / 2 + 10} textAnchor="middle" fontSize={9} fill="#4b5563">
        {room.width}m × {room.height}m
      </text>
    </g>
  );
}
