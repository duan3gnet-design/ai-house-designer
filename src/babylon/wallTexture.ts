import { Mesh, Vector4 } from '@babylonjs/core';

/**
 * Mật độ hoạ tiết tường mong muốn: bao nhiêu MÉT THỰC ứng với 1 lần lặp hoạ tiết theo chiều
 * ngang (U, dọc theo chiều dài tường) / chiều dọc (V, theo chiều cao tường) — dùng CỐ ĐỊNH cho
 * MỌI khối tường (đoạn tường thường, đà trên/bậu dưới cửa & cửa sổ...), bất kể khối đó dài/cao
 * bao nhiêu.
 *
 * Nếu không làm vậy: `MeshBuilder.CreateBox` mặc định trải UV từ 0 tới 1 trên MẶT của chính
 * từng khối (không theo mét thực, và luôn bắt đầu lại từ 0 ở mép trái/dưới của MỖI khối riêng
 * lẻ) — 2 khối tường dài ngắn khác nhau (ví dụ đoạn tường thường và đà trên/bậu dưới của 1 cửa
 * sổ ngay cạnh nó) sẽ hiện hoạ tiết (gạch/vân...) với mật độ khác hẳn nhau VÀ lệch pha (viên
 * gạch không nối tiếp nhau), tạo ra 1 đường kẻ rõ rệt ngay chỗ giáp ranh dù hình học đã liền
 * mạch tuyệt đối.
 */
export const WALL_TEXTURE_METERS_PER_TILE_U = 1.2;
export const WALL_TEXTURE_METERS_PER_TILE_V = 1.5;

/**
 * Tính `faceUV` (6 phần tử, theo đúng thứ tự CreateBox: back/front/right/left/top/bottom) cho 1
 * khối hộp tường/đà/bậu, dùng chung cho `wallElementBuilder.ts` (đoạn tường thường) và
 * `openingElementBuilder.ts` (đà trên/bậu dưới cửa, cửa sổ) để 2 bên LUÔN khớp mật độ VÀ pha
 * hoạ tiết tại chỗ giáp ranh.
 *
 * `u0Meters`/`u1Meters` và `v0Meters`/`v1Meters` là toạ độ THỰC (mét), tính theo cùng 1 hệ quy
 * chiếu tuyệt đối dùng chung cho cả đoạn tường lẫn cửa/cửa sổ trên cùng 1 bức tường (không phải
 * toạ độ tương đối 0 → chiều dài của riêng khối này) — nhờ vậy hoạ tiết ở 2 khối liền kề nối
 * tiếp đúng pha nhau, chứ không chỉ đúng mật độ.
 */
export function wallFaceUV(
  u0Meters: number, u1Meters: number, v0Meters: number, v1Meters: number, thicknessMeters: number,
): Vector4[] {
  const u0 = u0Meters / WALL_TEXTURE_METERS_PER_TILE_U;
  const u1 = u1Meters / WALL_TEXTURE_METERS_PER_TILE_U;
  const v0 = v0Meters / WALL_TEXTURE_METERS_PER_TILE_V;
  const v1 = v1Meters / WALL_TEXTURE_METERS_PER_TILE_V;
  const t = Math.max(0.05, thicknessMeters / WALL_TEXTURE_METERS_PER_TILE_U);
  return [
    new Vector4(u0, v0, u1, v1), // back (mặt rộng width x height)
    new Vector4(u0, v0, u1, v1), // front (mặt rộng width x height)
    new Vector4(0, v0, t, v1), // right (mặt đầu, depth x height)
    new Vector4(0, v0, t, v1), // left (mặt đầu, depth x height)
    new Vector4(u0, 0, u1, t), // top (width x depth, ít khi thấy)
    new Vector4(u0, 0, u1, t), // bottom (width x depth, ít khi thấy)
  ];
}

/**
 * Bỏ 2 mặt đầu (right + left, theo đúng quy ước CreateBox: back/front/right/left/top/bottom)
 * của 1 khối tường/đà/bậu vừa dựng — đây là 2 mặt rất mỏng (bằng WALL_THICKNESS) luôn áp sát
 * vào mảnh tường/đà/bậu liền kề (không bao giờ thực sự lộ ra ngoài trong kiến trúc của app
 * này). Bình thường (tường đục) không sao vì bị ẩn bên trong hoàn toàn — nhưng khi tường trong
 * suốt (`wallOpacity` thấp, vật liệu 2 mặt `backFaceCulling=false`), 2 mặt đầu của 2 khối liền
 * kề trùng khít lên nhau đúng tại đường ranh giới — cộng dồn độ trong suốt lại (giống xếp chồng
 * 2 lớp kính mờ) thành 1 đường kẻ đậm hơn rõ rệt so với xung quanh. Bỏ hẳn 2 mặt này khỏi HÌNH
 * HỌC (không phải ẩn bằng vật liệu) để không còn 2 lớp mặt chồng lên nhau tại đó nữa.
 *
 * Dựa vào thứ tự index cố định của `MeshBuilder.CreateBox`: mỗi mặt chiếm đúng 6 index liên
 * tiếp, theo thứ tự back(0-5) front(6-11) right(12-17) left(18-23) top(24-29) bottom(30-35) —
 * nên right+left luôn là 1 khối index liên tiếp [12,24), bỏ ngay khối đó là xong, không đụng gì
 * tới 4 mặt còn lại.
 */
export function removeWallBoxEndCaps(box: Mesh): void {
  const indices = box.getIndices();
  if (!indices || indices.length < 36) return;
  const kept = [...indices.slice(0, 12), ...indices.slice(24)];
  box.setIndices(kept);
}
