import { useMemo, type MutableRefObject } from 'react';
import type { Scene, ShadowGenerator, TransformNode } from '@babylonjs/core';
import type { FloorFilter, FloorPlan } from '../shared/types';
import { SLAB_THICKNESS, WALL_THICKNESS, computeFloorLayout, type WallSegment3D } from '../shared/houseGeometry';
import { useCustomModelSync, type CustomModelSlot } from './useCustomModelSync';

/** Khoảng hở nhỏ trùng với babylon/wallBuilder.ts, để model không bị "chìm" vào mặt tường */
const SEAM_GAP = 0.004;

interface UseOpeningModelsParams {
  sceneRef: MutableRefObject<Scene | null>;
  shadowGenRef: MutableRefObject<ShadowGenerator | null>;
  /** Model root (TransformNode) của từng đoạn tường đang dùng model 3D tùy chỉnh, khoá theo id
   *  đoạn tường — chia sẻ với HouseView3D.tsx để tô viền sáng khi được chọn. */
  openingModelRootsRef: MutableRefObject<Map<string, TransformNode>>;
  /** Toàn bộ đoạn tường đang hiển thị (đã áp override), lấy từ buildHouseScene */
  visibleWallSegments: WallSegment3D[];
  plan: FloorPlan;
  allFloors: number[];
  floorFilter: FloorFilter;
  /** Tăng dần mỗi khi scene (kiến trúc) bị dựng lại — dùng để biết khi nào cần nạp lại vào scene mới */
  sceneVersion: number;
  /** Gọi sau khi nạp/xoá xong model — dùng để làm mới hiệu ứng viền sáng nếu đoạn tường đó đang được chọn */
  onModelsChanged?: () => void;
}

/**
 * Nạp model 3D tùy chỉnh (.glb) cho cửa ra vào/cửa sổ mà người dùng đã chọn — thay cho hình khối
 * thủ tục mặc định. babylon/wallBuilder.ts đã tự bỏ qua phần "lấp đầy" lỗ mở (kính/cánh cửa) cho
 * những đoạn tường có model tùy chỉnh, chỉ giữ lại khung/đà/bậu xung quanh. Việc nạp thật sự dùng
 * chung hooks/useCustomModelSync.ts với nội thất (xem hooks/useFurnitureSync.ts), để 2 nơi luôn xử
 * lý model giống hệt nhau — chỉ khác công thức tính vị trí/kích thước lỗ mở dưới đây.
 */
export function useOpeningModels(params: UseOpeningModelsParams): void {
  const {
    sceneRef, shadowGenRef, openingModelRootsRef, visibleWallSegments, plan, allFloors, floorFilter, sceneVersion, onModelsChanged,
  } = params;

  const slots = useMemo<CustomModelSlot[]>(() => {
    const { floorY } = computeFloorLayout(allFloors, floorFilter);
    const overrides = plan.openingOverrides ?? {};

    return visibleWallSegments
      .filter((seg) => seg.opening && overrides[seg.id]?.customModelDataUrl)
      .map((seg) => {
        const opening = seg.opening!;
        const dx = seg.x2 - seg.x1;
        const dy = seg.y2 - seg.y1;
        const rawLength = Math.hypot(dx, dy);
        const angle = Math.atan2(dy, dx);
        const dirX = dx / rawLength;
        const dirY = dy / rawLength;
        const mid = opening.offset + opening.width / 2;
        const midX = seg.x1 + dirX * mid;
        const midZ = seg.y1 + dirY * mid;
        const baseY = floorY(seg.floor) + SLAB_THICKNESS + SEAM_GAP;
        const targetWidth = Math.max(0.1, opening.width);
        const targetHeight = Math.max(0.1, opening.topHeight - opening.sillHeight);

        return {
          key: seg.id,
          dataUrl: overrides[seg.id]!.customModelDataUrl!,
          targetWidth,
          targetHeight,
          targetDepth: WALL_THICKNESS,
          // Cửa/cửa sổ cần canh giữa theo chiều đứng để nằm giữa khoảng bậu–đỉnh lỗ mở (khác với
          // nội thất — nội thất canh đáy nằm trên sàn).
          verticalAlign: 'center' as const,
          position: { x: midX, y: baseY + opening.sillHeight + targetHeight / 2, z: midZ },
          rotationY: -angle,
          // Gắn metadata giống các mesh tường khác để click chọn/tô viền sáng hoạt động nhất quán
          // (xem babylon/wallBuilder.ts findWallSegmentId, vốn đã đi ngược chuỗi cha để đọc được).
          metadata: { wallSegmentId: seg.id },
        };
      });
  }, [visibleWallSegments, plan.openingOverrides, allFloors, floorFilter]);

  useCustomModelSync({
    sceneRef, shadowGenRef, modelRootsRef: openingModelRootsRef, slots, sceneVersion, onChanged: onModelsChanged,
  });
}
