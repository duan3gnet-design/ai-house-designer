import { Color3, DynamicTexture, Scene, StandardMaterial, Texture } from '@babylonjs/core';
import type {
  CeilingPatternId,
  DoorMaterialId,
  HouseMaterials,
  WallPatternId,
  WindowFrameMaterialId,
} from '../shared/materials';

function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  const value = parseInt(full || '000000', 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

function toHex(v: number): string {
  return Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
}

/** Làm sáng (percent > 0) hoặc tối (percent < 0) 1 màu hex đi 1 tỉ lệ phần trăm */
function shade(hex: string, percent: number): string {
  const [r, g, b] = hexToRgb(hex);
  const amt = percent / 100;
  const adjust = (c: number) => (amt >= 0 ? c + (255 - c) * amt : c + c * amt);
  return `#${toHex(adjust(r))}${toHex(adjust(g))}${toHex(adjust(b))}`;
}

function baseMaterial(scene: Scene, key: string): StandardMaterial {
  const mat = new StandardMaterial(key, scene);
  mat.specularColor = new Color3(0.05, 0.05, 0.05);
  return mat;
}

function applyTiledTexture(mat: StandardMaterial, texture: DynamicTexture, uScale: number, vScale: number) {
  texture.wrapU = Texture.WRAP_ADDRESSMODE;
  texture.wrapV = Texture.WRAP_ADDRESSMODE;
  texture.uScale = uScale;
  texture.vScale = vScale;
  mat.diffuseTexture = texture;
}

/**
 * Áp 1 ảnh do người dùng quét/chọn từ ngoài (data URL) làm texture, thay cho hoạ tiết vẽ bằng canvas.
 * Dùng chung cho tường / nền / trần / cửa / khung cửa sổ.
 */
function applyCustomTexture(scene: Scene, mat: StandardMaterial, dataUrl: string, uScale: number, vScale: number): void {
  const tex = new Texture(dataUrl, scene);
  tex.wrapU = Texture.WRAP_ADDRESSMODE;
  tex.wrapV = Texture.WRAP_ADDRESSMODE;
  tex.uScale = uScale;
  tex.vScale = vScale;
  mat.diffuseTexture = tex;
}

// ---------- Tường ----------

export function createWallMaterial(scene: Scene, materials: HouseMaterials): StandardMaterial {
  const key = materials.wallTextureDataUrl ? 'custom' : `${materials.wallPattern}-${materials.wallColor}`;
  const mat = baseMaterial(scene, `wallMat-${key}`);
  // uScale/vScale = 1: mật độ lặp hoạ tiết giờ được tính theo MÉT THỰC ngay trên UV của từng
  // khối tường (xem babylon/wallTexture.ts + wallElementBuilder.ts/openingElementBuilder.ts),
  // không còn dùng hệ số lặp cố định trên texture nữa — nếu để > 1 ở đây sẽ bị nhân đôi tỉ lệ.
  if (materials.wallTextureDataUrl) {
    applyCustomTexture(scene, mat, materials.wallTextureDataUrl, 1, 1);
  } else if (materials.wallPattern === 'plain') {
    mat.diffuseColor = Color3.FromHexString(materials.wallColor);
  } else {
    const tex = drawWallPatternTexture(scene, materials.wallPattern, materials.wallColor);
    applyTiledTexture(mat, tex, 1, 1);
  }
  return mat;
}

function drawWallPatternTexture(scene: Scene, pattern: WallPatternId, baseColor: string): DynamicTexture {
  const size = 256;
  const tex = new DynamicTexture(`wallTex-${pattern}-${baseColor}`, { width: size, height: size }, scene, true);
  const ctx = tex.getContext() as CanvasRenderingContext2D;
  ctx.fillStyle = baseColor;
  ctx.fillRect(0, 0, size, size);

  if (pattern === 'brick') {
    const mortar = shade(baseColor, -30);
    ctx.strokeStyle = mortar;
    ctx.lineWidth = 4;
    const rows = 8;
    const rowH = size / rows;
    for (let r = 0; r < rows; r++) {
      const y = r * rowH;
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(size, y); ctx.stroke();
      const offset = r % 2 === 0 ? 0 : size / 6;
      for (let x = offset; x < size; x += size / 3) {
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + rowH); ctx.stroke();
      }
      // Chút biến sắc nhẹ từng viên gạch cho đỡ phẳng
      for (let x = offset - size / 3; x < size; x += size / 3) {
        const tint = (Math.random() - 0.5) * 10;
        ctx.fillStyle = shade(baseColor, tint);
        ctx.fillRect(x + 2, y + 2, size / 3 - 4, rowH - 4);
      }
    }
  } else if (pattern === 'stripes') {
    const stripeColor = shade(baseColor, -14);
    const stripeH = size / 8;
    for (let i = 0; i < 8; i += 2) {
      ctx.fillStyle = stripeColor;
      ctx.fillRect(0, i * stripeH, size, stripeH);
    }
  } else if (pattern === 'wainscot') {
    ctx.fillStyle = shade(baseColor, -16);
    ctx.fillRect(0, size * 0.58, size, size * 0.42);
    ctx.strokeStyle = shade(baseColor, -32);
    ctx.lineWidth = 3;
    ctx.strokeRect(size * 0.08, size * 0.64, size * 0.84, size * 0.3);
    // Đường chỉ trang trí phía trên tấm ốp
    ctx.strokeStyle = shade(baseColor, -24);
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(0, size * 0.58); ctx.lineTo(size, size * 0.58); ctx.stroke();
  }

  tex.update();
  return tex;
}

