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

// ---------- Tường ----------

export function createWallMaterial(scene: Scene, materials: HouseMaterials): StandardMaterial {
  const mat = baseMaterial(scene, `wallMat-${materials.wallPattern}-${materials.wallColor}`);
  if (materials.wallPattern === 'plain') {
    mat.diffuseColor = Color3.FromHexString(materials.wallColor);
  } else {
    const tex = drawWallPatternTexture(scene, materials.wallPattern, materials.wallColor);
    applyTiledTexture(mat, tex, 4, 2);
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
  }

  tex.update();
  return tex;
}

// ---------- Nền nhà ----------

export function createFloorMaterial(scene: Scene, materials: HouseMaterials): StandardMaterial {
  const mat = baseMaterial(scene, `floorMat-${materials.floorMaterial}-${materials.floorColor}`);
  const tex = drawFloorTexture(scene, materials.floorMaterial, materials.floorColor);
  if (tex) {
    applyTiledTexture(mat, tex, 6, 6);
  } else {
    mat.diffuseColor = Color3.FromHexString(materials.floorColor);
  }

  if (materials.floorMaterial === 'marble') mat.specularColor = new Color3(0.45, 0.45, 0.45);
  else if (materials.floorMaterial === 'carpet') mat.specularColor = new Color3(0, 0, 0);

  return mat;
}

function drawFloorTexture(scene: Scene, id: HouseMaterials['floorMaterial'], baseColor: string): DynamicTexture | null {
  const size = 256;

  if (id === 'tile_light' || id === 'tile_dark') {
    const tex = new DynamicTexture(`floorTex-${id}-${baseColor}`, { width: size, height: size }, scene, true);
    const ctx = tex.getContext() as CanvasRenderingContext2D;
    ctx.fillStyle = baseColor;
    ctx.fillRect(0, 0, size, size);
    ctx.strokeStyle = shade(baseColor, -22);
    ctx.lineWidth = 4;
    const cell = size / 4;
    for (let i = 0; i <= 4; i++) {
      ctx.beginPath(); ctx.moveTo(i * cell, 0); ctx.lineTo(i * cell, size); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, i * cell); ctx.lineTo(size, i * cell); ctx.stroke();
    }
    tex.update();
    return tex;
  }

  if (id === 'wood') {
    const tex = new DynamicTexture(`floorTex-wood-${baseColor}`, { width: size, height: size }, scene, true);
    const ctx = tex.getContext() as CanvasRenderingContext2D;
    ctx.fillStyle = baseColor;
    ctx.fillRect(0, 0, size, size);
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
    tex.update();
    return tex;
  }

  return null; // marble / concrete / carpet: màu trơn là đủ chân thực cho mô hình sơ bộ
}

// ---------- Trần nhà ----------

export function createCeilingMaterial(scene: Scene, materials: HouseMaterials): StandardMaterial {
  const mat = baseMaterial(scene, `ceilingMat-${materials.ceilingPattern}-${materials.ceilingColor}`);
  if (materials.ceilingPattern === 'plain') {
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

// ---------- Cửa ra vào & khung cửa sổ ----------

const DOOR_SPECULAR: Record<DoorMaterialId, number> = {
  wood: 0.08,
  wood_dark: 0.08,
  white_lacquer: 0.55,
  metal: 0.75,
};

export function createDoorMaterial(scene: Scene, materials: HouseMaterials): StandardMaterial {
  const mat = baseMaterial(scene, `doorMat-${materials.doorMaterial}-${materials.doorColor}`);
  mat.diffuseColor = Color3.FromHexString(materials.doorColor);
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
  const color = FRAME_COLORS[materials.windowFrameMaterial] ?? '#c9ccd1';
  const mat = baseMaterial(scene, `frameMat-${materials.windowFrameMaterial}`);
  mat.diffuseColor = Color3.FromHexString(color);
  return mat;
}

export function createGlassMaterial(scene: Scene, materials: HouseMaterials): StandardMaterial {
  const mat = baseMaterial(scene, `glassMat-${materials.glassTint}`);
  mat.diffuseColor = Color3.FromHexString(materials.glassTint);
  mat.alpha = 0.4;
  mat.backFaceCulling = false;
  return mat;
}
