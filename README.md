# AI House Designer

Desktop app (Electron + React + TypeScript + Babylon.js) hỗ trợ thiết kế nhà bằng AI: sinh mặt
bằng từ mô tả (Groq API), xem phối cảnh 3D thời gian thực (Babylon.js), tùy chỉnh vật liệu/nội
 thất bằng ảnh quét từ ngoài, và dựng model 3D thật (.glb) từ 1 ảnh bằng AI (Hyper3D Rodin).

## Tính năng hiện có

### Sinh mặt bằng bằng AI
- Nhập thông tin khu đất, số tầng, số phòng ngủ/vệ sinh, phong cách, hướng nhà, yêu cầu thêm.
- Gọi Groq API (model mặc định: `openai/gpt-oss-120b`) để sinh mặt bằng dạng JSON có toạ độ
  từng phòng, kèm nội thất gợi ý cho từng phòng.
- Danh sách phòng + diện tích, ghi chú thiết kế từ AI.
- Lưu lịch sử thiết kế cục bộ trên máy (JSON files trong thư mục userData của Electron).

### Xem 2D / 3D
- Sơ đồ mặt bằng 2D (SVG), xem theo từng tầng.
- Phối cảnh 3D thời gian thực bằng Babylon.js: xoay/zoom camera, bật/tắt mái, trần, nội
  thất, lọc theo từng tầng, chỉnh độ trong suốt tường để xem xuyên qua.
- **Kiến trúc được mô hình hóa bằng các "bộ phận thiết kế" (`DesignElement`)**: tường, cửa ra
  vào/cửa sổ/cửa gara, và nội thất đều là các bộ phận độc lập (phân biệt bằng `kind`),
  được sinh **MỘT LẦN** lúc tạo thiết kế (tường/cửa từ bố cục phòng, nội thất theo loại
  phòng) rồi lưu lại — không tính lại từ đầu mỗi lần mở thiết kế. Cửa ra vào/cửa sổ có
  vị trí (x, y, góc xoay) **độc lập với tường**, không còn "cắt lỗ" vào hình học tường.
  Mỗi lần sửa 1 bộ phận (kéo lại 1 món đồ, đổi kích thước 1 cái cửa...) chỉ dựng lại đúng
  bộ phận đó trong khung 3D, không đụng tới phần còn lại.

### Tham quan nhà (Walkthrough)
- **Camera góc nhìn người đi bộ** trong khung 3D — bật từ panel "Cấu hình phối cảnh" (nút
  "🚶 Bắt đầu tham quan").
- **Chọn phòng để bắt đầu**: dạng thả xuống liệt kê tất cả phòng theo từng tầng (chỉ hiện
  phòng thuộc tầng đang xem) — hoặc để trống để bắt đầu ở vị trí trung tâm nhà.
- **Điều khiển**: click vào sàn để tự động đi tới điểm đó (có đánh dấu bằng vòng tròn vàng
  và tự dừng trước vật cản nếu trúng tường/nội thất), giữ chuột kéo để nhìn quanh, hoặc dùng
  **WASD**/phím mũi tên để đi thủ công. Nhấn **ESC** hoặc nút "Thoát tham quan" để quay lại camera
  phối cảnh thường.
- Có trọng lực + va chạm với tường/sàn/nội thất để đi lại tự nhiên (không đi xuyên tường,
  nhưng vẫn đi qua được cửa ra vào đang mở); góc ngước lên/cúi xuống được giới hạn ±85° và tắt
  quán tính camera để giảm cảm giác chóng mặt.

### Nội thất và cửa ra vào/cửa sổ
- Tự động sắp xếp nội thất phù hợp theo loại phòng (giường, sofa, bàn ăn, tủ bếp, bồn
  tắm, bể cá, đèn... — dựng bằng hình khối đơn giản, không cần model 3D có sẵn).
- Tự động sinh cửa ra vào/cửa sổ/cửa gara theo bố cục phòng (cửa chính, cửa sổ phòng ở
  được, cửa gara, cửa thông phòng giữa các phòng trong nhà).
- **Chọn trực tiếp trong khung 3D**: click vào món đồ/cửa để viền sáng và mở panel sửa
  (vị trí X/Y, góc xoay, kích thước, độ cao bậu/đỉnh cho cửa, xoá bộ phận).
- **Model 3D thật** (từ ảnh bằng AI hoặc tải file `.glb` có sẵn) áp dụng được cho cả nội
  thất lẫn cửa ra vào/cửa sổ, dùng chung 1 cơ chế nạp (`babylon/customModelLoader.ts`).

