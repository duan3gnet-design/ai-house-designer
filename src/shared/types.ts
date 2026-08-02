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

/** Bộ phận thiết kế: nội thất. Là 1 trong 3 kiểu con của DesignElement (xem bên dưới). */
export interface FurnitureItem {
  id: string;
  kind: 'furniture';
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

/** Bộ phận thiết kế: 1 đoạn tường đặc, không mang thông tin lỗ mở — cửa/cửa sổ là bộ phận
 *  ĐỘC LẬP (xem OpeningElement), không còn "cắt lỗ" vào tường lúc dựng hình nữa. Khoảng trống
 *  nơi có cửa/cửa sổ đơn giản là không có đoạn tường nào ở đó. */
export interface WallElement {
  id: string;
  kind: 'wall';
  floor: number;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export type OpeningType = 'door' | 'window' | 'garage_door';

/** Bộ phận thiết kế: cửa ra vào / cửa sổ / cửa gara — vị trí (x, y, góc xoay) độc lập, không
 *  ràng buộc với bất kỳ đoạn tường nào; tự dựng đủ khung/đà/bậu + kính hoặc cánh cửa. */
export interface OpeningElement {
  id: string;
  kind: OpeningType;
  floor: number;
  /** Tâm lỗ mở theo trục X (mét) */
  x: number;
  /** Tâm lỗ mở theo trục Y */
  y: number;
  /** Góc xoay quanh trục đứng, tính bằng độ (theo hướng đoạn tường lúc sinh ra) */
  rotationDeg: number;
  width: number;
  sillHeight: number;
  topHeight: number;
  /** Model 3D thật (.glb, dạng data URL) thay cho hình khối thủ tục mặc định */
  customModelDataUrl?: string;
  /** Toạ độ 2 đầu của đoạn tường GỐC (trước khi cắt thành trái/phải + lỗ mở) mà lỗ mở này thuộc
   *  về — CHỈ có với lỗ mở được sinh tự động từ bố cục phòng (xem shared/designElements.ts).
   *  Dùng để khi người dùng sửa vị trí/chiều rộng lỗ mở, tự dựng lại đúng 2 đoạn tường trái/phải
   *  sao cho "lỗ" trong tường luôn khớp với cửa/cửa sổ, thay vì lỗ ở nguyên chỗ cũ trong khi cửa
   *  đã di chuyển sang vị trí khác (xem store/useDesignStore.ts -> updateElement). */
  wallRunX1?: number;
  wallRunY1?: number;
  wallRunX2?: number;
  wallRunY2?: number;
}

/** 1 bộ phận bất kỳ của thiết kế 3D: tường, cửa/cửa sổ, hoặc nội thất — phân biệt bằng `kind`.
 *  Mỗi khi sửa 1 bộ phận, chỉ đúng bộ phận đó được dựng lại trong khung 3D (xem
 *  hooks/useDesignElementsSync.ts), không đụng tới các bộ phận khác. */
export type DesignElement = FurnitureItem | WallElement | OpeningElement;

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
  /** Toàn bộ bộ phận thiết kế 3D: tường + cửa ra vào/cửa sổ + nội thất, sinh 1 lần khi tạo thiết
   *  kế (tường/cửa theo bố cục phòng, nội thất theo từng loại phòng) rồi lưu lại — không tính
   *  lại từ đầu mỗi lần render. */
  elements: DesignElement[];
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

/** Phân loại 1 model trong thư viện — gán lúc lưu (tạo mới bằng AI hoặc tải file .glb),
 *  dùng để LỌC danh sách model theo đúng loại đang chọn ở toolbar thêm mới (xem
 *  components/AddElementsPanel.tsx). */
export type LibraryModelCategory =
  | { kind: 'furniture'; furnitureType: FurnitureType }
  | { kind: 'opening'; openingType: OpeningType };

/** 1 model 3D (.glb) đã từng được AI dựng từ 1 ảnh, lưu lại để dùng lại không cần gọi API tạo mới tốn thời gian/credit */
export interface LibraryModelEntry {
  id: string;
  /** Tên gợi nhớ, lấy theo tên file ảnh gốc dùng để dựng model */
  name: string;
  /** Data URL dạng "data:model/gltf-binary;base64,..." */
  dataUrl: string;
  /** Ảnh đại diện (data URL) hiển thị trong danh sách chọn thay vì tên file: là ảnh gốc dùng để
   *  dựng model (nếu tạo bằng AI), hoặc ảnh chụp nhanh (snapshot) khung xem trước 3D (nếu tải file
   *  .glb có sẵn) — được gán ngay sau khi xem trước lần đầu, có thể chưa có ngay lúc mới thêm */
  thumbnailDataUrl?: string;
  /** Phân loại (tùy chọn) — model tạo/tải trước khi có tính năng này sẽ không có, vẫn
   *  hiển thị ở mọi bộ lọc (xem AddElementsPanel.tsx). */
  category?: LibraryModelCategory;
  createdAt: string;
}

export type { HouseMaterials } from './materials';

/** Bộ lọc tầng hiển thị trong khung 3D: 'all' = tất cả tầng xếp chồng lên nhau, số = chỉ 1 tầng đó */
export type FloorFilter = 'all' | number;