// ---------- Nền nhà ----------

export function createFloorMaterial(scene: Scene, materials: HouseMaterials): StandardMaterial {
  const key = materials.floorTextureDataUrl ? 'custom' : `${materials.floorMaterial}-${materials.floorColor}`;
  const mat = baseMaterial(scene, `floorMat-${key}`);

  if (materials.floorTextureDataUrl) {
    applyCustomTexture(scene, mat, materials.floorTextureDataUrl, 6, 6);
  } else {
    const tex = drawFloorTexture(scene, materials.floorMaterial, materials.floorColor);
    applyTiledTexture(mat, tex, 6, 6);
  }

  if (materials.floorMaterial === 'marble') mat.specularColor = new Color3(0.5, 0.5, 0.5);
  else if (materials.floorMaterial === 'carpet') mat.specularColor = new Color3(0, 0, 0);
  else if (materials.floorMaterial === 'wood') mat.specularColor = new Color3(0.15, 0.15, 0.15);

  return mat;
}

function drawFloorTexture(scene: Scene, id: HouseMaterials['floorMaterial'], baseColor: string): DynamicTexture {
  const size = 256;
  const tex = new DynamicTexture(`floorTex-${id}-${baseColor}`, { width: size, height: size }, scene, true);
  const ctx = tex.getContext() as CanvasRenderingContext2D;
  ctx.fillStyle = baseColor;
  ctx.fillRect(0, 0, size, size);

  if (id === 'tile_light' || id === 'tile_dark') {
    ctx.strokeStyle = shade(baseColor, -22);
    ctx.lineWidth = 4;
    const cell = size / 4;
    for (let i = 0; i <= 4; i++) {
      ctx.beginPath(); ctx.moveTo(i * cell, 0); ctx.lineTo(i * cell, size); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, i * cell); ctx.lineTo(size, i * cell); ctx.stroke();
    }
  } else if (id === 'wood') {
    const plankH = size / 6;
    for (let i = 0; i < 6; i++) {
      ctx.strokeStyle = shade(baseColor, -22);
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(0, i * plankH); ctx.lineTo(size, i * plankH); ctx.stroke();
      ctx.strokeStyle = shade(baseColor, i % 2 === 0 ? -8 : 8);
      ctx.lineWidth = 1;
      for (let g = 0; g < 3; g++) {
        const y = i * plankH + plankH * (0.3 + g * 0.2);
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(size, y); ctx.stroke();
      }
    }
  } else if (id === 'marble') {
    ctx.lineWidth = 1.5;
    for (let i = 0; i < 6; i++) {
      ctx.strokeStyle = shade(baseColor, Math.random() > 0.5 ? -20 : 12);
      ctx.beginPath();
      ctx.moveTo(Math.random() * size, Math.random() * size);
      ctx.bezierCurveTo(
        Math.random() * size, Math.random() * size,
        Math.random() * size, Math.random() * size,
        Math.random() * size, Math.random() * size,
      );
      ctx.stroke();
    }
  } else if (id === 'concrete') {
    for (let i = 0; i < 500; i++) {
      ctx.fillStyle = shade(baseColor, (Math.random() - 0.5) * 22);
      const px = Math.random() * size;
      const py = Math.random() * size;
      const r = Math.random() * 1.6 + 0.4;
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (id === 'carpet') {
    for (let i = 0; i < 1000; i++) {
      ctx.strokeStyle = shade(baseColor, (Math.random() - 0.5) * 18);
      ctx.lineWidth = 1;
      const px = Math.random() * size;
      const py = Math.random() * size;
      const len = 2 + Math.random() * 2;
      const ang = Math.random() * Math.PI;
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(px + Math.cos(ang) * len, py + Math.sin(ang) * len);
      ctx.stroke();
    }
  }

  tex.update();
  return tex;
}

// ---------- Trần nhà ----------

export function createCeilingMaterial(scene: Scene, materials: HouseMaterials): StandardMaterial {
  const key = materials.ceilingTextureDataUrl ? 'custom' : `${materials.ceilingPattern}-${materials.ceilingColor}`;
  const mat = baseMaterial(scene, `ceilingMat-${key}`);
  if (materials.ceilingTextureDataUrl) {
    applyCustomTexture(scene, mat, materials.ceilingTextureDataUrl, 3, 3);
  } else if (materials.ceilingPattern === 'plain') {
    mat.diffuseColor = Color3.FromHexString(materials.ceilingColor);
  } else {
    const tex = drawCeilingTexture(scene, materials.ceilingPattern, materials.ceilingColor);
    applyTiledTexture(mat, tex, 3, 3);
  }
  return mat;
}

function drawCeilingTexture(scene: Scene, pattern: CeilingPatternId, baseColor: string): DynamicTexture {
  const size = 256;
  const tex = new DynamicTexture(`ceilingTex-${pattern}-${baseColor}`, { width: size, height: size }, scene, true);
  const ctx = tex.getContext() as CanvasRenderingContext2D;
  ctx.fillStyle = baseColor;
  ctx.fillRect(0, 0, size, size);

  if (pattern === 'panel_grid') {
    ctx.strokeStyle = shade(baseColor, -14);
    ctx.lineWidth = 3;
    const cell = size / 3;
    for (let i = 0; i <= 3; i++) {
      ctx.beginPath(); ctx.moveTo(i * cell, 0); ctx.lineTo(i * cell, size); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, i * cell); ctx.lineTo(size, i * cell); ctx.stroke();
    }
  } else if (pattern === 'wood_beam') {
    ctx.strokeStyle = shade(baseColor, -35);
    ctx.lineWidth = 12;
    for (let i = 0; i < 3; i++) {
      const x = (size * (i + 0.5)) / 3;
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, size); ctx.stroke();
    }
  }

  tex.update();
  return tex;
}

