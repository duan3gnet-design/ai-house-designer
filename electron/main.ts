import { app, BrowserWindow, ipcMain, dialog, type OpenDialogOptions } from 'electron';
import path from 'node:path';
import fs from 'node:fs';
import { generateFloorPlan } from './groqClient';
import { generateGlbFromImage } from './hyper3dClient';
import * as store from './store';
import type { FloorPlanRequest, FloorPlan, LibraryImageEntry, LibraryModelCategory, LibraryModelEntry } from '../src/shared/types';

const isDev = !app.isPackaged;
let win: BrowserWindow | null = null;

function createWindow() {
  win = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 1080,
    minHeight: 680,
    title: 'AI House Designer',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  if (isDev && process.env.VITE_DEV_SERVER_URL) {
    win.loadURL(process.env.VITE_DEV_SERVER_URL);
    win.webContents.openDevTools({ mode: 'detach' });
  } else {
    win.loadFile(path.join(__dirname, '../dist/index.html'));
  }

  win.on('closed', () => {
    win = null;
  });
}

function registerIpcHandlers() {
  ipcMain.handle('settings:get', () => ({
    hasApiKey: !!store.getApiKey(),
    model: store.getModel(),
    hasHyper3dApiKey: !!store.getHyper3dApiKey(),
  }));

  ipcMain.handle('settings:setApiKey', (_e, apiKey: string) => {
    store.saveApiKey(apiKey);
    return true;
  });

  ipcMain.handle('settings:setHyper3dApiKey', (_e, apiKey: string) => {
    store.saveHyper3dApiKey(apiKey);
    return true;
  });

  ipcMain.handle('settings:setModel', (_e, model: string) => {
    store.saveModel(model);
    return true;
  });

  ipcMain.handle('floorplan:generate', async (_e, request: FloorPlanRequest): Promise<FloorPlan> => {
    const apiKey = store.getApiKey();
    if (!apiKey) {
      throw new Error('Chưa cấu hình Groq API key. Vào mục Cài đặt để nhập API key.');
    }
    const model = store.getModel();
    return generateFloorPlan(apiKey, model, request);
  });

  ipcMain.handle('designs:list', () => store.listDesigns());
  ipcMain.handle('designs:get', (_e, id: string) => store.getDesign(id));
  ipcMain.handle('designs:save', (_e, plan: FloorPlan) => store.saveDesign(plan));
  ipcMain.handle('designs:delete', (_e, id: string) => store.deleteDesign(id));

  // Cho phép người dùng chọn 1 ảnh ngoài máy (vật liệu, cửa, nội thất...) để "quét" vào mô hình 3D.
  // Đọc thẳng file thành base64 rồi trả về data URL — dữ liệu này sẽ được lưu luôn vào file
  // thiết kế (.json) nên không phụ thuộc đường dẫn gốc trên máy người dùng.
  // Đồng thời tự động lưu vào thư viện ảnh để lần sau dùng lại mà không cần chọn lại từ máy.
  ipcMain.handle('image:select', async (): Promise<{ dataUrl: string; fileName: string; libraryId: string } | null> => {
    const dialogOptions: OpenDialogOptions = {
      title: 'Chọn ảnh vật liệu / cửa / nội thất',
      properties: ['openFile'],
      filters: [{ name: 'Ảnh', extensions: ['png', 'jpg', 'jpeg', 'webp', 'bmp'] }],
    };
    const result = win
      ? await dialog.showOpenDialog(win, dialogOptions)
      : await dialog.showOpenDialog(dialogOptions);
    if (result.canceled || result.filePaths.length === 0) return null;

    const filePath = result.filePaths[0];
    const stat = fs.statSync(filePath);
    if (stat.size > 8 * 1024 * 1024) {
      throw new Error('Ảnh quá lớn (tối đa 8MB). Vui lòng chọn ảnh nhỏ hơn.');
    }

    const buffer = fs.readFileSync(filePath);
    const ext = path.extname(filePath).toLowerCase().replace('.', '');
    const mime = ext === 'jpg' ? 'jpeg' : ext || 'png';
    const dataUrl = `data:image/${mime};base64,${buffer.toString('base64')}`;
    const fileName = path.basename(filePath);
    const entry = store.addLibraryImage(dataUrl, fileName);
    return { dataUrl, fileName, libraryId: entry.id };
  });

  // Thư viện ảnh đã từng chọn — cho phép người dùng dùng lại không cần mở hộp thoại chọn file lại
  ipcMain.handle('library:listImages', (): LibraryImageEntry[] => store.listLibraryImages());
  ipcMain.handle('library:removeImage', (_e, id: string) => store.removeLibraryImage(id));

  // Dựng model 3D thật (.glb) từ 1 ảnh, dùng Hyper3D Rodin API. Job chạy vài chục giây đến vài phút
  // nên báo tiến độ về renderer qua event riêng thay vì bắt renderer chờ ú hoi không biết đang ở bước nào.
  ipcMain.handle(
    'model3d:generate',
    async (
      event,
      { imageDataUrl, fileName, category }: { imageDataUrl: string; fileName: string; category?: LibraryModelCategory },
    ): Promise<LibraryModelEntry> => {
      const apiKey = store.getHyper3dApiKey();
      if (!apiKey) {
        throw new Error('Chưa cấu hình Hyper3D API key. Vào mục Cài đặt để nhập API key (miễn phí tại hyper3d.ai).');
      }
      const glbDataUrl = await generateGlbFromImage(apiKey, imageDataUrl, fileName, (progress) => {
        event.sender.send('model3d:progress', progress);
      });
      // Ảnh nguồn dùng để dựng model làm luôn ảnh đại diện — không cần chụp thêm
      return store.addLibraryModel(fileName, glbDataUrl, imageDataUrl, category);
    },
  );

  // Thư viện model 3D đã từng dựng — dùng lại không cần gọi API tạo mới (tốn thời gian/credit)
  ipcMain.handle('library:listModels', (): LibraryModelEntry[] => store.listLibraryModels());
  ipcMain.handle('library:removeModel', (_e, id: string) => store.removeLibraryModel(id));

  // Gán ảnh đại diện (chụp nhanh khung xem trước 3D, sinh ra phía renderer) cho model không có
  // sẵn ảnh nguồn — ví dụ file .glb tải trực tiếp từ máy, không qua AI nên không có ảnh gốc.
  ipcMain.handle('library:setModelThumbnail', (_e, id: string, thumbnailDataUrl: string) => {
    store.setModelThumbnail(id, thumbnailDataUrl);
    return true;
  });

  // Gán/cập nhật phân loại cho 1 model đã có trong thư viện (dùng cho model cũ chưa phân loại,
  // hoặc đổi lại phân loại đã gán) — xem components/Model3DLibraryModal.tsx.
  ipcMain.handle('library:setModelCategory', (_e, id: string, category: LibraryModelCategory | null) => {
    store.setModelCategory(id, category);
    return true;
  });

  // Cho phép người dùng chọn trực tiếp 1 file .glb có sẵn trên máy (không cần qua AI dựng hình).
  // Đọc thẳng file thành base64, lưu vào thư viện model giống như model do AI tạo ra.
  ipcMain.handle('model3d:selectFile', async (_e, category?: LibraryModelCategory): Promise<LibraryModelEntry | null> => {
    const dialogOptions: OpenDialogOptions = {
      title: 'Chọn file model 3D (.glb)',
      properties: ['openFile'],
      filters: [{ name: 'Model 3D (glTF Binary)', extensions: ['glb'] }],
    };
    const result = win
      ? await dialog.showOpenDialog(win, dialogOptions)
      : await dialog.showOpenDialog(dialogOptions);
    if (result.canceled || result.filePaths.length === 0) return null;

    const filePath = result.filePaths[0];
    const stat = fs.statSync(filePath);
    if (stat.size > 60 * 1024 * 1024) {
      throw new Error('File .glb quá lớn (tối đa 60MB). Vui lòng chọn file nhỏ hơn.');
    }

    const buffer = fs.readFileSync(filePath);
    const dataUrl = `data:model/gltf-binary;base64,${buffer.toString('base64')}`;
    const fileName = path.basename(filePath);
    return store.addLibraryModel(fileName, dataUrl, undefined, category);
  });
}

app.whenReady().then(() => {
  registerIpcHandlers();
  createWindow();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});
