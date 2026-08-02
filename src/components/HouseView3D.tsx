import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { ArcRotateCamera, Color3, HighlightLayer, Mesh, Scene, ShadowGenerator, TransformNode, type AbstractMesh } from '@babylonjs/core';
import type { DesignElement, FloorFilter, FloorPlan } from '../shared/types';
import type { ModelDropPayload, ModelDropTarget } from '../shared/modelDrop';
import { findElementId } from '../babylon/elementPicking';
import { clearFurnitureMaterialCache } from '../babylon/furnitureFactory';
import { buildHouseScene, type SavedCameraState, type SceneMaterials } from '../babylon/houseSceneBuilder';
import { useDesignElementsSync } from '../hooks/useDesignElementsSync';
import { useElementTransformControls } from '../hooks/useElementTransformControls';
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
  /** id bộ phận thiết kế (tường/cửa/nội thất) đang được chọn để hiển thị viền sáng, null nếu chưa chọn gì */
  selectedElementId: string | null;
  /** Gọi khi người dùng click chọn (hoặc bỏ chọn) 1 bộ phận thiết kế trực tiếp trong khung 3D */
  onSelectElement: (id: string | null) => void;
  /** Gọi khi người dùng kéo 1 model 3D (.glb) từ toolbar (xem components/AddElementsPanel.tsx)
   *  rồi thả vào khung 3D — đã tự dò xem thả trúng 1 bức tường hay trúng sàn 1 phòng, kèm đúng
   *  toạ độ thả (nếu là sàn phòng), để App.tsx gọi store tạo bộ phận thiết kế mới. */
  onModelDropped?: (target: ModelDropTarget, payload: ModelDropPayload) => void;
  /** Gọi mỗi khi chế độ tham quan nhà được bật/tắt (kể cả khi người dùng tự nhấn ESC để thoát) */
  onWalkthroughChange?: (active: boolean) => void;
}

