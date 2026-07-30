import { useDesignStore } from '../store/useDesignStore';
import { WALL_HEIGHT } from '../shared/houseGeometry';
import type { OpeningElement, OpeningType } from '../shared/types';
import Model3DGenerator from './Model3DGenerator';

const OPENING_TYPE_LABELS: Record<OpeningType, string> = {
  door: 'Cửa ra vào',
  window: 'Cửa sổ',
  garage_door: 'Cửa gara',
};

interface OpeningEditPanelProps {
  element: OpeningElement;
  onClose: () => void;
}

/**
 * Sửa 1 cửa ra vào/cửa sổ/cửa gara — giờ là bộ phận thiết kế ĐỘC LẬP (vị trí x/y/góc xoay riêng,
 * không còn phụ thuộc vào bất kỳ đoạn tường nào), nên sửa ở đây chỉ dựng lại đúng bộ phận này
 * (xem hooks/useDesignElementsSync.ts), không đụng tới tường hay các bộ phận khác.
 */
export default function WallOpeningEditPanel({ element, onClose }: OpeningEditPanelProps) {
  const updateElement = useDesignStore((s) => s.updateElement);
  const removeElement = useDesignStore((s) => s.removeElement);

  function handleDelete() {
    if (window.confirm(`Xoá "${OPENING_TYPE_LABELS[element.kind]}" khỏi thiết kế?`)) {
      removeElement(element.id);
      onClose();
    }
  }

  return (
    <div className="furniture-edit">
      <div className="furniture-edit-title">{OPENING_TYPE_LABELS[element.kind]}</div>
      <p className="furniture-edit-hint">
        Mẹo: kéo trực tiếp cửa/cửa sổ trong khung 3D để đổi vị trí (tự động lấn đúng theo tường), kéo tay cầm tròn màu vàng để xoay.
      </p>

      <label>
        Loại
        <select
          value={element.kind}
          onChange={(e) => updateElement(element.id, { kind: e.target.value as OpeningType })}
        >
          <option value="door">Cửa ra vào</option>
          <option value="window">Cửa sổ</option>
          <option value="garage_door">Cửa gara</option>
        </select>
      </label>

      <div className="furniture-edit-row">
        <label>
          Vị trí X (m)
          <input
            type="number" step={0.1} value={roundDisplay(element.x)}
            onChange={(e) => updateElement(element.id, { x: Number(e.target.value) })}
          />
        </label>
        <label>
          Vị trí Y (m)
          <input
            type="number" step={0.1} value={roundDisplay(element.y)}
            onChange={(e) => updateElement(element.id, { y: Number(e.target.value) })}
          />
        </label>
      </div>

      <label>
        Góc xoay ({Math.round(element.rotationDeg)}°)
        <input
          type="range" min={0} max={359} step={1} value={((Math.round(element.rotationDeg) % 360) + 360) % 360}
          onChange={(e) => updateElement(element.id, { rotationDeg: Number(e.target.value) })}
        />
      </label>

      <div className="furniture-edit-row">
        <label>
          Chiều rộng (m)
          <input
            type="number" step={0.1} min={0.4} max={4}
            value={roundDisplay(element.width)}
            onChange={(e) => updateElement(element.id, { width: clampNum(Number(e.target.value), 0.4, 4) })}
          />
        </label>
        {element.kind !== 'garage_door' && (
          <label>
            Độ cao bậu (m)
            <input
              type="number" step={0.1} min={0} max={WALL_HEIGHT - 0.3}
              value={roundDisplay(element.sillHeight)}
              onChange={(e) => updateElement(element.id, { sillHeight: clampNum(Number(e.target.value), 0, WALL_HEIGHT - 0.3) })}
            />
          </label>
        )}
        <label>
          Chiều cao đỉnh (m)
          <input
            type="number" step={0.1} min={element.sillHeight + 0.4} max={WALL_HEIGHT}
            value={roundDisplay(element.topHeight)}
            onChange={(e) => updateElement(element.id, { topHeight: clampNum(Number(e.target.value), element.sillHeight + 0.4, WALL_HEIGHT) })}
          />
        </label>
      </div>

      <Model3DGenerator
        itemId={element.id}
        hasModel={!!element.customModelDataUrl}
        onSelect={(dataUrl) => updateElement(element.id, { customModelDataUrl: dataUrl })}
        onRemove={() => updateElement(element.id, { customModelDataUrl: undefined })}
      />

      <div className="furniture-edit-actions">
        <button type="button" className="btn-danger" onClick={handleDelete}>🗑 Xoá cửa/cửa sổ này</button>
        <button type="button" className="btn-secondary" onClick={onClose}>Xong</button>
      </div>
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
