import { app, BrowserWindow, ipcMain } from 'electron';
import path from 'node:path';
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
