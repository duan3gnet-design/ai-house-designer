import { useEffect, useRef, useState } from 'react';
import ImageLibraryPicker from './ImageLibraryPicker';
import Model3DPreviewCanvas from './Model3DPreviewCanvas';
import type { Model3DPreviewHandle } from './Model3DPreviewCanvas';
import type { LibraryModelEntry } from '../shared/types';

type Phase = 'idle' | 'submitting' | 'processing' | 'downloading' | 'error';

/**
 * Màn hình quản lý model 3D: tạo mới (từ ảnh bằng AI, hoặc tải file .glb có sẵn), xem trước 3D
 * (xoay/zoom được) để chọn chính xác, xoá model khỏi thư viện, và áp 1 model cho món đồ đang sửa.
 */
export default function Model3DLibraryModal({
  hasHyper3dApiKey,
  onSelect,
  onClose,
}: {
  hasHyper3dApiKey: boolean;
  onSelect: (dataUrl: string) => void;
  onClose: () => void;
}) {
  const [models, setModels] = useState<LibraryModelEntry[] | null>(null);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [showImagePicker, setShowImagePicker] = useState(false);
  const [phase, setPhase] = useState<Phase>('idle');
  const [message, setMessage] = useState<string | null>(null);
  const unsubscribeRef = useRef<(() => void) | null>(null);
  const previewRef = useRef<Model3DPreviewHandle>(null);

  useEffect(() => {
    refresh();
    return () => unsubscribeRef.current?.();
  }, []);

  async function refresh(selectNewestAsPreview = false) {
    try {
      const list = await window.api.listLibraryModels();
      setModels(list);
      if (selectNewestAsPreview && list.length > 0) setPreviewId(list[0].id);
    } catch {
      setModels([]);
    }
  }

  async function handleUploadGlbFile() {
    setPhase('idle');
    setMessage(null);
    try {
      const entry = await window.api.selectGlbFile();
      if (entry) await refresh(true);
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
      await window.api.generateModelFromImage(imageDataUrl, 'furniture.jpg');
      setPhase('idle');
      setMessage(null);
      await refresh(true);
    } catch (err) {
      setPhase('error');
      setMessage(err instanceof Error ? err.message : 'Không thể tạo model 3D.');
    } finally {
      unsubscribeRef.current?.();
      unsubscribeRef.current = null;
    }
  }

  async function handleDelete(e: React.MouseEvent, id: string) {
    e.stopPropagation();
    if (!window.confirm('Xoá model này khỏi thư viện? Các món đồ đang dùng model này sẽ không bị ảnh hưởng.')) return;
    await window.api.removeLibraryModel(id);
    if (previewId === id) setPreviewId(null);
    refresh();
  }

  /** Model .glb tải tay (không qua AI) chưa có sẵn ảnh đại diện — nhận ảnh chụp nhanh từ khung xem
   *  trước 3D (chỉ 1 lần cho mỗi model) rồi lưu lại để hiển thị trong danh sách chọn */
  function handleThumbnailCaptured(id: string, thumbnailDataUrl: string) {
    window.api.setModelThumbnail(id, thumbnailDataUrl).catch(() => {});
    setModels((prev) => prev?.map((m) => (m.id === id ? { ...m, thumbnailDataUrl } : m)) ?? prev);
  }

  /** Bấm nút "Chụp lại ảnh đại diện": chụp đúng khung hình đang hiển thị (đúng góc xoay/zoom
   *  người dùng đang đặt) rồi ghi đè lên ảnh đại diện hiện tại — không dựng lại camera nên
   *  không bị reset về góc mặc định */
  function handleRecapture() {
    if (!previewModel) return;
    const thumb = previewRef.current?.captureSnapshot();
    if (thumb) handleThumbnailCaptured(previewModel.id, thumb);
  }

  const isBusy = phase === 'submitting' || phase === 'processing' || phase === 'downloading';
  const previewModel = models?.find((m) => m.id === previewId) ?? null;

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal model3d-library-modal" onClick={(e) => e.stopPropagation()}>
        <h2>Quản lý model 3D</h2>

        {isBusy && <div className="model3d-progress">{message}</div>}
        {phase === 'error' && <div className="hint-warning">{message}</div>}

        <div className="model3d-actions">
          <button type="button" className="btn-secondary" disabled={isBusy} onClick={() => setShowImagePicker(true)}>
            🧊 {isBusy ? 'Đang xử lý...' : 'Tạo model 3D từ ảnh...'}
          </button>
          <button type="button" className="btn-secondary" disabled={isBusy} onClick={handleUploadGlbFile}>
            📂 Tải file .glb có sẵn...
          </button>
        </div>

        <div className="model3d-library-body">
          <div className="model3d-library-col">
            <p className="hint">Bấm vào 1 model để xem trước, rồi bấm "Dùng model này":</p>

            {models === null && <p className="hint">Đang tải...</p>}
            {models !== null && models.length === 0 && (
              <p className="hint">Chưa có model nào. Hãy tạo mới hoặc tải file .glb ở trên.</p>
            )}

            {models !== null && models.length > 0 && (
              <div className="model3d-library-list">
                {models.map((m) => (
                  <div key={m.id} className={`model3d-library-row${m.id === previewId ? ' active' : ''}`}>
                    <button
                      type="button" className="model3d-library-item" title={m.name}
                      onClick={() => setPreviewId(m.id)}
                    >
                      {m.thumbnailDataUrl ? (
                        <img src={m.thumbnailDataUrl} alt={m.name} className="model3d-library-thumb" />
                      ) : (
                        <span className="model3d-library-thumb model3d-library-thumb-placeholder">🧊</span>
                      )}
                    </button>
                    <button
                      type="button" className="btn-delete" title="Xoá model khỏi thư viện"
                      onClick={(e) => handleDelete(e, m.id)}
                    >
                      ✕
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="model3d-library-col model3d-preview-col">
            {previewModel ? (
              <>
                <Model3DPreviewCanvas
                  ref={previewRef}
                  dataUrl={previewModel.dataUrl}
                  key={previewModel.id}
                  onSnapshot={
                    previewModel.thumbnailDataUrl
                      ? undefined
                      : (thumb) => handleThumbnailCaptured(previewModel.id, thumb)
                  }
                />
                <div className="model3d-preview-actions">
                  <button type="button" className="btn-primary" onClick={() => onSelect(previewModel.dataUrl)}>
                    ✅ Dùng model này
                  </button>
                  <button type="button" className="btn-secondary" title="Chụp lại ảnh đại diện từ khung xem trước 3D" onClick={handleRecapture}>
                    🔄 Chụp lại ảnh đại diện
                  </button>
                </div>
              </>
            ) : (
              <div className="model3d-preview-placeholder">Chọn 1 model bên trái để xem trước</div>
            )}
          </div>
        </div>

        <div className="modal-actions">
          <button className="btn-secondary" type="button" onClick={onClose}>Đóng</button>
        </div>
      </div>

      {showImagePicker && (
        <ImageLibraryPicker
          onPick={(dataUrl) => {
            setShowImagePicker(false);
            handleImagePicked(dataUrl);
          }}
          onClose={() => setShowImagePicker(false)}
        />
      )}
    </div>
  );
}
