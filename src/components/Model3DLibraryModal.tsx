import { useEffect, useRef, useState } from 'react';
import ImageLibraryPicker from './ImageLibraryPicker';
import Model3DPreviewCanvas from './Model3DPreviewCanvas';
import type { Model3DPreviewHandle } from './Model3DPreviewCanvas';
import type { FurnitureType, LibraryModelCategory, LibraryModelEntry, OpeningType } from '../shared/types';
import { FURNITURE_LABELS, FURNITURE_TYPE_LIST, OPENING_TYPE_LABELS } from '../shared/elementLabels';

type Phase = 'idle' | 'submitting' | 'processing' | 'downloading' | 'error';

/**
 * Màn hình quản lý model 3D: tạo mới (từ ảnh bằng AI, hoặc tải file .glb có sẵn), xem trước 3D
 * (xoay/zoom được) để chọn chính xác, xoá model khỏi thư viện, và áp 1 model cho món đồ đang sửa.
 */
export default function Model3DLibraryModal({
  hasHyper3dApiKey,
  category,
  onSelect,
  onClose,
}: {
  hasHyper3dApiKey: boolean;
  /** Phân loại gán sẵn cho model MỚI tạo/tải từ panel này (nội thất loại gì, hay cửa/cửa
   *  sổ/cửa gara) — để sau này lọc được trong toolbar thêm mới (xem AddElementsPanel.tsx).
   *  Không ảnh hưởng model đã có sẵn trong thư viện, chỉ áp cho model MỚI. */
  category?: LibraryModelCategory;
  /** Bỏ trống khi mở panel để QUẢN LÝ thư viện nói chung (không gắn với 1 món đồ cụ thể
   *  nào, ví dụ mở từ toolbar thêm mới) — lúc đó nút "Dùng model này" sẽ ẩn đi vì không
   *  có món đồ nào để áp vào. */
  onSelect?: (dataUrl: string) => void;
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
      const entry = await window.api.selectGlbFile(category);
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
      await window.api.generateModelFromImage(imageDataUrl, 'furniture.jpg', category);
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

  /** Gán/đổi/bỏ phân loại cho model đang xem trước — chủ yếu dùng để tự cập nhật loại cho các
   *  model CHƯA PHÂN LOẠI (tạo/tải trước khi có tính năng lọc theo loại ở AddElementsPanel.tsx),
   *  nhưng cũng dùng lại được để đổi phân loại cho model đã có sẵn. Lưu ngay khi đổi lựa chọn,
   *  không cần nút "Lưu" riêng. */
  function handleCategoryChange(next: LibraryModelCategory | null) {
    if (!previewModel) return;
    window.api.setModelCategory(previewModel.id, next).catch(() => {});
    setModels((prev) => prev?.map((m) => (m.id === previewModel.id ? { ...m, category: next ?? undefined } : m)) ?? prev);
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
                      {!m.category && <span className="model3d-library-uncategorized-badge" title="Chưa phân loại">?</span>}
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
                  {onSelect && (
                    <button type="button" className="btn-primary" onClick={() => onSelect(previewModel.dataUrl)}>
                      ✅ Dùng model này
                    </button>
                  )}
                  <button type="button" className="btn-secondary" title="Chụp lại ảnh đại diện từ khung xem trước 3D" onClick={handleRecapture}>
                    🔄 Chụp lại ảnh đại diện
                  </button>
                </div>

                <ModelCategoryEditor category={previewModel.category ?? null} onChange={handleCategoryChange} />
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

/**
 * Chọn/đổi/bỏ phân loại (nội thất loại gì, hay cửa ra vào/cửa sổ/cửa gara) cho model đang xem
 * trước — quan trọng nhất là để tự cập nhật cho các model đang "Chưa phân loại" (tạo/tải từ
 * trước khi có tính năng lọc theo loại ở components/AddElementsPanel.tsx), nhưng cũng dùng
 * lại được để đổi phân loại cho model đã có sẵn. Mọi thay đổi được lưu ngay, không cần nút
 * "Lưu" riêng.
 */
function ModelCategoryEditor({
  category, onChange,
}: {
  category: LibraryModelCategory | null;
  onChange: (next: LibraryModelCategory | null) => void;
}) {
  function handleModeChange(nextMode: 'none' | 'furniture' | 'opening') {
    if (nextMode === 'none') onChange(null);
    else if (nextMode === 'furniture') onChange({ kind: 'furniture', furnitureType: 'sofa' });
    else onChange({ kind: 'opening', openingType: 'door' });
  }

  return (
    <div className="model3d-category-editor">
      <label>
        Phân loại (để lọc trong toolbar thêm mới)
        <select value={category?.kind ?? 'none'} onChange={(e) => handleModeChange(e.target.value as 'none' | 'furniture' | 'opening')}>
          <option value="none">Chưa phân loại</option>
          <option value="furniture">Nội thất</option>
          <option value="opening">Cửa ra vào / cửa sổ / cửa gara</option>
        </select>
      </label>

      {category?.kind === 'furniture' && (
        <select
          value={category.furnitureType}
          onChange={(e) => onChange({ kind: 'furniture', furnitureType: e.target.value as FurnitureType })}
        >
          {FURNITURE_TYPE_LIST.map((t) => (
            <option key={t} value={t}>{FURNITURE_LABELS[t]}</option>
          ))}
        </select>
      )}

      {category?.kind === 'opening' && (
        <select
          value={category.openingType}
          onChange={(e) => onChange({ kind: 'opening', openingType: e.target.value as OpeningType })}
        >
          {(Object.keys(OPENING_TYPE_LABELS) as OpeningType[]).map((t) => (
            <option key={t} value={t}>{OPENING_TYPE_LABELS[t]}</option>
          ))}
        </select>
      )}
    </div>
  );
}
