import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import {
  Engine,
  Scene,
  ArcRotateCamera,
  UniversalCamera,
  HemisphericLight,
  DirectionalLight,
  ShadowGenerator,
  MeshBuilder,
  Mesh,
  StandardMaterial,
  Color3,
  Color4,
  Vector3,
  Ray,
  HighlightLayer,
  PointerEventTypes,
  type PointerInfo,
  TransformNode,
  type Node,
  type AbstractMesh,
} from '@babylonjs/core';
import type { FloorPlan, FurnitureItem } from '../shared/types';
import {
  buildHouseGeometry,
  WALL_THICKNESS,
  WALL_HEIGHT,
  SLAB_THICKNESS,
  FLOOR_STEP,
  type WallSegment3D,
} from '../shared/houseGeometry';
import {
  createWallMaterial,
  createFloorMaterial,
  createCeilingMaterial,
  createDoorMaterial,
  createDoorPanelMaterial,
  createFrameMaterial,
  createGlassMaterial,
  createHardwareMaterial,
  createGarageDoorMaterial,
} from '../babylon/materialFactory';
import { buildFurnitureItem, clearFurnitureMaterialCache, loadCustomFurnitureModel } from '../babylon/furnitureFactory';

const SEAM_GAP = 0.004;
const WALL_TRIM = WALL_THICKNESS / 2;
const CEILING_THICKNESS = 0.08;
const SKIRTING_HEIGHT = 0.1;
const CROWN_HEIGHT = 0.05;
/** Chiều cao mắt người tham quan tính từ mặt sàn, dùng cho chế độ "Tham quan nhà" (walkthrough) */
const WALK_EYE_HEIGHT = 1.65;

export type FloorFilter = 'all' | number;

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
  /** Gọi mỗi khi chế độ tham quan nhà được bật/tắt (kể cả khi người dùng tự nhấn ESC để thoát) */
  onWalkthroughChange?: (active: boolean) => void;
}

/** Tính danh sách tầng hiện đang hiển thị + hàm quy đổi tầng -> toạ độ Y, dùng chung cho cả 2 effect */
function computeFloorLayout(allFloors: number[], floorFilter: FloorFilter) {
  const visibleFloors = floorFilter === 'all' ? allFloors : [floorFilter];
  const isolating = floorFilter !== 'all';
  const floorY = (floor: number) => (isolating ? 0 : (floor - 1) * FLOOR_STEP);
  return { visibleFloors, isolating, floorY };
}

