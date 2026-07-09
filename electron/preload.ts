import { contextBridge, ipcRenderer } from 'electron';
import type { AppSettings, FloorPlan, FloorPlanRequest, FloorPlanSummary } from '../src/shared/types';

const api = {
  getSettings: (): Promise<AppSettings> => ipcRenderer.invoke('settings:get'),
  setApiKey: (apiKey: string): Promise<boolean> => ipcRenderer.invoke('settings:setApiKey', apiKey),
  setModel: (model: string): Promise<boolean> => ipcRenderer.invoke('settings:setModel', model),

  generateFloorPlan: (request: FloorPlanRequest): Promise<FloorPlan> =>
    ipcRenderer.invoke('floorplan:generate', request),

  listDesigns: (): Promise<FloorPlanSummary[]> => ipcRenderer.invoke('designs:list'),
  getDesign: (id: string): Promise<FloorPlan | null> => ipcRenderer.invoke('designs:get', id),
  saveDesign: (plan: FloorPlan): Promise<void> => ipcRenderer.invoke('designs:save', plan),
  deleteDesign: (id: string): Promise<void> => ipcRenderer.invoke('designs:delete', id),

  /** Mở hộp thoại chọn ảnh (vật liệu/cửa/nội thất) từ máy, trả về data URL đã đọc sẵn */
  selectImageFile: (): Promise<{ dataUrl: string; fileName: string } | null> =>
    ipcRenderer.invoke('image:select'),
};

contextBridge.exposeInMainWorld('api', api);

export type ElectronApi = typeof api;
