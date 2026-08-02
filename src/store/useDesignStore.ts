import { create } from 'zustand';
import type { DesignElement, FloorPlan, FloorPlanRequest, FloorPlanSummary, FurnitureItem, FurnitureType, HouseMaterials, OpeningElement, OpeningType, WallElement } from '../shared/types';
import { genId, generateWallAndOpeningElements, insertOpeningIntoWall, removeOpeningAndMergeWall, resyncOpeningWallSegments } from '../shared/designElements';
import { FURNITURE_DEFAULT_SIZE } from '../shared/furnitureLayout';

interface DesignState {
  currentPlan: FloorPlan | null;
  history: FloorPlanSummary[];
  isGenerating: boolean;
  error: string | null;
  hasApiKey: boolean;
  model: string;
  hasHyper3dApiKey: boolean;

  loadSettings: () => Promise<void>;
  loadHistory: () => Promise<void>;
  generate: (request: FloorPlanRequest) => Promise<void>;
  selectDesign: (id: string) => Promise<void>;
  removeDesign: (id: string) => Promise<void>;
  updateMaterials: (partial: Partial<HouseMaterials>) => Promise<void>;
  /** Cập nhật 1 bộ phận thiết kế bất kỳ (tường/cửa/nội thất), khoá theo id */
  updateElement: (elementId: string, patch: Partial<DesignElement>) => Promise<void>;
  /** Thêm 1 bộ phận thiết kế mới (ví dụ thêm cửa/cửa sổ vào 1 vị trí đang trống) */
  addElement: (element: DesignElement) => Promise<void>;
  /** Thêm 1 món nội thất MỚI (thường kèm 1 model 3D thật kéo từ thư viện — xem
   *  components/AddElementsPanel.tsx) vào 1 phòng đã chọn, tại đúng vị trí x/y được chỉ định
   *  (mặc định giữa phòng nếu không truyền) — trả về id món đồ vừa tạo để tự động chọn
   *  ngay, hoặc null nếu không tìm thấy phòng. */
  addFurniture: (params: {
    roomId: string;
    type: FurnitureType;
    x?: number;
    y?: number;
    customModelDataUrl?: string;
  }) => Promise<string | null>;
  /** Chèn 1 cửa ra vào/cửa sổ/cửa gara MỚI (thường kèm 1 model 3D thật kéo từ thư viện)
   *  vào đúng giữa 1 đoạn tường đặc người dùng đã chọn (bằng cách thả vào tường đó trong
   *  khung 3D) — trả về id lỗ mở vừa tạo để tự động chọn ngay, hoặc null nếu không tìm
   *  thấy tường. */
  insertOpening: (wallId: string, type: OpeningType, customModelDataUrl?: string, dropAlong?: number) => Promise<string | null>;
  /** Xóa 1 bộ phận thiết kế */
  removeElement: (elementId: string) => Promise<void>;
  clearError: () => void;
}

/**
 * Đảm bảo plan có `elements` (tường + cửa + nội thất) — dùng cho cả thiết kế mới tạo lẫn thiết
 * kế cũ đã lưu trước khi có cơ chế này (chỉ có `rooms` + `furniture`, chưa có tường/cửa dưới
 * dạng bộ phận độc lập). Nếu đã có `elements` thì giữ nguyên; nếu chưa, tự sinh tường/cửa từ
 * bố cục phòng + gắn `kind:'furniture'` cho nội thất cũ (nếu có).
 */
function ensureDesignElements(plan: FloorPlan): DesignElement[] {
  if (plan.elements && plan.elements.length > 0) return plan.elements;
  const wallsAndOpenings = generateWallAndOpeningElements(plan.rooms);
  const legacyFurniture = (plan as unknown as { furniture?: FurnitureItem[] }).furniture ?? [];
  const furniture: FurnitureItem[] = legacyFurniture.map((f) => ({ ...f, kind: 'furniture' as const }));
  return [...wallsAndOpenings, ...furniture];
}

