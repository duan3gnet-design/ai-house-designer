import type { FurnitureType, OpeningType } from './types';

/** Nhãn tiếng Việt cho từng loại nội thất — dùng chung cho panel sửa (FurnitureEditPanel) và
 *  panel thêm mới (AddElementsPanel), tránh khai trùng 2 nơi. */
export const FURNITURE_LABELS: Record<FurnitureType, string> = {
  bed_double: 'Giường đôi',
  bed_single: 'Giường đơn',
  wardrobe: 'Tủ quần áo',
  sofa: 'Sofa',
  coffee_table: 'Bàn trà',
  tv_unit: 'Kệ tivi',
  dining_table: 'Bàn ăn',
  dining_chair: 'Ghế ăn',
  kitchen_counter: 'Tủ bếp',
  refrigerator: 'Tủ lạnh',
  bathtub: 'Bồn tắm',
  sink: 'Bồn rửa',
  toilet: 'Bồn cầu',
  aquarium: 'Bể cá',
  plant_pot: 'Chậu cây',
  floor_lamp: 'Đèn đứng',
  ceiling_light: 'Đèn trần',
  altar: 'Bàn thờ',
  car: 'Ô tô',
  storage_shelf: 'Kệ để đồ',
};

/** Thứ tự hiển thị trong danh sách chọn thêm nội thất mới */
export const FURNITURE_TYPE_LIST: FurnitureType[] = [
  'sofa', 'coffee_table', 'tv_unit', 'bed_double', 'bed_single', 'wardrobe',
  'dining_table', 'dining_chair', 'kitchen_counter', 'refrigerator',
  'bathtub', 'sink', 'toilet', 'altar', 'aquarium', 'plant_pot',
  'floor_lamp', 'ceiling_light', 'storage_shelf', 'car',
];

/** Nhãn tiếng Việt cho từng loại cửa ra vào/cửa sổ/cửa gara — dùng chung cho panel sửa
 *  (WallOpeningEditPanel) và panel thêm mới (AddElementsPanel). */
export const OPENING_TYPE_LABELS: Record<OpeningType, string> = {
  door: 'Cửa ra vào',
  window: 'Cửa sổ',
  garage_door: 'Cửa gara',
};
