import { useEffect, type MutableRefObject } from 'react';
import type { Scene, ShadowGenerator, TransformNode } from '@babylonjs/core';
import type { FloorFilter, FurnitureItem } from '../shared/types';
import { SLAB_THICKNESS, WALL_HEIGHT, computeFloorLayout } from '../shared/houseGeometry';
import { buildFurnitureItem, loadCustomFurnitureModel } from '../babylon/furnitureFactory';

interface UseFurnitureSyncParams {
  sceneRef: MutableRefObject<Scene | null>;
  shadowGenRef: MutableRefObject<ShadowGenerator | null>;
  furnitureRootsRef: MutableRefObject<Map<string, TransformNode>>;
  /** Ghi nhớ chính xác object FurnitureItem đã dùng để dựng mỗi node hiện có, để so sánh tham
   *  chiếu — món đồ không đổi gì thì giữ nguyên node, không xoá dựng lại. */
  builtFurnitureItemRef: MutableRefObject<Map<string, FurnitureItem>>;
  furniture: FurnitureItem[];
  planId: string;
  showFurniture: boolean;
  floorFilter: FloorFilter;
  allFloors: number[];
  /** Tăng dần mỗi khi scene (kiến trúc) bị dựng lại — dùng để biết khi nào cần dựng lại nội thất
   *  vào scene mới, xem giải thích ở nơi khai báo trong HouseView3D.tsx. */
  sceneVersion: number;
}

/**
 * Đồng bộ nội thất (Babylon TransformNode) với danh sách `furniture` — chạy trên cùng 1 scene/camera
 * đã dựng sẵn từ `buildHouseScene`. Chỉ xoá + dựng lại đúng những món đồ THẬT SỰ thay đổi (so sánh
 * tham chiếu object) — store giữ nguyên tham chiếu cho các món không bị sửa, nên các món đó giữ
 * nguyên node hiện có, không bị xoá dựng lại mỗi khi chỉ 1 món đồ khác thay đổi.
 */
export function useFurnitureSync(params: UseFurnitureSyncParams): void {
  const {
    sceneRef, shadowGenRef, furnitureRootsRef, builtFurnitureItemRef,
    furniture, planId, showFurniture, floorFilter, allFloors, sceneVersion,
  } = params;

  useEffect(() => {
    const scene = sceneRef.current;
    const shadowGen = shadowGenRef.current;
    if (!scene || !shadowGen) return;

    let cancelled = false;

    (async () => {
      const { visibleFloors, floorY } = computeFloorLayout(allFloors, floorFilter);
      const visibleItems = showFurniture ? furniture.filter((i) => visibleFloors.includes(i.floor)) : [];
      const visibleIds = new Set(visibleItems.map((i) => i.id));

      // Xoá những món không còn hiển thị (bị xoá khỏi thiết kế, đổi tầng lọc, hoặc tắt hiện nội thất)
      for (const [id, node] of furnitureRootsRef.current) {
        if (!visibleIds.has(id)) {
          node.dispose();
          furnitureRootsRef.current.delete(id);
          builtFurnitureItemRef.current.delete(id);
        }
      }

      for (const item of visibleItems) {
        if (cancelled) return;

        // Món đồ không đổi gì (cùng tham chiếu object) và vẫn còn node — giữ nguyên, không đụng tới
        if (builtFurnitureItemRef.current.get(item.id) === item && furnitureRootsRef.current.has(item.id)) {
          continue;
        }

        // Món này mới xuất hiện hoặc vừa bị sửa — xoá node cũ (nếu có) rồi dựng lại riêng món này
        furnitureRootsRef.current.get(item.id)?.dispose();

        // Đèn trần treo sát trần nhà; các món còn lại đặt trên mặt sàn
        const baseY = item.type === 'ceiling_light'
          ? floorY(item.floor) + SLAB_THICKNESS + WALL_HEIGHT - 0.08
          : floorY(item.floor) + SLAB_THICKNESS;

        let node: TransformNode;
        if (item.customModelDataUrl) {
          try {
            node = await loadCustomFurnitureModel(scene, item, baseY);
          } catch (err) {
            console.error(`Không thể nạp model 3D tuỳ chỉnh cho món đồ ${item.id}, dùng hình khối mặc định thay thế:`, err);
            node = buildFurnitureItem(scene, item, baseY);
          }
        } else {
          node = buildFurnitureItem(scene, item, baseY);
        }

        if (cancelled) {
          node.dispose();
          return;
        }
        furnitureRootsRef.current.set(item.id, node);
        builtFurnitureItemRef.current.set(item.id, item);
        node.getChildMeshes().forEach((mesh) => {
          mesh.receiveShadows = true;
          shadowGen.addShadowCaster(mesh);
          // Va chạm để khi tham quan (walkthrough) không đi xuyên qua bàn/ghế/tủ...
          mesh.checkCollisions = true;
        });
      }
    })();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [furniture, showFurniture, floorFilter, allFloors, planId, sceneVersion]);
}
