import { useState } from 'react';
import { useDesignStore } from '../store/useDesignStore';
import {
  WALL_PATTERN_OPTIONS,
  FLOOR_MATERIAL_OPTIONS,
  CEILING_PATTERN_OPTIONS,
  DOOR_MATERIAL_OPTIONS,
  WINDOW_FRAME_OPTIONS,
  WALL_COLOR_PRESETS,
  GLASS_TINT_PRESETS,
} from '../shared/materials';

export default function MaterialsPanel() {
  const currentPlan = useDesignStore((s) => s.currentPlan);
  const updateMaterials = useDesignStore((s) => s.updateMaterials);
  const [expanded, setExpanded] = useState(false);

  if (!currentPlan) return null;
  const m = currentPlan.materials;

  return (
    <div className="materials-panel">
      <button type="button" className="materials-toggle" onClick={() => setExpanded((v) => !v)}>
        🎨 Vật liệu &amp; màu sắc {expanded ? '▲' : '▼'}
      </button>

      {expanded && (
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
          </div>
        </div>
      )}
    </div>
  );
}
