import { useEffect, useMemo, useRef, useState } from 'react';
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
} from '@babylonjs/core';
import type { FloorPlan, RoomType } from '../shared/types';
import { buildHouseGeometry } from '../shared/houseGeometry';

const ROOM_COLORS_3D: Record<string, string> = {
  living_room: '#f5d98a',
  kitchen: '#f0a3a3',
  bedroom: '#8fb8f0',
  bathroom: '#93dbe6',
  dining_room: '#f2b57a',
  garage: '#c7cad1',
  balcony: '#a9e0b8',
  stairs: '#cbaee6',
  hallway: '#dcdfe4',
  yard: '#7fcf8f',
  worship_room: '#e69a9a',
  storage: '#e6d97a',
  other: '#e5e7eb',
};

const WALL_THICKNESS = 0.15;
const WALL_HEIGHT = 3.0;
const SLAB_THICKNESS = 0.2;
const FLOOR_STEP = WALL_HEIGHT + SLAB_THICKNESS;

type FloorFilter = 'all' | number;

export default function HouseView3D({ plan }: { plan: FloorPlan }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const cameraRef = useRef<ArcRotateCamera | null>(null);

  const allFloors = useMemo(
    () => Array.from(new Set(plan.rooms.map((r) => r.floor))).sort((a, b) => a - b),
    [plan.rooms],
  );

  const [floorFilter, setFloorFilter] = useState<FloorFilter>('all');
  const [showRoof, setShowRoof] = useState(true);
  const [wallOpacity, setWallOpacity] = useState(0.2);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    // Hàm xử lý chặn cuộn, định nghĩa đúng kiểu WheelEvent của trình duyệt
    const handleWheel = (event: WheelEvent) => {
      event.preventDefault();  // Chặn trình duyệt cuộn trang cha
      event.stopPropagation(); // Chặn sự kiện nổi bọt lên các div cha của React

      // Viết logic xử lý zoom/scroll canvas của bạn ở đây
      console.log('Dữ liệu cuộn:', event.deltaY);
    };

    // Bắt buộc cấu hình { passive: false } để preventDefault có tác dụng
    canvas.addEventListener('wheel', handleWheel, { passive: false });

    // Hủy lắng nghe sự kiện khi component bị unmount để tránh rò rỉ bộ nhớ
    return () => {
      canvas.removeEventListener('wheel', handleWheel);
    };
  }, []);
  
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

    // Khi xem riêng 1 tầng, đưa tầng đó về ngang mặt đất (y=0) cho dễ quan sát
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
    camera.attachControl(canvas, true);
    camera.lowerRadiusLimit = 3;
    camera.upperRadiusLimit = Math.max(plan.landWidth, plan.landLength, totalHeight) * 4;
    camera.wheelDeltaPercentage = 0.01;
    camera.panningSensibility = 300;
    cameraRef.current = camera;

    // --- Ánh sáng ---
    const hemi = new HemisphericLight('hemi', new Vector3(0, 1, 0), scene);
    hemi.intensity = 0.8;

    const dir = new DirectionalLight('dir', new Vector3(-0.5, -1, -0.4), scene);
    dir.position = new Vector3(centerX + 12, totalHeight + 18, centerZ + 12);
    dir.intensity = 0.55;

    const shadowGen = new ShadowGenerator(1024, dir);
    shadowGen.usePoissonSampling = true;

    // --- Vật liệu dùng chung ---
    const materialCache = new Map<string, StandardMaterial>();
    function getMaterial(hex: string, key: string): StandardMaterial {
      const cached = materialCache.get(key);
      if (cached) return cached;
      const mat = new StandardMaterial(key, scene);
      mat.diffuseColor = Color3.FromHexString(hex);
      mat.specularColor = new Color3(0.05, 0.05, 0.05);
      materialCache.set(key, mat);
      return mat;
    }

    // --- Sân/nền đất ---
    const ground = MeshBuilder.CreateGround('ground', {
      width: plan.landWidth + 8,
      height: plan.landLength + 8,
    }, scene);
    ground.material = getMaterial('#8fbf6f', 'groundMat');
    ground.position.set(centerX, -0.02, centerZ);
    ground.receiveShadows = true;

    // --- Sàn từng phòng (chỉ các tầng đang hiển thị) ---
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
        box.material = getMaterial(
          ROOM_COLORS_3D[slab.type as RoomType] ?? ROOM_COLORS_3D.other,
          `slabmat-${slab.type}`,
        );
        box.receiveShadows = true;
      });

    // --- Tường (chỉ các tầng đang hiển thị, có thể trong suốt) ---
    const wallMat = getMaterial('#f7f5ef', 'wallMat');
    wallMat.alpha = wallOpacity;
    wallMat.backFaceCulling = false;

    geometry.wallSegments
      .filter((seg) => visibleFloors.includes(seg.floor))
      .forEach((seg) => {
        const dx = seg.x2 - seg.x1;
        const dy = seg.y2 - seg.y1;
        const length = Math.sqrt(dx * dx + dy * dy);
        if (length < 0.05) return;

        const y = floorY(seg.floor) + SLAB_THICKNESS;
        const angle = Math.atan2(dy, dx);

        const wall = MeshBuilder.CreateBox(`wall-${seg.id}`, {
          width: length,
          depth: WALL_THICKNESS,
          height: WALL_HEIGHT,
        }, scene);
        wall.position.set((seg.x1 + seg.x2) / 2, y + WALL_HEIGHT / 2, (seg.y1 + seg.y2) / 2);
        wall.rotation.y = -angle;
        wall.material = wallMat;
        wall.receiveShadows = true;
        if (wallOpacity >= 0.95) shadowGen.addShadowCaster(wall);
      });

    // --- Mái nhà: chỉ hiện khi xem "tất cả các tầng" hoặc đang xem đúng tầng trên cùng ---
    const shouldShowRoof = showRoof && (floorFilter === 'all' || floorFilter === topFloor);
    if (shouldShowRoof) {
      const roofY = floorY(topFloor) + FLOOR_STEP;
      const roof = MeshBuilder.CreateBox('roof', {
        width: plan.landWidth + 0.6,
        depth: plan.landLength + 0.6,
        height: 0.25,
      }, scene);
      roof.position.set(centerX, roofY + 0.125, centerZ);
      roof.material = getMaterial('#8a4a3a', 'roofMat');
      shadowGen.addShadowCaster(roof);
    }

    // --- Render loop & resize ---
    engine.runRenderLoop(() => scene.render());
    const handleResize = () => engine.resize();
    window.addEventListener('resize', handleResize);
    const resizeObserver = new ResizeObserver(() => engine.resize());
    resizeObserver.observe(canvas);

    return () => {
      window.removeEventListener('resize', handleResize);
      resizeObserver.disconnect();
      scene.dispose();
      engine.dispose();
      cameraRef.current = null;
    };
  }, [plan, allFloors, floorFilter, showRoof, wallOpacity]);

  function lookFromTop() {
    const cam = cameraRef.current;
    if (!cam) return;
    cam.alpha = -Math.PI / 2;
    cam.beta = 0.18;
  }

  function lookDefault() {
    const cam = cameraRef.current;
    if (!cam) return;
    cam.alpha = -Math.PI / 3.2;
    cam.beta = Math.PI / 3;
  }

  return (
    <div className="view3d-wrapper">
      <div className="view3d-toolbar">
        <div className="view3d-control">
          <span>Tầng xem</span>
          <div className="view3d-floor-buttons">
            <button type="button" className={floorFilter === 'all' ? 'active' : ''} onClick={() => setFloorFilter('all')}>
              Tất cả
            </button>
            {allFloors.map((f) => (
              <button key={f} type="button" className={floorFilter === f ? 'active' : ''} onClick={() => setFloorFilter(f)}>
                Tầng {f}
              </button>
            ))}
          </div>
        </div>

        <label className="view3d-control view3d-checkbox">
          <input type="checkbox" checked={showRoof} onChange={(e) => setShowRoof(e.target.checked)} />
          Hiện mái
        </label>

        <label className="view3d-control">
          <span>Độ trong suốt tường</span>
          <input
            type="range" min={0.15} max={1} step={0.05} value={wallOpacity}
            onChange={(e) => setWallOpacity(Number(e.target.value))}
          />
        </label>

        <div className="view3d-control view3d-camera-buttons">
          <button type="button" onClick={lookDefault}>Góc phối cảnh</button>
          <button type="button" onClick={lookFromTop}>Nhìn từ trên xuống</button>
        </div>
      </div>

      <canvas ref={canvasRef} className="house-3d-canvas" />
    </div>
  );
}
