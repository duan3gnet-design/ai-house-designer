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
}

export type { HouseMaterials } from './materials';
