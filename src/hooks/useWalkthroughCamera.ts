import { useEffect, type MutableRefObject } from 'react';
import {
  ArcRotateCamera,
  Color3,
  MeshBuilder,
  PointerEventTypes,
  Ray,
  Scene,
  StandardMaterial,
  UniversalCamera,
  Vector3,
  type PointerInfo,
} from '@babylonjs/core';
import type { FloorFilter, FloorPlan } from '../shared/types';
import { SLAB_THICKNESS, computeFloorLayout } from '../shared/houseGeometry';

/** Chiều cao mắt người tham quan tính từ mặt sàn */
const WALK_EYE_HEIGHT = 1.65;
/** Tốc độ đi bộ khi dùng "click để di chuyển", tính bằng m/s */
const WALK_CLICK_SPEED = 2.2;

interface UseWalkthroughCameraParams {
  sceneRef: MutableRefObject<Scene | null>;
  canvasRef: MutableRefObject<HTMLCanvasElement | null>;
  arcCameraRef: MutableRefObject<ArcRotateCamera | null>;
  plan: FloorPlan;
  allFloors: number[];
  floorFilter: FloorFilter;
  /** true khi chế độ tham quan đang bật */
  active: boolean;
  /** Phòng bắt đầu tham quan; null = bắt đầu ở vị trí trung tâm nhà */
  roomId: string | null;
  /** Gọi khi người dùng tự thoát tham quan bằng phím ESC */
  onExit: () => void;
}

/**
 * Chế độ "Tham quan nhà" — camera góc nhìn người thứ nhất (UniversalCamera). Click vào sàn để tự
 * động đi tới điểm đó (có đánh dấu điểm đến + dò vật cản phía trước), kéo chuột để nhìn quanh, hoặc
 * dùng WASD/phím mũi tên để đi thủ công — có trọng lực + va chạm với tường/sàn/nội thất để đi lại
 * tự nhiên trong nhà.
 *
 * KHÔNG đụng tới scene/kiến trúc/nội thất đã dựng sẵn (xem houseSceneBuilder.ts, useFurnitureSync.ts)
 * — chỉ tạm đổi activeCamera của scene, nên bật/tắt tham quan không làm dựng lại toàn bộ mô hình.
 */
export function useWalkthroughCamera(params: UseWalkthroughCameraParams): void {
  const { sceneRef, canvasRef, arcCameraRef, plan, allFloors, floorFilter, active, roomId, onExit } = params;

  useEffect(() => {
    if (!active) return;

    const scene = sceneRef.current;
    const canvas = canvasRef.current;
    const arcCamera = arcCameraRef.current;
    if (!scene || !canvas || !arcCamera) return;

    scene.collisionsEnabled = true;
    scene.gravity = new Vector3(0, -0.9, 0);

    const { floorY } = computeFloorLayout(allFloors, floorFilter);
    // Nếu có chọn phòng cụ thể, bắt đầu tham quan ngay tại tâm phòng đó; nếu không, bắt đầu ở giữa
    // nhà, trên tầng trệt (nếu đang xem "Tất cả" tầng) hoặc tầng đang lọc.
    const targetRoom = roomId ? plan.rooms.find((r) => r.id === roomId) ?? null : null;
    const startFloor = targetRoom ? targetRoom.floor : (floorFilter === 'all' ? allFloors[0] : floorFilter);
    const startX = targetRoom ? targetRoom.x + targetRoom.width / 2 : plan.landWidth / 2;
    const startZ = targetRoom ? targetRoom.y + targetRoom.height / 2 : plan.landLength / 2;
    const startY = floorY(startFloor) + SLAB_THICKNESS + WALK_EYE_HEIGHT;

    const walkCamera = new UniversalCamera('walkCamera', new Vector3(startX, startY, startZ), scene);
    walkCamera.minZ = 0.05;
    // Tốc độ đi bộ vừa phải — nhanh quá dễ gây cảm giác “lướt” không tự nhiên, góp phần chóng mặt
    walkCamera.speed = 1;
    // Độ nhạy chuột (số càng cao càng ít nhạy) để tránh xoay quá nhanh/giật
    walkCamera.angularSensibility = 2000;
    // Tắt quán tính xoay/di chuyển — camera phản hồi đúng ngay theo thao tác, không “trôi” tiếp sau
    // khi ngừng di chuột/nhả phím. Camera “trôi” không khớp thao tác tay là nguyên nhân phổ biến
    // gây chóng mặt/say khi dùng camera góc nhìn người thứ nhất trên trình duyệt.
    walkCamera.inertia = 0;
    // Mở rộng góc nhìn (FOV) gần với tầm nhìn tự nhiên hơn mặc định (khá hẹp), giảm cảm giác
    // “ống nhòm” khi di chuyển — cũng giúp giảm chóng mặt.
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

    // Giới hạn góc ngước lên/cúi xuống ±85° — nếu không, di chuột lên/xuống quá đà có thể khiến
    // góc nhìn “lật qua đỉnh đầu”, gây mất phương hướng/chóng mặt rất mạnh.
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

    // Nhấn ESC để thoát tham quan
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onExit();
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
  }, [active, roomId]);
}
