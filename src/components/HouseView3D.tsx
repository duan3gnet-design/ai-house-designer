import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef } from 'react';
import {
  Engine,
  Scene,
  ArcRotateCamera,
  HemisphericLight,
  DirectionalLight,
  ShadowGenerator,
  MeshBuilder,
  Mesh,
  StandardMaterial,
  Color3,
  Color4,
  Vector3,
} from '@babylonjs/core';
import type { FloorPlan } from '../shared/types';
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
  createFrameMaterial,
  createGlassMaterial,
} from '../babylon/materialFactory';
import { buildFurnitureItem, clearFurnitureMaterialCache } from '../babylon/furnitureFactory';

const SEAM_GAP = 0.004;
const WALL_TRIM = WALL_THICKNESS / 2;
const CEILING_THICKNESS = 0.08;

export type FloorFilter = 'all' | number;

export interface HouseView3DHandle {
  lookFromTop: () => void;
  lookDefault: () => void;
}

interface HouseView3DProps {
  plan: FloorPlan;
  floorFilter: FloorFilter;
  showRoof: boolean;
  showCeiling: boolean;
  showFurniture: boolean;
  wallOpacity: number;
}

const HouseView3D = forwardRef<HouseView3DHandle, HouseView3DProps>(function HouseView3D(
  { plan, floorFilter, showRoof, showCeiling, showFurniture, wallOpacity },
  ref,
) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const cameraRef = useRef<ArcRotateCamera | null>(null);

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
  }), []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const engine = new Engine(canvas, true, { preserveDrawingBuffer: true, stencil: true });
    const scene = new Scene(engine);
    scene.clearColor = new Color4(0.75, 0.86, 0.96, 1);

    const geometry = buildHouseGeometry(plan);
    const topFloor = allFloors[allFloors.length - 1];
    const visibleFloors = floorFilter === 'all' ? allFloors : [floorFilter];
    const isolating = floorFilter !== 'all';

    const floorY = (floor: number) => (isolating ? 0 : (floor - 1) * FLOOR_STEP);
    const numVisibleLevels = isolating ? 1 : allFloors.length;
    const totalHeight = numVisibleLevels * FLOOR_STEP;
    const centerX = plan.landWidth / 2;
    const centerZ = plan.landLength / 2;

    // --- Camera ---
    const camera = new ArcRotateCamera(
      'camera',
      -Math.PI / 3.2,
      Math.PI / 3,
      Math.max(plan.landWidth, plan.landLength, totalHeight) * 1.9,
      new Vector3(centerX, totalHeight / 2, centerZ),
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

    // --- Vật liệu theo lựa chọn của người dùng (plan.materials) ---
    const wallMat = createWallMaterial(scene, plan.materials);
    wallMat.alpha = wallOpacity;
    wallMat.backFaceCulling = false;
    wallMat.separateCullingPass = true;

    const floorMat = createFloorMaterial(scene, plan.materials);
    const ceilingMat = createCeilingMaterial(scene, plan.materials);
    const doorMat = createDoorMaterial(scene, plan.materials);
    const frameMat = createFrameMaterial(scene, plan.materials);
    const glassMat = createGlassMaterial(scene, plan.materials);

    const groundMat = new StandardMaterial('groundMat', scene);
    groundMat.diffuseColor = Color3.FromHexString('#8fbf6f');
    groundMat.specularColor = new Color3(0, 0, 0);

    const garageDoorMat = new StandardMaterial('garageDoorMat', scene);
    garageDoorMat.diffuseColor = Color3.FromHexString('#9aa0a8');
    garageDoorMat.specularColor = new Color3(0.3, 0.3, 0.3);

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
      });
    }

    // --- Tường, có khoét lỗ cửa ra vào / cửa sổ nếu có ---
    geometry.wallSegments
      .filter((seg) => visibleFloors.includes(seg.floor))
      .forEach((seg) => buildWallSegment(scene, seg, floorY(seg.floor), {
        wallMat, glassMat, doorMat, frameMat, garageDoorMat, shadowGen, castShadow: wallOpacity >= 0.95,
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

    // --- Nội thất (giường, sofa, tivi, bồn tắm, bể cá, cây cảnh, đèn...) ---
    if (showFurniture) {
      plan.furniture
        .filter((item) => visibleFloors.includes(item.floor))
        .forEach((item) => {
          // Đèn trần treo sát trần nhà; các món còn lại đặt trên mặt sàn
          const baseY = item.type === 'ceiling_light'
            ? floorY(item.floor) + SLAB_THICKNESS + WALL_HEIGHT - 0.08
            : floorY(item.floor) + SLAB_THICKNESS;
          const node = buildFurnitureItem(scene, item, baseY);
          node.getChildMeshes().forEach((mesh) => {
            mesh.receiveShadows = true;
            shadowGen.addShadowCaster(mesh);
          });
        });
    }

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
      scene.dispose();
      engine.dispose();
      clearFurnitureMaterialCache();
      cameraRef.current = null;
    };
  }, [plan, allFloors, floorFilter, showRoof, showCeiling, showFurniture, wallOpacity]);

  return <canvas ref={canvasRef} className="house-3d-canvas" />;
});

export default HouseView3D;

interface WallMaterials {
  wallMat: StandardMaterial;
  glassMat: StandardMaterial;
  doorMat: StandardMaterial;
  frameMat: StandardMaterial;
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
    name: string, material: StandardMaterial, depth = WALL_THICKNESS,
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
    return box;
  }

  const opening = seg.opening;

  if (!opening) {
    const wall = boxAlong(usableStart, usableEnd, 0, WALL_HEIGHT, `wall-${seg.id}`, mats.wallMat);
    if (wall && mats.castShadow) mats.shadowGen.addShadowCaster(wall);
    return;
  }

  const openStart = clamp(opening.offset, usableStart, usableEnd);
  const openEnd = clamp(opening.offset + opening.width, usableStart, usableEnd);
  const trimMat = opening.type === 'garage_door' ? mats.wallMat : mats.frameMat;

  const leftWall = boxAlong(usableStart, openStart, 0, WALL_HEIGHT, `wall-${seg.id}-left`, mats.wallMat);
  const rightWall = boxAlong(openEnd, usableEnd, 0, WALL_HEIGHT, `wall-${seg.id}-right`, mats.wallMat);
  const lintel = boxAlong(openStart, openEnd, opening.topHeight, WALL_HEIGHT, `wall-${seg.id}-lintel`, trimMat);
  let sill: Mesh | null = null;
  if (opening.sillHeight > 0) {
    sill = boxAlong(openStart, openEnd, 0, opening.sillHeight, `wall-${seg.id}-sill`, trimMat);
  }

  if (mats.castShadow) {
    [leftWall, rightWall, lintel, sill].forEach((m) => {
      if (m) mats.shadowGen.addShadowCaster(m);
    });
  }

  if (opening.type === 'window') {
    boxAlong(openStart, openEnd, opening.sillHeight, opening.topHeight, `glass-${seg.id}`, mats.glassMat, WALL_THICKNESS * 0.25);
  } else {
    const panelMat = opening.type === 'garage_door' ? mats.garageDoorMat : mats.doorMat;
    boxAlong(openStart, openEnd, 0, opening.topHeight, `door-${seg.id}`, panelMat, WALL_THICKNESS * 0.3);
  }
}

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}