### Vật liệu & ảnh quét từ ngoài
- Tùy chỉnh màu/hoạ tiết tường, nền nhà, trần, cửa ra vào, khung cửa sổ.
- **Quét ảnh vật liệu thật** từ máy (tường/nền/trần/cửa/khung cửa sổ, hoặc riêng cho từng
  món nội thất) để áp làm texture thay cho màu/hoạ tiết vẽ sẵn. Ảnh được lưu thẳng vào file
  thiết kế (data URL) nên tự chứa, không phụ thuộc đường dẫn gốc trên máy.
- **Thư viện ảnh** đã từng quét — dùng lại không cần mở hộp thoại chọn file lại, có thể xoá
  ảnh khỏi thư viện.

### Model 3D thật cho nội thất (Hyper3D Rodin AI)
- **Tạo model 3D thật (.glb) từ 1 ảnh** chụp món đồ thật, dùng Hyper3D Rodin API (miễn phí,
  có credit dùng thử) — thay thế hình khối mặc định bằng model thật, tự động scale khớp
  kích thước món đồ.
- **Tải trực tiếp file .glb có sẵn** từ máy, không cần qua AI.
- **Màn hình quản lý model 3D**: xem trước model bằng khung 3D riêng (xoay/zoom để xem chính
  xác trước khi chọn), xoá model khỏi thư viện, chọn 1 model để áp cho món đồ đang sửa.
- **Thư viện model** dùng chung cho mọi thiết kế — dựng 1 lần, dùng lại nhiều lần không tốn
  thêm credit.

### Khác
- API key (Groq, Hyper3D Rodin) được mã hoá bằng Electron `safeStorage`, chỉ lưu trên máy,
  không đồng bộ đi đâu khác.

## Chưa làm (dự kiến)

- Xuất mặt bằng/phối cảnh ra PDF hoặc ảnh.
- Chỉnh sửa kéo-thả (drag & drop) từng phòng trực tiếp trên sơ đồ 2D.
- Sinh thêm nhiều góc ảnh phi ảnh (render) từ phối cảnh 3D.
- Thêm cửa/cửa sổ mới vào 1 đoạn tường đang trống trực tiếp từ khung 3D (hiện tại chỉ sửa/xoá
  cửa đã có; tường "trơn" chưa có panel thêm cửa).

## Cài đặt

```bash
npm install
```

## Chạy dev

```bash
npm run dev
```

