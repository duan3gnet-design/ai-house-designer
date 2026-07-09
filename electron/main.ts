import { app, BrowserWindow, ipcMain, dialog } from 'electron';
import path from 'node:path';
import fs from 'node:fs';
import { generateFloorPlan } from './groqClient';
import * as store from './store';
import type { FloorPlanRequest, FloorPlan } from '../src/shared/types';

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
  }));

  ipcMain.handle('settings:setApiKey', (_e, apiKey: string) => {
    store.saveApiKey(apiKey);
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
  ipcMain.handle('image:select', async (): Promise<{ dataUrl: string; fileName: string } | null> => {
    const dialogOptions = {
      title: 'Chọn ảnh vật liệu / cửa / nội thất',
      properties: ['openFile'] as const,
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
    return { dataUrl, fileName: path.basename(filePath) };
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
