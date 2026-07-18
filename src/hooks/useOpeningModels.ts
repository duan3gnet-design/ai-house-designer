import { useEffect, useRef, type MutableRefObject } from 'react';
import type { Scene, TransformNode } from '@babylonjs/core';
import type { FloorFilter, FloorPlan } from '../shared/types';
import { SLAB_THICKNESS, WALL_THICKNESS, computeFloorLayout, type WallSegment3D } from '../shared/houseGeometry';
import { loadCustomModel } from '../babylon/customModelLoader';

/** Khoảng hở nhỏ trùng với babylon/wallBuilder.ts, để model không bị "chìm" vào mặt tường */
const SEAM_GAP = 0.004;

interface UseOpeningModelsParams {
  sceneRef: MutableRefObject<Scene | null>;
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
 * những đoạn tường có model tùy chỉnh, chỉ giữ lại khung/đà/bậu xung quanh — hook này nạp model
 * và đặt nó vừa khít vào khoảng trống đó, dùng chung babylon/customModelLoader.ts với phần nạp
 * model cho nội thất (xem babylon/furnitureFactory.ts) để 2 nơi luôn xử lý mesh/scale/canh giữa
 * giống hệt nhau — chỉ khác công thức vị trí/xoay vì đây là lắp vào tường chứ không phải đặt
 * trên sàn.
 */
export function useOpeningModels(params: UseOpeningModelsParams): void {
  const {
    sceneRef, openingModelRootsRef, visibleWallSegments, plan, allFloors, floorFilter, sceneVersion, onModelsChanged,
  } = params;
  // Ghi nhớ data URL đã dùng để dựng mỗi model, để biết khi nào cần nạp lại (đổi sang model khác)
  const builtDataUrlRef = useRef<Map<string, string>>(new Map());

  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;

    let cancelled = false;
    const { floorY } = computeFloorLayout(allFloors, floorFilter);
    const overrides = plan.openingOverrides ?? {};

    (async () => {
      const wanted = new Set(
        visibleWallSegments
          .filter((seg) => seg.opening && overrides[seg.id]?.customModelDataUrl)
          .map((seg) => seg.id),
      );

      // Dọn model của những đoạn tường không còn cần custom model nữa (bị xoá, đổi tầng lọc...)
      for (const [id, node] of openingModelRootsRef.current) {
        if (!wanted.has(id)) {
          node.dispose();
          openingModelRootsRef.current.delete(id);
          builtDataUrlRef.current.delete(id);
        }
      }

      for (const seg of visibleWallSegments) {
        if (cancelled) return;
        const dataUrl = overrides[seg.id]?.customModelDataUrl;
        if (!dataUrl || !seg.opening) continue;
        // Model đã dựng đúng data URL này rồi thì giữ nguyên, không nạp lại
        if (builtDataUrlRef.current.get(seg.id) === dataUrl && openingModelRootsRef.current.has(seg.id)) continue;

        openingModelRootsRef.current.get(seg.id)?.dispose();

        try {
          const root = await loadOpeningModel(scene, seg, dataUrl, floorY(seg.floor));
          if (cancelled) {
            root.dispose();
            return;
          }
          openingModelRootsRef.current.set(seg.id, root);
          builtDataUrlRef.current.set(seg.id, dataUrl);
        } catch (err) {
          console.error(`Không thể nạp model 3D tùy chỉnh cho cửa/cửa sổ (${seg.id}):`, err);
        }
      }

      if (!cancelled) onModelsChanged?.();
    })();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plan.openingOverrides, visibleWallSegments, sceneVersion]);
}

/** Tính vị trí/kích thước lỗ mở của 1 đoạn tường rồi gọi babylon/customModelLoader.ts (dùng
 *  chung với nội thất) để nạp model vừa khít vào đó, canh giữa cả 3 chiều, xoay theo đúng góc
 *  tường. */
async function loadOpeningModel(scene: Scene, seg: WallSegment3D, dataUrl: string, floorBaseY: number): Promise<TransformNode> {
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
  const baseY = floorBaseY + SLAB_THICKNESS + SEAM_GAP;

  const targetWidth = Math.max(0.1, opening.width);
  const targetHeight = Math.max(0.1, opening.topHeight - opening.sillHeight);
  const targetDepth = WALL_THICKNESS;

  return loadCustomModel({
    scene,
    dataUrl,
    name: `opening-model-${seg.id}`,
    targetWidth,
    targetHeight,
    targetDepth,
    // Cửa/cửa sổ cần canh giữa theo chiều đứng để nằm giữa khoảng bậu–đỉnh lỗ mở (khác với nội
    // thất — nội thất canh đáy nằm trên sàn).
    verticalAlign: 'center',
    position: { x: midX, y: baseY + opening.sillHeight + targetHeight / 2, z: midZ },
    rotationY: -angle,
    // Gắn metadata giống các mesh tường khác để click chọn/tô viền sáng hoạt động nhất quán
    // (xem babylon/wallBuilder.ts findWallSegmentId, vốn đã đi ngược chuỗi cha để đọc được).
    metadata: { wallSegmentId: seg.id },
  });
}
