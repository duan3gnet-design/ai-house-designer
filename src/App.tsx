import { useEffect, useMemo, useRef, useState } from 'react';
import { useDesignStore } from './store/useDesignStore';
import type { ModelDropPayload, ModelDropTarget } from './shared/modelDrop';
import FloatingPanel from './components/FloatingPanel';
import HistoryList from './components/HistoryList';
import DesignForm from './components/DesignForm';
import FloorPlanCanvas from './components/FloorPlanCanvas';
import HouseView3D, { type HouseView3DHandle, type FloorFilter } from './components/HouseView3D';
import View3DConfigPanel from './components/View3DConfigPanel';
import MaterialsPanel from './components/MaterialsPanel';
import RoomList from './components/RoomList';
import AddElementsPanel from './components/AddElementsPanel';
import FurnitureEditPanel from './components/FurnitureEditPanel';
import WallOpeningEditPanel from './components/WallOpeningEditPanel';
import SettingsModal from './components/SettingsModal';

type ViewMode = '2d' | '3d';

export default function App() {
  const loadSettings = useDesignStore((s) => s.loadSettings);
  const currentPlan = useDesignStore((s) => s.currentPlan);
  const error = useDesignStore((s) => s.error);
  const clearError = useDesignStore((s) => s.clearError);
  const hasApiKey = useDesignStore((s) => s.hasApiKey);

  const [showSettings, setShowSettings] = useState(false);
  const [settingsLoaded, setSettingsLoaded] = useState(false);
  const [viewMode, setViewMode] = useState<ViewMode>('3d');

  // Hiển thị/ẩn các panel nổi — người dùng tự bật/tắt qua thanh công cụ
  const [historyOpen, setHistoryOpen] = useState(false);
  const [designFormOpen, setDesignFormOpen] = useState(true);
  const [materialsOpen, setMaterialsOpen] = useState(false);
  const [viewConfigOpen, setViewConfigOpen] = useState(false);
  const [roomListOpen, setRoomListOpen] = useState(false);
  const [addElementsOpen, setAddElementsOpen] = useState(false);

  // Cấu hình phối cảnh 3D (lift lên đây để panel cấu hình + canvas 3D cùng điều khiển được)
  const [floorFilter, setFloorFilter] = useState<FloorFilter>('all');
  const [showRoof, setShowRoof] = useState(true);
  const [showCeiling, setShowCeiling] = useState(false);
  const [showFurniture, setShowFurniture] = useState(true);
  const [wallOpacity, setWallOpacity] = useState(0.2);
  const houseViewRef = useRef<HouseView3DHandle>(null);

  // Bộ phận thiết kế (tường/cửa/nội thất) đang được chọn để sửa trực tiếp từ khung nhìn 3D
  const [selectedElementId, setSelectedElementId] = useState<string | null>(null);
  const selectedElement = currentPlan?.elements.find((el) => el.id === selectedElementId) ?? null;

  // Chế độ "Tham quan nhà" — camera góc nhìn người đi bộ trong khung 3D (xem HouseView3D)
  const [walkthroughActive, setWalkthroughActive] = useState(false);

  const allFloors = useMemo(
    () => (currentPlan ? Array.from(new Set(currentPlan.rooms.map((r) => r.floor))).sort((a, b) => a - b) : []),
    [currentPlan],
  );

  useEffect(() => {
    loadSettings().then(() => setSettingsLoaded(true));
  }, [loadSettings]);

  useEffect(() => {
    if (settingsLoaded && !hasApiKey) setShowSettings(true);
  }, [settingsLoaded, hasApiKey]);

  // Khi đổi sang thiết kế khác, đưa bộ lọc tầng về "Tất cả" cho gọn
  useEffect(() => {
    setFloorFilter('all');
    setSelectedElementId(null);
  }, [currentPlan?.id]);

  // Chỉ cho phép chọn bộ phận thiết kế khi đang xem 3D
  useEffect(() => {
    if (viewMode !== '3d') setSelectedElementId(null);
  }, [viewMode]);

  // Thoát tham quan nếu chuyển sang xem 2D hoặc đổi thiết kế khác
  useEffect(() => {
    if (viewMode !== '3d') houseViewRef.current?.exitWalkthrough();
  }, [viewMode]);
  useEffect(() => {
    houseViewRef.current?.exitWalkthrough();
  }, [currentPlan?.id]);

  // Người dùng kéo 1 model 3D (.glb) từ toolbar (AddElementsPanel) rồi thả vào khung 3D —
  // HouseView3D đã tự dò xem thả trúng 1 bức tường hay trúng sàn 1 phòng (kèm đúng toạ độ) —
  // gọi đúng store action tương ứng để tạo bộ phận thiết kế mới, rồi tự động chọn ngay nó.
  async function handleModelDropped(target: ModelDropTarget, payload: ModelDropPayload) {
    if (target.kind === 'wall' && payload.placementMode === 'opening') {
      const id = await useDesignStore.getState().insertOpening(target.wallId, payload.openingType, payload.dataUrl, target.along);
      if (id) setSelectedElementId(id);
    } else if (target.kind === 'room' && payload.placementMode === 'furniture') {
      const id = await useDesignStore.getState().addFurniture({
        roomId: target.roomId, type: payload.furnitureType, x: target.x, y: target.y, customModelDataUrl: payload.dataUrl,
      });
      if (id) setSelectedElementId(id);
    }
  }

  return (
    <div className="app-shell">
      <div className="topbar">
        <div className="topbar-brand">🏠 AI House Designer</div>

        <div className="topbar-toggles">
          <ToggleButton icon="🕒" label="Lịch sử" active={historyOpen} onClick={() => setHistoryOpen((v) => !v)} />
          <ToggleButton icon="📝" label="Thông tin thiết kế" active={designFormOpen} onClick={() => setDesignFormOpen((v) => !v)} />
          <ToggleButton
            icon="🎨" label="Vật liệu" active={materialsOpen} disabled={!currentPlan || viewMode !== '3d'}
            onClick={() => setMaterialsOpen((v) => !v)}
          />
          <ToggleButton
            icon="🧭" label="Cấu hình phối cảnh" active={viewConfigOpen} disabled={!currentPlan || viewMode !== '3d'}
            onClick={() => setViewConfigOpen((v) => !v)}
          />
          <ToggleButton
            icon="📋" label="Danh sách phòng" active={roomListOpen} disabled={!currentPlan}
            onClick={() => setRoomListOpen((v) => !v)}
          />
          <ToggleButton
            icon="➕" label="Thêm nội thất/cửa" active={addElementsOpen} disabled={!currentPlan || viewMode !== '3d'}
            onClick={() => setAddElementsOpen((v) => !v)}
          />
        </div>

        <div className="topbar-right">
          {currentPlan && (
            <div className="view-mode-switch">
              <button type="button" className={viewMode === '3d' ? 'active' : ''} onClick={() => setViewMode('3d')}>
                Phối cảnh 3D
              </button>
              <button type="button" className={viewMode === '2d' ? 'active' : ''} onClick={() => setViewMode('2d')}>
                Mặt bằng 2D
              </button>
            </div>
          )}
          <button className="btn-icon-topbar" onClick={() => setShowSettings(true)} title="Cài đặt" type="button">⚙️</button>
        </div>
      </div>

      <div className="canvas-stage">
        {error && (
          <div className="error-banner error-banner-floating">
            <span>{error}</span>
            <button onClick={clearError} type="button">✕</button>
          </div>
        )}

        {walkthroughActive && (
          <div className="walkthrough-overlay">
            <span>🚶 Đang tham quan — Click vào sàn để <strong>đi tới</strong>, kéo chuột để <strong>nhìn quanh</strong>, <strong>WASD</strong> đi thủ công, <strong>ESC</strong> để thoát</span>
            <button type="button" onClick={() => houseViewRef.current?.exitWalkthrough()}>Thoát tham quan</button>
          </div>
        )}

        <div className="canvas-fill">
          {currentPlan ? (
            viewMode === '2d' ? (
              <FloorPlanCanvas plan={currentPlan} />
            ) : (
              <HouseView3D
                key={currentPlan.id}
                ref={houseViewRef}
                plan={currentPlan}
                floorFilter={floorFilter}
                showRoof={showRoof}
                showCeiling={showCeiling}
                showFurniture={showFurniture}
                wallOpacity={wallOpacity}
                selectedElementId={selectedElementId}
                onSelectElement={setSelectedElementId}
                onModelDropped={handleModelDropped}
                onWalkthroughChange={setWalkthroughActive}
              />
            )
          ) : (
            <div className="canvas-empty-state">
              <p>Điền thông tin thiết kế (📝 phía trên) rồi nhấn "Tạo mặt bằng bằng AI" để bắt đầu.</p>
            </div>
          )}
        </div>

        <div className="panel-stack panel-stack-left">
          {historyOpen && (
            <FloatingPanel title="Lịch sử thiết kế" onClose={() => setHistoryOpen(false)} width={280}>
              <HistoryList />
            </FloatingPanel>
          )}
        </div>

        <div className="panel-stack panel-stack-right">
          {designFormOpen && (
            <FloatingPanel title="Thông tin thiết kế" onClose={() => setDesignFormOpen(false)} width={390}>
              <DesignForm />
            </FloatingPanel>
          )}

          {materialsOpen && currentPlan && viewMode === '3d' && (
            <FloatingPanel title="Vật liệu & màu sắc" onClose={() => setMaterialsOpen(false)} width={420}>
              <MaterialsPanel />
            </FloatingPanel>
          )}

          {viewConfigOpen && currentPlan && viewMode === '3d' && (
            <FloatingPanel title="Cấu hình phối cảnh" onClose={() => setViewConfigOpen(false)} width={320}>
              <View3DConfigPanel
                allFloors={allFloors}
                floorFilter={floorFilter}
                onFloorFilterChange={setFloorFilter}
                showRoof={showRoof}
                onShowRoofChange={setShowRoof}
                showCeiling={showCeiling}
                onShowCeilingChange={setShowCeiling}
                showFurniture={showFurniture}
                onShowFurnitureChange={setShowFurniture}
                wallOpacity={wallOpacity}
                onWallOpacityChange={setWallOpacity}
                onLookDefault={() => houseViewRef.current?.lookDefault()}
                onLookFromTop={() => houseViewRef.current?.lookFromTop()}
                rooms={currentPlan.rooms}
                onEnterWalkthrough={(roomId) => houseViewRef.current?.enterWalkthrough(roomId)}
              />
            </FloatingPanel>
          )}

          {roomListOpen && currentPlan && (
            <FloatingPanel title="Danh sách phòng" onClose={() => setRoomListOpen(false)} width={360}>
              <RoomList plan={currentPlan} />
            </FloatingPanel>
          )}

          {addElementsOpen && currentPlan && viewMode === '3d' && (
            <FloatingPanel title="Thêm nội thất / cửa ra vào / cửa sổ" onClose={() => setAddElementsOpen(false)} width={340}>
              <AddElementsPanel />
            </FloatingPanel>
          )}

          {selectedElement && selectedElement.kind === 'furniture' && viewMode === '3d' && (
            <FloatingPanel
              title="Sửa nội thất đã chọn"
              onClose={() => setSelectedElementId(null)}
              width={560}
            >
              <FurnitureEditPanel item={selectedElement} onClose={() => setSelectedElementId(null)} />
            </FloatingPanel>
          )}

          {selectedElement && (selectedElement.kind === 'door' || selectedElement.kind === 'window' || selectedElement.kind === 'garage_door') && viewMode === '3d' && (
            <FloatingPanel
              title="Sửa cửa ra vào / cửa sổ"
              onClose={() => setSelectedElementId(null)}
              width={380}
            >
              <WallOpeningEditPanel
                element={selectedElement}
                onClose={() => setSelectedElementId(null)}
              />
            </FloatingPanel>
          )}
        </div>
      </div>

      {showSettings && <SettingsModal onClose={() => setShowSettings(false)} />}
    </div>
  );
}

function ToggleButton({
  icon, label, active, disabled, onClick,
}: {
  icon: string; label: string; active: boolean; disabled?: boolean; onClick: () => void;
}) {
  return (
    <button
      type="button"
      className={`topbar-toggle-btn${active ? ' active' : ''}`}
      onClick={onClick}
      disabled={disabled}
      title={label}
    >
      <span className="topbar-toggle-icon">{icon}</span>
      <span className="topbar-toggle-label">{label}</span>
    </button>
  );
}