Lần đầu chạy, app sẽ tự mở modal "Cài đặt" — nhập:
- **Groq API key** (miễn phí tại https://console.groq.com/keys) — dùng để sinh mặt bằng.
- **Hyper3D Rodin API key** (miễn phí, có credit dùng thử tại https://hyper3d.ai) — dùng để
  dựng model 3D thật từ ảnh (không bắt buộc nếu chỉ dùng hình khối mặc định hoặc tự tải
  file .glb có sẵn).

Rồi bấm Lưu cài đặt.

## Build bản cài đặt Windows

```bash
npm run build
```

File cài đặt (.exe) sẽ nằm trong thư mục `release/`.

## Cấu trúc thư mục

```
electron/                  # Main process Electron (Node.js)
  main.ts                   # Tạo cửa sổ, đăng ký IPC handlers
  preload.ts                 # contextBridge expose window.api cho renderer
  groqClient.ts               # Gọi Groq API, chuẩn hoá kết quả JSON + sinh tường/cửa/nội thất (elements)
  hyper3dClient.ts             # Gọi Hyper3D Rodin API (ảnh -> model 3D .glb), polling job status
  store.ts                    # Lưu API key (mã hoá), model, lịch sử thiết kế, thư viện ảnh/model

src/
  shared/
    types.ts                  # Kiểu dữ liệu dùng chung main <-> renderer (DesignElement, FurnitureItem, WallElement, OpeningElement...)
    designElements.ts           # Sinh tường + cửa ra vào/cửa sổ từ bố cục phòng (MỘT LẦN lúc tạo thiết kế) + di trú thiết kế cũ
    materials.ts               # Danh sách vật liệu/hoạ tiết tường, nền, trần, cửa...
    houseGeometry.ts            # Hằng số kích thước + tính sàn từng phòng (không còn logic tường/cửa)
    furnitureLayout.ts           # Tự động sắp xếp nội thất theo loại phòng
    layoutEngine.ts               # Tạo bố cục mặt bằng
    promptBuilder.ts               # Prompt hệ thống + prompt người dùng gửi Groq

  babylon/
    materialFactory.ts            # Tạo material Babylon cho tường/nền/trần/cửa (bao gồm texture quét)
    furnitureFactory.ts            # Dựng nội thất bằng hình khối thủ tục
    wallElementBuilder.ts           # Dựng 1 đoạn tường đặc (WallElement) — không còn khái niệm "cắt lỗ mở"
    openingElementBuilder.ts         # Dựng 1 cửa ra vào/cửa sổ/cửa gara (OpeningElement) — tự chứa, độc lập với tường
    customModelLoader.ts             # Nạp model 3D thật (.glb) dùng chung cho nội thất + cửa/cửa sổ
    elementPicking.ts                 # Đọc id bộ phận thiết kế từ 1 mesh được click chọn
    houseSceneBuilder.ts               # Dựng "khung xương": camera + ánh sáng + vật liệu + sân/sàn/trần/mái (không dựng tường/cửa/nội thất)

  hooks/
    useDesignElementsSync.ts          # Hook DUY NHẤT đồng bộ tất cả bộ phận thiết kế (tường/cửa/nội thất), chỉ dựng lại đúng bộ phận thay đổi
    useWalkthroughCamera.ts          # Camera "Tham quan nhà" (góc nhìn người đi bộ, click-to-move)

  components/
    DesignForm.tsx                 # Form nhập yêu cầu thiết kế
    FloorPlanCanvas.tsx             # Sơ đồ mặt bằng 2D (SVG)
    HouseView3D.tsx                  # Khung nhìn 3D Babylon.js — điều phối các module trên (ref/effect/click chọn)
    View3DConfigPanel.tsx            # Bật/tắt mái/trần/nội thất, lọc tầng, độ trong suốt tường, tham quan nhà
    MaterialsPanel.tsx                # Chọn màu/hoạ tiết + quét ảnh vật liệu
    FurnitureEditPanel.tsx             # Sửa nội thất được chọn từ khung 3D
    WallOpeningEditPanel.tsx            # Sửa cửa ra vào/cửa sổ được chọn từ khung 3D
    Model3DGenerator.tsx                # Nút "Chọn model" + xoá model đang áp, dùng chung cho nội thất và cửa/cửa sổ
    Model3DLibraryModal.tsx              # Màn hình quản lý model 3D (tạo/tải/xem trước/xoá/chọn)
    Model3DPreviewCanvas.tsx              # Khung Babylon riêng để xem trước 1 model .glb
    ImageLibraryPicker.tsx                 # Modal chọn ảnh: quét mới hoặc chọn lại từ thư viện
    RoomList.tsx, HistoryList.tsx           # Danh sách phòng, lịch sử thiết kế
    Sidebar.tsx, FloatingPanel.tsx           # Khung sườn, panel nổi dùng chung
    SettingsModal.tsx                        # Nhập API key (Groq, Hyper3D Rodin), chọn model AI

  store/useDesignStore.ts    # Zustand store cho renderer — updateElement/addElement/removeElement dùng chung cho tường/cửa/nội thất
  App.tsx, main.tsx, index.css

  _deprecated/                # Code cũ đã thay thế bởi kiến trúc DesignElement, giữ lại tạm để tham khảo — có thể xoá tay
    wallBuilder.ts, useFurnitureSync.ts, useOpeningModels.ts, useCustomModelSync.ts
```

## Model Groq khuyên dùng (sinh mặt bằng)

| Model | Ghi chú |
|---|---|
| `openai/gpt-oss-120b` | Mặc định, cân bằng chất lượng/tốc độ |
| `openai/gpt-oss-20b` | Nhanh, rẻ hơn |
| `llama-3.3-70b-versatile` | Ổn định |
| `qwen/qwen3-32b` | Thay thế |

Có thể đổi model trong mục Cài đặt của app.

## Hyper3D Rodin (tạo model 3D từ ảnh)

- Lấy API key miễn phí tại https://hyper3d.ai (đăng ký tài khoản → mục API Keys).
- Gửi 1 ảnh chụp món đồ thật (ánh sáng rõ, nền đơn giản) cho kết quả tốt nhất.
- Thời gian xử lý: thường 30 giây – vài phút, app tự báo tiến độ trong lúc chờ.
- Model dựng ra được lưu vào thư viện chung, dùng lại cho món đồ khác không tốn thêm credit.
- Nếu không muốn dùng AI, có thể tự tải file `.glb` có sẵn (từ Meshroom, Sketchfab, Blender...)
  thông qua nút "Tải file .glb có sẵn..." trong màn hình quản lý model 3D.
