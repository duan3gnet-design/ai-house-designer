// Client gọi Hyper3D Rodin API (https://developer.hyper3d.ai) để dựng model 3D (.glb) từ 1 ảnh.
// Luồng: gửi ảnh (POST /rodin) -> lấy subscription_key -> polling trạng thái (POST /status)
// -> khi xong, lấy danh sách file tải về (POST /download) -> tải file .glb -> encode base64.

const BASE_URL = 'https://api.hyper3d.com/api/v2';
const POLL_INTERVAL_MS = 5000;
const MAX_POLL_ATTEMPTS = 90; // ~7.5 phút, đủ cho hầu hết các job Regular tier

export type Hyper3DProgressStage = 'submitting' | 'processing' | 'downloading';

export interface Hyper3DProgress {
  stage: Hyper3DProgressStage;
  message: string;
}

/** Parse "data:image/png;base64,...." thành buffer + mime type */
function parseDataUrl(dataUrl: string): { buffer: Buffer; mime: string } {
  const match = /^data:([^;]+);base64,(.*)$/s.exec(dataUrl);
  if (!match) throw new Error('Ảnh không đúng định dạng data URL.');
  return { mime: match[1], buffer: Buffer.from(match[2], 'base64') };
}

async function readJson(res: Response, context: string): Promise<any> {
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Hyper3D (${context}) trả về lỗi HTTP ${res.status}: ${text.slice(0, 300)}`);
  }
  return res.json();
}

/** Tìm entry file trong response tải về (Hyper3D trả về mảng file, tên field có thể khác nhau tuỳ phiên bản API) */
function findGlbFile(downloadJson: any): { url: string; name: string } | null {
  const candidates: any[] = [
    downloadJson?.list,
    downloadJson?.files,
    downloadJson?.download_items,
    downloadJson?.results,
  ].filter(Array.isArray);

  // Nếu không tìm thấy field quen thuộc, quét toàn bộ object tìm mảng đầu tiên có phần tử chứa "url"
  if (candidates.length === 0 && downloadJson && typeof downloadJson === 'object') {
    for (const value of Object.values(downloadJson)) {
      if (Array.isArray(value) && value.some((item) => item && typeof item.url === 'string')) {
        candidates.push(value);
      }
    }
  }

  const allFiles = candidates.flat().filter((item) => item && typeof item.url === 'string');
  if (allFiles.length === 0) return null;

  const glb = allFiles.find((item: any) => {
    const name: string = item.name ?? item.url ?? '';
    return name.toLowerCase().endsWith('.glb');
  });
  return glb ?? allFiles[0];
}

/**
 * Gửi 1 ảnh cho Hyper3D Rodin, chờ xử lý xong, tải model .glb kết quả về dạng base64 data URL.
 * Gọi onProgress để báo tiến độ cho renderer hiển thị (mất khoảng vài chục giây đến vài phút).
 */
export async function generateGlbFromImage(
  apiKey: string,
  imageDataUrl: string,
  fileName: string,
  onProgress: (progress: Hyper3DProgress) => void,
): Promise<string> {
  const { buffer, mime } = parseDataUrl(imageDataUrl);

  onProgress({ stage: 'submitting', message: 'Đang gửi ảnh cho Hyper3D Rodin...' });

  const form = new FormData();
  form.append('images', new Blob([Uint8Array.from(buffer)], { type: mime }), fileName || 'image.jpg');
  form.append('tier', 'Regular');
  form.append('geometry_file_format', 'glb');
  form.append('material', 'PBR');
  form.append('quality', 'medium');

  const submitRes = await fetch(`${BASE_URL}/rodin`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}` },
    body: form,
  });
  const submitJson = await readJson(submitRes, 'gửi ảnh');
  if (submitJson.error) throw new Error(`Hyper3D từ chối yêu cầu: ${submitJson.error}`);

  const taskUuid: string | undefined = submitJson.uuid;
  const subscriptionKey: string | undefined = submitJson.jobs?.subscription_key;
  if (!taskUuid || !subscriptionKey) {
    throw new Error('Hyper3D không trả về task uuid / subscription key hợp lệ.');
  }

  onProgress({ stage: 'processing', message: 'Đang dựng hình 3D (thường mất 30 giây - vài phút)...' });

  let attempt = 0;
  // eslint-disable-next-line no-constant-condition
  while (true) {
    attempt += 1;
    if (attempt > MAX_POLL_ATTEMPTS) {
      throw new Error('Quá thời gian chờ Hyper3D xử lý. Vui lòng thử lại sau.');
    }
    await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));

    const statusRes = await fetch(`${BASE_URL}/status`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ subscription_key: subscriptionKey }),
    });
    const statusJson = await readJson(statusRes, 'kiểm tra trạng thái');
    const jobs: Array<{ uuid: string; status: string }> = statusJson.jobs ?? [];
    if (jobs.length === 0) continue;

    if (jobs.some((j) => j.status === 'Failed')) {
      throw new Error('Hyper3D dựng model thất bại (job status: Failed). Thử lại với ảnh rõ nét hơn.');
    }
    if (jobs.every((j) => j.status === 'Done')) break;
  }

  onProgress({ stage: 'downloading', message: 'Đang tải model .glb về máy...' });

  const downloadRes = await fetch(`${BASE_URL}/download`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ task_uuid: taskUuid }),
  });
  const downloadJson = await readJson(downloadRes, 'tải kết quả');
  const glbFile = findGlbFile(downloadJson);
  if (!glbFile) throw new Error('Không tìm thấy file .glb trong kết quả trả về từ Hyper3D.');

  const fileRes = await fetch(glbFile.url);
  if (!fileRes.ok) throw new Error(`Không tải được file model (HTTP ${fileRes.status}).`);
  const arrayBuffer = await fileRes.arrayBuffer();
  const base64 = Buffer.from(arrayBuffer).toString('base64');
  return `data:model/gltf-binary;base64,${base64}`;
}
