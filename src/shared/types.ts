// Các kiểu dữ liệu dùng chung giữa main process (Electron) và renderer (React)
import type { HouseMaterials } from './materials';

export type RoomType =
  | 'living_room'
  | 'kitchen'
  | 'bedroom'
  | 'bathroom'
  | 'dining_room'
  | 'garage'
  | 'balcony'
  | 'stairs'
  | 'hallway'
  | 'yard'
  | 'worship_room'
  | 'storage'
  | 'other';

export interface RoomSpec {
  id: string;
  name: string;
  type: RoomType;
  /** Tầng, bắt đầu từ 1 */
  floor: number;
  /** Toạ độ góc trên-trái của phòng, tính bằng mét, gốc (0,0) là góc trên-trái khu đất */
  x: number;
  y: number;
  /** Kích thước phòng, tính bằng mét */
  width: number;
  height: number;
  notes?: string;
}

export interface FloorPlanRequest {
  /** Chiều ngang khu đất (m) */
  landWidth: number;
  /** Chiều sâu khu đất (m) */
  landLength: number;
  floors: number;
  bedrooms: number;
  bathrooms: number;
  style: string;
  direction?: string;
  budget?: string;
  additionalRequirements?: string;
}

export type FurnitureType =
  | 'bed_double'
  | 'bed_single'
  | 'wardrobe'
  | 'sofa'
  | 'coffee_table'
  | 'tv_unit'
  | 'dining_table'
  | 'dining_chair'
  | 'kitchen_counter'
  | 'refrigerator'
  | 'bathtub'
  | 'sink'
  | 'toilet'
  | 'aquarium'
  | 'plant_pot'
  | 'floor_lamp'
  | 'ceiling_light'
  | 'altar'
  | 'car'
  | 'storage_shelf';

export interface FurnitureItem {
  id: string;
  type: FurnitureType;
  /** id của phòng chứa món đồ này */
  roomId: string;
  floor: number;
  /** Tâm món đồ theo trục X (mét, hệ toạ độ mặt bằng) */
  x: number;
  /** Tâm món đồ theo trục Y */
  y: number;
  /** Kích thước theo trục cục bộ X, TRƯỚC khi xoay */
  width: number;
  /** Kích thước theo trục cục bộ Y, TRƯỚC khi xoay */
  depth: number;
  height: number;
  /** Góc xoay quanh trục đứng, tính bằng độ */
  rotationDeg: number;
  /** Ảnh vật liệu/nội thất quét từ ngoài (data URL), nếu có sẽ áp làm texture cho món đồ này */
  customTextureDataUrl?: string;
  /** Model 3D thật (.glb, dạng data URL) do AI (Hyper3D Rodin) dựng từ 1 ảnh chụp món đồ này; nếu có sẽ thay thế hình khối mặc định */
  customModelDataUrl?: string;
}

export interface FloorPlan {
  id: string;
  createdAt: string;
  title: string;
  landWidth: number;
  landLength: number;
  floors: number;
  style: string;
  direction?: string;
  totalBuildAreaM2: number;
  rooms: RoomSpec[];
  designNotes: string;
  rawRequest: FloorPlanRequest;
  /** Vật liệu, hoạ tiết, màu sơn tường/nền/trần/cửa/cửa sổ áp dụng cho phối cảnh 3D */
  materials: HouseMaterials;
  /** Nội thất (giường, sofa, tivi, bồn tắm, bể cá, cây cảnh, đèn...) tự sinh theo từng phòng */
  furniture: FurnitureItem[];
  /** Tùy chỉnh do người dùng thực hiện cho cửa ra vào/cửa sổ/cửa gara — ghi đè lên kết quả tự
   *  động sinh theo bố cục phòng. Khoá theo id đoạn tường (xem shared/houseGeometry.ts). */
  openingOverrides?: Record<string, OpeningOverride>;
}

export interface FloorPlanSummary {
  id: string;
  createdAt: string;
  title: string;
  landWidth: number;
  landLength: number;
  floors: number;
}

export interface AppSettings {
  hasApiKey: boolean;
  model: string;
  /** Đã cấu hình API key của Hyper3D Rodin (dùng để dựng model 3D từ ảnh) hay chưa */
  hasHyper3dApiKey: boolean;
}

/** 1 ảnh vật liệu / nội thất đã từng được người dùng chọn, lưu lại để dùng lại không cần chọn lại từ máy */
export interface LibraryImageEntry {
  /** Hash nội dung ảnh, dùng để tránh lưu trùng khi người dùng chọn lại cùng 1 ảnh */
  id: string;
  fileName: string;
  dataUrl: string;
  createdAt: string;
}

/** 1 model 3D (.glb) đã từng được AI dựng từ 1 ảnh, lưu lại để dùng lại không cần gọi API tạo mới tốn thời gian/credit */
export interface LibraryModelEntry {
  id: string;
  /** Tên gợi nhớ, lấy theo tên file ảnh gốc dùng để dựng model */
  name: string;
  /** Data URL dạng "data:model/gltf-binary;base64,..." */
  dataUrl: string;
  createdAt: string;
}

export type { HouseMaterials } from './materials';

/** Bộ lọc tầng hiển thị trong khung 3D: 'all' = tất cả tầng xếp chồng lên nhau, số = chỉ 1 tầng đó */
export type FloorFilter = 'all' | number;

export type OpeningType = 'door' | 'window' | 'garage_door';

/** Tùy chỉnh do người dùng thực hiện cho 1 lỗ mở (cửa ra vào/cửa sổ/cửa gara) trên 1 đoạn
 *  tường cụ thể — ghi đè lên kết quả tự động sinh theo bố cục phòng. Mỗi đoạn tường tối đa 1
 *  lỗ mở. */
export interface OpeningOverride {
  /** true = ẩn hẳn lỗ mở này (dù mặc định tự sinh có cửa/cửa sổ ở đây) */
  removed?: boolean;
  type?: OpeningType;
  /** Vị trí bắt đầu lỗ mở, đo dọc theo tường (m) */
  offset?: number;
  width?: number;
  sillHeight?: number;
  topHeight?: number;
  /** Model 3D thật (.glb, dạng data URL) thay cho hình khối thủ tục mặc định cho cửa/cửa sổ này */
  customModelDataUrl?: string;
}

