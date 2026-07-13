import { useEffect, useMemo, useState } from 'react';
import type { RoomSpec } from '../shared/types';
import type { FloorFilter } from './HouseView3D';

interface View3DConfigPanelProps {
  allFloors: number[];
  floorFilter: FloorFilter;
  onFloorFilterChange: (f: FloorFilter) => void;
  showRoof: boolean;
  onShowRoofChange: (v: boolean) => void;
  showCeiling: boolean;
  onShowCeilingChange: (v: boolean) => void;
  showFurniture: boolean;
  onShowFurnitureChange: (v: boolean) => void;
  wallOpacity: number;
  onWallOpacityChange: (v: number) => void;
  onLookDefault: () => void;
  onLookFromTop: () => void;
  /** Danh sách phòng của thiết kế hiện tại, dùng để cho người dùng chọn phòng bắt đầu tham quan */
  rooms: RoomSpec[];
  /** roomId để trống (undefined) nghĩa là bắt đầu tham quan ở vị trí trung tâm nhà */
  onEnterWalkthrough: (roomId?: string) => void;
}

export default function View3DConfigPanel({
  allFloors,
  floorFilter,
  onFloorFilterChange,
  showRoof,
  onShowRoofChange,
  showCeiling,
  onShowCeilingChange,
  showFurniture,
  onShowFurnitureChange,
  wallOpacity,
  onWallOpacityChange,
  onLookDefault,
  onLookFromTop,
  rooms,
  onEnterWalkthrough,
}: View3DConfigPanelProps) {
  // Chỉ cho chọn những phòng thuộc tầng đang hiển thị, để tránh tham quan bắt đầu ở 1 tầng
  // đang bị ẩn (không dựng tường/sàn) khiến người dùng "rơi" tự do.
  const visibleRooms = useMemo(
    () => (floorFilter === 'all' ? rooms : rooms.filter((r) => r.floor === floorFilter)),
    [rooms, floorFilter],
  );

  // '' = bắt đầu ở vị trí trung tâm nhà (hành vi mặc định trước đây)
  const [selectedRoomId, setSelectedRoomId] = useState('');

  // Nếu phòng đang chọn không còn nằm trong danh sách hiển thị (đổi tầng lọc, đổi thiết kế...),
  // đưa lựa chọn về "vị trí trung tâm nhà" cho an toàn.
  useEffect(() => {
    if (selectedRoomId && !visibleRooms.some((r) => r.id === selectedRoomId)) {
      setSelectedRoomId('');
    }
  }, [visibleRooms, selectedRoomId]);

  const roomsByFloor = useMemo(() => {
    const map = new Map<number, RoomSpec[]>();
    visibleRooms.forEach((r) => {
      const list = map.get(r.floor) ?? [];
      list.push(r);
      map.set(r.floor, list);
    });
    return Array.from(map.entries()).sort((a, b) => a[0] - b[0]);
  }, [visibleRooms]);

  return (
    <div className="view3d-config">
      <div className="view3d-control">
        <span>Tầng xem</span>
        <div className="view3d-floor-buttons">
          <button type="button" className={floorFilter === 'all' ? 'active' : ''} onClick={() => onFloorFilterChange('all')}>
            Tất cả
          </button>
          {allFloors.map((f) => (
            <button key={f} type="button" className={floorFilter === f ? 'active' : ''} onClick={() => onFloorFilterChange(f)}>
              Tầng {f}
            </button>
          ))}
        </div>
      </div>

      <label className="view3d-control view3d-checkbox">
        <input type="checkbox" checked={showRoof} onChange={(e) => onShowRoofChange(e.target.checked)} />
        Hiện mái
      </label>

      <label className="view3d-control view3d-checkbox">
        <input type="checkbox" checked={showCeiling} onChange={(e) => onShowCeilingChange(e.target.checked)} />
        Hiện trần
      </label>

      <label className="view3d-control view3d-checkbox">
        <input type="checkbox" checked={showFurniture} onChange={(e) => onShowFurnitureChange(e.target.checked)} />
        Hiện nội thất
      </label>

      <label className="view3d-control">
        <span>Độ trong suốt tường</span>
        <input
          type="range" min={0.15} max={1} step={0.05} value={wallOpacity}
          onChange={(e) => onWallOpacityChange(Number(e.target.value))}
        />
      </label>

      <div className="view3d-control view3d-camera-buttons">
        <button type="button" onClick={onLookDefault}>Góc phối cảnh</button>
        <button type="button" onClick={onLookFromTop}>Nhìn từ trên xuống</button>
      </div>

      <div className="view3d-control">
        <span>Tham quan nhà</span>
        <label className="view3d-walkthrough-room-select">
          <span>Bắt đầu từ</span>
          <select value={selectedRoomId} onChange={(e) => setSelectedRoomId(e.target.value)}>
            <option value="">Vị trí trung tâm nhà</option>
            {roomsByFloor.map(([floor, floorRooms]) => (
              <optgroup key={floor} label={`Tầng ${floor}`}>
                {floorRooms.map((r) => (
                  <option key={r.id} value={r.id}>{r.name}</option>
                ))}
              </optgroup>
            ))}
          </select>
        </label>
        <button
          type="button"
          className="btn-walkthrough"
          onClick={() => onEnterWalkthrough(selectedRoomId || undefined)}
        >
          🚶 Bắt đầu tham quan
        </button>
        <p className="hint">Click vào sàn để tự động đi tới, kéo chuột để nhìn quanh, hoặc dùng WASD để đi thủ công.</p>
      </div>
    </div>
  );
}
