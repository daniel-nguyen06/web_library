// Chuẩn bị ảnh thẻ: cắt 3×4, thu nhỏ 120×160 → 96×128 và nén JPEG lặp (q 0.95 → 0.35)
// cho tới khi SỐ BYTE THỰC TẾ ≤ 3.072 B (giới hạn ảnh trên chip). Không đạt → báo lỗi.
// Chuyển từ PhotoCompressor.java của Android.

import { MAX_CARD_PHOTO_BYTES, MAX_SOURCE_PHOTO_BYTES } from './rules';

export const PHOTO_STEPS: [number, number][] = [[120, 160], [96, 128]];
export const QUALITIES = [0.95, 0.9, 0.85, 0.8, 0.75, 0.7, 0.65, 0.6, 0.55, 0.5, 0.45, 0.4, 0.35];

export interface PreparedPhoto {
  bytes: Uint8Array;
  width: number;
  height: number;
  quality: number;
  previewUrl: string;
}

export type PhotoError = { ok: false; message: string };

function toBlob(c: HTMLCanvasElement, q: number): Promise<Blob | null> {
  return new Promise((res) => c.toBlob(res, 'image/jpeg', q));
}

export async function preparePhoto(file: File): Promise<({ ok: true } & PreparedPhoto) | PhotoError> {
  if (!/^image\/(jpeg|png)$/.test(file.type)) return { ok: false, message: 'Chỉ nhận ảnh JPG hoặc PNG.' };
  if (file.size > MAX_SOURCE_PHOTO_BYTES) return { ok: false, message: 'Ảnh gốc vượt 2 MB. Chọn ảnh nhỏ hơn.' };
  let bmp: ImageBitmap;
  try {
    bmp = await createImageBitmap(file);
  } catch {
    return { ok: false, message: 'Không đọc được ảnh. Chọn tệp JPG/PNG hợp lệ.' };
  }
  // Cắt giữa theo tỉ lệ 3:4
  const target = 3 / 4;
  let sw = bmp.width, sh = bmp.height;
  if (sw / sh > target) sw = Math.round(sh * target); else sh = Math.round(sw / target);
  const sx = Math.round((bmp.width - sw) / 2), sy = Math.round((bmp.height - sh) / 2);

  for (const [w, h] of PHOTO_STEPS) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const ctx = c.getContext('2d');
    if (!ctx) return { ok: false, message: 'Trình duyệt không hỗ trợ xử lý ảnh.' };
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, w, h); // nền trắng cho ảnh PNG trong suốt
    ctx.drawImage(bmp, sx, sy, sw, sh, 0, 0, w, h);
    for (const q of QUALITIES) {
      const blob = await toBlob(c, q);
      if (blob && blob.size <= MAX_CARD_PHOTO_BYTES) {
        const bytes = new Uint8Array(await blob.arrayBuffer());
        bmp.close();
        return { ok: true, bytes, width: w, height: h, quality: q, previewUrl: URL.createObjectURL(blob) };
      }
    }
  }
  bmp.close();
  return { ok: false, message: 'Không nén được ảnh xuống ≤ 3.072 byte. Chọn ảnh đơn giản hơn (ít chi tiết, nền đồng màu).' };
}
