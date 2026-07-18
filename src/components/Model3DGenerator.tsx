import { useState } from 'react';
import { useDesignStore } from '../store/useDesignStore';
import Model3DLibraryModal from './Model3DLibraryModal';

interface Model3DGeneratorProps {
  itemId: string;
  hasModel: boolean;
  /** Ghi đè cách áp model đã chọn — mặc định gọi updateFurnitureItem(itemId, ...) cho nội thất.
   *  Truyền vào khi dùng cho đối tượng khác (ví dụ cửa ra vào/cửa sổ). */
  onSelect?: (dataUrl: string) => void;
  /** Ghi đè cách bỏ model — mặc định gọi updateFurnitureItem(itemId, { customModelDataUrl: undefined }) */
  onRemove?: () => void;
}

export default function Model3DGenerator({ itemId, hasModel, onSelect, onRemove }: Model3DGeneratorProps) {
  const updateFurnitureItem = useDesignStore((s) => s.updateFurnitureItem);
  const hasHyper3dApiKey = useDesignStore((s) => s.hasHyper3dApiKey);
  const [showLibrary, setShowLibrary] = useState(false);

  function removeModel() {
    if (onRemove) onRemove();
    else updateFurnitureItem(itemId, { customModelDataUrl: undefined });
  }

  function handleSelect(dataUrl: string) {
    if (onSelect) onSelect(dataUrl);
    else updateFurnitureItem(itemId, { customModelDataUrl: dataUrl });
    setShowLibrary(false);
  }

  return (
    <div className="model3d-generator">
      <div className="model3d-status">
        {hasModel ? '🧊 Đang dùng model 3D thật cho món này' : '📦 Đang dùng hình khối mặc định'}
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
