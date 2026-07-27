import { useEffect, type MutableRefObject } from 'react';
import { TransformNode, type Mesh, type Scene, type ShadowGenerator } from '@babylonjs/core';
import type { DesignElement, FloorFilter } from '../shared/types';
import { SLAB_THICKNESS, WALL_HEIGHT, WALL_THICKNESS, computeFloorLayout } from '../shared/houseGeometry';
import { buildWallElement, SEAM_GAP } from '../babylon/wallElementBuilder';
import { buildOpeningElement, buildOpeningWallInfill, type OpeningMaterials } from '../babylon/openingElementBuilder';
import { buildFurnitureItem, loadCustomFurnitureModel } from '../babylon/furnitureFactory';
import { loadCustomModel } from '../babylon/customModelLoader';
import type { SceneMaterials } from '../babylon/houseSceneBuilder';

/** Node đại diện cho 1 bộ phận đã dựng — Mesh cho tường (1 khối đơn giản), TransformNode cho
 *  cửa/cửa sổ (bọc nhiều mesh khung/kính/cánh cửa) và nội thất. */
type BuiltNode = TransformNode | Mesh;

interface UseDesignElementsSyncParams {
  sceneRef: MutableRefObject<Scene | null>;
  shadowGenRef: MutableRefObject<ShadowGenerator | null>;
  materialsRef: MutableRefObject<SceneMaterials | null>;
  /** Node của từng bộ phận đang hiển thị, khoá theo id — dùng cho việc chọn/tô viền sáng */
  elementRootsRef: MutableRefObject<Map<string, BuiltNode>>;
  /** Ghi nhớ chính xác object DesignElement đã dùng để dựng mỗi node, để so sánh tham chiếu —
   *  bộ phận không đổi gì thì giữ nguyên node, không dựng lại. */
  builtElementRef: MutableRefObject<Map<string, DesignElement>>;
  elements: DesignElement[];
  showFurniture: boolean;
  floorFilter: FloorFilter;
  allFloors: number[];
  /** Tăng dần mỗi khi "khung xương" scene bị dựng lại (đổi bố cục phòng/tầng/vật liệu/mái/trần/
   *  độ trong suốt tường) — dùng để biết khi nào cần dựng lại TOÀN BỘ bộ phận vào scene mới. */
  sceneVersion: number;
}

/**
 * Đồng bộ TOÀN BỘ bộ phận thiết kế (tường, cửa ra vào/cửa sổ, nội thất — plan.elements) với
 * scene 3D đã dựng sẵn "khung xương" (xem babylon/houseSceneBuilder.ts). Đây là hook DUY NHẤT xử
 * lý cả 3 loại bộ phận, thay cho 2 hook riêng biệt trước đây (useFurnitureSync + useOpeningModels)
 * — nhờ vậy cả 3 loại luôn được xử lý (nhận bóng đổ, đổ bóng, va chạm, model 3D tùy chỉnh...)
 * giống hệt nhau, không còn khả năng lệch pha.
 *
 * Chỉ dựng lại đúng bộ phận THẬT SỰ thay đổi (so sánh tham chiếu object) — sửa 1 cái cửa không
 * đụng tới bất kỳ bộ phận nào khác, kể cả khi phải dựng lại toàn bộ khung xương (đổi vật liệu,
 * bật/tắt mái...) thì chỉ đúng những bộ phận có thay đổi tham chiếu mới bị dựng lại.
 */
