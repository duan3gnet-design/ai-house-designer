import { SceneLoader, TransformNode, type Scene } from '@babylonjs/core';

/** 'floor' = canh \u0111\u00e1y model n\u1eb1m ngay t\u1ea1i g\u1ed1c (d\u00f9ng cho n\u1ed9i th\u1ea5t \u0111\u1eb7t tr\u00ean s\u00e0n); 'center' = canh
 *  gi\u1eefa theo c\u1ea3 3 chi\u1ec1u (d\u00f9ng cho c\u1eeda ra v\u00e0o/c\u1eeda s\u1ed5 n\u1eb1m gi\u1eefa kho\u1ea3ng b\u1eadu\u2013\u0111\u1ec9nh l\u1ed7 m\u1edf) */
export type ModelVerticalAlign = 'floor' | 'center';

export interface LoadCustomModelParams {
  scene: Scene;
  /** Model .glb d\u1ea1ng data URL */
  dataUrl: string;
  /** T\u00ean g\u1ed1c d\u00f9ng \u0111\u1eb7t cho c\u00e1c TransformNode t\u1ea1o ra (n\u00ean l\u00e0 duy nh\u1ea5t trong scene) */
  name: string;
  targetWidth: number;
  targetHeight: number;
  targetDepth: number;
  verticalAlign: ModelVerticalAlign;
  /** V\u1ecb tr\u00ed th\u1ef1c (world) c\u1ee7a t\u00e2m/\u0111\u00e1y model sau khi \u0111\u00e3 co gi\u00e3n + canh gi\u1eefa */
  position: { x: number; y: number; z: number };
  rotationY: number;
  metadata?: Record<string, unknown>;
}

/**
 * N\u1ea1p 1 model 3D th\u1eadt (.glb, d\u1ea1ng data URL) \u2014 d\u00f9ng CHUNG cho c\u1ea3 n\u1ed9i th\u1ea5t (xem
 * babylon/furnitureFactory.ts) v\u00e0 c\u1eeda ra v\u00e0o/c\u1eeda s\u1ed5 (xem hooks/useOpeningModels.ts), \u0111\u1ec3 2 n\u01a1i
 * n\u00e0y lu\u00f4n x\u1eed l\u00fd mesh/scale/canh gi\u1eefa gi\u1ed1ng h\u1ec7t nhau, tr\u00e1nh l\u1ec7ch pha g\u00e2y ra khác biệt khó
 * ph\u00e1t hi\u1ec7n gi\u1eefa 2 ch\u1ed7 d\u00f9ng.
 *
 * Co gi\u00e3n theo \u0111\u00fang k\u00edch th\u01b0\u1edbc mong mu\u1ed1n (rộng/cao/s\u00e2u), canh gi\u1eefa theo ph\u01b0\u01a1ng ngang
 * (X/Z), canh theo ph\u01b0\u01a1ng \u0111\u1ee9ng (Y) theo `verticalAlign`, r\u1ed3i \u0111\u1eb7t \u0111\u00fang v\u1ecb tr\u00ed + g\u00f3c xoay th\u1eadt.
 */
export async function loadCustomModel(params: LoadCustomModelParams): Promise<TransformNode> {
  const { scene, dataUrl, name, targetWidth, targetHeight, targetDepth, verticalAlign, position, rotationY, metadata } = params;

  const root = new TransformNode(name, scene);
  if (metadata) root.metadata = metadata;

  const result = await SceneLoader.ImportMeshAsync(null, '', dataUrl, scene, undefined, '.glb');
  result.meshes.forEach((m) => {
    if (!m.parent) m.parent = root;
    m.receiveShadows = true;
  });

  // \u0110o k\u00edch th\u01b0\u1edbc g\u1ed1c c\u1ee7a model (l\u00fac root ch\u01b0a c\u00f3 v\u1ecb tr\u00ed/xoay g\u00ec) \u0111\u1ec3 t\u00ednh h\u1ec7 s\u1ed1 scale
  // kh\u1edbp v\u1edbi k\u00edch th\u01b0\u1edbc mong mu\u1ed1n.
  const initial = root.getHierarchyBoundingVectors(true);
  const size = initial.max.subtract(initial.min);
  root.scaling.set(
    size.x > 1e-4 ? targetWidth / size.x : 1,
    size.y > 1e-4 ? targetHeight / size.y : 1,
    size.z > 1e-4 ? targetDepth / size.z : 1,
  );

  // Canh gi\u1eefa theo tr\u1ee5c ngang (X/Z) v\u00e0 theo `verticalAlign` \u1edf tr\u1ee5c \u0111\u1ee9ng (Y) \u2014 t\u1ea5t c\u1ea3 v\u1eabn \u1edf
  // khung to\u1ea1 \u0111\u1ed9 c\u1ee5c b\u1ed9 c\u1ee7a root (ch\u01b0a c\u00f3 v\u1ecb tr\u00ed/xoay th\u1eadt), n\u00ean b\u1ecdc th\u00eam 1 TransformNode
  // trung gian r\u1ed3i b\u00f9 tr\u1eeb qua position c\u1ee7a n\u00f3.
  const inner = new TransformNode(`${name}-inner`, scene);
  result.meshes.forEach((m) => {
    if (m.parent === root) m.parent = inner;
  });
  inner.parent = root;

  const rescaled = root.getHierarchyBoundingVectors(true);
  const centerX = (rescaled.min.x + rescaled.max.x) / 2;
  const centerZ = (rescaled.min.z + rescaled.max.z) / 2;
  const yWorld = verticalAlign === 'center' ? (rescaled.min.y + rescaled.max.y) / 2 : rescaled.min.y;

  inner.position.set(
    root.scaling.x !== 0 ? -centerX / root.scaling.x : 0,
    root.scaling.y !== 0 ? -yWorld / root.scaling.y : 0,
    root.scaling.z !== 0 ? -centerZ / root.scaling.z : 0,
  );

  root.position.set(position.x, position.y, position.z);
  root.rotation.y = rotationY;

  return root;
}
