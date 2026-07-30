import { useState } from 'react';
import { useDesignStore } from '../store/useDesignStore';
import type { FurnitureItem } from '../shared/types';
import ImageLibraryPicker from './ImageLibraryPicker';
import Model3DGenerator from './Model3DGenerator';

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
  const updateElement = useDesignStore((s) => s.updateElement);
  const removeElement = useDesignStore((s) => s.removeElement);
  const [showPicker, setShowPicker] = useState(false);

  function handleDelete() {
    const label = FURNITURE_LABELS[item.type] ?? item.type;
    if (window.confirm(`Xoá "${label}" khỏi thiết kế?`)) {
      removeElement(item.id);
      onClose();
    }
  }

  return (
    <div className="furniture-edit">
      <div className="furniture-edit-title">{FURNITURE_LABELS[item.type] ?? item.type}</div>
      <p className="furniture-edit-hint">
        Mẹo: kéo trực tiếp món đồ trong khung 3D để đổi vị trí, kéo tay cầm tròn màu vàng bên cạnh để xoay.
      </p>

      <div className="furniture-edit-row">
        <label>
          Vị trí X (m)
          <input
            type="number" step={0.1} value={roundDisplay(item.x)}
            onChange={(e) => updateElement(item.id, { x: Number(e.target.value) })}
          />
        </label>
        <label>
          Vị trí Y (m)
          <input
            type="number" step={0.1} value={roundDisplay(item.y)}
            onChange={(e) => updateElement(item.id, { y: Number(e.target.value) })}
          />
        </label>
      </div>

      <label>
        Góc xoay ({Math.round(item.rotationDeg)}°)
        <input
          type="range" min={0} max={359} step={1} value={item.rotationDeg}
          onChange={(e) => updateElement(item.id, { rotationDeg: Number(e.target.value) })}
        />
      </label>

      <div className="furniture-edit-row">
        <label>
          Rộng (m)
          <input
            type="number" step={0.05} min={0.1} value={roundDisplay(item.width)}
            onChange={(e) => updateElement(item.id, { width: Math.max(0.1, Number(e.target.value)) })}
          />
        </label>
        <label>
          Sâu (m)
          <input
            type="number" step={0.05} min={0.1} value={roundDisplay(item.depth)}
            onChange={(e) => updateElement(item.id, { depth: Math.max(0.1, Number(e.target.value)) })}
          />
        </label>
        <label>
          Cao (m)
          <input
            type="number" step={0.05} min={0.1} value={roundDisplay(item.height)}
            onChange={(e) => updateElement(item.id, { height: Math.max(0.1, Number(e.target.value)) })}
          />
        </label>
      </div>

      <label>
        Ảnh vật liệu
        <div className="texture-row">
          <button type="button" className="btn-secondary btn-texture-pick" onClick={() => setShowPicker(true)}>
            🖼️ {item.customTextureDataUrl ? 'Đổi ảnh khác' : 'Chọn ảnh...'}
          </button>
          {item.customTextureDataUrl && (
            <>
              <img src={item.customTextureDataUrl} alt="" className="texture-thumb" />
              <button
                type="button" className="btn-delete" title="Bỏ ảnh, dùng lại vật liệu mặc định"
                onClick={() => updateElement(item.id, { customTextureDataUrl: undefined })}
              >
                ✕
              </button>
            </>
          )}
        </div>
      </label>

      <Model3DGenerator
        itemId={item.id}
        hasModel={!!item.customModelDataUrl}
        onSelect={(dataUrl) => updateElement(item.id, { customModelDataUrl: dataUrl })}
        onRemove={() => updateElement(item.id, { customModelDataUrl: undefined })}
      />

      <div className="furniture-edit-actions">
        <button type="button" className="btn-danger" onClick={handleDelete}>🗑 Xoá món đồ</button>
        <button type="button" className="btn-secondary" onClick={onClose}>Xong</button>
      </div>

      {showPicker && (
        <ImageLibraryPicker
          onPick={(dataUrl) => updateElement(item.id, { customTextureDataUrl: dataUrl })}
          onClose={() => setShowPicker(false)}
        />
      )}
    </div>
  );
}

function roundDisplay(n: number): number {
  return Math.round(n * 100) / 100;
}
