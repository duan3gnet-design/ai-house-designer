import {
  Engine,
  Scene,
  ArcRotateCamera,
  HemisphericLight,
  DirectionalLight,
  ShadowGenerator,
  MeshBuilder,
  type Mesh,
  StandardMaterial,
  Color3,
  Color4,
  Vector3,
  HighlightLayer,
  PointerEventTypes,
} from '@babylonjs/core';
import type { FloorFilter, FloorPlan } from '../shared/types';
import { buildHouseGeometry, SLAB_THICKNESS, FLOOR_STEP, computeFloorLayout, type WallSegment3D } from '../shared/houseGeometry';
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
} from './materialFactory';
import { findFurnitureId } from './furnitureFactory';
import { buildWallSegment, findWallSegmentId, SEAM_GAP } from './wallBuilder';

const CEILING_THICKNESS = 0.08;

export interface SavedCameraState {
  alpha: number;
  beta: number;
  radius: number;
  targetX: number;
  targetY: number;
  targetZ: number;
}

export interface BuildHouseSceneParams {
  canvas: HTMLCanvasElement;
  plan: FloorPlan;
  allFloors: number[];
  floorFilter: FloorFilter;
  showRoof: boolean;
  showCeiling: boolean;
  wallOpacity: number;
  /** Góc nhìn camera muốn khôi phục lại (cùng thiết kế, chỉ đổi cấu hình hiển thị) — null nếu dùng góc mặc định */
  savedCameraState: SavedCameraState | null;
  /** Gọi khi người dùng click chọn (hoặc bỏ chọn) 1 món nội thất trực tiếp trong khung 3D */
  onSelectFurniture: (id: string | null) => void;
  /** Gọi khi người dùng click chọn (hoặc bỏ chọn) 1 đoạn tường/cửa ra vào/cửa sổ trực tiếp trong
   *  khung 3D — tham số là id đoạn tường (WallSegment3D.id) */
  onSelectWallSegment: (wallSegmentId: string | null) => void;
  /** Đọc giá trị mới nhất mà không cần dựng lại scene — dùng để bỏ qua việc chọn nội thất bằng
   *  click khi đang ở chế độ tham quan nhà (camera đổi mục đích cho click) */
  isWalkthroughActive: () => boolean;
}

export interface BuiltHouseScene {
  engine: Engine;
  scene: Scene;
  camera: ArcRotateCamera;
  shadowGen: ShadowGenerator;
  highlightLayer: HighlightLayer;
  /** Mesh của từng đoạn tường (gồm cả cửa/cửa sổ trên đó, nếu có), khoá theo id đoạn tường —
   *  dùng để tô viền sáng khi đoạn tường đó được chọn. */
  wallMeshesBySegmentId: Map<string, Mesh[]>;
  /** Toàn bộ đoạn tường đang hiển thị (đã áp override của người dùng) — dùng để nạp model 3D
   *  tùy chỉnh cho cửa/cửa sổ (xem hooks/useOpeningModels.ts) */
  visibleWallSegments: WallSegment3D[];
}

/**
 * Dựng toàn bộ kiến trúc (tường, sàn, trần, mái), vật liệu, ánh sáng và camera phối cảnh cho 1
 * thiết kế. Đây là phần "nặng" nhất của khung nhìn 3D — tách riêng khỏi HouseView3D.tsx để component
 * chỉ còn lo phần vòng đời React (effect, ref, cleanup), còn hàm này thuần Babylon nên dễ đọc và
 * kiểm thử độc lập hơn.
 */
