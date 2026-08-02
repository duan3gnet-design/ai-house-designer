import type { FurnitureType, OpeningType } from './types';

/** Dữ liệu đính kèm khi kéo 1 model 3D (.glb) từ toolbar (components/AddElementsPanel.tsx) —
 *  đóng gói vào `DragEvent.dataTransfer` dạng JSON, đọc lại lúc thả vào khung 3D
 *  (components/HouseView3D.tsx) để biết nên tạo nội thất hay cửa/cửa sổ/cửa gara MỚI. */
export type ModelDropPayload =
  | { placementMode: 'furniture'; furnitureType: FurnitureType; modelId: string; dataUrl: string }
  | { placementMode: 'opening'; openingType: OpeningType; modelId: string; dataUrl: string };

/** Nơi người dùng vừa thả model vào, đã được HouseView3D tự dò ra bằng cách "bắn tia" (pick)
 *  đúng điểm thả trong khung 3D — 'wall' nếu thả trúng 1 bức tường (dùng để chèn cửa/cửa sổ),
 *  'room' nếu thả trúng sàn 1 phòng (dùng để đặt nội thất, kèm đúng toạ độ x/y đã thả). */
export type ModelDropTarget =
  | { kind: 'wall'; wallId: string; along: number }
  | { kind: 'room'; roomId: string; floor: number; x: number; y: number };