// ---------- Cửa ra vào, khung cửa sổ & phụ kiện ----------

const DOOR_SPECULAR: Record<DoorMaterialId, number> = {
  wood: 0.08,
  wood_dark: 0.08,
  white_lacquer: 0.55,
  metal: 0.75,
};

export function createDoorMaterial(scene: Scene, materials: HouseMaterials): StandardMaterial {
  const key = materials.doorTextureDataUrl ? 'custom' : `${materials.doorMaterial}-${materials.doorColor}`;
  const mat = baseMaterial(scene, `doorMat-${key}`);
  if (materials.doorTextureDataUrl) {
    applyCustomTexture(scene, mat, materials.doorTextureDataUrl, 1, 1);
  } else {
    mat.diffuseColor = Color3.FromHexString(materials.doorColor);
  }
  const s = DOOR_SPECULAR[materials.doorMaterial] ?? 0.1;
  mat.specularColor = new Color3(s, s, s);
  return mat;
}

/** Màu tối hơn 1 chút so với cửa chính, dùng cho panel chìm trang trí trên cánh cửa */
export function createDoorPanelMaterial(scene: Scene, materials: HouseMaterials): StandardMaterial {
  const mat = baseMaterial(scene, `doorPanelMat-${materials.doorMaterial}-${materials.doorColor}`);
  mat.diffuseColor = Color3.FromHexString(shade(materials.doorColor, -18));
  const s = DOOR_SPECULAR[materials.doorMaterial] ?? 0.1;
  mat.specularColor = new Color3(s, s, s);
  return mat;
}

const FRAME_COLORS: Record<WindowFrameMaterialId, string> = {
  aluminum: '#c9ccd1',
  wood: '#8a5a3a',
  white_pvc: '#f5f5f5',
};

export function createFrameMaterial(scene: Scene, materials: HouseMaterials): StandardMaterial {
  const key = materials.windowFrameTextureDataUrl ? 'custom' : materials.windowFrameMaterial;
  const mat = baseMaterial(scene, `frameMat-${key}`);
  if (materials.windowFrameTextureDataUrl) {
    applyCustomTexture(scene, mat, materials.windowFrameTextureDataUrl, 1, 1);
  } else {
    const color = FRAME_COLORS[materials.windowFrameMaterial] ?? '#c9ccd1';
    mat.diffuseColor = Color3.FromHexString(color);
  }
  return mat;
}

export function createGlassMaterial(scene: Scene, materials: HouseMaterials): StandardMaterial {
  const mat = baseMaterial(scene, `glassMat-${materials.glassTint}`);
  mat.diffuseColor = Color3.FromHexString(materials.glassTint);
  mat.alpha = 0.4;
  mat.backFaceCulling = false;
  return mat;
}

/** Vật liệu kim loại dùng cho tay nắm cửa, bản lề, vòi nước... */
export function createHardwareMaterial(scene: Scene): StandardMaterial {
  const mat = baseMaterial(scene, 'hardwareMat');
  mat.diffuseColor = Color3.FromHexString('#c7c9cc');
  mat.specularColor = new Color3(0.65, 0.65, 0.65);
  return mat;
}

/** Cửa gara: hoạ tiết rãnh ngang thay vì màu phẳng, cho chân thực hơn */
export function createGarageDoorMaterial(scene: Scene): StandardMaterial {
  const mat = baseMaterial(scene, 'garageDoorMat');
  const base = '#9aa0a8';
  const size = 256;
  const tex = new DynamicTexture('garageDoorTex', { width: size, height: size }, scene, true);
  const ctx = tex.getContext() as CanvasRenderingContext2D;
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, size, size);
  ctx.strokeStyle = shade(base, -28);
  ctx.lineWidth = 5;
  const rows = 5;
  for (let i = 0; i <= rows; i++) {
    const y = (size / rows) * i;
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(size, y); ctx.stroke();
  }
  tex.update();
  applyTiledTexture(mat, tex, 1, 1);
  mat.specularColor = new Color3(0.35, 0.35, 0.35);
  return mat;
}