const HouseView3D = forwardRef<HouseView3DHandle, HouseView3DProps>(function HouseView3D(
  {
    plan, floorFilter, showRoof, showCeiling, showFurniture, wallOpacity,
    selectedElementId, onSelectElement, onModelDropped, onWalkthroughChange,
  },
  ref,
) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const cameraRef = useRef<ArcRotateCamera | null>(null);
  const sceneRef = useRef<Scene | null>(null);
  const shadowGenRef = useRef<ShadowGenerator | null>(null);
  const highlightLayerRef = useRef<HighlightLayer | null>(null);
  const materialsRef = useRef<SceneMaterials | null>(null);
  // Node của từng bộ phận thiết kế (tường/cửa/nội thất) đang hiển thị, khoá theo id — dùng cho
  // việc chọn/tô viền sáng. Xem hooks/useDesignElementsSync.ts.
  const elementRootsRef = useRef<Map<string, TransformNode | Mesh>>(new Map());
  const builtElementRef = useRef<Map<string, DesignElement>>(new Map());
  // Giữ lại góc nhìn camera hiện tại giữa các lần scene bị dựng lại (ví dụ khi đổi vật liệu, bật/tắt
  // mái/trần, lọc tầng...) thay vì luôn reset về góc mặc định. Chỉ reset khi thật sự chuyển sang
  // 1 thiết kế khác (plan.id thay đổi).
  const cameraStateRef = useRef<SavedCameraState | null>(null);
  const prevPlanIdRef = useRef<string | null>(null);

  // Bản sao dạng ref của onModelDropped để trình xử lý thả (gắn 1 lần lúc dựng scene ở Effect 1)
  // luôn gọi được phiên bản MỚI NHẤT mà không cần dựng lại toàn bộ khung xương mỗi khi component
  // cha tạo lại hàm này (ví dụ App.tsx re-render).
  const onModelDroppedRef = useRef<((target: ModelDropTarget, payload: ModelDropPayload) => void) | undefined>(onModelDropped);
  onModelDroppedRef.current = onModelDropped;

  // Chế độ "Tham quan nhà" — đi bộ trong nhà với camera góc nhìn người thứ nhất (xem hooks/useWalkthroughCamera.ts)
  const [walkthroughActive, setWalkthroughActive] = useState(false);
  // Phòng được chọn để bắt đầu tham quan (null = bắt đầu ở vị trí trung tâm nhà)
  const [walkthroughRoomId, setWalkthroughRoomId] = useState<string | null>(null);
  // Bản sao dạng ref của walkthroughActive để builder (buildHouseScene) đọc được giá trị mới nhất
  // mà không cần dựng lại scene mỗi khi bật/tắt tham quan — dùng để tắt việc chọn bộ phận bằng
  // click khi đang đi tham quan.
  const walkthroughActiveRef = useRef(false);
  // Tăng dần mỗi khi "khung xương" scene bị dựng lại — báo cho useDesignElementsSync biết cần
  // dựng lại toàn bộ bộ phận vào scene mới, nếu không chúng sẽ "biến mất" vì vẫn thuộc scene cũ
  // đã bị dispose.
  const [sceneVersion, setSceneVersion] = useState(0);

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
  // Effect 1 (nặng): dựng "khung xương" — camera, ánh sáng, vật liệu, sân/nền đất, sàn từng phòng,
  // trần, mái (xem babylon/houseSceneBuilder.ts). KHÔNG dựng tường/cửa/nội thất ở đây — những thứ
  // đó là các bộ phận thiết kế độc lập (plan.elements), do Effect 2 (useDesignElementsSync) xử lý
  // riêng lẻ. Nhờ vậy Effect này CHỦ Ý không phụ thuộc vào plan.elements — sửa 1 cái cửa/nội thất
  // không làm dựng lại toàn bộ khung xương nặng nề này.
  // ---------------------------------------------------------------------------------------------
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    // Giữ nguyên góc nhìn hiện tại nếu đang xem cùng 1 thiết kế, chỉ dùng góc mặc định khi mở
    // 1 thiết kế khác (hoặc lần đầu mở).
    const savedCameraState = prevPlanIdRef.current === plan.id ? cameraStateRef.current : null;
    prevPlanIdRef.current = plan.id;

    const { engine, scene, camera, shadowGen, highlightLayer, materials } = buildHouseScene({
      canvas, plan, allFloors, floorFilter, showRoof, showCeiling, wallOpacity,
      savedCameraState,
      onSelectElement,
      isWalkthroughActive: () => walkthroughActiveRef.current,
    });

    sceneRef.current = scene;
    cameraRef.current = camera;
    shadowGenRef.current = shadowGen;
    highlightLayerRef.current = highlightLayer;
    materialsRef.current = materials;
    elementRootsRef.current = new Map();
    builtElementRef.current = new Map();
    // Báo cho useDesignElementsSync biết có scene mới để dựng lại toàn bộ bộ phận vào đó.
    setSceneVersion((v) => v + 1);

    const handleResize = () => engine.resize();
    window.addEventListener('resize', handleResize);
    const resizeObserver = new ResizeObserver(() => engine.resize());
    resizeObserver.observe(canvas);

    const stopWheelBubbling = (event: WheelEvent) => event.preventDefault();
    canvas.addEventListener('wheel', stopWheelBubbling, { passive: false });

    // Thả 1 model 3D (.glb) kéo từ toolbar (xem components/AddElementsPanel.tsx) vào đúng điểm
    // thả trong khung 3D — "bắn tia" (scene.pick) tại đúng toạ độ pixel đã thả để dò xem trúng
    // 1 bức tường (chèn cửa/cửa sổ) hay trúng sàn 1 phòng (đặt nội thất đúng chỗ vừa thả), rồi
    // báo kết quả ra ngoài qua `onModelDropped` để App.tsx gọi store tạo bộ phận mới.
    const handleDragOver = (event: DragEvent) => {
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
    };
    const handleDrop = (event: DragEvent) => {
      event.preventDefault();
      const raw = event.dataTransfer?.getData('application/json');
      if (!raw) return;
      let payload: ModelDropPayload;
      try {
        payload = JSON.parse(raw);
      } catch {
        return;
      }

      const rect = canvas.getBoundingClientRect();
      // Chỉ nhắm đúng loại mesh cần thả vào (tường khi thêm cửa/cửa sổ, sàn phòng khi thêm nội
      // thất) — KHÔNG dùng scene.pick mặc định (nhắm mesh GẦN NHẤT bất kỳ loại gì), vì mái/
      // trần nhà/nội thất khác có thể đang che trước tường/sàn từ góc camera hiện tại — nếu
      // trúng phải những thứ đó trước, code sẽ âm thầm không làm gì (không trúng tường/sàn),
      // khiến cảm giác như "thả không có phản ứng gì".
      const predicate = payload.placementMode === 'opening'
        ? (mesh: AbstractMesh) => {
          const id = findElementId(mesh);
          return !!id && builtElementRef.current.get(id)?.kind === 'wall';
        }
        : (mesh: AbstractMesh) => mesh.name.startsWith('slab-');
      const pick = scene.pick(event.clientX - rect.left, event.clientY - rect.top, predicate);
      if (!pick?.hit || !pick.pickedMesh || !pick.pickedPoint) return;

      if (payload.placementMode === 'opening') {
        const elId = findElementId(pick.pickedMesh);
        const el = elId ? builtElementRef.current.get(elId) : undefined;
        if (el?.kind === 'wall') {
          // Chiếu điểm vừa thả lên chính đường thẳng của bức tường đó, tính bằng mét từ đầu
          // tường (x1,y1) — để đặt cửa đúng ngay chỗ vừa thả thay vì luôn đặt giữa tường.
          const wallDx = el.x2 - el.x1;
          const wallDy = el.y2 - el.y1;
          const wallLen = Math.hypot(wallDx, wallDy);
          const along = wallLen > 0.001
            ? ((pick.pickedPoint.x - el.x1) * wallDx + (pick.pickedPoint.z - el.y1) * wallDy) / wallLen
            : 0;
          onModelDroppedRef.current?.({ kind: 'wall', wallId: el.id, along }, payload);
        }
        return;
      }

      const meshName = pick.pickedMesh.name;
      if (meshName.startsWith('slab-')) {
        const roomId = meshName.slice('slab-'.length);
        const room = plan.rooms.find((r) => r.id === roomId);
        if (!room) return;
        onModelDroppedRef.current?.(
          { kind: 'room', roomId, floor: room.floor, x: pick.pickedPoint.x, y: pick.pickedPoint.z },
          payload,
        );
      }
    };
    canvas.addEventListener('dragover', handleDragOver);
    canvas.addEventListener('drop', handleDrop);

    return () => {
      window.removeEventListener('resize', handleResize);
      canvas.removeEventListener('wheel', stopWheelBubbling);
      canvas.removeEventListener('dragover', handleDragOver);
      canvas.removeEventListener('drop', handleDrop);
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
      materialsRef.current = null;
      elementRootsRef.current = new Map();
      builtElementRef.current = new Map();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plan.id, plan.landWidth, plan.landLength, plan.floors, plan.rooms, plan.materials, allFloors, floorFilter, showRoof, showCeiling, wallOpacity]);

  // Effect 2: đồng bộ toàn bộ bộ phận thiết kế (tường/cửa/nội thất) trên cùng 1 "khung xương" đã
  // dựng sẵn ở trên (xem hooks/useDesignElementsSync.ts).
  useDesignElementsSync({
    sceneRef, shadowGenRef, materialsRef, elementRootsRef, builtElementRef,
    elements: plan.elements, showFurniture, floorFilter, allFloors, sceneVersion,
  });

  // Gắn tay cầm kéo-thả (đổi vị trí) + xoay cho ĐÚNG bộ phận đang được chọn (nội thất/cửa ra
  // vào/cửa sổ/cửa gara — xem hooks/useElementTransformControls.ts).
  useElementTransformControls({
    sceneRef, cameraRef, elementRootsRef, builtElementRef,
    selectedElementId, allFloors, floorFilter, elements: plan.elements, sceneVersion, walkthroughActive,
  });

  // Áp viền sáng cho bộ phận đang được chọn — tách riêng để đổi lựa chọn không làm build lại
  // scene hay bộ phận, chỉ thêm/bỏ hiệu ứng viền sáng trên các mesh đã có sẵn.
  useEffect(() => {
    const highlightLayer = highlightLayerRef.current;
    if (!highlightLayer) return;
    highlightLayer.removeAllMeshes();
    if (!selectedElementId) return;
    const root = elementRootsRef.current.get(selectedElementId);
    if (!root) return;
    const el = builtElementRef.current.get(selectedElementId);
    const color = Color3.FromHexString(el?.kind === 'furniture' ? '#facc15' : '#38bdf8');
    if (root instanceof Mesh) {
      highlightLayer.addMesh(root, color);
    } else {
      root.getChildMeshes().forEach((mesh) => {
        if (mesh instanceof Mesh) highlightLayer.addMesh(mesh, color);
      });
    }
  }, [plan.elements, selectedElementId, sceneVersion]);

  // Đồng bộ trạng thái tham quan ra ngoài (kể cả khi tự thoát bằng ESC) + cập nhật ref để builder
  // biết mà bỏ qua việc chọn bộ phận bằng click khi đang tham quan.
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
