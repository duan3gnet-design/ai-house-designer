import { app, safeStorage } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { withDefaultMaterials } from '../src/shared/materials';
import { generateFurniture } from '../src/shared/furnitureLayout';
import { generateWallAndOpeningElements, tagAsFurnitureElements } from '../src/shared/designElements';
import type { FloorPlan, FloorPlanSummary, FurnitureItem, LibraryImageEntry, LibraryModelCategory, LibraryModelEntry } from '../src/shared/types';

interface Settings {
  apiKeyEncrypted?: string; // base64
  model?: string;
  hyper3dApiKeyEncrypted?: string; // base64
}

const DEFAULT_MODEL = 'openai/gpt-oss-120b';

function settingsFile() {
  return path.join(app.getPath('userData'), 'settings.json');
}

function designsDir() {
  const dir = path.join(app.getPath('userData'), 'designs');
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function readSettings(): Settings {
  try {
    const raw = fs.readFileSync(settingsFile(), 'utf-8');
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

function writeSettings(settings: Settings) {
  fs.writeFileSync(settingsFile(), JSON.stringify(settings, null, 2), 'utf-8');
}

// ---------- API key & model ----------

export function saveApiKey(apiKey: string) {
  const settings = readSettings();
  if (!apiKey) {
    delete settings.apiKeyEncrypted;
  } else if (safeStorage.isEncryptionAvailable()) {
    settings.apiKeyEncrypted = safeStorage.encryptString(apiKey).toString('base64');
  } else {
    // Fallback nếu hệ điều hành không hỗ trợ mã hoá (hiếm gặp trên Windows/macOS)
    settings.apiKeyEncrypted = Buffer.from(apiKey, 'utf-8').toString('base64');
  }
  writeSettings(settings);
}

export function getApiKey(): string | null {
  const settings = readSettings();
  if (!settings.apiKeyEncrypted) return null;
  try {
    const buf = Buffer.from(settings.apiKeyEncrypted, 'base64');
    if (safeStorage.isEncryptionAvailable()) {
      return safeStorage.decryptString(buf);
    }
    return buf.toString('utf-8');
  } catch {
    return null;
  }
}

export function saveModel(model: string) {
  const settings = readSettings();
  settings.model = model;
  writeSettings(settings);
}

export function getModel(): string {
  return readSettings().model || DEFAULT_MODEL;
}

// ---------- Hyper3D Rodin API key (dựng model 3D từ ảnh) ----------

function encryptForStorage(value: string): string {
  if (safeStorage.isEncryptionAvailable()) {
    return safeStorage.encryptString(value).toString('base64');
  }
  return Buffer.from(value, 'utf-8').toString('base64');
}

function decryptFromStorage(encrypted: string): string | null {
  try {
    const buf = Buffer.from(encrypted, 'base64');
    if (safeStorage.isEncryptionAvailable()) {
      return safeStorage.decryptString(buf);
    }
    return buf.toString('utf-8');
  } catch {
    return null;
  }
}

export function saveHyper3dApiKey(apiKey: string) {
  const settings = readSettings();
  if (!apiKey) {
    delete settings.hyper3dApiKeyEncrypted;
  } else {
    settings.hyper3dApiKeyEncrypted = encryptForStorage(apiKey);
  }
  writeSettings(settings);
}

export function getHyper3dApiKey(): string | null {
  const settings = readSettings();
  if (!settings.hyper3dApiKeyEncrypted) return null;
  return decryptFromStorage(settings.hyper3dApiKeyEncrypted);
}

// ---------- Lịch sử thiết kế ----------

export function saveDesign(plan: FloorPlan) {
  const file = path.join(designsDir(), `${plan.id}.json`);
  fs.writeFileSync(file, JSON.stringify(plan, null, 2), 'utf-8');
}

export function getDesign(id: string): FloorPlan | null {
  const file = path.join(designsDir(), `${id}.json`);
  if (!fs.existsSync(file)) return null;
  // Thiết kế lưu trước khi có `elements` (xem type FloorPlan) có thể thiếu field này hoặc
  // vẫn còn field `furniture` cũ (đã bỏ khỏi type mới) — khai báo thêm field đó để đọc được.
  const raw: FloorPlan & { furniture?: Omit<FurnitureItem, 'kind'>[] } = JSON.parse(fs.readFileSync(file, 'utf-8'));
  // Thiết kế lưu trước khi có tính năng vật liệu / nội thất sẽ thiếu các field này => bù mặc định
  raw.materials = withDefaultMaterials(raw.materials);
  // Thiết kế lưu trước khi có `elements` (tường/cửa/nội thất dạng bộ phận độc lập) — tự
  // sinh 1 lần rồi giữ nguyên, lần lưu sau sẽ có sẵn không cần sinh lại nữa.
  if (!Array.isArray(raw.elements) || raw.elements.length === 0) {
    const wallsAndOpenings = generateWallAndOpeningElements(raw.rooms);
    const legacyFurniture = Array.isArray(raw.furniture) ? raw.furniture : generateFurniture(raw.rooms);
    raw.elements = [...wallsAndOpenings, ...tagAsFurnitureElements(legacyFurniture)];
  }
  delete raw.furniture;
  return raw;
}

export function deleteDesign(id: string) {
  const file = path.join(designsDir(), `${id}.json`);
  if (fs.existsSync(file)) fs.unlinkSync(file);
}

export function listDesigns(): FloorPlanSummary[] {
  const dir = designsDir();
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.json'));
  const items = files.map((f) => {
    const plan: FloorPlan = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf-8'));
    return {
      id: plan.id,
      createdAt: plan.createdAt,
      title: plan.title,
      landWidth: plan.landWidth,
      landLength: plan.landLength,
      floors: plan.floors,
    };
  });
  return items.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
}

// ---------- Thư viện ảnh vật liệu / nội thất đã từng chọn (dùng lại không cần chọn lại từ máy) ----------

function libraryDir() {
  const dir = path.join(app.getPath('userData'), 'asset-library');
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function libraryIndexFile() {
  return path.join(libraryDir(), 'images-index.json');
}

function readLibraryIndex(): LibraryImageEntry[] {
  try {
    const raw = fs.readFileSync(libraryIndexFile(), 'utf-8');
    return JSON.parse(raw);
  } catch {
    return [];
  }
}

function writeLibraryIndex(entries: LibraryImageEntry[]) {
  fs.writeFileSync(libraryIndexFile(), JSON.stringify(entries, null, 2), 'utf-8');
}

export function listLibraryImages(): LibraryImageEntry[] {
  return readLibraryIndex().sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
}

/** Lưu 1 ảnh vào thư viện; nếu đã có ảnh giống hệt (cùng nội dung) thì trả về entry cũ, không lưu trùng */
export function addLibraryImage(dataUrl: string, fileName: string): LibraryImageEntry {
  const entries = readLibraryIndex();
  const base64Payload = dataUrl.split(',')[1] ?? dataUrl;
  const id = crypto.createHash('sha1').update(base64Payload).digest('hex');
  const existing = entries.find((e) => e.id === id);
  if (existing) return existing;

  const entry: LibraryImageEntry = { id, fileName, dataUrl, createdAt: new Date().toISOString() };
  entries.push(entry);
  writeLibraryIndex(entries);
  return entry;
}

export function removeLibraryImage(id: string): void {
  const entries = readLibraryIndex().filter((e) => e.id !== id);
  writeLibraryIndex(entries);
}

// ---------- Thư viện model 3D (.glb) đã từng được AI dựng từ ảnh (dùng lại không cần gọi API tạo mới) ----------

function modelLibraryIndexFile() {
  return path.join(libraryDir(), 'models-index.json');
}

function readModelLibraryIndex(): LibraryModelEntry[] {
  try {
    const raw = fs.readFileSync(modelLibraryIndexFile(), 'utf-8');
    return JSON.parse(raw);
  } catch {
    return [];
  }
}

function writeModelLibraryIndex(entries: LibraryModelEntry[]) {
  fs.writeFileSync(modelLibraryIndexFile(), JSON.stringify(entries, null, 2), 'utf-8');
}

export function listLibraryModels(): LibraryModelEntry[] {
  return readModelLibraryIndex().sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
}

export function addLibraryModel(
  name: string, dataUrl: string, thumbnailDataUrl?: string, category?: LibraryModelCategory,
): LibraryModelEntry {
  const entries = readModelLibraryIndex();
  const base64Payload = dataUrl.split(',')[1] ?? dataUrl;
  const id = crypto.createHash('sha1').update(base64Payload).digest('hex');
  const existing = entries.find((e) => e.id === id);
  if (existing) {
    let changed = false;
    // Model đã có sẵn (trùng nội dung) nhưng chưa có ảnh đại diện/phân loại thì bổ sung luôn
    if (thumbnailDataUrl && !existing.thumbnailDataUrl) {
      existing.thumbnailDataUrl = thumbnailDataUrl;
      changed = true;
    }
    if (category && !existing.category) {
      existing.category = category;
      changed = true;
    }
    if (changed) writeModelLibraryIndex(entries);
    return existing;
  }

  const entry: LibraryModelEntry = { id, name, dataUrl, thumbnailDataUrl, category, createdAt: new Date().toISOString() };
  entries.push(entry);
  writeModelLibraryIndex(entries);
  return entry;
}

/** Gán/cập nhật ảnh đại diện cho 1 model đã có trong thư viện (dùng khi ảnh chụp nhanh khung xem
 *  trước 3D chỉ có được SAU khi model đã lưu, ví dụ với file .glb tải tay không có ảnh gốc) */
export function setModelThumbnail(id: string, thumbnailDataUrl: string): void {
  const entries = readModelLibraryIndex();
  const entry = entries.find((e) => e.id === id);
  if (!entry) return;
  entry.thumbnailDataUrl = thumbnailDataUrl;
  writeModelLibraryIndex(entries);
}

/** Gán/cập nhật phân loại cho 1 model đã có trong thư viện — dùng khi model được tạo/tải trước
 *  khi có tính năng phân loại (chưa có `category`), hoặc người dùng muốn đổi lại phân
 *  loại đã gán. Truyền `null` để bỏ phân loại (đưa về "chưa phân loại"). */
export function setModelCategory(id: string, category: LibraryModelCategory | null): void {
  const entries = readModelLibraryIndex();
  const entry = entries.find((e) => e.id === id);
  if (!entry) return;
  if (category) entry.category = category;
  else delete entry.category;
  writeModelLibraryIndex(entries);
}

export function removeLibraryModel(id: string): void {
  const entries = readModelLibraryIndex().filter((e) => e.id !== id);
  writeModelLibraryIndex(entries);
}
