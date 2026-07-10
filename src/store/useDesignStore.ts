import { create } from 'zustand';
import type { FloorPlan, FloorPlanRequest, FloorPlanSummary, HouseMaterials, FurnitureItem } from '../shared/types';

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
  updateFurnitureItem: (itemId: string, partial: Partial<FurnitureItem>) => Promise<void>;
  removeFurnitureItem: (itemId: string) => Promise<void>;
  clearError: () => void;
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
      await window.api.saveDesign(plan);
      set({ currentPlan: plan, isGenerating: false });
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
    if (plan) set({ currentPlan: plan });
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

  updateFurnitureItem: async (itemId, partial) => {
    const current = get().currentPlan;
    if (!current) return;
    const updated: FloorPlan = {
      ...current,
      furniture: current.furniture.map((item) => (item.id === itemId ? { ...item, ...partial } : item)),
    };
    set({ currentPlan: updated });
    await window.api.saveDesign(updated);
  },

  removeFurnitureItem: async (itemId) => {
    const current = get().currentPlan;
    if (!current) return;
    const updated: FloorPlan = {
      ...current,
      furniture: current.furniture.filter((item) => item.id !== itemId),
    };
    set({ currentPlan: updated });
    await window.api.saveDesign(updated);
  },

  clearError: () => set({ error: null }),
}));
