import { useEffect } from 'react';
import { useDesignStore } from '../store/useDesignStore';

export default function Sidebar({ onOpenSettings }: { onOpenSettings: () => void }) {
  const history = useDesignStore((s) => s.history);
  const currentPlan = useDesignStore((s) => s.currentPlan);
  const loadHistory = useDesignStore((s) => s.loadHistory);
  const selectDesign = useDesignStore((s) => s.selectDesign);
  const removeDesign = useDesignStore((s) => s.removeDesign);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  return (
    <aside className="sidebar">
      <div className="sidebar-header">
        <h1>🏠 AI House Designer</h1>
        <button className="btn-icon" onClick={onOpenSettings} title="Cài đặt" type="button">⚙️</button>
      </div>

      <h3>Lịch sử thiết kế</h3>
      <ul className="history-list">
        {history.length === 0 && <li className="empty">Chưa có thiết kế nào.</li>}
        {history.map((h) => (
          <li key={h.id} className={currentPlan?.id === h.id ? 'active' : ''}>
            <button className="history-item" onClick={() => selectDesign(h.id)} type="button">
              <span className="history-title">{h.title}</span>
              <span className="history-meta">{h.landWidth}x{h.landLength}m · {h.floors} tầng</span>
            </button>
            <button className="btn-delete" onClick={() => removeDesign(h.id)} title="Xoá" type="button">✕</button>
          </li>
        ))}
      </ul>
    </aside>
  );
}
