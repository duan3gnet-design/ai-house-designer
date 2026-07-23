import { useEffect, useRef, type MutableRefObject } from 'react';
import type { Scene, ShadowGenerator, TransformNode } from '@babylonjs/core';
import { loadCustomModel, type ModelVerticalAlign } from '../babylon/customModelLoader';

/** Mô tả 1 vị trí cần nạp model 3D tùy chỉnh — dùng chung cho cả nội thất và cửa ra vào/cửa sổ,
 *  để 2 nơi này luôn xử lý model giống hệt nhau (nạp, co giãn, canh giữa, đăng ký bóng đổ/va chạm). */
export interface CustomModelSlot {
  /** Khoá duy nhất (item.id cho nội thất, wallSegmentId cho cửa/cửa sổ) */
  key: string;
  dataUrl: string;
  targetWidth: number;
  targetHeight: number;
  targetDepth: number;
  verticalAlign: ModelVerticalAlign;
  position: { x: number; y: number; z: number };
  rotationY: number;
  metadata: Record<string, unknown>;
}

interface UseCustomModelSyncParams {
  sceneRef: MutableRefObject<Scene | null>;
  shadowGenRef: MutableRefObject<ShadowGenerator | null>;
  /** Model root (TransformNode) của từng slot đang hiển thị, khoá theo `key` — chia sẻ ra ngoài
   *  để nơi gọi dùng cho việc chọn/tô viền sáng. */
  modelRootsRef: MutableRefObject<Map<string, TransformNode>>;
  slots: CustomModelSlot[];
  /** Tăng dần mỗi khi scene bị dựng lại — dùng để biết khi nào cần nạp lại vào scene mới */
  sceneVersion: number;
  onChanged?: () => void;
}

/**
 * Nạp model 3D tùy chỉnh (.glb) cho 1 danh sách slot bất kỳ — dùng CHUNG cho cả nội thất (xem
 * hooks/useFurnitureSync.ts) và cửa ra vào/cửa sổ (xem hooks/useOpeningModels.ts), để 2 nơi này
 * luôn xử lý model giống hệt nhau: nạp qua babylon/customModelLoader.ts, rồi đăng ký nhận bóng đổ +
 * đổ bóng + va chạm y hệt nhau. Tách hẳn ra 1 chỗ duy nhất để không còn khả năng lệch pha giữa
 * 2 nơi dùng, dù là khác biệt nhỏ nhất.
 */
export function useCustomModelSync(params: UseCustomModelSyncParams): void {
  const { sceneRef, shadowGenRef, modelRootsRef, slots, sceneVersion, onChanged } = params;
  // Ghi nhớ data URL đã dùng để dựng mỗi slot, để biết khi nào cần nạp lại (đổi sang model khác)
  const builtDataUrlRef = useRef<Map<string, string>>(new Map());

  useEffect(() => {
    const scene = sceneRef.current;
    const shadowGen = shadowGenRef.current;
    if (!scene || !shadowGen) return;

    let cancelled = false;

    (async () => {
      const wanted = new Set(slots.map((s) => s.key));

      for (const [key, node] of modelRootsRef.current) {
        if (!wanted.has(key)) {
          node.dispose();
          modelRootsRef.current.delete(key);
          builtDataUrlRef.current.delete(key);
        }
      }

      for (const slot of slots) {
        if (cancelled) return;
        if (builtDataUrlRef.current.get(slot.key) === slot.dataUrl && modelRootsRef.current.has(slot.key)) continue;

        modelRootsRef.current.get(slot.key)?.dispose();

        try {
          const root = await loadCustomModel({
            scene,
            dataUrl: slot.dataUrl,
            name: `model-${slot.key}`,
            targetWidth: slot.targetWidth,
            targetHeight: slot.targetHeight,
            targetDepth: slot.targetDepth,
            verticalAlign: slot.verticalAlign,
            position: slot.position,
            rotationY: slot.rotationY,
            metadata: slot.metadata,
          });
          if (cancelled) {
            root.dispose();
            return;
          }
          // Y hệt cách nội thất đăng ký sau khi nạp (xem hooks/useFurnitureSync.ts) — nhận bóng
          // đổ + đổ bóng + va chạm.
          root.getChildMeshes().forEach((mesh) => {
            mesh.receiveShadows = true;
            shadowGen.addShadowCaster(mesh);
            mesh.checkCollisions = true;
          });
          modelRootsRef.current.set(slot.key, root);
          builtDataUrlRef.current.set(slot.key, slot.dataUrl);
        } catch (err) {
          console.error(`Không thể nạp model 3D tùy chỉnh (${slot.key}):`, err);
        }
      }

      if (!cancelled) onChanged?.();
    })();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slots, sceneVersion]);
}
