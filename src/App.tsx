import { useEffect, useState } from 'react';
import { useDesignStore } from './store/useDesignStore';
import Sidebar from './components/Sidebar';
import DesignForm from './components/DesignForm';
import FloorPlanCanvas from './components/FloorPlanCanvas';
import RoomList from './components/RoomList';
import SettingsModal from './components/SettingsModal';

export default function App() {
  const loadSettings = useDesignStore((s) => s.loadSettings);
  const currentPlan = useDesignStore((s) => s.currentPlan);
  const error = useDesignStore((s) => s.error);
  const clearError = useDesignStore((s) => s.clearError);
  const hasApiKey = useDesignStore((s) => s.hasApiKey);
  const [showSettings, setShowSettings] = useState(false);
  const [settingsLoaded, setSettingsLoaded] = useState(false);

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
              <FloorPlanCanvas plan={currentPlan} />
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