export function buildHouseScene(params: BuildHouseSceneParams): BuiltHouseScene {
  const {
    canvas, plan, allFloors, floorFilter, showRoof, showCeiling, wallOpacity,
    savedCameraState, onSelectFurniture, onSelectWallSegment, isWalkthroughActive,
  } = params;

  const engine = new Engine(canvas, true, { preserveDrawingBuffer: true, stencil: true });
  const scene = new Scene(engine);
  scene.clearColor = new Color4(0.75, 0.86, 0.96, 1);

  // Nhiều nội thất GLB (Hyper3D Rodin, Blender, Sketchfab...) dùng vật liệu PBR theo chuẩn glTF,
  // cần có environment texture để tính phản xạ/ánh sáng môi trường — nếu thiếu, vật liệu PBR
  // (đặc biệt phần metallic) sẽ bị tối/xám, nhìn như mất màu so với ảnh gốc. Chỉ tạo environment
  // để chiếu sáng, không thêm skybox/ground để không đụng tới hình ảnh sân/trời đã tự dựng bên dưới.
  scene.createDefaultEnvironment({ createSkybox: false, createGround: false });

  const highlightLayer = new HighlightLayer('furnitureHighlight', scene);

  const geometry = buildHouseGeometry(plan);
  const topFloor = allFloors[allFloors.length - 1];
  const { visibleFloors, floorY } = computeFloorLayout(allFloors, floorFilter);
  const numVisibleLevels = floorFilter === 'all' ? allFloors.length : 1;
  const totalHeight = numVisibleLevels * FLOOR_STEP;
  const centerX = plan.landWidth / 2;
  const centerZ = plan.landLength / 2;

  // --- Camera ---
  const camera = new ArcRotateCamera(
    'camera',
    savedCameraState?.alpha ?? -Math.PI / 3.2,
    savedCameraState?.beta ?? Math.PI / 3,
    savedCameraState?.radius ?? Math.max(plan.landWidth, plan.landLength, totalHeight) * 1.9,
    savedCameraState
      ? new Vector3(savedCameraState.targetX, savedCameraState.targetY, savedCameraState.targetZ)
      : new Vector3(centerX, totalHeight / 2, centerZ),
    scene,
  );
  camera.attachControl(true, true);
  camera.lowerRadiusLimit = 3;
  camera.upperRadiusLimit = Math.max(plan.landWidth, plan.landLength, totalHeight) * 4;
  camera.wheelDeltaPercentage = 0.01;
  camera.pinchDeltaPercentage = 0.01;
  camera.panningSensibility = 300;
  camera.inertia = 0.75;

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
  const wallMeshesBySegmentId = new Map<string, Mesh[]>();
  const visibleWallSegments = geometry.wallSegments.filter((seg) => visibleFloors.includes(seg.floor));
  visibleWallSegments.forEach((seg) => {
    const hasCustomModel = !!plan.openingOverrides?.[seg.id]?.customModelDataUrl && !!seg.opening;
    const meshes = buildWallSegment(scene, seg, floorY(seg.floor), {
      wallMat, glassMat, doorMat, doorPanelMat, frameMat, hardwareMat, garageDoorMat, shadowGen, castShadow: wallOpacity >= 0.95,
    }, hasCustomModel);
    if (meshes.length > 0) wallMeshesBySegmentId.set(seg.id, meshes);
  });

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

  // --- Click chọn nội thất/tường-cửa trực tiếp trong khung 3D để sửa (POINTERTAP phân biệt với thao tác kéo xoay camera) ---
  // Bỏ qua khi đang ở chế độ tham quan (walkthrough) — lúc đó click dùng để di chuyển/nhìn quanh,
  // không phải để chọn nội thất/tường.
  scene.onPointerObservable.add((pointerInfo) => {
    if (pointerInfo.type !== PointerEventTypes.POINTERTAP) return;
    if (isWalkthroughActive()) return;
    const pickInfo = pointerInfo.pickInfo;
    if (!pickInfo || !pickInfo.hit || !pickInfo.pickedMesh) {
      onSelectFurniture(null);
      onSelectWallSegment(null);
      return;
    }
    const furnitureId = findFurnitureId(pickInfo.pickedMesh);
    if (furnitureId) {
      onSelectFurniture(furnitureId);
      onSelectWallSegment(null);
      return;
    }
    const wallSegmentId = findWallSegmentId(pickInfo.pickedMesh);
    if (wallSegmentId) {
      onSelectWallSegment(wallSegmentId);
      onSelectFurniture(null);
      return;
    }
    onSelectFurniture(null);
    onSelectWallSegment(null);
  });

  engine.runRenderLoop(() => scene.render());

  return { engine, scene, camera, shadowGen, highlightLayer, wallMeshesBySegmentId, visibleWallSegments };
}
