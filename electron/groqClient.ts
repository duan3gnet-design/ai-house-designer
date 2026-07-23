import { randomUUID } from 'node:crypto';
import { buildSystemPrompt, buildUserPrompt } from '../src/shared/promptBuilder';
import { layoutFloorsWithStairColumn } from '../src/shared/layoutEngine';
import { generateFurniture } from '../src/shared/furnitureLayout';
import { generateWallAndOpeningElements } from '../src/shared/designElements';
import { DEFAULT_MATERIALS } from '../src/shared/materials';
import type { DesignElement, FloorPlan, FloorPlanRequest, RoomSpec, RoomType } from '../src/shared/types';

const GROQ_ENDPOINT = 'https://api.groq.com/openai/v1/chat/completions';

const VALID_ROOM_TYPES: RoomType[] = [
  'living_room', 'kitchen', 'bedroom', 'bathroom', 'dining_room',
  'garage', 'balcony', 'stairs', 'hallway', 'yard', 'worship_room', 'storage', 'other',
];

export async function generateFloorPlan(
  apiKey: string,
  model: string,
  request: FloorPlanRequest,
): Promise<FloorPlan> {
  const body = {
    model,
    messages: [
      { role: 'system', content: buildSystemPrompt() },
      { role: 'user', content: buildUserPrompt(request) },
    ],
    temperature: 0.4,
    response_format: { type: 'json_object' },
  };

  let res: Response;
  try {
    res = await fetch(GROQ_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(body),
    });
  } catch (err) {
    throw new Error('Không thể kết nối tới Groq API. Kiểm tra kết nối mạng và thử lại.');
  }

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    if (res.status === 401) {
      throw new Error('Groq API key không hợp lệ hoặc đã hết hạn. Vào Cài đặt để cập nhật.');
    }
    if (res.status === 429) {
      throw new Error('Đã vượt giới hạn tốc độ gọi Groq API (rate limit). Vui lòng thử lại sau ít phút.');
    }
    throw new Error(`Groq API lỗi (${res.status}): ${errText || res.statusText}`);
  }

  const data = await res.json();
  const content: string | undefined = data?.choices?.[0]?.message?.content;
  if (!content) {
    throw new Error('Groq API không trả về nội dung hợp lệ.');
  }

  let parsed: any;
  try {
    parsed = JSON.parse(content);
  } catch {
    throw new Error('Không thể phân tích JSON trả về từ AI. Vui lòng thử tạo lại.');
  }

  return normalizeFloorPlan(parsed, request);
}

function normalizeFloorPlan(raw: any, request: FloorPlanRequest): FloorPlan {
  const rawRooms = Array.isArray(raw?.rooms) ? raw.rooms : [];

  // Bước 1: chuẩn hoá dữ liệu phòng từ AI. width/height ở đây chỉ là TRỌNG SỐ diện tích
  // mong muốn (ý định thiết kế), KHÔNG dùng làm kích thước cuối cùng và KHÔNG dùng x/y do AI trả về.
  const roomsRaw: RoomSpec[] = rawRooms.map((r: any, idx: number) => ({
    id: typeof r.id === 'string' && r.id ? r.id : `room-${idx + 1}`,
    name: typeof r.name === 'string' && r.name ? r.name : `Phòng ${idx + 1}`,
    type: VALID_ROOM_TYPES.includes(r.type) ? r.type : 'other',
    floor: Number.isFinite(Number(r.floor)) ? Math.max(1, Math.round(Number(r.floor))) : 1,
    x: 0,
    y: 0,
    width: clampPositive(r.width),
    height: clampPositive(r.height),
    notes: typeof r.notes === 'string' ? r.notes : undefined,
  }));

  // Bước 2: gom phòng theo từng tầng, rồi bố trí sao cho:
  // - Cầu thang thẳng cột (cùng vị trí/kích thước) qua các tầng.
  // - Các phòng còn lại lấp đầy khít phần diện tích còn lại, không chồng lấn, không khoảng trống.
  const floorNumbers = Array.from(new Set(roomsRaw.map((r) => r.floor))).sort((a, b) => a - b);
  const floorsInput = floorNumbers.map((floor) => ({
    floor,
    rooms: roomsRaw.filter((r) => r.floor === floor),
  }));

  const rooms = layoutFloorsWithStairColumn(floorsInput, request.landWidth, request.landLength);

  const totalBuildAreaM2 = rooms.reduce((sum, r) => sum + r.width * r.height, 0);

  // Bước 3: tự động bố trí nội thất (giường, sofa, tivi, bồn tắm, bể cá, cây cảnh, đèn...) theo từng phòng
  const furniture = generateFurniture(rooms);

  // Bước 4: sinh tường + cửa ra vào/cửa sổ từ bố cục phòng — MỘT LẦN duy nhất lúc tạo thiết kế;
  // từ đây về sau tường/cửa là các bộ phận thiết kế độc lập, lưu lại và chỉnh sửa riêng lẻ được,
  // không tính lại từ đầu mỗi lần mở thiết kế.
  const wallsAndOpenings = generateWallAndOpeningElements(rooms);
  const elements: DesignElement[] = [...wallsAndOpenings, ...furniture];

  return {
    id: randomUUID(),
    createdAt: new Date().toISOString(),
    title: typeof raw?.title === 'string' && raw.title
      ? raw.title
      : `Nhà ${request.landWidth}x${request.landLength}m - ${request.style}`,
    landWidth: request.landWidth,
    landLength: request.landLength,
    floors: request.floors,
    style: request.style,
    direction: request.direction,
    totalBuildAreaM2: Math.round(totalBuildAreaM2 * 100) / 100,
    rooms,
    designNotes: typeof raw?.designNotes === 'string' ? raw.designNotes : '',
    rawRequest: request,
    materials: { ...DEFAULT_MATERIALS },
    elements,
  };
}

function clampPositive(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : 1;
}
