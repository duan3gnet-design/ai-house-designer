import { useState } from 'react';
import { useDesignStore } from '../store/useDesignStore';

const MODELS = [
  { id: 'openai/gpt-oss-120b', label: 'GPT-OSS 120B (khuyên dùng, cân bằng chất lượng/tốc độ)' },
  { id: 'openai/gpt-oss-20b', label: 'GPT-OSS 20B (nhanh, rẻ hơn)' },
  { id: 'llama-3.3-70b-versatile', label: 'Llama 3.3 70B' },
  { id: 'qwen/qwen3-32b', label: 'Qwen3 32B' },
];

export default function SettingsModal({ onClose }: { onClose: () => void }) {
  const model = useDesignStore((s) => s.model);
  const hasApiKey = useDesignStore((s) => s.hasApiKey);
  const hasHyper3dApiKey = useDesignStore((s) => s.hasHyper3dApiKey);
  const loadSettings = useDesignStore((s) => s.loadSettings);

  const [apiKey, setApiKey] = useState('');
  const [hyper3dApiKey, setHyper3dApiKey] = useState('');
  const [selectedModel, setSelectedModel] = useState(model);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function onSave() {
    setSaving(true);
    setMessage(null);
    try {
      if (apiKey.trim()) await window.api.setApiKey(apiKey.trim());
      if (hyper3dApiKey.trim()) await window.api.setHyper3dApiKey(hyper3dApiKey.trim());
      await window.api.setModel(selectedModel);
      await loadSettings();
      setMessage('Đã lưu cài đặt.');
      setApiKey('');
      setHyper3dApiKey('');
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Lỗi khi lưu cài đặt.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h2>Cài đặt</h2>

        <label>
          Groq API Key {hasApiKey && <span className="badge-ok">đã cấu hình</span>}
          <input
            type="password"
            placeholder="gsk_..."
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
          />
        </label>
        <p className="hint">
          Lấy API key miễn phí tại console.groq.com/keys. Key được mã hoá (Electron safeStorage) và chỉ
          lưu cục bộ trên máy bạn, không gửi đi đâu ngoài Groq. Dùng để sinh mặt bằng bằng AI.
        </p>

        <label>
          Model AI
          <select value={selectedModel} onChange={(e) => setSelectedModel(e.target.value)}>
            {MODELS.map((m) => (
              <option key={m.id} value={m.id}>{m.label}</option>
            ))}
          </select>
        </label>

        <hr className="modal-divider" />

        <label>
          Hyper3D Rodin API Key {hasHyper3dApiKey && <span className="badge-ok">đã cấu hình</span>}
          <input
            type="password"
            placeholder="Dán API key từ hyper3d.ai"
            value={hyper3dApiKey}
            onChange={(e) => setHyper3dApiKey(e.target.value)}
          />
        </label>
        <p className="hint">
          Lấy API key miễn phí (có credit dùng thử) tại hyper3d.ai (đăng ký tài khoản → mục API Keys).
          Dùng để dựng model 3D thật (.glb) từ 1 ảnh chụp vật liệu/nội thất, thay cho hình khối mặc định.
        </p>

        {message && <p className="hint-info">{message}</p>}

        <div className="modal-actions">
          <button className="btn-secondary" type="button" onClick={onClose}>Đóng</button>
          <button className="btn-primary" type="button" onClick={onSave} disabled={saving}>
            {saving ? 'Đang lưu...' : 'Lưu cài đặt'}
          </button>
        </div>
      </div>
    </div>
  );
}