export function useDesignElementsSync(params: UseDesignElementsSyncParams): void {
  const {
    sceneRef, shadowGenRef, materialsRef, elementRootsRef, builtElementRef,
    elements, showFurniture, floorFilter, allFloors, sceneVersion,
  } = params;

  useEffect(() => {
    const scene = sceneRef.current;
    const shadowGen = shadowGenRef.current;
    const materials = materialsRef.current;
    if (!scene || !shadowGen || !materials) return;

    let cancelled = false;

    (async () => {
      const { visibleFloors, floorY } = computeFloorLayout(allFloors, floorFilter);
      const visibleElements = elements.filter((el) => {
        if (!visibleFloors.includes(el.floor)) return false;
        if (el.kind === 'furniture' && !showFurniture) return false;
        return true;
      });
      const visibleIds = new Set(visibleElements.map((el) => el.id));

      // Xoá những bộ phận không còn hiển thị (bị xoá khỏi thiết kế, đổi tầng lọc, tắt hiện nội thất...)
      for (const [id, node] of elementRootsRef.current) {
        if (!visibleIds.has(id)) {
          node.dispose();
          elementRootsRef.current.delete(id);
          builtElementRef.current.delete(id);
        }
      }

      const openingMats: OpeningMaterials = {
        glassMat: materials.glassMat, doorMat: materials.doorMat, doorPanelMat: materials.doorPanelMat,
        frameMat: materials.frameMat, wallMat: materials.wallMat, hardwareMat: materials.hardwareMat,
        garageDoorMat: materials.garageDoorMat, shadowGen, castShadow: materials.castShadow,
      };

      for (const el of visibleElements) {
        if (cancelled) return;

        // Bộ phận không đổi gì (cùng tham chiếu object) và vẫn còn node — giữ nguyên, không đụng tới
        if (builtElementRef.current.get(el.id) === el && elementRootsRef.current.has(el.id)) continue;

        // Bộ phận này mới xuất hiện hoặc vừa bị sửa — xoá node cũ (nếu có) rồi dựng lại riêng nó
        elementRootsRef.current.get(el.id)?.dispose();

        const floorBaseY = floorY(el.floor);
        let node: BuiltNode | null = null;

        if (el.kind === 'wall') {
          const mesh = buildWallElement(scene, el, floorBaseY, materials.wallMat);
          if (mesh && materials.castShadow) shadowGen.addShadowCaster(mesh);
          node = mesh;
        } else if (el.kind === 'furniture') {
          const itemBaseY = el.type === 'ceiling_light'
            ? floorBaseY + SLAB_THICKNESS + WALL_HEIGHT - 0.08
            : floorBaseY + SLAB_THICKNESS;

          if (el.customModelDataUrl) {
            try {
              node = await loadCustomFurnitureModel(scene, el, itemBaseY);
            } catch (err) {
              console.error(`Không thể nạp model 3D tùy chỉnh cho món đồ ${el.id}, dùng hình khối mặc định thay thế:`, err);
              node = buildFurnitureItem(scene, el, itemBaseY);
            }
          } else {
            node = buildFurnitureItem(scene, el, itemBaseY);
          }
          if (cancelled) { node.dispose(); return; }
          node.getChildMeshes().forEach((mesh) => {
            mesh.receiveShadows = true;
            shadowGen.addShadowCaster(mesh);
            mesh.checkCollisions = true;
          });
        } else {
          // door | window | garage_door
          const wrapper = new TransformNode(`opening-${el.id}-wrapper`, scene);

          // Đà trên/bậu dưới (phần TƯỜNG bao quanh lỗ mở) — luôn dựng cho MỌI lỗ mở, kể cả khi
          // dùng model 3D tùy chỉnh cho cánh cửa/kính bên dưới, vì model đó chỉ thay phần
          // cánh/kính chứ không thay được phần tường trên/dưới lỗ mở.
          const infillMeshes = buildOpeningWallInfill(scene, el, floorBaseY, materials.wallMat, shadowGen, materials.castShadow);
          infillMeshes.forEach((m) => { m.parent = wrapper; });

          let contentNode: BuiltNode | null = null;
          if (el.customModelDataUrl) {
            try {
              const targetHeight = Math.max(0.1, el.topHeight - el.sillHeight);
              const baseY = floorBaseY + SLAB_THICKNESS + SEAM_GAP;
              const angleRad = (el.rotationDeg * Math.PI) / 180;
              contentNode = await loadCustomModel({
                scene,
                dataUrl: el.customModelDataUrl,
                name: `opening-${el.id}`,
                targetWidth: Math.max(0.1, el.width),
                targetHeight,
                targetDepth: WALL_THICKNESS,
                verticalAlign: 'center',
                position: { x: el.x, y: baseY + el.sillHeight + targetHeight / 2, z: el.y },
                rotationY: -angleRad,
                metadata: { elementId: el.id, elementKind: el.kind },
              });
            } catch (err) {
              console.error(`Không thể nạp model 3D tùy chỉnh cho cửa/cửa sổ ${el.id}, dùng hình khối mặc định thay thế:`, err);
            }
          }

          if (contentNode) {
            if (cancelled) { contentNode.dispose(); wrapper.dispose(); return; }
            contentNode.parent = wrapper;
            contentNode.getChildMeshes().forEach((mesh) => {
              mesh.receiveShadows = true;
              shadowGen.addShadowCaster(mesh);
              mesh.checkCollisions = true;
            });
          } else {
            const meshes = buildOpeningElement(scene, el, floorBaseY, openingMats);
            meshes.forEach((m) => { m.parent = wrapper; });
          }
          node = wrapper;
        }

        if (!node) continue;
        if (cancelled) { node.dispose(); return; }

        elementRootsRef.current.set(el.id, node);
        builtElementRef.current.set(el.id, el);
      }
    })();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [elements, showFurniture, floorFilter, allFloors, sceneVersion]);
}