export const useDesignStore = create<DesignState>((set, get) => ({
  currentPlan: null,
  history: [],
  isGenerating: false,
  error: null,
  hasApiKey: false,
  model: 'openai/gpt-oss-120b',
  hasHyper3dApiKey: false,

  loadSettings: async () => {
    const settings = await window.api.getSettings();
    set({ hasApiKey: settings.hasApiKey, model: settings.model, hasHyper3dApiKey: settings.hasHyper3dApiKey });
  },

  loadHistory: async () => {
    const history = await window.api.listDesigns();
    set({ history });
  },

  generate: async (request) => {
    set({ isGenerating: true, error: null });
    try {
      const plan = await window.api.generateFloorPlan(request);
      const normalized: FloorPlan = { ...plan, elements: ensureDesignElements(plan) };
      await window.api.saveDesign(normalized);
      set({ currentPlan: normalized, isGenerating: false });
      await get().loadHistory();
    } catch (err) {
      set({
        isGenerating: false,
        error: err instanceof Error ? err.message : 'Đã xảy ra lỗi không xác định.',
      });
    }
  },

  selectDesign: async (id) => {
    const plan = await window.api.getDesign(id);
    if (!plan) return;
    // Thiết kế cũ (trước khi có plan.elements) — tự sinh 1 lần rồi lưu lại luôn, để lần mở sau
    // không cần sinh lại nữa.
    if (!plan.elements || plan.elements.length === 0) {
      const migrated: FloorPlan = { ...plan, elements: ensureDesignElements(plan) };
      set({ currentPlan: migrated });
      await window.api.saveDesign(migrated);
      return;
    }
    set({ currentPlan: plan });
  },

  removeDesign: async (id) => {
    await window.api.deleteDesign(id);
    await get().loadHistory();
    if (get().currentPlan?.id === id) set({ currentPlan: null });
  },

  updateMaterials: async (partial) => {
    const current = get().currentPlan;
    if (!current) return;
    const updated: FloorPlan = { ...current, materials: { ...current.materials, ...partial } };
    set({ currentPlan: updated });
    await window.api.saveDesign(updated);
  },

  updateElement: async (elementId, patch) => {
    const current = get().currentPlan;
    if (!current) return;
    const existing = current.elements.find((el) => el.id === elementId);
    if (!existing) return;

    // Cửa ra vào/cửa sổ/cửa gara: nếu vị trí hoặc chiều rộng vừa đổi, tự dựng lại 2 đoạn tường
    // trái/phải quanh nó để "lỗ mở" trong tường luôn khớp đúng chỗ (xem shared/designElements.ts).
    const isOpeningGeometryChange = existing.kind !== 'wall' && existing.kind !== 'furniture'
      && ('x' in patch || 'y' in patch || 'width' in patch);

    const nextElements = isOpeningGeometryChange
      ? resyncOpeningWallSegments(current.elements, existing as OpeningElement, patch as Partial<OpeningElement>)
      : current.elements.map((el) => (el.id === elementId ? ({ ...el, ...patch } as DesignElement) : el));

    const updated: FloorPlan = { ...current, elements: nextElements };
    set({ currentPlan: updated });
    await window.api.saveDesign(updated);
  },

  addElement: async (element) => {
    const current = get().currentPlan;
    if (!current) return;
    const updated: FloorPlan = { ...current, elements: [...current.elements, element] };
    set({ currentPlan: updated });
    await window.api.saveDesign(updated);
  },

  addFurniture: async ({ roomId, type, x, y, customModelDataUrl }) => {
    const current = get().currentPlan;
    if (!current) return null;
    const room = current.rooms.find((r) => r.id === roomId);
    if (!room) return null;
    const size = FURNITURE_DEFAULT_SIZE[type];
    const item: FurnitureItem = {
      id: genId(type), kind: 'furniture', type, roomId: room.id, floor: room.floor,
      x: x ?? room.x + room.width / 2, y: y ?? room.y + room.height / 2,
      width: size.width, depth: size.depth, height: size.height, rotationDeg: 0,
      ...(customModelDataUrl ? { customModelDataUrl } : {}),
    };
    const updated: FloorPlan = { ...current, elements: [...current.elements, item] };
    set({ currentPlan: updated });
    await window.api.saveDesign(updated);
    return item.id;
  },

  insertOpening: async (wallId, type, customModelDataUrl, dropAlong) => {
    const current = get().currentPlan;
    if (!current) return null;
    const wall = current.elements.find((el) => el.id === wallId && el.kind === 'wall') as WallElement | undefined;
    if (!wall) return null;
    const { elements, openingId } = insertOpeningIntoWall(current.elements, wall, type, customModelDataUrl, dropAlong);
    const updated: FloorPlan = { ...current, elements };
    set({ currentPlan: updated });
    await window.api.saveDesign(updated);
    return openingId;
  },

  removeElement: async (elementId) => {
    const current = get().currentPlan;
    if (!current) return;
    const existing = current.elements.find((el) => el.id === elementId);
    if (!existing) return;

    // Xoá cửa ra vào/cửa sổ/cửa gara: gộp lại 2 đoạn tường trái/phải quanh nó thành 1 đoạn
    // tường liền mạch, lấp đúng chỗ vừa trống ra (xem shared/designElements.ts) — thay vì chỉ
    // xoá mỗi lỗ mở và để lại khoảng trống trong tường. Xoá tường/nội thất thì chỉ cần lọc bỏ.
    const nextElements = existing.kind !== 'wall' && existing.kind !== 'furniture'
      ? removeOpeningAndMergeWall(current.elements, existing as OpeningElement)
      : current.elements.filter((el) => el.id !== elementId);

    const updated: FloorPlan = { ...current, elements: nextElements };
    set({ currentPlan: updated });
    await window.api.saveDesign(updated);
  },

  clearError: () => set({ error: null }),
}));
