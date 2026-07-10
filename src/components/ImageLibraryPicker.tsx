import { useEffect, useState } from 'react';
import type { LibraryImageEntry } from '../shared/types';

/**
 * Modal chọn ảnh vật liệu/nội thất: hoặc quét ảnh mới từ máy, hoặc chọn lại 1 ảnh đã từng dùng
 * trước đó trong thư viện (không cần mở lại hộp thoại chọn file).
 */
export default function ImageLibraryPicker({
  onPick,
  onClose,
}: {
  onPick: (dataUrl: string) => void;
  onClose: () => void;
}) {
  const [images, setImages] = useState<LibraryImageEntry[] | null>(null);
  const [isPickingNew, setIsPickingNew] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    refresh();
  }, []);

  async function refresh() {
    try {
      const list = await window.api.listLibraryImages();
      setImages(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tải thư viện ảnh.');
    }
  }

  async function handlePickNew() {
    setError(null);
    setIsPickingNew(true);
    try {
      const result = await window.api.selectImageFile();
      if (result) {
        onPick(result.dataUrl);
        onClose();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể đọc ảnh đã chọn.');
    } finally {
      setIsPickingNew(false);
    }
  }

  async function handleRemove(e: React.MouseEvent, id: string) {
    e.stopPropagation();
    if (!window.confirm('Xoá ảnh này khỏi thư viện?')) return;
    await window.api.removeLibraryImage(id);
    refresh();
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal image-library-modal" onClick={(e) => e.stopPropagation()}>
        <h2>Chọn ảnh vật liệu / nội thất</h2>

        {error && <p className="hint-warning">{error}</p>}

        <button type="button" className="btn-primary" onClick={handlePickNew} disabled={isPickingNew}>
          📷 {isPickingNew ? 'Đang mở...' : 'Quét ảnh mới từ máy...'}
        </button>

        <p className="hint">Hoặc chọn lại 1 ảnh đã từng dùng trước đây:</p>

        {images === null && <p className="hint">Đang tải...</p>}
        {images !== null && images.length === 0 && (
          <p className="hint">Chưa có ảnh nào trong thư viện. Hãy quét ảnh mới ở trên.</p>
        )}

        {images !== null && images.length > 0 && (
          <div className="image-library-grid">
            {images.map((img) => (
              <div
                key={img.id}
                className="image-library-item"
                onClick={() => {
                  onPick(img.dataUrl);
                  onClose();
                }}
                title={img.fileName}
              >
                <img src={img.dataUrl} alt={img.fileName} />
                <button
                  type="button"
                  className="image-library-item-remove"
                  title="Xoá khỏi thư viện"
                  onClick={(e) => handleRemove(e, img.id)}
                >
                  ✕
                </button>
              </div>
            ))}
          </div>
        )}

        <div className="modal-actions">
          <button className="btn-secondary" type="button" onClick={onClose}>Đóng</button>
        </div>
      </div>
    </div>
  );
}
