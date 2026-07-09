import { useState } from 'react';
import { useDesignStore } from '../store/useDesignStore';
import type { FurnitureItem } from '../shared/types';

const FURNITURE_LABELS: Record<string, string> = {
  bed_double: 'Giường đôi',
  bed_single: 'Giường đơn',
  wardrobe: 'Tủ quần áo',
  sofa: 'Sofa',
  coffee_table: 'Bàn trà',
  tv_unit: 'Kệ tivi',
  dining_table: 'Bàn ăn',
  dining_chair: 'Ghế ăn',
  kitchen_counter: 'Tủ bếp',
  refrigerator: 'Tủ lạnh',
  bathtub: 'Bồn tắm',
  sink: 'Bồn rửa',
  toilet: 'Bồn cầu',
  aquarium: 'Bể cá',
  plant_pot: 'Chậu cây',
  floor_lamp: 'Đèn đứng',
  ceiling_light: 'Đèn trần',
  altar: 'Bàn thờ',
  car: 'Ô tô',
  storage_shelf: 'Kệ để đồ',
};

export default function FurnitureEditPanel({ item, onClose }: { item: FurnitureItem; onClose: () => void }) {
  const updateFurnitureItem = useDesignStore((s) => s.updateFurnitureItem);
  const removeFurnitureItem = useDesignStore((s) => s.removeFurnitureItem);
  const [isPickingTexture, setIsPickingTexture] = useState(false);
  const [pickError, setPickError] = useState<string | null>(null);

  async function handlePickTexture() {
    setPickError(null);
    setIsPickingTexture(true);
    try {
      const result = await window.api.selectImageFile();
      if (result) await updateFurnitureItem(item.id, { customTextureDataUrl: result.dataUrl });
    } catch (err) {
      setPickError(err instanceof Error ? err.message : 'Không thể đọc ảnh đã chọn.');
    } finally {
      setIsPickingTexture(false);
    }
  }

  function handleDelete() {
    const label = FURNITURE_LABELS[item.type] ?? item.type;
    if (window.confirm(`Xoá "${label}" khỏi thiết kế?`)) {
      removeFurnitureItem(item.id);
      onClose();
    }
  }

  return (
    <div className="furniture-edit">
      {pickError && <div className="hint-warning">{pickError}</div>}

      <div className="furniture-edit-title">{FURNITURE_LABELS[item.type] ?? item.type}</div>

      <div className="furniture-edit-row">
        <label>
          Vị trí X (m)
          <input
            type="number" step={0.1} value={roundDisplay(item.x)}
            onChange={(e) => updateFurnitureItem(item.id, { x: Number(e.target.value) })}
          />
        </label>
        <label>
          Vị trí Y (m)
          <input
            type="number" step={0.1} value={roundDisplay(item.y)}
            onChange={(e) => updateFurnitureItem(item.id, { y: Number(e.target.value) })}
          />
        </label>
      </div>

      <label>
        Góc xoay ({Math.round(item.rotationDeg)}°)
        <input
          type="range" min={0} max={359} step={1} value={item.rotationDeg}
          onChange={(e) => updateFurnitureItem(item.id, { rotationDeg: Number(e.target.value) })}
        />
      </label>

      <div className="furniture-edit-row">
        <label>
          Rộng (m)
          <input
            type="number" step={0.05} min={0.1} value={roundDisplay(item.width)}
            onChange={(e) => updateFurnitureItem(item.id, { width: Math.max(0.1, Number(e.target.value)) })}
          />
        </label>
        <label>
          Sâu (m)
          <input
            type="number" step={0.05} min={0.1} value={roundDisplay(item.depth)}
            onChange={(e) => updateFurnitureItem(item.id, { depth: Math.max(0.1, Number(e.target.value)) })}
          />
        </label>
        <label>
          Cao (m)
          <input
            type="number" step={0.05} min={0.1} value={roundDisplay(item.height)}
            onChange={(e) => updateFurnitureItem(item.id, { height: Math.max(0.1, Number(e.target.value)) })}
          />
        </label>
      </div>

      <label>
        Ảnh vật liệu (quét từ ngoài)
        <div className="texture-row">
          <button type="button" className="btn-secondary btn-texture-pick" onClick={handlePickTexture} disabled={isPickingTexture}>
            📷 {isPickingTexture ? 'Đang mở...' : item.customTextureDataUrl ? 'Đổi ảnh khác' : 'Quét ảnh...'}
          </button>
          {item.customTextureDataUrl && (
            <>
              <img src={item.customTextureDataUrl} alt="" className="texture-thumb" />
              <button
                type="button" className="btn-delete" title="Bỏ ảnh, dùng lại vật liệu mặc định"
                onClick={() => updateFurnitureItem(item.id, { customTextureDataUrl: undefined })}
              >
                ✕
              </button>
            </>
          )}
        </div>
      </label>

      <div className="furniture-edit-actions">
        <button type="button" className="btn-danger" onClick={handleDelete}>🗑 Xoá món đồ</button>
        <button type="button" className="btn-secondary" onClick={onClose}>Xong</button>
      </div>
    </div>
  );
}

function roundDisplay(n: number): number {
  return Math.round(n * 100) / 100;
}
