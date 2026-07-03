import { useState, type FormEvent } from 'react';
import { useDesignStore } from '../store/useDesignStore';
import type { FloorPlanRequest } from '../shared/types';

const STYLES = ['Hiện đại', 'Tân cổ điển', 'Tối giản (Minimalist)', 'Nhà vườn', 'Địa Trung Hải', 'Indochine'];
const DIRECTIONS = ['Đông', 'Tây', 'Nam', 'Bắc', 'Đông Nam', 'Đông Bắc', 'Tây Nam', 'Tây Bắc'];

export default function DesignForm() {
  const generate = useDesignStore((s) => s.generate);
  const isGenerating = useDesignStore((s) => s.isGenerating);
  const hasApiKey = useDesignStore((s) => s.hasApiKey);

  const [form, setForm] = useState<FloorPlanRequest>({
    landWidth: 5,
    landLength: 15,
    floors: 2,
    bedrooms: 3,
    bathrooms: 2,
    style: STYLES[0],
    direction: DIRECTIONS[0],
    budget: '',
    additionalRequirements: '',
  });

  function update<K extends keyof FloorPlanRequest>(key: K, value: FloorPlanRequest[K]) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!hasApiKey || isGenerating) return;
    generate(form);
  }

  return (
    <form className="design-form" onSubmit={onSubmit}>
      <h2>Thông tin thiết kế</h2>

      <div className="form-row">
        <label>
          Chiều ngang đất (m)
          <input
            type="number" min={2} step={0.1} value={form.landWidth}
            onChange={(e) => update('landWidth', Number(e.target.value))} required
          />
        </label>
        <label>
          Chiều sâu đất (m)
          <input
            type="number" min={2} step={0.1} value={form.landLength}
            onChange={(e) => update('landLength', Number(e.target.value))} required
          />
        </label>
      </div>

      <div className="form-row">
        <label>
          Số tầng
          <input
            type="number" min={1} max={10} value={form.floors}
            onChange={(e) => update('floors', Number(e.target.value))} required
          />
        </label>
        <label>
          Số phòng ngủ
          <input
            type="number" min={1} max={10} value={form.bedrooms}
            onChange={(e) => update('bedrooms', Number(e.target.value))} required
          />
        </label>
        <label>
          Số phòng vệ sinh
          <input
            type="number" min={1} max={10} value={form.bathrooms}
            onChange={(e) => update('bathrooms', Number(e.target.value))} required
          />
        </label>
      </div>

      <div className="form-row">
        <label>
          Phong cách
          <select value={form.style} onChange={(e) => update('style', e.target.value)}>
            {STYLES.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
        </label>
        <label>
          Hướng nhà
          <select value={form.direction} onChange={(e) => update('direction', e.target.value)}>
            {DIRECTIONS.map((d) => (
              <option key={d} value={d}>{d}</option>
            ))}
          </select>
        </label>
      </div>

      <label className="form-full">
        Ngân sách tham khảo (tuỳ chọn)
        <input
          type="text" placeholder="VD: 2 tỷ VNĐ" value={form.budget}
          onChange={(e) => update('budget', e.target.value)}
        />
      </label>

      <label className="form-full">
        Yêu cầu thêm (tuỳ chọn)
        <textarea
          rows={3}
          placeholder="VD: cần phòng thờ, sân để 2 ô tô, ban công phòng ngủ master..."
          value={form.additionalRequirements}
          onChange={(e) => update('additionalRequirements', e.target.value)}
        />
      </label>

      {!hasApiKey && (
        <p className="hint-warning">
          ⚠️ Chưa có Groq API key. Vào mục "Cài đặt" (⚙️) để nhập trước khi tạo thiết kế.
        </p>
      )}

      <button type="submit" className="btn-primary" disabled={isGenerating || !hasApiKey}>
        {isGenerating ? 'Đang tạo thiết kế...' : 'Tạo mặt bằng bằng AI'}
      </button>
    </form>
  );
}
