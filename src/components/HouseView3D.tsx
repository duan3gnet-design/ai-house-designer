import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { ArcRotateCamera, Color3, HighlightLayer, Mesh, Scene, ShadowGenerator, TransformNode } from '@babylonjs/core';
import type { FloorFilter, FloorPlan, FurnitureItem } from '../shared/types';
import type { WallSegment3D } from '../shared/houseGeometry';
import { clearFurnitureMaterialCache } from '../babylon/furnitureFactory';
import { buildHouseScene, type SavedCameraState } from '../babylon/houseSceneBuilder';
import { useFurnitureSync } from '../hooks/useFurnitureSync';
import { useOpeningModels } from '../hooks/useOpeningModels';
import { useWalkthroughCamera } from '../hooks/useWalkthroughCamera';

export type { FloorFilter };

export interface HouseView3DHandle {
  lookFromTop: () => void;
  lookDefault: () => void;
  /** Bật chế độ tham quan nhà — camera góc nhìn người đi bộ (FPS-style). Truyền roomId để bắt
   * đầu ngay tại phòng đó; bỏ trống để bắt đầu ở vị trí trung tâm nhà như mặc định. */
  enterWalkthrough: (roomId?: string) => void;
  /** Tắt chế độ tham quan nhà, quay lại camera xoay quanh (ArcRotateCamera) như cũ */
  exitWalkthrough: () => void;
}

interface HouseView3DProps {
  plan: FloorPlan;
  floorFilter: FloorFilter;
  showRoof: boolean;
  showCeiling: boolean;
  showFurniture: boolean;
  wallOpacity: number;
  /** id món nội thất đang được chọn để hiển thị viền sáng, null nếu chưa chọn gì */
  selectedFurnitureId: string | null;
  /** Gọi khi người dùng click chọn (hoặc bỏ chọn) 1 món nội thất trực tiếp trong khung 3D */
  onSelectFurniture: (id: string | null) => void;
  /** id đoạn tường (cửa ra vào/cửa sổ) đang được chọn để hiển thị viền sáng, null nếu chưa chọn */
  selectedWallSegmentId: string | null;
  /** Gọi khi người dùng click chọn (hoặc bỏ chọn) 1 đoạn tường/cửa ra vào/cửa sổ trực tiếp trong khung 3D */
  onSelectWallSegment: (id: string | null) => void;
  /** Gọi mỗi khi chế độ tham quan nhà được bật/tắt (kể cả khi người dùng tự nhấn ESC để thoát) */
  onWalkthroughChange?: (active: boolean) => void;
}

