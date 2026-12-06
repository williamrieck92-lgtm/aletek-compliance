// Phone photos: iPhone/iPad cameras give 3–6 MB images (HEIC when picked from the library).
// Before upload we read the EXIF capture time, then resize to max 2560 px JPEG so it uploads fast on site
// mobile data and renders in every browser and the PDF report. If the browser can't decode it, the original is sent.
import exifr from 'exifr';

const MAX_EDGE = 2560;
const KEEP_IF_UNDER = 1.5 * 1024 * 1024;

export type PreparedFile = File & { capturedOn?: string };

async function captureTime(file: File): Promise<string | undefined> {
  try {
    const d = await exifr.parse(file, ['DateTimeOriginal', 'CreateDate']);
    const v = d?.DateTimeOriginal ?? d?.CreateDate;
    return v instanceof Date && !isNaN(v.getTime()) ? v.toISOString() : undefined;
  } catch {
    return undefined;
  }
}

function decode(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('decode failed')); };
    img.src = url;
  });
}

export async function preparePhoto(file: File): Promise<PreparedFile> {
  if (!file.type.startsWith('image/') && !/\.(heic|heif)$/i.test(file.name)) return file;
  const capturedOn = await captureTime(file);
  const plainJpeg = /^image\/(jpeg|png)$/.test(file.type) && file.size <= KEEP_IF_UNDER;
  if (plainJpeg) return Object.assign(file, { capturedOn });
  try {
    const img = await decode(file); // browsers apply EXIF orientation when drawing
    const scale = Math.min(1, MAX_EDGE / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', 0.85));
    if (!blob) throw new Error('encode failed');
    const name = file.name.replace(/\.[^.]+$/, '') + '.jpg';
    return Object.assign(new File([blob], name, { type: 'image/jpeg', lastModified: file.lastModified }), { capturedOn });
  } catch {
    return Object.assign(file, { capturedOn });
  }
}
