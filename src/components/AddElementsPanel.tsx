import { useEffect, useState } from 'react';
import type { DragEvent } from 'react';
import type { FurnitureType, LibraryModelEntry, OpeningType } from '../shared/types';
import type { ModelDropPayload } from '../shared/modelDrop';
import { FURNITURE_LABELS, FURNITURE_TYPE_LIST, OPENING_TYPE_LABELS } from '../shared/elementLabels';

/**
 * Toolbar kéo-thả model 3D (.glb) từ thư viện (đã tạo bằng AI hoặc tải file có sẵn, xem
 * components/Model3DLibraryModal.tsx) trực tiếp vào khung 3D để thêm nội thất/cửa ra vào/cửa
 * sổ/cửa gara MỚI — không có nút "Thêm" hay ô chọn phòng/tường, vì bản thân thao tác kéo-thả
 * (bắt sự kiện thả tại components/HouseView3D.tsx, xử lý ở App.tsx) đã xác định luôn vị trí đặt
 * vào (thả trúng sàn 1 phòng -> đặt nội thất tại đúng chỗ đó; thả trúng 1 bức tường -> chèn cửa/
 * cửa sổ vào đúng tường đó). Loại nội thất/loại cửa chỉ là 1 nhãn phân loại đi kèm — hình dáng
 * thật hiển thị luôn theo đúng model .glb vừa kéo.
 */
export default function AddElementsPanel() {
  const [models, setModels] = useState<LibraryModelEntry[] | null>(null);
  const [mode, setMode] = useState<'furniture' | 'opening'>('furniture');
  const [furnitureType, setFurnitureType] = useState<FurnitureType>('sofa');
  const [openingType, setOpeningType] = useState<OpeningType>('door');

  useEffect(() => {
    window.api.listLibraryModels().then(setModels).catch(() => setModels([]));
  }, []);

  // Model chưa có phân loại (tạo/tải trước khi có tính năng này) vẫn hiện ở MọI bộ lọc; model
  // đã gán phân loại thì chỉ hiện đúng loại đang chọn (nội thất theo đúng FurnitureType, cửa
  // theo đúng OpeningType).
  const filteredModels = models?.filter((m) => {
    if (!m.category) return true;
    return mode === 'furniture'
      ? m.category.kind === 'furniture' && m.category.furnitureType === furnitureType
      : m.category.kind === 'opening' && m.category.openingType === openingType;
  }) ?? null;

  function handleDragStart(e: DragEvent<HTMLDivElement>, model: LibraryModelEntry) {
    const payload: ModelDropPayload = mode === 'furniture'
      ? { placementMode: 'furniture', furnitureType, modelId: model.id, dataUrl: model.dataUrl }
      : { placementMode: 'opening', openingType, modelId: model.id, dataUrl: model.dataUrl };
    e.dataTransfer.setData('application/json', JSON.stringify(payload));
    e.dataTransfer.effectAllowed = 'copy';
  }

  return (
    <div className="add-elements-panel">
      <div className="add-elements-mode-switch">
        <button type="button" className={mode === 'furniture' ? 'btn-primary' : 'btn-secondary'} onClick={() => setMode('furniture')}>
          🛋️ Nội thất
        </button>
        <button type="button" className={mode === 'opening' ? 'btn-primary' : 'btn-secondary'} onClick={() => setMode('opening')}>
          🚪 Cửa ra vào / cửa sổ
        </button>
      </div>

      {mode === 'furniture' ? (
        <label>
          Loại nội thất (chỉ để phân loại/hiển thị nhãn — hình dáng theo đúng model kéo bên dưới)
          <select value={furnitureType} onChange={(e) => setFurnitureType(e.target.value as FurnitureType)}>
            {FURNITURE_TYPE_LIST.map((t) => (
              <option key={t} value={t}>{FURNITURE_LABELS[t]}</option>
            ))}
          </select>
        </label>
      ) : (
        <label>
          Loại cửa
          <select value={openingType} onChange={(e) => setOpeningType(e.target.value as OpeningType)}>
            {(Object.keys(OPENING_TYPE_LABELS) as OpeningType[]).map((t) => (
              <option key={t} value={t}>{OPENING_TYPE_LABELS[t]}</option>
            ))}
          </select>
        </label>
      )}

      <p className="furniture-edit-hint">
        Kéo 1 model bên dưới rồi thả vào {mode === 'furniture' ? 'đúng chỗ trên sàn nhà' : 'đúng 1 bức tường'} trong khung 3D để đặt vào đó.
      </p>

      {models === null && <p className="hint">Đang tải danh sách model...</p>}
      {models !== null && models.length === 0 && (
        <p className="hint">Chưa có model 3D nào trong thư viện — mở panel sửa 1 nội thất/cửa bất kỳ để tạo model từ ảnh (AI) hoặc tải file .glb có sẵn trước.</p>
      )}
      {models !== null && models.length > 0 && filteredModels !== null && filteredModels.length === 0 && (
        <p className="hint">
          Chưa có model nào được gán cho loại này — mở panel sửa 1 {mode === 'furniture' ? FURNITURE_LABELS[furnitureType].toLowerCase() : OPENING_TYPE_LABELS[openingType].toLowerCase()} rồi tạo/tải model ở đó để nó tự gán đúng loại.
        </p>
      )}

      {filteredModels !== null && filteredModels.length > 0 && (
        <div className="add-elements-model-grid">
          {filteredModels.map((m) => (
            <div
              key={m.id}
              className="add-elements-model-card"
              draggable
              onDragStart={(e) => handleDragStart(e, m)}
              title={m.name}
            >
              {m.thumbnailDataUrl ? (
                <img src={m.thumbnailDataUrl} alt={m.name} />
              ) : (
                <span className="add-elements-model-placeholder">🧊</span>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
