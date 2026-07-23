import type { AbstractMesh, Node } from '@babylonjs/core';

/**
 * Đọc id bộ phận thiết kế (DesignElement.id) gắn trên 1 mesh — đi ngược lên chuỗi cha nếu cần,
 * vì nội thất/cửa dùng model 3D tùy chỉnh chỉ gắn metadata trên TransformNode gốc, không phải
 * từng mesh con. Dùng khi người dùng click chọn 1 bộ phận (tường/cửa/nội thất) trực tiếp trong
 * khung 3D để sửa.
 */
export function findElementId(mesh: AbstractMesh): string | null {
  let node: Node | null = mesh;
  while (node) {
    const meta = (node as { metadata?: { elementId?: string } }).metadata;
    if (meta?.elementId) return meta.elementId;
    node = node.parent;
  }
  return null;
}
