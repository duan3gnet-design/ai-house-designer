import { useState } from 'react';
import { useDesignStore } from '../store/useDesignStore';
import type { LibraryModelCategory } from '../shared/types';
import Model3DLibraryModal from './Model3DLibraryModal';

interface Model3DGeneratorProps {
  itemId: string;
  hasModel: boolean;
  /** Phân loại gán sẵn cho model MỚI tạo/tải từ đây (nội thất loại gì, hay cửa/cửa sổ/cửa
   *  gara) — để sau này lọc được trong toolbar thêm mới (xem AddElementsPanel.tsx). */
  category?: LibraryModelCategory;
  /** Gọi khi người dùng chọn xong 1 model từ thư viện */
  onSelect: (dataUrl: string) => void;
  /** Gọi khi người dùng bỏ model, quay lại hình khối mặc định */
  onRemove: () => void;
}

export default function Model3DGenerator({ itemId, hasModel, category, onSelect, onRemove }: Model3DGeneratorProps) {
  const hasHyper3dApiKey = useDesignStore((s) => s.hasHyper3dApiKey);
  const [showLibrary, setShowLibrary] = useState(false);

  function handleSelect(dataUrl: string) {
    onSelect(dataUrl);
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
          <button type="button" className="btn-delete" title="Bỏ model, dùng lại hình khối mặc định" onClick={onRemove}>
            ✕
          </button>
        )}
      </div>

      {showLibrary && (
        <Model3DLibraryModal
          hasHyper3dApiKey={hasHyper3dApiKey}
          category={category}
          onSelect={handleSelect}
          onClose={() => setShowLibrary(false)}
        />
      )}
    </div>
  );
}
