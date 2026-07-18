import { useMemo } from 'react';
import { useDesignStore } from '../store/useDesignStore';
import { buildHouseGeometry, DOOR_HEIGHT, WALL_HEIGHT, WINDOW_SILL_HEIGHT, WINDOW_TOP_HEIGHT } from '../shared/houseGeometry';
import type { FloorPlan, OpeningType } from '../shared/types';
import Model3DGenerator from './Model3DGenerator';

const OPENING_TYPE_LABELS: Record<OpeningType, string> = {
  door: 'Cửa ra vào',
  window: 'Cửa sổ',
  garage_door: 'Cửa gara',
};

interface WallOpeningEditPanelProps {
  plan: FloorPlan;
  wallSegmentId: string;
  onClose: () => void;
}

export default function WallOpeningEditPanel({ plan, wallSegmentId, onClose }: WallOpeningEditPanelProps) {
  const updateOpeningOverride = useDesignStore((s) => s.updateOpeningOverride);
  const clearOpeningOverride = useDesignStore((s) => s.clearOpeningOverride);

  // Đọc lại kết quả dựng tường mới nhất (đã áp override) để biết đoạn tường này hiện có cửa/cửa sổ
  // gì, kích thước bao nhiêu — tính lại mỗi khi plan hoặc đoạn tường đang chọn thay đổi.
  const segment = useMemo(
    () => buildHouseGeometry(plan).wallSegments.find((s) => s.id === wallSegmentId) ?? null,
    [plan, wallSegmentId],
  );

  if (!segment) {
    return (
      <div className="furniture-edit">
        <p className="hint">Đoạn tường này không còn tồn tại (bố cục phòng đã thay đổi).</p>
        <div className="furniture-edit-actions">
          <button type="button" className="btn-secondary" onClick={onClose}>Đóng</button>
        </div>
      </div>
    );
  }

  const length = Math.hypot(segment.x2 - segment.x1, segment.y2 - segment.y1);
  const opening = segment.opening;
  const hasOverride = !!plan.openingOverrides?.[wallSegmentId];

  function handleAdd(type: OpeningType) {
    if (type === 'window') {
      const w = Math.min(1.2, length * 0.5);
      updateOpeningOverride(wallSegmentId, {
        removed: false, type: 'window', offset: Math.max(0, (length - w) / 2), width: w,
        sillHeight: WINDOW_SILL_HEIGHT, topHeight: WINDOW_TOP_HEIGHT,
      });
    } else {
      const w = Math.min(0.9, length * 0.6);
      updateOpeningOverride(wallSegmentId, {
        removed: false, type: 'door', offset: Math.max(0, (length - w) / 2), width: w,
        sillHeight: 0, topHeight: DOOR_HEIGHT,
      });
    }
  }

  return (
    <div className="furniture-edit">
      <div className="furniture-edit-title">
        {opening ? OPENING_TYPE_LABELS[opening.type] : 'Đoạn tường (chưa có cửa/cửa sổ)'}
      </div>

      {opening ? (
        <>
          <label>
            Loại
            <select
              value={opening.type}
              onChange={(e) => updateOpeningOverride(wallSegmentId, { type: e.target.value as OpeningType })}
            >
              <option value="door">Cửa ra vào</option>
              <option value="window">Cửa sổ</option>
              <option value="garage_door">Cửa gara</option>
            </select>
          </label>

          <div className="furniture-edit-row">
            <label>
              Chiều rộng (m)
              <input
                type="number" step={0.1} min={0.4} max={roundDisplay(length)}
                value={roundDisplay(opening.width)}
                onChange={(e) => updateOpeningOverride(wallSegmentId, { width: clampNum(Number(e.target.value), 0.4, length) })}
              />
            </label>
            <label>
              Vị trí dọc tường (m)
              <input
                type="number" step={0.1} min={0} max={roundDisplay(Math.max(0, length - opening.width))}
                value={roundDisplay(opening.offset)}
                onChange={(e) => updateOpeningOverride(wallSegmentId, {
                  offset: clampNum(Number(e.target.value), 0, Math.max(0, length - opening.width)),
                })}
              />
            </label>
          </div>

          <div className="furniture-edit-row">
            {opening.type !== 'garage_door' && (
              <label>
                Độ cao bậu (m)
                <input
                  type="number" step={0.1} min={0} max={WALL_HEIGHT - 0.3}
                  value={roundDisplay(opening.sillHeight)}
                  onChange={(e) => updateOpeningOverride(wallSegmentId, {
                    sillHeight: clampNum(Number(e.target.value), 0, WALL_HEIGHT - 0.3),
                  })}
                />
              </label>
            )}
            <label>
              Chiều cao đỉnh (m)
              <input
                type="number" step={0.1} min={opening.sillHeight + 0.4} max={WALL_HEIGHT}
                value={roundDisplay(opening.topHeight)}
                onChange={(e) => updateOpeningOverride(wallSegmentId, {
                  topHeight: clampNum(Number(e.target.value), opening.sillHeight + 0.4, WALL_HEIGHT),
                })}
              />
            </label>
          </div>

          <div className="furniture-edit-actions">
            <button type="button" className="btn-danger" onClick={() => updateOpeningOverride(wallSegmentId, { removed: true })}>
              🗑 Xoá cửa/cửa sổ này
            </button>
            <button type="button" className="btn-secondary" onClick={onClose}>Xong</button>
          </div>

          <Model3DGenerator
            itemId={wallSegmentId}
            hasModel={!!plan.openingOverrides?.[wallSegmentId]?.customModelDataUrl}
            onSelect={(dataUrl) => updateOpeningOverride(wallSegmentId, { customModelDataUrl: dataUrl })}
            onRemove={() => updateOpeningOverride(wallSegmentId, { customModelDataUrl: undefined })}
          />
        </>
      ) : (
        <>
          <p className="hint">Đoạn tường này hiện không có cửa ra vào hay cửa sổ.</p>
          <div className="furniture-edit-row">
            <button type="button" className="btn-primary" onClick={() => handleAdd('door')}>+ Thêm cửa ra vào</button>
            <button type="button" className="btn-secondary" onClick={() => handleAdd('window')}>+ Thêm cửa sổ</button>
          </div>
          <div className="furniture-edit-actions">
            <button type="button" className="btn-secondary" onClick={onClose}>Đóng</button>
          </div>
        </>
      )}

      {hasOverride && (
        <button type="button" className="btn-secondary" onClick={() => clearOpeningOverride(wallSegmentId)}>
          ↺ Khôi phục mặc định (bỏ tùy chỉnh)
        </button>
      )}
    </div>
  );
}

function roundDisplay(n: number): number {
  return Math.round(n * 100) / 100;
}

function clampNum(n: number, min: number, max: number): number {
  if (Number.isNaN(n)) return min;
  return Math.min(max, Math.max(min, n));
}
