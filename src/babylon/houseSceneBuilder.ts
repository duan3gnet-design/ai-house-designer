import {
  Engine,
  Scene,
  ArcRotateCamera,
  HemisphericLight,
  DirectionalLight,
  ShadowGenerator,
  MeshBuilder,
  StandardMaterial,
  Color3,
  Color4,
  Vector3,
  HighlightLayer,
  PointerEventTypes,
} from '@babylonjs/core';
import type { FloorFilter, FloorPlan } from '../shared/types';
import { SLAB_THICKNESS, FLOOR_STEP, computeFloorLayout, computeRoomSlabs } from '../shared/houseGeometry';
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
import { findElementId } from './elementPicking';

const CEILING_THICKNESS = 0.08;

export interface SavedCameraState {
  alpha: number;
  beta: number;
  radius: number;
  targetX: number;
  targetY: number;
  targetZ: number;
}

/** Vật liệu dùng chung cho tường + cửa ra vào/cửa sổ — tạo 1 lần ở đây, dùng lại khi
 *  hooks/useDesignElementsSync.ts dựng từng WallElement/OpeningElement riêng lẻ. */
export interface SceneMaterials {
  wallMat: StandardMaterial;
  floorMat: StandardMaterial;
  ceilingMat: StandardMaterial;
  doorMat: StandardMaterial;
  doorPanelMat: StandardMaterial;
  frameMat: StandardMaterial;
  glassMat: StandardMaterial;
  hardwareMat: StandardMaterial;
  garageDoorMat: StandardMaterial;
  /** true nếu tường đủ đặc (không trong suốt) để đổ bóng — tránh bóng kỳ lạ xuyên qua tường mờ */
  castShadow: boolean;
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
  /** Gọi khi người dùng click chọn (hoặc bỏ chọn) 1 bộ phận thiết kế (tường/cửa/nội thất) trực
   *  tiếp trong khung 3D */
  onSelectElement: (elementId: string | null) => void;
  /** Đọc giá trị mới nhất mà không cần dựng lại scene — dùng để bỏ qua việc chọn bộ phận bằng
   *  click khi đang ở chế độ tham quan nhà (camera đổi mục đích cho click) */
  isWalkthroughActive: () => boolean;
}

export interface BuiltHouseScene {
  engine: Engine;
  scene: Scene;
  camera: ArcRotateCamera;
  shadowGen: ShadowGenerator;
  highlightLayer: HighlightLayer;
  materials: SceneMaterials;
}

/**
 * Dựng "khung xương" của phối cảnh 3D: camera, ánh sáng, vật liệu, sân/nền đất, sàn từng phòng,
 * trần, mái. KHÔNG còn dựng tường/cửa/nội thất ở đây nữa — những thứ đó giờ là các bộ phận thiết
 * kế độc lập (plan.elements), được dựng/dựng lại riêng lẻ bởi hooks/useDesignElementsSync.ts.
 * Nhờ vậy sửa 1 bộ phận (đổi vị trí 1 cái cửa, kéo lại 1 món nội thất...) không còn làm dựng lại
 * toàn bộ khung xương nặng nề này nữa — chỉ khi đổi bố cục phòng/tầng/vật liệu/mái/trần/độ trong
 * suốt tường mới cần.
 */