const HouseView3D = forwardRef<HouseView3DHandle, HouseView3DProps>(function HouseView3D(
  { plan, floorFilter, showRoof, showCeiling, showFurniture, wallOpacity, selectedFurnitureId, onSelectFurniture, onWalkthroughChange },
  ref,
) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const cameraRef = useRef<ArcRotateCamera | null>(null);
  const sceneRef = useRef<Scene | null>(null);
  const shadowGenRef = useRef<ShadowGenerator | null>(null);
  const highlightLayerRef = useRef<HighlightLayer | null>(null);
  const furnitureRootsRef = useRef<Map<string, TransformNode>>(new Map());
  // Ghi nhớ chính xác object FurnitureItem đã được dùng để dựng mỗi node hiện có, để lần
  // sau chỉ cần so sánh tham chiếu: nếu 1 món đồ không đổi (store giữ nguyên tham chiếu object
  // cho các món không bị sửa), giữ nguyên node 3D của nó thay vì xóa dựng lại toàn bộ danh sách.
  const builtFurnitureItemRef = useRef<Map<string, FurnitureItem>>(new Map());
  // Giữ lại góc nhìn camera hiện tại giữa các lần scene bị dựng lại (ví dụ khi đổi vật liệu, bật/tắt
  // mái/trần, lọc tầng...) thay vì luôn reset về góc mặc định. Chỉ reset khi thật sự chuyển sang
  // 1 thiết kế khác (plan.id thay đổi).
  const cameraStateRef = useRef<{ alpha: number; beta: number; radius: number; targetX: number; targetY: number; targetZ: number } | null>(null);
  const prevPlanIdRef = useRef<string | null>(null);

  // Chế độ "Tham quan nhà" — đi bộ trong nhà với camera góc nhìn người thứ nhất (FPS-style)
  const [walkthroughActive, setWalkthroughActive] = useState(false);
  // Phòng được chọn để bắt đầu tham quan (null = bắt đầu ở vị trí trung tâm nhà như trước đây)
  const [walkthroughRoomId, setWalkthroughRoomId] = useState<string | null>(null);
  // Bản sao dạng ref của walkthroughActive để đọc được bên trong closure của Effect 1 (vốn không
  // phụ thuộc walkthroughActive) — dùng để tắt việc chọn nội thất bằng click khi đang đi tham quan.
  const walkthroughActiveRef = useRef(false);
  // Tăng dần mỗi khi Effect 1 dựng lại toàn bộ scene (đổi tầng lọc, bật/tắt mái/trần, độ
  // trong suốt tường...). Effect 2 (nội thất) dựa vào giá trị này để biết khi nào cần dựng lại
  // nội thất vào scene mới — nếu không, nội thất sẽ "biến mất" vì vẫn thuộc về scene cũ đã
  // bị dispose trong khi Effect 2 không chạy lại (do không có deps nào của nó thay đổi).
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
  // Effect 1 (nặng): dựng kiến trúc — tường, sàn, trần, mái, vật liệu, ánh sáng, camera.
  // CHỦ Ý không phụ thuộc vào `plan.furniture` hay cả object `plan` — chỉ phụ thuộc những phần thật
  // sự ảnh hưởng tới kiến trúc, để sửa nội thất (vị trí/kích thước/texture/model...) không làm
  // toàn bộ ngôi nhà bị dựng lại từ đầu (tốn hiệu năng + camera/ánh sáng giật hình).
  // ---------------------------------------------------------------------------------------------
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const engine = new Engine(canvas, true, { preserveDrawingBuffer: true, stencil: true });
    const scene = new Scene(engine);
    scene.clearColor = new Color4(0.75, 0.86, 0.96, 1);
    sceneRef.current = scene;
    // Báo cho Effect 2 (nội thất) biết có scene mới để dựng lại nội thất vào đó — xem giải
    // thích ở khai báo sceneVersion phía trên.
    setSceneVersion((v) => v + 1);

    // Nhiều nội thất GLB (Hyper3D Rodin, Blender, Sketchfab...) dùng vật liệu PBR theo chuẩn glTF,
    // cần có environment texture để tính phản xạ/ánh sáng môi trường — nếu thiếu, vật liệu PBR
    // (đặc biệt phần metallic) sẽ bị tối/xám, nhìn như mất màu so với ảnh gốc. Chỉ tạo
    // environment để chiếu sáng, không thêm skybox/ground để không đụng tới hình ảnh sân/trời
    // đã tự dựng bên dưới.
    scene.createDefaultEnvironment({ createSkybox: false, createGround: false });

    const highlightLayer = new HighlightLayer('furnitureHighlight', scene);
    highlightLayerRef.current = highlightLayer;
    furnitureRootsRef.current = new Map();

    const geometry = buildHouseGeometry(plan);
    const topFloor = allFloors[allFloors.length - 1];
    const { visibleFloors, floorY } = computeFloorLayout(allFloors, floorFilter);
    const numVisibleLevels = floorFilter === 'all' ? allFloors.length : 1;
    const totalHeight = numVisibleLevels * FLOOR_STEP;
    const centerX = plan.landWidth / 2;
    const centerZ = plan.landLength / 2;

    // --- Camera ---
    // Giữ nguyên góc nhìn hiện tại nếu đang xem cùng 1 thiết kế, chỉ dùng góc mặc định khi mở
    // 1 thiết kế khác (hoặc lần đầu mở).
    const isSamePlan = prevPlanIdRef.current === plan.id;
    prevPlanIdRef.current = plan.id;
    const savedCam = isSamePlan ? cameraStateRef.current : null;

    const camera = new ArcRotateCamera(
      'camera',
      savedCam?.alpha ?? -Math.PI / 3.2,
      savedCam?.beta ?? Math.PI / 3,
      savedCam?.radius ?? Math.max(plan.landWidth, plan.landLength, totalHeight) * 1.9,
      savedCam ? new Vector3(savedCam.targetX, savedCam.targetY, savedCam.targetZ) : new Vector3(centerX, totalHeight / 2, centerZ),
      scene,
    );
    camera.attachControl(true, true);
    camera.lowerRadiusLimit = 3;
    camera.upperRadiusLimit = Math.max(plan.landWidth, plan.landLength, totalHeight) * 4;
    camera.wheelDeltaPercentage = 0.01;
    camera.pinchDeltaPercentage = 0.01;
    camera.panningSensibility = 300;
    camera.inertia = 0.75;
    cameraRef.current = camera;

    // --- Ánh sáng ---
    const hemi = new HemisphericLight('hemi', new Vector3(0, 1, 0), scene);
    hemi.intensity = 0.8;

    const dir = new DirectionalLight('dir', new Vector3(-0.5, -1, -0.4), scene);
    dir.position = new Vector3(centerX + 12, totalHeight + 18, centerZ + 12);
    dir.intensity = 0.55;

    const shadowGen = new ShadowGenerator(1024, dir);
    shadowGen.bias = 0.005;
    shadowGen.normalBias = 0.02;
    shadowGen.useBlurExponentialShadowMap = true;
    shadowGen.blurKernel = 16;
    shadowGenRef.current = shadowGen;

    // --- Vật liệu theo lựa chọn của người dùng (plan.materials) ---
    const wallMat = createWallMaterial(scene, plan.materials);
    wallMat.alpha = wallOpacity;
    wallMat.backFaceCulling = false;
    wallMat.separateCullingPass = true;

    const floorMat = createFloorMaterial(scene, plan.materials);
    const ceilingMat = createCeilingMaterial(scene, plan.materials);
    const doorMat = createDoorMaterial(scene, plan.materials);
    const doorPanelMat = createDoorPanelMaterial(scene, plan.materials);
    const frameMat = createFrameMaterial(scene, plan.materials);
    const glassMat = createGlassMaterial(scene, plan.materials);
    const hardwareMat = createHardwareMaterial(scene);
    const garageDoorMat = createGarageDoorMaterial(scene);

    const groundMat = new StandardMaterial('groundMat', scene);
    groundMat.diffuseColor = Color3.FromHexString('#8fbf6f');
    groundMat.specularColor = new Color3(0, 0, 0);

    const roofMat = new StandardMaterial('roofMat', scene);
    roofMat.diffuseColor = Color3.FromHexString('#8a4a3a');
    roofMat.specularColor = new Color3(0, 0, 0);

    // --- Sân/nền đất ---
    const ground = MeshBuilder.CreateGround('ground', {
      width: plan.landWidth + 8,
      height: plan.landLength + 8,
    }, scene);
    ground.material = groundMat;
    ground.position.set(centerX, -0.05, centerZ);
    ground.receiveShadows = true;
    // Có va chạm để khi tham quan (walkthrough) đi ra ngoài nhà vẫn đứng được trên mặt đất
    ground.checkCollisions = true;

    // --- Sàn từng phòng (chỉ các tầng đang hiển thị), dùng chung 1 vật liệu nền theo lựa chọn ---
    geometry.roomSlabs
      .filter((slab) => visibleFloors.includes(slab.floor))
      .forEach((slab) => {
        const y = floorY(slab.floor);
        const box = MeshBuilder.CreateBox(`slab-${slab.id}`, {
          width: Math.max(0.05, slab.width),
          depth: Math.max(0.05, slab.height),
          height: SLAB_THICKNESS,
        }, scene);
        box.position.set(slab.x + slab.width / 2, y + SLAB_THICKNESS / 2, slab.y + slab.height / 2);
        box.material = floorMat;
        box.receiveShadows = true;
        // Sàn phải có va chạm để camera tham quan (có trọng lực) đứng được trên đó thay vì rơi xuyên qua
        box.checkCollisions = true;
      });

    // --- Trần nhà (tuỳ chọn hiện, mặc định tắt để vẫn xem được kiến trúc bên trong) ---
    if (showCeiling) {
      visibleFloors.forEach((floor) => {
        const y = floorY(floor) + FLOOR_STEP - CEILING_THICKNESS;
        const ceiling = MeshBuilder.CreateBox(`ceiling-${floor}`, {
          width: plan.landWidth,
          depth: plan.landLength,
          height: CEILING_THICKNESS,
        }, scene);
        ceiling.position.set(centerX, y + CEILING_THICKNESS / 2, centerZ);
        ceiling.material = ceilingMat;
        ceiling.receiveShadows = true;
        ceiling.checkCollisions = true;
      });
    }

    // --- Tường, có khoét lỗ cửa ra vào / cửa sổ nếu có ---
    geometry.wallSegments
      .filter((seg) => visibleFloors.includes(seg.floor))
      .forEach((seg) => buildWallSegment(scene, seg, floorY(seg.floor), {
        wallMat, glassMat, doorMat, doorPanelMat, frameMat, hardwareMat, garageDoorMat, shadowGen, castShadow: wallOpacity >= 0.95,
      }));

    // --- Mái nhà ---
    const shouldShowRoof = showRoof && (floorFilter === 'all' || floorFilter === topFloor);
    if (shouldShowRoof) {
      const roofY = floorY(topFloor) + FLOOR_STEP;
      const roof = MeshBuilder.CreateBox('roof', {
        width: plan.landWidth + 0.6,
        depth: plan.landLength + 0.6,
        height: 0.25,
      }, scene);
      roof.position.set(centerX, roofY + 0.125 + SEAM_GAP, centerZ);
      roof.material = roofMat;
      shadowGen.addShadowCaster(roof);
    }

    // --- Click chọn nội thất trực tiếp trong khung 3D để sửa (POINTERTAP phân biệt với thao tác kéo xoay camera) ---
    // Bỏ qua khi đang ở chế độ tham quan (walkthrough) — lúc đó click dùng để khoá con trỏ chuột
    // nhìn xung quanh, không phải để chọn nội thất.
    scene.onPointerObservable.add((pointerInfo) => {
      if (pointerInfo.type !== PointerEventTypes.POINTERTAP) return;
      if (walkthroughActiveRef.current) return;
      const pickInfo = pointerInfo.pickInfo;
      if (!pickInfo || !pickInfo.hit || !pickInfo.pickedMesh) {
        onSelectFurniture(null);
        return;
      }
      onSelectFurniture(findFurnitureId(pickInfo.pickedMesh));
    });

    // --- Render loop & resize ---
    engine.runRenderLoop(() => scene.render());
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
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plan.id, plan.landWidth, plan.landLength, plan.floors, plan.rooms, plan.materials, allFloors, floorFilter, showRoof, showCeiling, wallOpacity]);

  // ---------------------------------------------------------------------------------------------
  // Effect 2 (nhẹ): dựng riêng nội thất — chạy trên cùng 1 scene/camera đã có sẵn từ Effect 1.
  // Chỉ xóa + dựng lại đúng những món đồ THẬT SỰ thay đổi (so sánh tham chiếu object) — store
  // giữ nguyên tham chiếu cho các món không bị sửa, nên các món đó giữ nguyên node hiện có,
  // không bị xóa dựng lại mỗi khi chỉ 1 món đồ khác thay đổi.
  // ---------------------------------------------------------------------------------------------
  useEffect(() => {
    const scene = sceneRef.current;
    const shadowGen = shadowGenRef.current;
    if (!scene || !shadowGen) return;

    let cancelled = false;

    (async () => {
      const { visibleFloors, floorY } = computeFloorLayout(allFloors, floorFilter);
      const visibleItems = showFurniture ? plan.furniture.filter((i) => visibleFloors.includes(i.floor)) : [];
      const visibleIds = new Set(visibleItems.map((i) => i.id));

      // Xóa những món không còn hiển thị (bị xoá khỏi thiết kế, đổi tầng lọc, hoặc tắt hiện nội thất)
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

        // Món này mới xuất hiện hoặc vừa bị sửa — xóa node cũ (nếu có) rồi dựng lại riêng món này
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
  }, [plan.furniture, showFurniture, floorFilter, allFloors, plan.id, sceneVersion]);

  // Áp viền sáng cho món nội thất đang được chọn — tách riêng để đổi lựa chọn không làm build lại
  // scene hay nội thất, chỉ thêm/bỏ hiệu ứng viền sáng trên các mesh đã có sẵn.
  useEffect(() => {
    const highlightLayer = highlightLayerRef.current;
    if (!highlightLayer) return;
    highlightLayer.removeAllMeshes();
    if (!selectedFurnitureId) return;
    const root = furnitureRootsRef.current.get(selectedFurnitureId);
    if (!root) return;
    root.getChildMeshes().forEach((mesh) => {
      if (mesh instanceof Mesh) highlightLayer.addMesh(mesh, Color3.FromHexString('#facc15'));
    });
  }, [plan.furniture, selectedFurnitureId]);

  // ---------------------------------------------------------------------------------------------
  // Effect 3: chế độ "Tham quan nhà" — camera góc nhìn người thứ nhất (UniversalCamera). Click vào
  // sàn để tự động đi tới điểm đó, kéo chuột để nhìn quanh, hoặc dùng WASD/phím mũi tên để đi
  // thủ công — có trọng lực + va chạm với tường/sàn/nội thất để đi lại tự nhiên trong nhà.
  // KHÔNG đụng tới Effect 1/2 (kiến trúc + nội thất) — chỉ tạm đổi activeCamera của scene đã dựng
  // sẵn, nên bật/tắt tham quan không làm dựng lại toàn bộ mô hình.
  // ---------------------------------------------------------------------------------------------
  useEffect(() => {
    walkthroughActiveRef.current = walkthroughActive;
    onWalkthroughChange?.(walkthroughActive);
    if (!walkthroughActive) return;

    const scene = sceneRef.current;
    const canvas = canvasRef.current;
    const arcCamera = cameraRef.current;
    if (!scene || !canvas || !arcCamera) return;

    scene.collisionsEnabled = true;
    scene.gravity = new Vector3(0, -0.9, 0);

    const { floorY } = computeFloorLayout(allFloors, floorFilter);
    // Nếu có chọn phòng cụ thể, bắt đầu tham quan ngay tại tâm phòng đó; nếu không, giữ hành vi
    // cũ — bắt đầu ở giữa nhà, trên tầng trệt (nếu đang xem "Tất cả" tầng) hoặc tầng đang lọc.
    const targetRoom = walkthroughRoomId ? plan.rooms.find((r) => r.id === walkthroughRoomId) ?? null : null;
    const startFloor = targetRoom ? targetRoom.floor : (floorFilter === 'all' ? allFloors[0] : floorFilter);
    const startX = targetRoom ? targetRoom.x + targetRoom.width / 2 : plan.landWidth / 2;
    const startZ = targetRoom ? targetRoom.y + targetRoom.height / 2 : plan.landLength / 2;
    const startY = floorY(startFloor) + SLAB_THICKNESS + WALK_EYE_HEIGHT;

    const walkCamera = new UniversalCamera(
      'walkCamera',
      new Vector3(startX, startY, startZ),
      scene,
    );
    walkCamera.minZ = 0.05;
    // Tốc độ đi bộ vừa phải — nhanh quá dễ gây cảm giác “lướt” không tự nhiên, góp phần chóng mặt
    walkCamera.speed = 1;
    // Độ nhạy chuột thấp hơn mặc định (số càng cao càng ít nhạy) để tránh xoay quá nhanh/giật
    walkCamera.angularSensibility = 2000;
    // Tắt quán tính xoay/di chuyển — camera phản hồi đúng ngay theo thao tác, không “trôi” tiếp
    // sau khi ngừng di chuột/nhả phím. Camera “trôi” không khớp với thao tác tay là nguyên nhân
    // phổ biến gây chóng mặt/say khi dùng camera góc nhìn người thứ nhất trên trình duyệt.
    walkCamera.inertia = 0;
    // Mở rộng góc nhìn (FOV) gần với tầm nhìn tự nhiên hơn so với mặc định (khá hẹp), giảm
    // cảm giác “ống nhòm” khi di chuyển — cũng giúp giảm chóng mặt.
    walkCamera.fov = 1.05;
    // Bao va chạm dạng con nhộng quanh camera: bán kính ~0.28m, cao bằng chiều cao mắt người
    walkCamera.ellipsoid = new Vector3(0.28, WALK_EYE_HEIGHT / 2, 0.28);
    walkCamera.checkCollisions = true;
    walkCamera.applyGravity = true;
    walkCamera.keysUp = [87, 38];
    walkCamera.keysDown = [83, 40];
    walkCamera.keysLeft = [65, 37];
    walkCamera.keysRight = [68, 39];

    arcCamera.detachControl();
    scene.activeCamera = walkCamera;
    walkCamera.attachControl(canvas, true);

    // Giới hạn góc ngước lên/cúi xuống — nếu không, di chuột lên/xuống quá đà có thể khiến
    // góc nhìn “lật qua đỉnh đầu”, gây mất phương hướng/chóng mặt rất mạnh. Khoá trong
    // khoảng ±85° (không cho phép nhìn thẳng đứng lên/xuống).
    const maxPitch = Math.PI / 2 - 0.05;
    const clampPitch = () => {
      if (walkCamera.rotation.x > maxPitch) walkCamera.rotation.x = maxPitch;
      else if (walkCamera.rotation.x < -maxPitch) walkCamera.rotation.x = -maxPitch;
    };
    scene.onBeforeRenderObservable.add(clampPitch);

    // --- Click để di chuyển tới điểm đó (đi bộ tự động) ---
    // Giữ chuột kéo (thao tác mặc định của UniversalCamera) để nhìn xung quanh; còn click 1 cái
    // (không kéo — POINTERTAP đã tự phân biệt việc này) trên sàn nhà sẽ cho camera tự đi bộ mượt
    // tới điểm vừa click, có kiểm tra vật cản phía trước (tường/nội thất) để không đi xuyên qua.
    const WALK_CLICK_SPEED = 2.2; // m/s
    let walkTarget: Vector3 | null = null;

    // Vòng tròn vàng đánh dấu điểm đến, cho người dùng biết đã click trúng đâu
    const targetMarker = MeshBuilder.CreateDisc('walkTargetMarker', { radius: 0.22, tessellation: 24 }, scene);
    targetMarker.rotation.x = Math.PI / 2;
    targetMarker.isPickable = false;
    targetMarker.checkCollisions = false;
    targetMarker.isVisible = false;
    const targetMarkerMat = new StandardMaterial('walkTargetMarkerMat', scene);
    targetMarkerMat.diffuseColor = Color3.FromHexString('#facc15');
    targetMarkerMat.emissiveColor = Color3.FromHexString('#facc15');
    targetMarkerMat.alpha = 0.55;
    targetMarkerMat.disableLighting = true;
    targetMarkerMat.backFaceCulling = false;
    targetMarker.material = targetMarkerMat;

    const handleWalkClick = (pointerInfo: PointerInfo) => {
      if (pointerInfo.type !== PointerEventTypes.POINTERTAP) return;
      const pickInfo = pointerInfo.pickInfo;
      if (!pickInfo?.hit || !pickInfo.pickedMesh || !pickInfo.pickedPoint) return;
      if (!pickInfo.pickedMesh.checkCollisions) return;
      // Chỉ chấp nhận click trúng bề mặt nằm ngang hướng lên (sàn nhà/mặt đất) làm điểm đến —
      // click trúng tường/nội thất (bề mặt đứng) thì bỏ qua để tránh đi xuyên/kẹt vào đó.
      const normal = pickInfo.getNormal(true);
      if (!normal || normal.y < 0.5) return;
      walkTarget = pickInfo.pickedPoint.clone();
      targetMarker.position.set(walkTarget.x, walkTarget.y + 0.02, walkTarget.z);
      targetMarker.isVisible = true;
    };
    scene.onPointerObservable.add(handleWalkClick);

    const moveTowardWalkTarget = () => {
      if (!walkTarget) return;
      const dx = walkTarget.x - walkCamera.position.x;
      const dz = walkTarget.z - walkCamera.position.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 0.15) {
        walkTarget = null;
        targetMarker.isVisible = false;
        return;
      }
      const dirX = dx / dist;
      const dirZ = dz / dist;
      const deltaSeconds = scene.getEngine().getDeltaTime() / 1000;
      const step = Math.min(dist, WALK_CLICK_SPEED * deltaSeconds);

      // Dò phía trước bằng 1 tia ngắn ngang tầm người — nếu có vật cản (tường/nội thất) thì dừng
      // lại trước khi chạm, không đi xuyên qua.
      const ray = new Ray(walkCamera.position.clone(), new Vector3(dirX, 0, dirZ), step + 0.35);
      const obstruction = scene.pickWithRay(ray, (mesh) => mesh.checkCollisions && mesh !== targetMarker);
      if (obstruction?.hit) {
        walkTarget = null;
        targetMarker.isVisible = false;
        return;
      }

      walkCamera.position.x += dirX * step;
      walkCamera.position.z += dirZ * step;
    };
    scene.onBeforeRenderObservable.add(moveTowardWalkTarget);

    // Nhấn ESC để thoát tham quan (trình duyệt cũng tự nhả khoá con trỏ khi nhấn ESC)
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setWalkthroughActive(false);
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      scene.onPointerObservable.removeCallback(handleWalkClick);
      scene.onBeforeRenderObservable.removeCallback(clampPitch);
      scene.onBeforeRenderObservable.removeCallback(moveTowardWalkTarget);
      targetMarker.dispose();
      walkCamera.detachControl();
      walkCamera.dispose();
      scene.collisionsEnabled = false;
      if (sceneRef.current === scene) {
        scene.activeCamera = arcCamera;
        arcCamera.attachControl(canvas, true);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [walkthroughActive, walkthroughRoomId]);

  return <canvas ref={canvasRef} className="house-3d-canvas" />;
});

export default HouseView3D;

/** Đi ngược lên chuỗi cha của 1 mesh để tìm TransformNode gốc có gắn metadata.furnitureId (xem furnitureFactory.ts) */
function findFurnitureId(mesh: AbstractMesh): string | null {
  let node: Node | null = mesh;
  while (node) {
    const meta = (node as { metadata?: { furnitureId?: string } }).metadata;
    if (meta?.furnitureId) return meta.furnitureId;
    node = node.parent;
  }
  return null;
}

interface WallMaterials {
  wallMat: StandardMaterial;
  glassMat: StandardMaterial;
  doorMat: StandardMaterial;
  doorPanelMat: StandardMaterial;
  frameMat: StandardMaterial;
  hardwareMat: StandardMaterial;
  garageDoorMat: StandardMaterial;
  shadowGen: ShadowGenerator;
  castShadow: boolean;
}

function buildWallSegment(
  scene: Scene,
  seg: WallSegment3D,
  floorBaseY: number,
  mats: WallMaterials,
): void {
  const dx = seg.x2 - seg.x1;
  const dy = seg.y2 - seg.y1;
  const rawLength = Math.hypot(dx, dy);
  if (rawLength < 0.05) return;

  const angle = Math.atan2(dy, dx);
  const dirX = dx / rawLength;
  const dirY = dy / rawLength;
  const baseY = floorBaseY + SLAB_THICKNESS + SEAM_GAP;

  const usableStart = WALL_TRIM;
  const usableEnd = rawLength - WALL_TRIM;
  if (usableEnd <= usableStart) return;

  function boxAlong(
    startAlong: number, endAlong: number, yFrom: number, yTo: number,
    name: string, material: StandardMaterial, depth = WALL_THICKNESS, collidable = false,
  ): Mesh | null {
    const segLen = endAlong - startAlong;
    const h = yTo - yFrom;
    if (segLen <= 0.02 || h <= 0.02) return null;
    const mid = (startAlong + endAlong) / 2;
    const midX = seg.x1 + dirX * mid;
    const midZ = seg.y1 + dirY * mid;
    const box = MeshBuilder.CreateBox(name, { width: segLen, depth, height: h }, scene);
    box.position.set(midX, baseY + (yFrom + yTo) / 2, midZ);
    box.rotation.y = -angle;
    box.material = material;
    box.receiveShadows = true;
    // Chỉ các mảng tường đặc (không phải kính/cánh cửa/khung trang trí) mới cản va chạm khi tham
    // quan — nhờ vậy người tham quan vẫn đi xuyên được qua các lỗ cửa ra vào đang mở.
    if (collidable) box.checkCollisions = true;
    return box;
  }

  function sphereAt(along: number, yPos: number, name: string, material: StandardMaterial, diam: number, outward: number) {
    const midX = seg.x1 + dirX * along;
    const midZ = seg.y1 + dirY * along;
    // đẩy tay nắm nhô ra khỏi mặt tường 1 chút theo phương pháp tuyến của tường
    const normalX = Math.sin(angle) * outward;
    const normalZ = -Math.cos(angle) * outward;
    const s = MeshBuilder.CreateSphere(name, { diameter: diam, segments: 10 }, scene);
    s.position.set(midX + normalX, baseY + yPos, midZ + normalZ);
    s.material = material;
    return s;
  }

  const opening = seg.opening;

  if (!opening) {
    const wall = boxAlong(usableStart, usableEnd, SKIRTING_HEIGHT, WALL_HEIGHT - CROWN_HEIGHT, `wall-${seg.id}`, mats.wallMat, WALL_THICKNESS, true);
    if (wall && mats.castShadow) mats.shadowGen.addShadowCaster(wall);
    return;
  }

  const openStart = clamp(opening.offset, usableStart, usableEnd);
  const openEnd = clamp(opening.offset + opening.width, usableStart, usableEnd);
  const trimMat = opening.type === 'garage_door' ? mats.wallMat : mats.frameMat;

  const leftWall = boxAlong(usableStart, openStart, SKIRTING_HEIGHT, WALL_HEIGHT - CROWN_HEIGHT, `wall-${seg.id}-left`, mats.wallMat, WALL_THICKNESS, true);
  const rightWall = boxAlong(openEnd, usableEnd, SKIRTING_HEIGHT, WALL_HEIGHT - CROWN_HEIGHT, `wall-${seg.id}-right`, mats.wallMat, WALL_THICKNESS, true);
  const lintel = boxAlong(openStart, openEnd, opening.topHeight, WALL_HEIGHT, `wall-${seg.id}-lintel`, trimMat, WALL_THICKNESS, true);
  let sill: Mesh | null = null;
  if (opening.sillHeight > 0) {
    sill = boxAlong(openStart, openEnd, 0, opening.sillHeight, `wall-${seg.id}-sill`, trimMat, WALL_THICKNESS, true);
  }

  if (mats.castShadow) {
    [leftWall, rightWall, lintel, sill].forEach((m) => {
      if (m) mats.shadowGen.addShadowCaster(m);
    });
  }

  if (opening.type === 'window') {
    boxAlong(openStart, openEnd, opening.sillHeight, opening.topHeight, `glass-${seg.id}`, mats.glassMat, WALL_THICKNESS * 0.25);

    // Khung song cửa hình chữ thập (mullion) cho chân thực hơn thay vì tấm kính trơn
    const midAlong = (openStart + openEnd) / 2;
    const midHeight = (opening.sillHeight + opening.topHeight) / 2;
    boxAlong(midAlong - 0.02, midAlong + 0.02, opening.sillHeight, opening.topHeight, `mullionV-${seg.id}`, mats.frameMat, WALL_THICKNESS * 0.3);
    boxAlong(openStart, openEnd, midHeight - 0.02, midHeight + 0.02, `mullionH-${seg.id}`, mats.frameMat, WALL_THICKNESS * 0.3);
  } else {
    const panelMat = opening.type === 'garage_door' ? mats.garageDoorMat : mats.doorMat;
    boxAlong(openStart, openEnd, 0, opening.topHeight, `door-${seg.id}`, panelMat, WALL_THICKNESS * 0.3);

    if (opening.type === 'door') {
      // 2 panel chìm trang trí trên cánh cửa
      const inset = 0.07;
      const panelWidth = openEnd - openStart - inset * 2;
      if (panelWidth > 0.12) {
        const gap = 0.05;
        const totalH = opening.topHeight - inset * 2 - gap;
        const panelH = totalH / 2;
        boxAlong(openStart + inset, openEnd - inset, inset, inset + panelH, `doorPanel1-${seg.id}`, mats.doorPanelMat, WALL_THICKNESS * 0.22);
        boxAlong(openStart + inset, openEnd - inset, inset + panelH + gap, opening.topHeight - inset, `doorPanel2-${seg.id}`, mats.doorPanelMat, WALL_THICKNESS * 0.22);
      }
      // Tay nắm cửa
      const handleAlong = openEnd - 0.09;
      sphereAt(handleAlong, 1.0, `handle-${seg.id}`, mats.hardwareMat, 0.05, WALL_THICKNESS * 0.6);
    }
  }
}

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}
