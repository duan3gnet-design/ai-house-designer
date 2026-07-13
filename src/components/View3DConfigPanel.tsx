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
  onEnterWalkthrough: () => void;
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
  onEnterWalkthrough,
}: View3DConfigPanelProps) {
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
        <button type="button" className="btn-walkthrough" onClick={onEnterWalkthrough}>
          🚶 Tham quan nhà
        </button>
        <p className="hint">Đi lại trong nhà bằng WASD, nhìn xung quanh bằng chuột.</p>
      </div>
    </div>
  );
}