export function buildHouseScene(params: BuildHouseSceneParams): BuiltHouseScene {
  const {
    canvas, plan, allFloors, floorFilter, showRoof, showCeiling, wallOpacity,
    savedCameraState, onSelectElement, isWalkthroughActive,
  } = params;

  const engine = new Engine(canvas, true, { preserveDrawingBuffer: true, stencil: true });
  const scene = new Scene(engine);
  scene.clearColor = new Color4(0.75, 0.86, 0.96, 1);

  // Nhiều nội thất/cửa GLB (Hyper3D Rodin, Blender, Sketchfab...) dùng vật liệu PBR theo chuẩn
  // glTF, cần có environment texture để tính phản xạ/ánh sáng môi trường — nếu thiếu, vật liệu
  // PBR (đặc biệt phần metallic) sẽ bị tối/xám. Chỉ tạo environment để chiếu sáng, không thêm
  // skybox/ground để không đụng tới hình ảnh sân/trời đã tự dựng bên dưới.
  scene.createDefaultEnvironment({ createSkybox: false, createGround: false });

  const highlightLayer = new HighlightLayer('elementHighlight', scene);

  const roomSlabs = computeRoomSlabs(plan);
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
  camera.pinchDeltaPercentage = 0.01;
  camera.panningSensibility = 300;
  camera.inertia = 0.75;

  // --- Zoom lăn chuột hướng về vị trí con trỏ, thay vì luôn zoom thẳng về `target` cố định ---
  // Input lăn chuột mặc định của ArcRotateCamera chỉ đổi `radius` (tiến/lùi về đúng `target`),
  // không quan tâm con trỏ đang trỏ vào đâu trên màn hình — cảm giác zoom bị "lệch tâm" khi
  // đang nhìn góc xa target. Tắt input mặc định đó, tự xử lý: mỗi lần lăn chuột vừa đổi radius
  // như cũ (giữ nguyên tốc độ ~1%/lần lăn, tương đương wheelDeltaPercentage cũ), vừa kéo dần
  // `target` về đúng điểm 3D dưới con trỏ theo cùng tỉ lệ đang zoom — càng zoom vào, tâm nhìn
  // càng dịch sát vị trí con trỏ đang trỏ tới.
  camera.inputs.removeByType('ArcRotateCameraMouseWheelInput');
  const WHEEL_ZOOM_PERCENTAGE = 0.06;
  scene.onPointerObservable.add((pointerInfo) => {
    if (pointerInfo.type !== PointerEventTypes.POINTERWHEEL) return;
    const wheelEvent = pointerInfo.event as WheelEvent;
    if (wheelEvent.deltaY === 0) return;
    wheelEvent.preventDefault();

    const zoomFactor = 1 + Math.sign(wheelEvent.deltaY) * WHEEL_ZOOM_PERCENTAGE;
    const lowerLimit = camera.lowerRadiusLimit ?? 0.01;
    const upperLimit = camera.upperRadiusLimit ?? camera.radius * zoomFactor;
    const newRadius = Math.min(Math.max(camera.radius * zoomFactor, lowerLimit), upperLimit);
    const appliedFactor = newRadius / camera.radius;

    // Điểm 3D dưới con trỏ chuột (nếu con trỏ không trỏ vào vật thể nào thì dùng target hiện tại,
    // coi như zoom bình thường)
    const pick = scene.pick(scene.pointerX, scene.pointerY, undefined, false, camera);
    const pivot = pick?.hit && pick.pickedPoint ? pick.pickedPoint : camera.target;

    camera.target = Vector3.Lerp(camera.target, pivot, 1 - appliedFactor);
    camera.radius = newRadius;
  }, PointerEventTypes.POINTERWHEEL);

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
  roomSlabs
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

  // --- Mái nhà ---
  const shouldShowRoof = showRoof && (floorFilter === 'all' || floorFilter === topFloor);
  if (shouldShowRoof) {
    const roofY = floorY(topFloor) + FLOOR_STEP;
    const roof = MeshBuilder.CreateBox('roof', {
      width: plan.landWidth + 0.6,
      depth: plan.landLength + 0.6,
      height: 0.25,
    }, scene);
    roof.position.set(centerX, roofY + 0.125 + 0.004, centerZ);
    roof.material = roofMat;
    shadowGen.addShadowCaster(roof);
  }

  // --- Click chọn 1 bộ phận thiết kế (tường/cửa/nội thất) trực tiếp trong khung 3D để sửa
  // (POINTERTAP phân biệt với thao tác kéo xoay camera) ---
  // Bỏ qua khi đang ở chế độ tham quan (walkthrough) — lúc đó click dùng để di chuyển/nhìn quanh,
  // không phải để chọn bộ phận.
  scene.onPointerObservable.add((pointerInfo) => {
    if (pointerInfo.type !== PointerEventTypes.POINTERTAP) return;
    if (isWalkthroughActive()) return;
    const pickInfo = pointerInfo.pickInfo;
    if (!pickInfo || !pickInfo.hit || !pickInfo.pickedMesh) {
      onSelectElement(null);
      return;
    }
    onSelectElement(findElementId(pickInfo.pickedMesh));
  });

  engine.runRenderLoop(() => scene.render());

  return {
    engine, scene, camera, shadowGen, highlightLayer,
    materials: {
      wallMat, floorMat, ceilingMat, doorMat, doorPanelMat, frameMat, glassMat, hardwareMat, garageDoorMat,
      castShadow: wallOpacity >= 0.95,
    },
  };
}
