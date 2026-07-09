export type WallPatternId = 'plain' | 'brick' | 'stripes' | 'wainscot';
export type FloorMaterialId = 'tile_light' | 'tile_dark' | 'wood' | 'marble' | 'concrete' | 'carpet';
export type CeilingPatternId = 'plain' | 'panel_grid' | 'wood_beam';
export type DoorMaterialId = 'wood' | 'wood_dark' | 'white_lacquer' | 'metal';
export type WindowFrameMaterialId = 'aluminum' | 'wood' | 'white_pvc';

export interface HouseMaterials {
  wallColor: string;
  wallPattern: WallPatternId;
  /** Ảnh vật liệu quét từ ngoài (data URL), nếu có sẽ thay thế hoạ tiết tường vẽ sẵn */
  wallTextureDataUrl?: string;
  floorMaterial: FloorMaterialId;
  floorColor: string;
  /** Ảnh vật liệu quét từ ngoài (data URL), nếu có sẽ thay thế hoạ tiết nền vẽ sẵn */
  floorTextureDataUrl?: string;
  ceilingColor: string;
  ceilingPattern: CeilingPatternId;
  /** Ảnh vật liệu quét từ ngoài (data URL), nếu có sẽ thay thế hoạ tiết trần vẽ sẵn */
  ceilingTextureDataUrl?: string;
  doorMaterial: DoorMaterialId;
  doorColor: string;
  /** Ảnh vật liệu cửa quét từ ngoài (data URL), nếu có sẽ thay thế màu cửa */
  doorTextureDataUrl?: string;
  windowFrameMaterial: WindowFrameMaterialId;
  /** Ảnh vật liệu khung cửa sổ quét từ ngoài (data URL), nếu có sẽ thay thế màu khung */
  windowFrameTextureDataUrl?: string;
  glassTint: string;
}

export const DEFAULT_MATERIALS: HouseMaterials = {
  wallColor: '#f4f1ea',
  wallPattern: 'plain',
  floorMaterial: 'tile_light',
  floorColor: '#e6dac4',
  ceilingColor: '#ffffff',
  ceilingPattern: 'plain',
  doorMaterial: 'wood',
  doorColor: '#8a5a3a',
  windowFrameMaterial: 'aluminum',
  glassTint: '#bfe3f5',
};

export const WALL_PATTERN_OPTIONS: { id: WallPatternId; label: string }[] = [
  { id: 'plain', label: 'Sơn trơn' },
  { id: 'brick', label: 'Gạch trần (trang trí)' },
  { id: 'stripes', label: 'Kẻ sọc ngang' },
  { id: 'wainscot', label: 'Ốp chân tường' },
];

export const FLOOR_MATERIAL_OPTIONS: { id: FloorMaterialId; label: string; defaultColor: string }[] = [
  { id: 'tile_light', label: 'Gạch men sáng màu', defaultColor: '#e6dac4' },
  { id: 'tile_dark', label: 'Gạch men tối màu', defaultColor: '#6b5d52' },
  { id: 'wood', label: 'Sàn gỗ', defaultColor: '#a9714a' },
  { id: 'marble', label: 'Đá marble', defaultColor: '#eceef2' },
  { id: 'concrete', label: 'Bê tông mài', defaultColor: '#9a9a94' },
  { id: 'carpet', label: 'Thảm trải sàn', defaultColor: '#8f6f6f' },
];

export const CEILING_PATTERN_OPTIONS: { id: CeilingPatternId; label: string }[] = [
  { id: 'plain', label: 'Trần trơn' },
  { id: 'panel_grid', label: 'Trần thả (lưới ô)' },
  { id: 'wood_beam', label: 'Trần dầm gỗ trang trí' },
];

export const DOOR_MATERIAL_OPTIONS: { id: DoorMaterialId; label: string; defaultColor: string }[] = [
  { id: 'wood', label: 'Gỗ tự nhiên', defaultColor: '#8a5a3a' },
  { id: 'wood_dark', label: 'Gỗ sẫm màu', defaultColor: '#4a3222' },
  { id: 'white_lacquer', label: 'Sơn trắng bóng', defaultColor: '#f5f5f5' },
  { id: 'metal', label: 'Thép/nhôm', defaultColor: '#9aa0a8' },
];

export const WINDOW_FRAME_OPTIONS: { id: WindowFrameMaterialId; label: string; color: string }[] = [
  { id: 'aluminum', label: 'Khung nhôm', color: '#c9ccd1' },
  { id: 'wood', label: 'Khung gỗ', color: '#8a5a3a' },
  { id: 'white_pvc', label: 'Khung nhựa lõi thép trắng', color: '#f5f5f5' },
];

export const WALL_COLOR_PRESETS = ['#f4f1ea', '#eef1e4', '#dce8ea', '#f2e2df', '#e2e8f4', '#fff3d6', '#ffffff', '#d8d2c4'];
export const GLASS_TINT_PRESETS = ['#bfe3f5', '#cfd8dc', '#dff0e0', '#f5e6c8', '#2c3e50'];

/** Đảm bảo dữ liệu thiết kế cũ (lưu trước khi có tính năng vật liệu) vẫn mở được bình thường */
export function withDefaultMaterials(materials: Partial<HouseMaterials> | undefined | null): HouseMaterials {
  return { ...DEFAULT_MATERIALS, ...(materials ?? {}) };
}
