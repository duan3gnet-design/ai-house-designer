import { useState } from 'react';
import { useDesignStore } from '../store/useDesignStore';
import Model3DLibraryModal from './Model3DLibraryModal';

export default function Model3DGenerator({ itemId, hasModel }: { itemId: string; hasModel: boolean }) {
  const updateFurnitureItem = useDesignStore((s) => s.updateFurnitureItem);
  const hasHyper3dApiKey = useDesignStore((s) => s.hasHyper3dApiKey);
  const [showLibrary, setShowLibrary] = useState(false);

  function removeModel() {
    updateFurnitureItem(itemId, { customModelDataUrl: undefined });
  }

  function handleSelect(dataUrl: string) {
    updateFurnitureItem(itemId, { customModelDataUrl: dataUrl });
    setShowLibrary(false);
  }

  return (
    <div className="model3d-generator">
      <div className="model3d-status">
        {hasModel ? '🧊 Đang dùng model 3D thật cho món đồ này' : '📦 Đang dùng hình khối mặc định'}
      </div>

      <div className="model3d-actions">
        <button type="button" className="btn-secondary" onClick={() => setShowLibrary(true)}>
          🧊 Chọn model
        </button>
        {hasModel && (
          <button type="button" className="btn-delete" title="Bỏ model, dùng lại hình khối mặc định" onClick={removeModel}>
            ✕
          </button>
        )}
      </div>

      {showLibrary && (
        <Model3DLibraryModal
          hasHyper3dApiKey={hasHyper3dApiKey}
          onSelect={handleSelect}
          onClose={() => setShowLibrary(false)}
        />
      )}
    </div>
  );
}
