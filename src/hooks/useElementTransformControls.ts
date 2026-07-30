import { useEffect, type MutableRefObject } from 'react';
import type { ArcRotateCamera, Mesh, Scene, TransformNode } from '@babylonjs/core';
import type { DesignElement, FloorFilter } from '../shared/types';
import { computeFloorLayout } from '../shared/houseGeometry';
import { attachElementTransformControls } from '../babylon/transformGizmo';
import { useDesignStore } from '../store/useDesignStore';

interface UseElementTransformControlsParams {
  sceneRef: MutableRefObject<Scene | null>;
  cameraRef: MutableRefObject<ArcRotateCamera | null>;
  elementRootsRef: MutableRefObject<Map<string, TransformNode | Mesh>>;
  builtElementRef: MutableRefObject<Map<string, DesignElement>>;
  /** id bộ phận đang được chọn để hiển thị tay cầm kéo-thả/xoay, null nếu chưa chọn gì */
  selectedElementId: string | null;
  allFloors: number[];
  floorFilter: FloorFilter;
  /** Có mặt trong deps để gắn lại điều khiển đúng vào node MỚI mỗi khi bộ phận được dựng lại
   *  (sửa qua panel, đổi tầng lọc, dựng lại khung xương scene...) */
  elements: DesignElement[];
  sceneVersion: number;
  /** Tắt hẳn khi đang ở chế độ tham quan nhà — không cho kéo/xoay lúc đó */
  walkthroughActive: boolean;
}

/**
 * Gắn tay cầm kéo-thả (đổi vị trí X/Y) + xoay (đổi rotationDeg) trực tiếp trong khung 3D cho
 * bộ phận thiết kế đang được CHỌN — chỉ áp dụng cho nội thất và cửa ra vào/cửa sổ/cửa gara
 * (tường không có vị trí/góc xoay riêng để sửa, xem babylon/transformGizmo.ts). Đây là 1 hook
 * TÁCH RIÊNG khỏi hooks/useDesignElementsSync.ts vì nó chỉ cần quan tâm tới ĐÚNG 1 bộ phận đang
 * chọn, không phải toàn bộ — đổi lựa chọn không làm dựng lại bất kỳ mesh nào, chỉ gắn/gỡ tay cầm.
 */
export function useElementTransformControls(params: UseElementTransformControlsParams): void {
  const {
    sceneRef, cameraRef, elementRootsRef, builtElementRef,
    selectedElementId, allFloors, floorFilter, elements, sceneVersion, walkthroughActive,
  } = params;
  const updateElement = useDesignStore((s) => s.updateElement);

  useEffect(() => {
    const scene = sceneRef.current;
    const camera = cameraRef.current;
    if (!scene || !camera || !selectedElementId || walkthroughActive) return;

    const element = builtElementRef.current.get(selectedElementId);
    const root = elementRootsRef.current.get(selectedElementId);
    // Tường không có vị trí/góc xoay riêng — không gắn điều khiển kéo-thả cho tường
    if (!element || !root || element.kind === 'wall') return;

    const { floorY } = computeFloorLayout(allFloors, floorFilter);
    const floorBaseY = floorY(element.floor);

    const controls = attachElementTransformControls({
      scene,
      camera,
      root,
      element,
      floorBaseY,
      patchElement: (patch) => { void updateElement(element.id, patch); },
    });

    return () => controls.dispose();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedElementId, elements, sceneVersion, floorFilter, allFloors, walkthroughActive]);
}
