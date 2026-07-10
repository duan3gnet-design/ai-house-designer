import { useState } from 'react';
import { useDesignStore } from '../store/useDesignStore';
import type { HouseMaterials } from '../shared/materials';
import {
  WALL_PATTERN_OPTIONS,
  FLOOR_MATERIAL_OPTIONS,
  CEILING_PATTERN_OPTIONS,
  DOOR_MATERIAL_OPTIONS,
  WINDOW_FRAME_OPTIONS,
  WALL_COLOR_PRESETS,
  GLASS_TINT_PRESETS,
} from '../shared/materials';
import ImageLibraryPicker from './ImageLibraryPicker';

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

type TextureField =
  | 'wallTextureDataUrl'
  | 'floorTextureDataUrl'
  | 'ceilingTextureDataUrl'
  | 'doorTextureDataUrl'
  | 'windowFrameTextureDataUrl';

// Nơi popup thư viện ảnh sẽ áp dụng kết quả chọn được vào: 1 field vật liệu, hoặc 1 món nội thất theo id
type PickerTarget = { kind: 'material'; field: TextureField } | { kind: 'furniture'; itemId: string };

export default function MaterialsPanel() {
  const currentPlan = useDesignStore((s) => s.currentPlan);
  const updateMaterials = useDesignStore((s) => s.updateMaterials);
  const updateFurnitureItem = useDesignStore((s) => s.updateFurnitureItem);
  const [pickerTarget, setPickerTarget] = useState<PickerTarget | null>(null);

  if (!currentPlan) return null;
  const m = currentPlan.materials;

  function applyPicked(dataUrl: string) {
    if (!pickerTarget) return;
    if (pickerTarget.kind === 'material') {
      updateMaterials({ [pickerTarget.field]: dataUrl } as Partial<HouseMaterials>);
    } else {
      updateFurnitureItem(pickerTarget.itemId, { customTextureDataUrl: dataUrl });
    }
  }

  function clearTextureFor(field: TextureField) {
    updateMaterials({ [field]: undefined } as Partial<HouseMaterials>);
  }

  function TextureScanRow({ field, label }: { field: TextureField; label: string }) {
    const value = m[field];
    return (
      <label>
        {label}
        <div className="texture-row">
          <button
            type="button"
            className="btn-secondary btn-texture-pick"
            onClick={() => setPickerTarget({ kind: 'material', field })}
          >
            🖼️ {value ? 'Đổi ảnh khác' : 'Chọn ảnh...'}
          </button>
          {value && (
            <>
              <img src={value} alt="" className="texture-thumb" />
              <button type="button" className="btn-delete" title="Bỏ ảnh, dùng lại vật liệu vẽ sẵn" onClick={() => clearTextureFor(field)}>✕</button>
            </>
          )}
        </div>
      </label>
    );
  }

  return (
    <div className="materials-grid">
      {/* Tường */}
      <div className="materials-group">
        <h4>Tường</h4>
        <label>
          Kiểu hoạ tiết
          <select value={m.wallPattern} onChange={(e) => updateMaterials({ wallPattern: e.target.value as typeof m.wallPattern })}>
            {WALL_PATTERN_OPTIONS.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
          </select>
        </label>
        <label>
          Màu sơn
          <div className="color-row">
            <input type="color" value={m.wallColor} onChange={(e) => updateMaterials({ wallColor: e.target.value })} />
            <div className="swatches">
              {WALL_COLOR_PRESETS.map((c) => (
                <button
                  key={c} type="button" className="swatch"
                  style={{ background: c }}
                  onClick={() => updateMaterials({ wallColor: c })}
                />
              ))}
            </div>
          </div>
        </label>
        <TextureScanRow field="wallTextureDataUrl" label="Ảnh vật liệu tường" />
      </div>

      {/* Nền nhà */}
      <div className="materials-group">
        <h4>Nền nhà</h4>
        <label>
          Loại vật liệu
          <select
            value={m.floorMaterial}
            onChange={(e) => {
              const id = e.target.value as typeof m.floorMaterial;
              const preset = FLOOR_MATERIAL_OPTIONS.find((o) => o.id === id);
              updateMaterials({ floorMaterial: id, floorColor: preset?.defaultColor ?? m.floorColor });
            }}
          >
            {FLOOR_MATERIAL_OPTIONS.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
          </select>
        </label>
        <label>
          Màu nền
          <input type="color" value={m.floorColor} onChange={(e) => updateMaterials({ floorColor: e.target.value })} />
        </label>
        <TextureScanRow field="floorTextureDataUrl" label="Ảnh vật liệu nền" />
      </div>

      {/* Trần nhà */}
      <div className="materials-group">
        <h4>Trần nhà</h4>
        <label>
          Kiểu trần
          <select value={m.ceilingPattern} onChange={(e) => updateMaterials({ ceilingPattern: e.target.value as typeof m.ceilingPattern })}>
            {CEILING_PATTERN_OPTIONS.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
          </select>
        </label>
        <label>
          Màu trần
          <input type="color" value={m.ceilingColor} onChange={(e) => updateMaterials({ ceilingColor: e.target.value })} />
        </label>
        <TextureScanRow field="ceilingTextureDataUrl" label="Ảnh vật liệu trần" />
      </div>

      {/* Cửa ra vào */}
      <div className="materials-group">
        <h4>Cửa ra vào</h4>
        <label>
          Chất liệu
          <select
            value={m.doorMaterial}
            onChange={(e) => {
              const id = e.target.value as typeof m.doorMaterial;
              const preset = DOOR_MATERIAL_OPTIONS.find((o) => o.id === id);
              updateMaterials({ doorMaterial: id, doorColor: preset?.defaultColor ?? m.doorColor });
            }}
          >
            {DOOR_MATERIAL_OPTIONS.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
          </select>
        </label>
        <label>
          Màu cửa
          <input type="color" value={m.doorColor} onChange={(e) => updateMaterials({ doorColor: e.target.value })} />
        </label>
        <TextureScanRow field="doorTextureDataUrl" label="Ảnh vật liệu cửa" />
      </div>

      {/* Cửa sổ */}
      <div className="materials-group">
        <h4>Cửa sổ</h4>
        <label>
          Khung cửa
          <select value={m.windowFrameMaterial} onChange={(e) => updateMaterials({ windowFrameMaterial: e.target.value as typeof m.windowFrameMaterial })}>
            {WINDOW_FRAME_OPTIONS.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
          </select>
        </label>
        <label>
          Màu kính
          <div className="color-row">
            <input type="color" value={m.glassTint} onChange={(e) => updateMaterials({ glassTint: e.target.value })} />
            <div className="swatches">
              {GLASS_TINT_PRESETS.map((c) => (
                <button
                  key={c} type="button" className="swatch"
                  style={{ background: c }}
                  onClick={() => updateMaterials({ glassTint: c })}
                />
              ))}
            </div>
          </div>
        </label>
        <TextureScanRow field="windowFrameTextureDataUrl" label="Ảnh khung cửa sổ" />
      </div>

      {/* Nội thất — áp ảnh cho từng món đồ cụ thể (hoặc bấm chọn trực tiếp trong khung 3D) */}
      {/* {currentPlan.furniture.length > 0 && (
        <div className="materials-group">
          <h4>Nội thất — ảnh theo từng món</h4>
          <div className="furniture-texture-list">
            {currentPlan.furniture.map((item) => (
              <div key={item.id} className="furniture-texture-row">
                <span className="furniture-texture-label">{FURNITURE_LABELS[item.type] ?? item.type}</span>
                <div className="texture-row">
                  <button
                    type="button"
                    className="btn-secondary btn-texture-pick"
                    onClick={() => setPickerTarget({ kind: 'furniture', itemId: item.id })}
                  >
                    🖼️ {item.customTextureDataUrl ? 'Đổi ảnh khác' : 'Chọn ảnh...'}
                  </button>
                  {item.customTextureDataUrl && (
                    <>
                      <img src={item.customTextureDataUrl} alt="" className="texture-thumb" />
                      <button
                        type="button"
                        className="btn-delete"
                        title="Bỏ ảnh, dùng lại vật liệu mặc định"
                        onClick={() => updateFurnitureItem(item.id, { customTextureDataUrl: undefined })}
                      >
                        ✕
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )} */}

      {pickerTarget && (
        <ImageLibraryPicker onPick={applyPicked} onClose={() => setPickerTarget(null)} />
      )}
    </div>
  );
}
