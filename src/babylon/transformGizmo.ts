import {
  ArcRotateCamera, Color3, Mesh, MeshBuilder, PointerDragBehavior, Scene, StandardMaterial,
  TransformNode, Vector3,
} from '@babylonjs/core';
import { SEAM_GAP } from './wallElementBuilder';
import { SLAB_THICKNESS } from '../shared/houseGeometry';
import type { FurnitureItem, OpeningElement } from '../shared/types';

/** Bán kính (m) đặt tay cầm xoay quanh tâm bộ phận đang chọn */
const ROTATE_HANDLE_RADIUS = 0.55;
/** Độ cao (m) nâng tay cầm xoay lên phía trên đỉnh bộ phận, để dễ nhìn thấy/dễ click */
const HANDLE_LIFT = 0.2;

export interface TransformControlsHandle {
  dispose: () => void;
}

export interface AttachTransformControlsParams {
  scene: Scene;
  camera: ArcRotateCamera;
  /** Node của bộ phận đang chọn (TransformNode cho nội thất/cửa, dựng ở
   *  hooks/useDesignElementsSync.ts) */
  root: TransformNode | Mesh;
  element: FurnitureItem | OpeningElement;
  /** Toạ độ Y (m) của mặt sàn tầng chứa bộ phận này — chỉ dùng để đặt đúng độ cao tay cầm xoay
   *  cho cửa/cửa sổ (nội thất tự suy ra từ `root.position.y` sẵn có, không cần tham số này). */
  floorBaseY: number;
  /** Lưu lại 1 patch (vị trí mới hoặc góc xoay mới) vào store — CHỈ gọi 1 lần khi thả chuột
   *  (không gọi liên tục trong lúc đang kéo — xem ghi chú trong thân hàm bên dưới để biết vì
   *  sao lưu liên tục sẽ làm cửa/cửa sổ "đứng yên" giữa chừng). */
  patchElement: (patch: { x: number; y: number } | { rotationDeg: number }) => void;
}

/**
 * Gắn điều khiển kéo-thả trực tiếp trong khung 3D cho 1 bộ phận thiết kế đang được chọn (nội
 * thất hoặc cửa ra vào/cửa sổ/cửa gara — KHÔNG dùng cho tường, vì tường sinh tự động theo bố cục
 * phòng, không có vị trí/góc xoay riêng để sửa):
 *
 * - KÉO THẲNG: giữ chuột lên chính bộ phận rồi rê ngang — dùng `PointerDragBehavior` gắn thẳng
 *   lên node của bộ phận, giới hạn trong mặt phẳng ngang (Y không đổi). Babylon tự di chuyển
 *   node ngay khi kéo (rất mượt, không cần dựng lại gì — kể cả cửa/cửa sổ: các mesh con của nó
 *   tuy đặt theo toạ độ TUYỆT ĐỐI, nhưng dịch chuyển cả node cha "wrapper" vẫn dịch đúng cả khối
 *   theo, xem babylon/openingElementBuilder.ts). CHỈ lưu vào store lúc thả chuột — nếu lưu liên
 *   tục trong lúc kéo, mỗi lần lưu sẽ khiến hooks/useDesignElementsSync.ts huỷ + dựng lại node
 *   MỚI, trong khi tay đang kéo node CŨ đã bị huỷ, khiến bộ phận "đứng yên" giữa chừng.
 *
 * - XOAY: 1 tay cầm hình cầu nhỏ màu vàng, đặt cách tâm bộ phận `ROTATE_HANDLE_RADIUS` mét theo
 *   đúng góc xoay hiện tại — kéo tay cầm này quanh tâm để đổi góc. Vì nội thất và cửa/tường dùng
 *   2 chiều dương góc xoay NGƯỢC NHAU khi dựng hình (so sánh babylon/furnitureFactory.ts với
 *   babylon/wallElementBuilder.ts + openingElementBuilder.ts), công thức quy đổi từ vị trí tay
 *   cầm sang `rotationDeg` (và ngược lại) phải tách riêng theo từng loại.
 */
