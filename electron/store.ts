import { app, safeStorage } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { withDefaultMaterials } from '../src/shared/materials';
import { generateFurniture } from '../src/shared/furnitureLayout';
import type { FloorPlan, FloorPlanSummary } from '../src/shared/types';

interface Settings {
  apiKeyEncrypted?: string; // base64
  model?: string;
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

// ---------- Lịch sử thiết kế ----------

export function saveDesign(plan: FloorPlan) {
  const file = path.join(designsDir(), `${plan.id}.json`);
  fs.writeFileSync(file, JSON.stringify(plan, null, 2), 'utf-8');
}

export function getDesign(id: string): FloorPlan | null {
  const file = path.join(designsDir(), `${id}.json`);
  if (!fs.existsSync(file)) return null;
  const plan: FloorPlan = JSON.parse(fs.readFileSync(file, 'utf-8'));
  // Thiết kế lưu trước khi có tính năng vật liệu / nội thất sẽ thiếu các field này => bù mặc định
  plan.materials = withDefaultMaterials(plan.materials);
  if (!Array.isArray(plan.furniture)) {
    plan.furniture = generateFurniture(plan.rooms);
  }
  return plan;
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
