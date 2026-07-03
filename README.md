# AI House Designer

Desktop app (Electron + React + TypeScript) hỗ trợ thiết kế mặt bằng nhà bằng AI, dùng **Groq API**
cho phần sinh bố cục (layout) từ mô tả yêu cầu.

## Tính năng hiện có (giai đoạn 1)

- Nhập thông tin khu đất, số tầng, số phòng ngủ/vệ sinh, phong cách, hướng nhà, yêu cầu thêm.
- Gọi Groq API (model mặc định: `openai/gpt-oss-120b`) để sinh mặt bằng dạng JSON có toạ độ từng phòng.
- Hiển thị mặt bằng dạng sơ đồ 2D (SVG), xem theo từng tầng.
- Danh sách phòng + diện tích, ghi chú thiết kế từ AI.
- Lưu lịch sử thiết kế cục bộ trên máy (JSON files trong thư mục userData của Electron).
- API key được mã hoá bằng Electron `safeStorage`, chỉ lưu trên máy, không đồng bộ đi đâu khác.

## Chưa làm (giai đoạn 2 - dự kiến)

- Sinh ảnh phối cảnh (render) từ mặt bằng hoặc ảnh phác thảo — cần chọn thêm provider ảnh
  (Groq không hỗ trợ text-to-image). Ứng viên: Stability AI, OpenAI images, hoặc Replicate.
- Chỉnh sửa kéo-thả (drag & drop) từng phòng trực tiếp trên sơ đồ.
- Export mặt bằng ra PDF/hình ảnh.

## Cài đặt

```bash
npm install
```

## Chạy dev

```bash
npm run dev
```

Lần đầu chạy, app sẽ tự mở modal "Cài đặt" — nhập Groq API key (lấy miễn phí tại
https://console.groq.com/keys) rồi bấm Lưu cài đặt.

## Build bản cài đặt Windows

```bash
npm run build
```

File cài đặt (.exe) sẽ nằm trong thư mục `release/`.

## Cấu trúc thư mục

```
electron/            # Main process Electron (Node.js)
  main.ts             # Tạo cửa sổ, đăng ký IPC handlers
  preload.ts           # contextBridge expose window.api cho renderer
  groqClient.ts        # Gọi Groq API, chuẩn hoá kết quả JSON
  store.ts             # Lưu API key (mã hoá), model, lịch sử thiết kế (file JSON)

src/
  shared/types.ts       # Kiểu dữ liệu dùng chung main <-> renderer
  shared/promptBuilder.ts # Prompt hệ thống + prompt người dùng gửi Groq
  components/           # React components (form, sơ đồ, danh sách phòng, cài đặt, sidebar)
  store/useDesignStore.ts # Zustand store cho renderer
  App.tsx, main.tsx, index.css
```

## Model Groq khuyên dùng

| Model | Ghi chú |
|---|---|
| `openai/gpt-oss-120b` | Mặc định, cân bằng chất lượng/tốc độ |
| `openai/gpt-oss-20b` | Nhanh, rẻ hơn |
| `llama-3.3-70b-versatile` | Ổn định |
| `qwen/qwen3-32b` | Thay thế |

Có thể đổi model trong mục Cài đặt của app.
