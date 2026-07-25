import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import {
  Engine,
  Scene,
  ArcRotateCamera,
  HemisphericLight,
  Color4,
  Vector3,
  SceneLoader,
} from '@babylonjs/core';
import '@babylonjs/loaders/glTF';

export interface Model3DPreviewHandle {
  /** Chụp đúng khung hình đang hiển thị (đúng góc xoay/zoom hiện tại), trả về null nếu
   *  scene chưa dựng xong hoặc không chụp được */
  captureSnapshot: () => string | null;
}

/**
 * Khung xem trước 1 model .glb (data URL) — dựng scene Babylon riêng, tự canh khung (auto-frame)
 * theo kích thước thật của model, cho phép xoay/zoom bằng chuột để xem chính xác trước khi chọn.
 * Nếu truyền `onSnapshot`, sẽ tự động chụp 1 ảnh khung hình (góc mặc định) sau khi model canh
 * khung xong — dùng cho lần đầu tiên khi model chưa có ảnh đại diện. Để chụp theo đúng góc
 * người dùng đang xoay/zoom (ví dụ khi bấm nút "chụp lại"), dùng ref và gọi `captureSnapshot()`
 * thay vì dựa vào `onSnapshot` — gọi trực tiếp sẽ không dựng lại camera nên giữ nguyên góc nhìn.
 */
const Model3DPreviewCanvas = forwardRef<Model3DPreviewHandle, { dataUrl: string; onSnapshot?: (thumbnailDataUrl: string) => void }>(
  function Model3DPreviewCanvas({ dataUrl, onSnapshot }, ref) {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const engineRef = useRef<Engine | null>(null);
    const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');

    useImperativeHandle(
      ref,
      () => ({
        captureSnapshot: () => {
          const renderCanvas = engineRef.current?.getRenderingCanvas();
          if (!renderCanvas) return null;
          try {
            return renderCanvas.toDataURL('image/jpeg', 0.85);
          } catch {
            return null;
          }
        },
      }),
      [],
    );

    useEffect(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      let disposed = false;
      setStatus('loading');

      const engine = new Engine(canvas, true, { preserveDrawingBuffer: true });
      engineRef.current = engine;
      const scene = new Scene(engine);
      scene.clearColor = new Color4(0.95, 0.95, 0.97, 1);
      // KHÔNG dùng scene.createDefaultEnvironment(): hàm này kích hoạt 1 bước tính toán ánh sáng
      // môi trường (cubemapToSphericalPolynomial) chạy ngầm qua nhiều khung hình, dùng callback
      // nội bộ của Babylon mà code bên ngoài không bắt (try/catch) được — nếu scene bị dispose
      // (ví dụ người dùng đổi sang model khác) trước khi nó chạy xong sẽ crash toàn ứng dụng
      // (lỗi "Cannot read properties of null (reading 'program')" trong PostProcess.apply).
      // Dùng nhiều đèn tĩnh (không cần môi trường phản chiếu) thay thế — đủ sáng để xem trước,
      // không có bước tính toán bất đồng bộ nào có thể gây crash.
      const hemiTop = new HemisphericLight('previewHemiTop', new Vector3(0, 1, 0.3), scene);
      hemiTop.intensity = 1.1;
      const hemiFill = new HemisphericLight('previewHemiFill', new Vector3(0, -1, -0.4), scene);
      hemiFill.intensity = 0.45;
      const hemiSide = new HemisphericLight('previewHemiSide', new Vector3(1, 0.2, -0.5), scene);
      hemiSide.intensity = 0.35;

      const camera = new ArcRotateCamera('previewCam', -Math.PI / 3, Math.PI / 2.6, 3, Vector3.Zero(), scene);
      camera.attachControl(canvas, true);
      camera.wheelDeltaPercentage = 0.02;
      camera.lowerRadiusLimit = 0.1;
      camera.panningSensibility = 0;

      SceneLoader.ImportMeshAsync(null, '', dataUrl, scene, undefined, '.glb')
        .then((result) => {
          if (disposed) return;
          try {
            const meshes = result.meshes;
            if (meshes.length === 0) {
              setStatus('error');
              return;
            }
            // Canh khung camera vừa khít với model, bất kể kích thước gốc của file .glb ra sao
            const { min, max } = meshes[0].getHierarchyBoundingVectors(true);
            const size = max.subtract(min);
            const center = min.add(max).scale(0.5);
            const radius = Math.max(size.x, size.y, size.z, 0.2) * 1.6;

            camera.target = center;
            camera.radius = radius;
            camera.lowerRadiusLimit = radius * 0.2;
            camera.upperRadiusLimit = radius * 4;

            setStatus('ready');

            // Chụp ảnh đại diện (góc mặc định) sau khi TOÀN BỘ vật liệu/texture PBR tải xong —
            // chỉ dùng cho lần đầu model chưa có ảnh đại diện (xem onSnapshot phía trên).
            if (onSnapshot) {
              scene.executeWhenReady(() => {
                if (disposed) return;
                scene.onAfterRenderObservable.addOnce(() => {
                  if (disposed) return;
                  try {
                    const renderCanvas = engine.getRenderingCanvas();
                    if (renderCanvas) onSnapshot(renderCanvas.toDataURL('image/jpeg', 0.85));
                  } catch {
                    // Không chụp được (ví dụ canvas bị taint) thì bỏ qua, không ảnh hưởng xem trước chính
                  }
                });
              });
            }
          } catch {
            // Scene/camera có thể đã bị dọn dẹp giữa chừng (ví dụ người dùng chuyển sang model khác
            // ngay trong lúc đang tải) — bỏ qua, không làm crash ứng dụng
            if (!disposed) setStatus('error');
          }
        })
        .catch(() => {
          if (!disposed) setStatus('error');
        });

      engine.runRenderLoop(() => {
        // Khung hình có thể được yêu cầu vẽ thêm 1 lần cuối ngay trước khi engine bị dispose
        // (do requestAnimationFrame đã xếp hàng), lúc đó shader program nội bộ có thể đã về
        // null — kiểm tra `disposed` và bao try/catch để tránh crash toàn ứng dụng.
        if (disposed) return;
        try {
          scene.render();
        } catch {
          // Bỏ qua lỗi render thoáng qua khi context đang được dọn dẹp
        }
      });
      const handleResize = () => engine.resize();
      window.addEventListener('resize', handleResize);

      return () => {
        disposed = true;
        window.removeEventListener('resize', handleResize);
        engineRef.current = null;
        // Dừng vòng lặp render TRƯỚC khi dispose để không còn frame nào cố vẽ vào context sắp bị
        // huỷ, giảm tối đa nguy cơ đua tranh với các tác vụ tải texture bất đồng bộ còn dở.
        try {
          engine.stopRenderLoop();
          scene.dispose();
          engine.dispose();
        } catch {
          // Engine/scene có thể đã ở trạng thái dở dang do 1 lỗi trước đó — bỏ qua, không crash app
        }
      };
    }, [dataUrl]);

    return (
      <div className="model3d-preview-wrap">
        <canvas ref={canvasRef} className="model3d-preview-canvas" />
        {status === 'loading' && <div className="model3d-preview-overlay">Đang tải model...</div>}
        {status === 'error' && <div className="model3d-preview-overlay model3d-preview-error">Không xem trước được model này.</div>}
      </div>
    );
  },
);

export default Model3DPreviewCanvas;
