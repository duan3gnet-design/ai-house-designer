import { contextBridge, ipcRenderer } from 'electron';
import type {
  AppSettings,
  FloorPlan,
  FloorPlanRequest,
  FloorPlanSummary,
  LibraryImageEntry,
  LibraryModelCategory,
  LibraryModelEntry,
} from '../src/shared/types';

export interface Hyper3DProgress {
  stage: 'submitting' | 'processing' | 'downloading';
  message: string;
}

const api = {
  getSettings: (): Promise<AppSettings> => ipcRenderer.invoke('settings:get'),
  setApiKey: (apiKey: string): Promise<boolean> => ipcRenderer.invoke('settings:setApiKey', apiKey),
  setModel: (model: string): Promise<boolean> => ipcRenderer.invoke('settings:setModel', model),
  setHyper3dApiKey: (apiKey: string): Promise<boolean> => ipcRenderer.invoke('settings:setHyper3dApiKey', apiKey),

  generateFloorPlan: (request: FloorPlanRequest): Promise<FloorPlan> =>
    ipcRenderer.invoke('floorplan:generate', request),

  listDesigns: (): Promise<FloorPlanSummary[]> => ipcRenderer.invoke('designs:list'),
  getDesign: (id: string): Promise<FloorPlan | null> => ipcRenderer.invoke('designs:get', id),
  saveDesign: (plan: FloorPlan): Promise<void> => ipcRenderer.invoke('designs:save', plan),
  deleteDesign: (id: string): Promise<void> => ipcRenderer.invoke('designs:delete', id),

  /** Mở hộp thoại chọn ảnh (vật liệu/cửa/nội thất) từ máy, trả về data URL đã đọc sẵn (tự động lưu vào thư viện) */
  selectImageFile: (): Promise<{ dataUrl: string; fileName: string; libraryId: string } | null> =>
    ipcRenderer.invoke('image:select'),

  /** Danh sách ảnh đã từng chọn, dùng lại không cần mở hộp thoại chọn file */
  listLibraryImages: (): Promise<LibraryImageEntry[]> => ipcRenderer.invoke('library:listImages'),
  removeLibraryImage: (id: string): Promise<void> => ipcRenderer.invoke('library:removeImage', id),

  /**
   * Dựng model 3D thật (.glb) từ 1 ảnh bằng Hyper3D Rodin AI. Chạy vài chục giây đến vài phút —
   * dùng kèm onModel3DProgress để hiển thị tiến độ cho người dùng trong lúc chờ. `category`
   * (tùy chọn) gán sẵn phân loại cho model vừa tạo, để lọc được trong toolbar thêm mới.
   */
  generateModelFromImage: (imageDataUrl: string, fileName: string, category?: LibraryModelCategory): Promise<LibraryModelEntry> =>
    ipcRenderer.invoke('model3d:generate', { imageDataUrl, fileName, category }),

  /** Lắng nghe tiến độ dựng model 3D; trả về hàm hủy đăng ký */
  onModel3DProgress: (callback: (progress: Hyper3DProgress) => void): (() => void) => {
    const listener = (_e: unknown, progress: Hyper3DProgress) => callback(progress);
    ipcRenderer.on('model3d:progress', listener);
    return () => ipcRenderer.removeListener('model3d:progress', listener);
  },

  /** Danh sách model 3D đã từng dựng, dùng lại không cần gọi API tạo mới */
  listLibraryModels: (): Promise<LibraryModelEntry[]> => ipcRenderer.invoke('library:listModels'),
  removeLibraryModel: (id: string): Promise<void> => ipcRenderer.invoke('library:removeModel', id),

  /** Gán ảnh đại diện (data URL) cho 1 model trong thư viện — dùng khi model không có sẵn ảnh nguồn
   *  (ví dụ file .glb tải tay), ảnh được chụp nhanh từ khung xem trước 3D ngay khi hiển thị lần đầu */
  setModelThumbnail: (id: string, thumbnailDataUrl: string): Promise<boolean> =>
    ipcRenderer.invoke('library:setModelThumbnail', id, thumbnailDataUrl),

  /** Gán/cập nhật phân loại cho 1 model đã có trong thư viện — dùng cho model cũ chưa phân
   *  loại, hoặc đổi lại phân loại đã gán. Truyền `null` để bỏ phân loại. */
  setModelCategory: (id: string, category: LibraryModelCategory | null): Promise<boolean> =>
    ipcRenderer.invoke('library:setModelCategory', id, category),

  /** Mở hộp thoại chọn trực tiếp 1 file .glb có sẵn trên máy (không qua AI), tự động lưu vào thư
   *  viện model — `category` (tùy chọn) gán sẵn phân loại cho model vừa tải. */
  selectGlbFile: (category?: LibraryModelCategory): Promise<LibraryModelEntry | null> =>
    ipcRenderer.invoke('model3d:selectFile', category),
};

contextBridge.exposeInMainWorld('api', api);

export type ElectronApi = typeof api;
