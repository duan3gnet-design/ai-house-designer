import { useEffect, useState } from 'react';
import { useDesignStore } from './store/useDesignStore';
import Sidebar from './components/Sidebar';
import DesignForm from './components/DesignForm';
import FloorPlanCanvas from './components/FloorPlanCanvas';
import HouseView3D from './components/HouseView3D';
import MaterialsPanel from './components/MaterialsPanel';
import RoomList from './components/RoomList';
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

  useEffect(() => {
    loadSettings().then(() => setSettingsLoaded(true));
  }, [loadSettings]);

  useEffect(() => {
    if (settingsLoaded && !hasApiKey) setShowSettings(true);
  }, [settingsLoaded, hasApiKey]);

  return (
    <div className="app-shell">
      <Sidebar onOpenSettings={() => setShowSettings(true)} />

      <main className="main-content">
        {error && (
          <div className="error-banner">
            <span>{error}</span>
            <button onClick={clearError} type="button">✕</button>
          </div>
        )}

        <div className="content-grid">
          <DesignForm />

          {currentPlan ? (
            <div className="result-panel">
              <div className="viewer-card">
                <div className="view-tabs">
                  <button
                    type="button"
                    className={viewMode === '3d' ? 'active' : ''}
                    onClick={() => setViewMode('3d')}
                  >
                    Phối cảnh 3D
                  </button>
                  <button
                    type="button"
                    className={viewMode === '2d' ? 'active' : ''}
                    onClick={() => setViewMode('2d')}
                  >
                    Mặt bằng 2D
                  </button>
                </div>

                {viewMode === '2d' ? (
                  <FloorPlanCanvas plan={currentPlan} />
                ) : (
                  <>
                    <MaterialsPanel />
                    {/* key theo id để Babylon dựng lại scene sạch khi đổi sang thiết kế khác */}
                    <HouseView3D key={currentPlan.id} plan={currentPlan} />
                  </>
                )}
              </div>

              <RoomList plan={currentPlan} />
            </div>
          ) : (
            <div className="result-placeholder">
              <p>Điền thông tin bên trái và nhấn "Tạo mặt bằng bằng AI" để bắt đầu.</p>
            </div>
          )}
        </div>
      </main>

      {showSettings && <SettingsModal onClose={() => setShowSettings(false)} />}
    </div>
  );
}
