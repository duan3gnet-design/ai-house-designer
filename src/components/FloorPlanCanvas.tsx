import { useEffect, useMemo, useRef, useState } from 'react';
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

const PADDING = 32;

export default function FloorPlanCanvas({ plan }: { plan: FloorPlan }) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const [containerSize, setContainerSize] = useState({ width: 800, height: 600 });

  useEffect(() => {
    const el = wrapperRef.current;
    if (!el) return;
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      setContainerSize({ width: entry.contentRect.width, height: entry.contentRect.height });
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const floors = useMemo(() => {
    const set = new Set(plan.rooms.map((r) => r.floor));
    if (set.size === 0) set.add(1);
    return Array.from(set).sort((a, b) => a - b);
  }, [plan.rooms]);

  const [activeFloor, setActiveFloor] = useState(floors[0]);
  useEffect(() => {
    if (!floors.includes(activeFloor)) setActiveFloor(floors[0]);
  }, [floors, activeFloor]);

  const roomsOnFloor = plan.rooms.filter((r) => r.floor === activeFloor);

  // Tự tính tỉ lệ để mặt bằng vừa khít khung chứa (full màn hình), còn lề xung quanh
  const scale = useMemo(() => {
    const availW = Math.max(100, containerSize.width - PADDING * 2);
    const availH = Math.max(100, containerSize.height - PADDING * 2);
    const s = Math.min(availW / plan.landWidth, availH / plan.landLength);
    return Number.isFinite(s) && s > 0 ? s : 20;
  }, [containerSize, plan.landWidth, plan.landLength]);

  const svgWidth = plan.landWidth * scale + PADDING * 2;
  const svgHeight = plan.landLength * scale + PADDING * 2;

  const usedTypes = useMemo(() => Array.from(new Set(plan.rooms.map((r) => r.type))), [plan.rooms]);

  return (
    <div className="floorplan-2d-wrapper" ref={wrapperRef}>
      {floors.length > 1 && (
        <div className="floor-tabs floor-tabs-overlay">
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

      <div className="floorplan-2d-center">
        <svg width={svgWidth} height={svgHeight} viewBox={`0 0 ${svgWidth} ${svgHeight}`}>
          <rect
            x={PADDING} y={PADDING}
            width={plan.landWidth * scale} height={plan.landLength * scale}
            fill="#ffffff" stroke="#9ca3af" strokeDasharray="4 4" strokeWidth={1}
          />
          {roomsOnFloor.map((room) => (
            <RoomBlock key={room.id} room={room} scale={scale} />
          ))}
        </svg>
      </div>

      <div className="legend legend-overlay">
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

function RoomBlock({ room, scale }: { room: RoomSpec; scale: number }) {
  const x = PADDING + room.x * scale;
  const y = PADDING + room.y * scale;
  const w = room.width * scale;
  const h = room.height * scale;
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
