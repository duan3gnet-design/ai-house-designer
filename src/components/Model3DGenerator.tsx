import { useEffect, useRef, useState } from 'react';
import { useDesignStore } from '../store/useDesignStore';
import ImageLibraryPicker from './ImageLibraryPicker';
import type { LibraryModelEntry } from '../shared/types';

type Phase = 'idle' | 'submitting' | 'processing' | 'downloading' | 'error';

export default function Model3DGenerator({ itemId, hasModel }: { itemId: string; hasModel: boolean }) {
  const updateFurnitureItem = useDesignStore((s) => s.updateFurnitureItem);
  const hasHyper3dApiKey = useDesignStore((s) => s.hasHyper3dApiKey);

  const [showPicker, setShowPicker] = useState(false);
  const [showLibrary, setShowLibrary] = useState(false);
  const [libraryModels, setLibraryModels] = useState<LibraryModelEntry[] | null>(null);
  const [phase, setPhase] = useState<Phase>('idle');
  const [message, setMessage] = useState<string | null>(null);
  const unsubscribeRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    return () => unsubscribeRef.current?.();
  }, []);

  async function openLibrary() {
    setShowLibrary(true);
    try {
      setLibraryModels(await window.api.listLibraryModels());
    } catch {
      setLibraryModels([]);
    }
  }

  async function handleUploadGlbFile() {
    setPhase('idle');
    setMessage(null);
    try {
      const entry = await window.api.selectGlbFile();
      if (entry) {
        await updateFurnitureItem(itemId, { customModelDataUrl: entry.dataUrl });
      }
    } catch (err) {
      setPhase('error');
      setMessage(err instanceof Error ? err.message : 'Không thể tải file .glb.');
    }
  }

  async function handleImagePicked(imageDataUrl: string) {
    if (!hasHyper3dApiKey) {
      setPhase('error');
      setMessage('Chưa cấu hình Hyper3D API key. Mở mục Cài đặt để nhập key (miễn phí tại hyper3d.ai).');
      return;
    }
    setPhase('submitting');
    setMessage('Đang gửi ảnh cho Hyper3D Rodin...');

    unsubscribeRef.current?.();
    unsubscribeRef.current = window.api.onModel3DProgress((progress) => {
      setPhase(progress.stage);
      setMessage(progress.message);
    });

    try {
      const entry = await window.api.generateModelFromImage(imageDataUrl, 'furniture.jpg');
      await updateFurnitureItem(itemId, { customModelDataUrl: entry.dataUrl });
      setPhase('idle');
      setMessage(null);
    } catch (err) {
      setPhase('error');
      setMessage(err instanceof Error ? err.message : 'Không thể tạo model 3D.');
    } finally {
      unsubscribeRef.current?.();
      unsubscribeRef.current = null;
    }
  }

  function pickFromLibrary(entry: LibraryModelEntry) {
    updateFurnitureItem(itemId, { customModelDataUrl: entry.dataUrl });
    setShowLibrary(false);
  }

  function removeModel() {
    updateFurnitureItem(itemId, { customModelDataUrl: undefined });
  }

  const isBusy = phase === 'submitting' || phase === 'processing' || phase === 'downloading';

  return (
    <div className="model3d-generator">
      <div className="model3d-status">
        {hasModel ? '🧊 Đang dùng model 3D thật cho món đồ này' : '📦 Đang dùng hình khối mặc định'}
      </div>

      {isBusy && <div className="model3d-progress">{message}</div>}
      {phase === 'error' && <div className="hint-warning">{message}</div>}

      <div className="model3d-actions">
        <button
          type="button" className="btn-secondary"
          disabled={isBusy}
          onClick={() => setShowPicker(true)}
        >
          🧊 {isBusy ? 'Đang xử lý...' : 'Tạo model 3D từ ảnh...'}
        </button>
        <button type="button" className="btn-secondary" disabled={isBusy} onClick={handleUploadGlbFile}>
          📂 Tải file .glb có sẵn...
        </button>
        <button type="button" className="btn-secondary" disabled={isBusy} onClick={openLibrary}>
          📚 Dùng lại model đã tạo
        </button>
        {hasModel && (
          <button type="button" className="btn-delete" title="Bỏ model, dùng lại hình khối mặc định" onClick={removeModel}>
            ✕
          </button>
        )}
      </div>

      {showPicker && (
        <ImageLibraryPicker
          onPick={(dataUrl) => {
            setShowPicker(false);
            handleImagePicked(dataUrl);
          }}
          onClose={() => setShowPicker(false)}
        />
      )}

      {showLibrary && (
        <div className="modal-overlay" onClick={() => setShowLibrary(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h2>Model 3D đã tạo trước đây</h2>
            {libraryModels === null && <p className="hint">Đang tải...</p>}
            {libraryModels !== null && libraryModels.length === 0 && (
              <p className="hint">Chưa có model nào. Hãy tạo mới ở nút "Tạo model 3D từ ảnh...".</p>
            )}
            {libraryModels !== null && libraryModels.length > 0 && (
              <div className="model3d-library-list">
                {libraryModels.map((m) => (
                  <button key={m.id} type="button" className="model3d-library-item" onClick={() => pickFromLibrary(m)}>
                    🧊 {m.name}
                  </button>
                ))}
              </div>
            )}
            <div className="modal-actions">
              <button className="btn-secondary" type="button" onClick={() => setShowLibrary(false)}>Đóng</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