const HouseView3D = forwardRef<HouseView3DHandle, HouseView3DProps>(function HouseView3D(
  {
    plan, floorFilter, showRoof, showCeiling, showFurniture, wallOpacity,
    selectedFurnitureId, onSelectFurniture, selectedWallSegmentId, onSelectWallSegment, onWalkthroughChange,
  },
  ref,
) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const cameraRef = useRef<ArcRotateCamera | null>(null);
  const sceneRef = useRef<Scene | null>(null);
  const shadowGenRef = useRef<ShadowGenerator | null>(null);
  const highlightLayerRef = useRef<HighlightLayer | null>(null);
  const furnitureRootsRef = useRef<Map<string, TransformNode>>(new Map());
  const builtFurnitureItemRef = useRef<Map<string, FurnitureItem>>(new Map());
  // Mesh của từng đoạn tường (gồm cả cửa/cửa sổ trên đó), khoá theo id đoạn tường — dùng để tô
  // viền sáng khi người dùng chọn 1 đoạn tường/cửa để sửa.
  const wallMeshesRef = useRef<Map<string, Mesh[]>>(new Map());
  // Model 3D tùy chỉnh (.glb) cho cửa ra vào/cửa sổ đã được người dùng chọn, khoá theo id đoạn
  // tường — xem hooks/useOpeningModels.ts. Tô viền sáng dùng chung với wallMeshesRef.
  const openingModelRootsRef = useRef<Map<string, TransformNode>>(new Map());
  // Đoạn tường đang hiển thị (đã áp override) — useOpeningModels dùng để biết cần nạp model
  // tùy chỉnh cho đoạn nào.
  const wallSegmentsRef = useRef<WallSegment3D[]>([]);
  // Giữ lại góc nhìn camera hiện tại giữa các lần scene bị dựng lại (ví dụ khi đổi vật liệu, bật/tắt
  // mái/trần, lọc tầng...) thay vì luôn reset về góc mặc định. Chỉ reset khi thật sự chuyển sang
  // 1 thiết kế khác (plan.id thay đổi).
  const cameraStateRef = useRef<SavedCameraState | null>(null);
  const prevPlanIdRef = useRef<string | null>(null);

  // Chế độ "Tham quan nhà" — đi bộ trong nhà với camera góc nhìn người thứ nhất (xem hooks/useWalkthroughCamera.ts)
  const [walkthroughActive, setWalkthroughActive] = useState(false);
  // Phòng được chọn để bắt đầu tham quan (null = bắt đầu ở vị trí trung tâm nhà)
  const [walkthroughRoomId, setWalkthroughRoomId] = useState<string | null>(null);
  // Bản sao dạng ref của walkthroughActive để builder (buildHouseScene) đọc được giá trị mới nhất
  // mà không cần dựng lại scene mỗi khi bật/tắt tham quan — dùng để tắt việc chọn nội thất bằng
  // click khi đang đi tham quan.
  const walkthroughActiveRef = useRef(false);
  // Tăng dần mỗi khi scene (kiến trúc) bị dựng lại — báo cho useFurnitureSync biết cần dựng lại
  // nội thất vào scene mới, nếu không nội thất sẽ "biến mất" vì vẫn thuộc scene cũ đã bị dispose.
  const [sceneVersion, setSceneVersion] = useState(0);
  // Tăng dần mỗi khi model 3D tùy chỉnh cho cửa/cửa sổ nạp/xóa xong — để hiệu ứng viền sáng
  // được làm mới đúng khi model nạp xong sau khi đoạn tường đó đã được chọn từ trước.
  const [openingModelsVersion, setOpeningModelsVersion] = useState(0);

  const allFloors = useMemo(
    () => Array.from(new Set(plan.rooms.map((r) => r.floor))).sort((a, b) => a - b),
    [plan.rooms],
  );

  useImperativeHandle(ref, () => ({
    lookFromTop: () => {
      const cam = cameraRef.current;
      if (!cam) return;
      cam.alpha = -Math.PI / 2;
      cam.beta = 0.18;
    },
    lookDefault: () => {
      const cam = cameraRef.current;
      if (!cam) return;
      cam.alpha = -Math.PI / 3.2;
      cam.beta = Math.PI / 3;
    },
    enterWalkthrough: (roomId?: string) => {
      setWalkthroughRoomId(roomId ?? null);
      setWalkthroughActive(true);
    },
    exitWalkthrough: () => setWalkthroughActive(false),
  }), []);

  // ---------------------------------------------------------------------------------------------
  // Effect 1 (nặng): dựng kiến trúc — tường, sàn, trần, mái, vật liệu, ánh sáng, camera (xem
  // babylon/houseSceneBuilder.ts). CHỦ Ý không phụ thuộc vào `plan.furniture` hay cả object `plan`
  // — chỉ phụ thuộc những phần thật sự ảnh hưởng tới kiến trúc, để sửa nội thất (vị trí/kích
  // thước/texture/model...) không làm toàn bộ ngôi nhà bị dựng lại từ đầu (tốn hiệu năng + camera/
  // ánh sáng giật hình).
  // ---------------------------------------------------------------------------------------------
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    // Giữ nguyên góc nhìn hiện tại nếu đang xem cùng 1 thiết kế, chỉ dùng góc mặc định khi mở
    // 1 thiết kế khác (hoặc lần đầu mở).
    const savedCameraState = prevPlanIdRef.current === plan.id ? cameraStateRef.current : null;
    prevPlanIdRef.current = plan.id;

    const { engine, scene, camera, shadowGen, highlightLayer, wallMeshesBySegmentId, visibleWallSegments } = buildHouseScene({
      canvas, plan, allFloors, floorFilter, showRoof, showCeiling, wallOpacity,
      savedCameraState,
      onSelectFurniture,
      onSelectWallSegment,
      isWalkthroughActive: () => walkthroughActiveRef.current,
    });

    sceneRef.current = scene;
    cameraRef.current = camera;
    shadowGenRef.current = shadowGen;
    highlightLayerRef.current = highlightLayer;
    furnitureRootsRef.current = new Map();
    builtFurnitureItemRef.current = new Map();
    wallMeshesRef.current = wallMeshesBySegmentId;
    wallSegmentsRef.current = visibleWallSegments;
    openingModelRootsRef.current = new Map();
    // Báo cho useFurnitureSync biết có scene mới để dựng lại nội thất vào đó.
    setSceneVersion((v) => v + 1);

    const handleResize = () => engine.resize();
    window.addEventListener('resize', handleResize);
    const resizeObserver = new ResizeObserver(() => engine.resize());
    resizeObserver.observe(canvas);

    const stopWheelBubbling = (event: WheelEvent) => event.preventDefault();
    canvas.addEventListener('wheel', stopWheelBubbling, { passive: false });

    return () => {
      window.removeEventListener('resize', handleResize);
      canvas.removeEventListener('wheel', stopWheelBubbling);
      resizeObserver.disconnect();
      // Lưu lại góc nhìn camera hiện tại trước khi dispose, để lần build tiếp theo (cùng thiết kế)
      // có thể khôi phục lại đúng như cũ thay vì nhảy về góc mặc định.
      cameraStateRef.current = {
        alpha: camera.alpha,
        beta: camera.beta,
        radius: camera.radius,
        targetX: camera.target.x,
        targetY: camera.target.y,
        targetZ: camera.target.z,
      };
      scene.dispose();
      engine.dispose();
      clearFurnitureMaterialCache();
      cameraRef.current = null;
      sceneRef.current = null;
      shadowGenRef.current = null;
      highlightLayerRef.current = null;
      furnitureRootsRef.current = new Map();
      builtFurnitureItemRef.current = new Map();
      wallMeshesRef.current = new Map();
      openingModelRootsRef.current.forEach((node) => node.dispose());
      openingModelRootsRef.current = new Map();
      wallSegmentsRef.current = [];
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plan.id, plan.landWidth, plan.landLength, plan.floors, plan.rooms, plan.materials, plan.openingOverrides, allFloors, floorFilter, showRoof, showCeiling, wallOpacity]);

  // Effect 2 (nhẹ): đồng bộ nội thất trên cùng 1 scene đã dựng sẵn ở trên (xem hooks/useFurnitureSync.ts)
  useFurnitureSync({
    sceneRef, shadowGenRef, furnitureRootsRef, builtFurnitureItemRef,
    furniture: plan.furniture, planId: plan.id, showFurniture, floorFilter, allFloors, sceneVersion,
  });

  // Nạp model 3D tùy chỉnh cho cửa ra vào/cửa sổ (xem hooks/useOpeningModels.ts) — cũng chạy trên
  // cùng 1 scene đã dựng sẵn, không đụng tới kiến trúc/nội thất.
  useOpeningModels({
    sceneRef, openingModelRootsRef, visibleWallSegments: wallSegmentsRef.current,
    plan, allFloors, floorFilter, sceneVersion,
    onModelsChanged: () => setOpeningModelsVersion((v) => v + 1),
  });

  // Áp viền sáng cho món nội thất / đoạn tường-cửa đang được chọn — tách riêng để đổi lựa chọn
  // không làm build lại scene hay nội thất, chỉ thêm/bỏ hiệu ứng viền sáng trên các mesh đã có sẵn.
  useEffect(() => {
    const highlightLayer = highlightLayerRef.current;
    if (!highlightLayer) return;
    highlightLayer.removeAllMeshes();
    if (selectedFurnitureId) {
      const root = furnitureRootsRef.current.get(selectedFurnitureId);
      root?.getChildMeshes().forEach((mesh) => {
        if (mesh instanceof Mesh) highlightLayer.addMesh(mesh, Color3.FromHexString('#facc15'));
      });
    }
    if (selectedWallSegmentId) {
      const meshes = wallMeshesRef.current.get(selectedWallSegmentId) ?? [];
      meshes.forEach((mesh) => highlightLayer.addMesh(mesh, Color3.FromHexString('#38bdf8')));
      const modelRoot = openingModelRootsRef.current.get(selectedWallSegmentId);
      modelRoot?.getChildMeshes().forEach((mesh) => {
        if (mesh instanceof Mesh) highlightLayer.addMesh(mesh, Color3.FromHexString('#38bdf8'));
      });
    }
  }, [plan.furniture, selectedFurnitureId, selectedWallSegmentId, sceneVersion, openingModelsVersion]);

  // Đồng bộ trạng thái tham quan ra ngoài (kể cả khi tự thoát bằng ESC) + cập nhật ref để builder
  // biết mà bỏ qua việc chọn nội thất bằng click khi đang tham quan.
  useEffect(() => {
    walkthroughActiveRef.current = walkthroughActive;
    onWalkthroughChange?.(walkthroughActive);
  }, [walkthroughActive, onWalkthroughChange]);

  // Effect 3: chế độ "Tham quan nhà" (xem hooks/useWalkthroughCamera.ts)
  useWalkthroughCamera({
    sceneRef, canvasRef, arcCameraRef: cameraRef, plan, allFloors, floorFilter,
    active: walkthroughActive, roomId: walkthroughRoomId,
    onExit: () => setWalkthroughActive(false),
  });

  return <canvas ref={canvasRef} className="house-3d-canvas" />;
});

export default HouseView3D;