export function attachElementTransformControls(params: AttachTransformControlsParams): TransformControlsHandle {
  const { scene, camera, root, element, floorBaseY, patchElement } = params;
  const isFurniture = element.kind === 'furniture';

  // Cửa/cửa sổ: node "wrapper" luôn bắt đầu ở gốc (0,0,0) — các mesh con của nó (đà/bậu/khung/
  // kính/cánh cửa) đặt theo toạ độ TUYỆT ĐỐI dựa trên `element.x/y`, không phải toạ độ cục bộ
  // theo cha (xem babylon/openingElementBuilder.ts). Vì vậy `root.position` khi đang kéo chỉ là
  // ĐỘ DỜI so với gốc `element.x/y`, chứ không phải toạ độ tuyệt đối — phải cộng lại mới ra đúng
  // vị trí thế giới. Nội thất thì `root.position` vốn đã là toạ độ tuyệt đối (item.x/y) sẵn rồi.
  const originX = isFurniture ? 0 : (element as OpeningElement).x;
  const originZ = isFurniture ? 0 : (element as OpeningElement).y;
  function getCenter(): { x: number; z: number } {
    return { x: originX + root.position.x, z: originZ + root.position.z };
  }

  const restHeight = isFurniture
    ? root.position.y + (element as FurnitureItem).height + HANDLE_LIFT
    : floorBaseY + SLAB_THICKNESS + SEAM_GAP + (element as OpeningElement).topHeight + HANDLE_LIFT;

  function suspendCamera() { camera.detachControl(); }
  function resumeCamera() { camera.attachControl(true, true); }

  // --- Kéo thẳng (đổi vị trí X/Y) ---
  const translateDrag = new PointerDragBehavior({ dragPlaneNormal: new Vector3(0, 1, 0) });
  translateDrag.useObjectOrientationForDragging = false;
  translateDrag.onDragStartObservable.add(suspendCamera);
  translateDrag.onDragEndObservable.add(() => {
    resumeCamera();
    const c = getCenter();
    patchElement({ x: c.x, y: c.z });
  });
  root.addBehavior(translateDrag);

  // --- Tay cầm xoay ---
  const handleMat = new StandardMaterial('rotateHandleMat', scene);
  handleMat.diffuseColor = Color3.FromHexString('#facc15');
  handleMat.emissiveColor = Color3.FromHexString('#facc15');
  handleMat.specularColor = new Color3(0, 0, 0);

  const handle = MeshBuilder.CreateSphere(`rotateHandle-${element.id}`, { diameter: 0.16, segments: 12 }, scene);
  handle.material = handleMat;
  handle.isPickable = true;

  function offsetForDeg(deg: number): { x: number; z: number } {
    const rad = (deg * Math.PI) / 180;
    return isFurniture
      ? { x: Math.cos(rad) * ROTATE_HANDLE_RADIUS, z: -Math.sin(rad) * ROTATE_HANDLE_RADIUS }
      : { x: Math.cos(rad) * ROTATE_HANDLE_RADIUS, z: Math.sin(rad) * ROTATE_HANDLE_RADIUS };
  }
  function degForOffset(dx: number, dz: number): number {
    const rad = isFurniture ? Math.atan2(-dz, dx) : Math.atan2(dz, dx);
    return ((rad * 180) / Math.PI + 360) % 360;
  }

  let liveRotationDeg = element.rotationDeg;
  function placeHandle(deg: number) {
    const c = getCenter();
    const off = offsetForDeg(deg);
    handle.position.set(c.x + off.x, restHeight, c.z + off.z);
  }
  placeHandle(liveRotationDeg);

  // Tay cầm phải theo vị trí bộ phận nếu bộ phận đang bị kéo thẳng cùng lúc — chỉ tự cập nhật vị
  // trí lại mỗi khung hình khi KHÔNG đang tự kéo chính tay cầm xoay (nếu không sẽ đè lên vị trí
  // người dùng đang kéo).
  let rotating = false;
  const followObserver = scene.onBeforeRenderObservable.add(() => {
    if (!rotating) placeHandle(liveRotationDeg);
  });

  const rotateDrag = new PointerDragBehavior({ dragPlaneNormal: new Vector3(0, 1, 0) });
  rotateDrag.useObjectOrientationForDragging = false;
  rotateDrag.onDragStartObservable.add(() => {
    rotating = true;
    suspendCamera();
  });
  rotateDrag.onDragObservable.add(() => {
    const c = getCenter();
    const deg = degForOffset(handle.position.x - c.x, handle.position.z - c.z);
    liveRotationDeg = deg;
    placeHandle(deg); // "ghìm" tay cầm luôn nằm đúng trên vòng tròn bán kính cố định
    if (isFurniture) {
      // Nội thất: xoay trực tiếp ngay trong Babylon — mượt, không cần lưu store cho tới khi thả tay
      root.rotation.y = (deg * Math.PI) / 180;
    }
    // Cửa/cửa sổ: mesh con đặt theo toạ độ TUYỆT ĐỐI quanh tâm CŨ (xem ghi chú ở đầu file), nên
    // không thể xoay-xem-trước rẻ tiền ngay trong Babylon như nội thất — và KHÔNG được lưu vào
    // store liên tục trong lúc kéo (làm vậy sẽ khiến useDesignElementsSync huỷ + dựng lại node
    // MỚI giữa chừng, trong khi tay cầm vẫn đang điều khiển node CŨ đã bị huỷ — cửa/cửa sổ sẽ
    // đứng yên không xoay được). Vì vậy chỉ tay cầm xoay mượt khi đang kéo, hình khối thật của
    // cửa/cửa sổ cập nhật đúng góc khi thả chuột (xem onDragEndObservable).
  });
  rotateDrag.onDragEndObservable.add(() => {
    rotating = false;
    resumeCamera();
    patchElement({ rotationDeg: liveRotationDeg });
  });
  handle.addBehavior(rotateDrag);

  return {
    dispose: () => {
      root.removeBehavior(translateDrag);
      handle.removeBehavior(rotateDrag);
      scene.onBeforeRenderObservable.remove(followObserver);
      handle.dispose();
      handleMat.dispose();
    },
  };
}
