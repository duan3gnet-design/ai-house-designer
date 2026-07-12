import { useEffect, useRef, useState } from 'react';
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

/**
 * Khung xem trước 1 model .glb (data URL) — dựng scene Babylon riêng, tự canh khung (auto-frame)
 * theo kích thước thật của model, cho phép xoay/zoom bằng chuột để xem chính xác trước khi chọn.
 */
export default function Model3DPreviewCanvas({ dataUrl }: { dataUrl: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let disposed = false;
    setStatus('loading');

    const engine = new Engine(canvas, true, { preserveDrawingBuffer: true });
    const scene = new Scene(engine);
    scene.clearColor = new Color4(0.95, 0.95, 0.97, 1);
    // Vật liệu PBR (chuẩn glTF) cần environment texture để hiển thị đúng màu, nếu không sẽ
    // bị tối/xám như mất màu so với ảnh gốc.
    scene.createDefaultEnvironment({ createSkybox: false, createGround: false });

    const camera = new ArcRotateCamera('previewCam', -Math.PI / 3, Math.PI / 2.6, 3, Vector3.Zero(), scene);
    camera.attachControl(canvas, true);
    camera.wheelDeltaPercentage = 0.02;
    camera.lowerRadiusLimit = 0.1;
    camera.panningSensibility = 0;

    const hemi = new HemisphericLight('previewHemi', new Vector3(0, 1, 0.3), scene);
    hemi.intensity = 1.0;

    SceneLoader.ImportMeshAsync(null, '', dataUrl, scene, undefined, '.glb')
      .then((result) => {
        if (disposed) return;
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
      })
      .catch(() => {
        if (!disposed) setStatus('error');
      });

    engine.runRenderLoop(() => scene.render());
    const handleResize = () => engine.resize();
    window.addEventListener('resize', handleResize);

    return () => {
      disposed = true;
      window.removeEventListener('resize', handleResize);
      scene.dispose();
      engine.dispose();
    };
  }, [dataUrl]);

  return (
    <div className="model3d-preview-wrap">
      <canvas ref={canvasRef} className="model3d-preview-canvas" />
      {status === 'loading' && <div className="model3d-preview-overlay">Đang tải model...</div>}
      {status === 'error' && <div className="model3d-preview-overlay model3d-preview-error">Không xem trước được model này.</div>}
    </div>
  );
}
