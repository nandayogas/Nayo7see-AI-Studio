/**
 * Gambar project disimpan sebagai data URL di kolom content yang sama
 * dengan file teks. Dengan begitu cloud sync, checkpoint, versi, dan
 * realtime yang sudah ada membawa gambar utuh tanpa tabel/migration baru.
 * Saat ZIP export / GitHub deploy, data URL di-decode kembali menjadi
 * biner asli.
 */

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const IMAGE_ACCEPT = 'image/png,image/jpeg,image/webp,image/gif,image/svg+xml,.png,.jpg,.jpeg,.webp,.gif,.svg';

const MIME_BY_EXT: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  svg: 'image/svg+xml',
};

export function imageExtension(path: string): string {
  return path.split('/').pop()?.split('.').pop()?.toLowerCase() ?? '';
}

export function isImagePath(path: string): boolean {
  return imageExtension(path) in MIME_BY_EXT;
}

export function imageMimeOf(path: string): string | null {
  return MIME_BY_EXT[imageExtension(path)] ?? null;
}

export interface ParsedDataUrl {
  mime: string;
  base64: string;
  bytes: number;
}

export function parseImageDataUrl(content: string): ParsedDataUrl | null {
  const match = /^data:(image\/(?:png|jpeg|webp|gif|svg\+xml));base64,([A-Za-z0-9+/=\s]+)$/i
    .exec(content.trim());
  if (!match) return null;
  const base64 = match[2].replace(/\s+/g, '');
  const padding = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0;
  return {
    mime: match[1].toLowerCase(),
    base64,
    bytes: Math.max(0, Math.floor((base64.length * 3) / 4) - padding),
  };
}

export function isImageContent(path: string, content: string): boolean {
  if (!isImagePath(path)) return false;
  if (parseImageDataUrl(content)) return true;
  // SVG teks lama (dibuat manual di editor) tetap dianggap gambar.
  return imageExtension(path) === 'svg' && /<svg[\s>]/i.test(content);
}

/** Data URL yang siap dipakai <img src>, termasuk SVG teks lama. */
export function imageSrcOf(path: string, content: string): string | null {
  const parsed = parseImageDataUrl(content);
  if (parsed) return `data:${parsed.mime};base64,${parsed.base64}`;
  if (imageExtension(path) === 'svg' && /<svg[\s>]/i.test(content)) {
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(content)}`;
  }
  return null;
}

export function imageByteLength(path: string, content: string): number {
  const parsed = parseImageDataUrl(content);
  if (parsed) return parsed.bytes;
  return new Blob([content]).size;
}

export function dataUrlToBytes(content: string): Uint8Array | null {
  const parsed = parseImageDataUrl(content);
  if (!parsed) return null;
  const binary = atob(parsed.base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export function bytesToImageDataUrl(path: string, bytes: Uint8Array): string {
  const mime = imageMimeOf(path);
  if (!mime) throw new Error(`Bukan file gambar yang didukung: ${path}`);
  return `data:${mime};base64,${bytesToBase64(bytes)}`;
}

function hasMagic(mime: string, bytes: Uint8Array): boolean {
  const at = (offset: number, values: number[]) =>
    values.every((value, i) => bytes[offset + i] === value);
  switch (mime) {
    case 'image/png':
      return at(0, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    case 'image/jpeg':
      return at(0, [0xff, 0xd8, 0xff]);
    case 'image/gif':
      return at(0, [0x47, 0x49, 0x46, 0x38]);
    case 'image/webp':
      return at(0, [0x52, 0x49, 0x46, 0x46]) && at(8, [0x57, 0x45, 0x42, 0x50]);
    case 'image/svg+xml': {
      const text = new TextDecoder().decode(bytes.slice(0, 4096));
      return /<svg[\s>]/i.test(text) && !/<script[\s>]/i.test(text);
    }
    default:
      return false;
  }
}

export interface ValidatedImage {
  dataUrl: string;
  mime: string;
  bytes: number;
}

/**
 * Validasi unggahan gambar dari AI/manual. Menerima data URL atau base64
 * mentah; ekstensi path harus cocok dengan isi gambar sebenarnya.
 */
export function validateImageUpload(path: string, data: string): ValidatedImage {
  const mime = imageMimeOf(path);
  if (!mime) {
    throw new Error(
      `Format gambar tidak didukung untuk ${path}. Gunakan .png, .jpg, .jpeg, .webp, .gif, atau .svg.`,
    );
  }
  const trimmed = data.trim();
  let base64: string;
  const parsed = parseImageDataUrl(trimmed);
  if (parsed) {
    if (parsed.mime !== mime) {
      throw new Error(
        `Isi gambar (${parsed.mime}) tidak cocok dengan ekstensi ${path} (${mime}). Samakan ekstensinya.`,
      );
    }
    base64 = parsed.base64;
  } else if (/^data:/i.test(trimmed)) {
    throw new Error('Data URL gambar tidak valid. Kirim data:image/...;base64,... atau base64 mentah.');
  } else {
    base64 = trimmed.replace(/\s+/g, '');
  }
  if (!base64 || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64) || base64.length % 4 === 1) {
    throw new Error('Data gambar bukan base64 yang valid.');
  }
  let bytes: Uint8Array;
  try {
    const binary = atob(base64);
    bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  } catch {
    throw new Error('Data gambar bukan base64 yang valid.');
  }
  if (bytes.length === 0) throw new Error('Gambar kosong.');
  if (bytes.length > MAX_IMAGE_BYTES) {
    throw new Error(
      `Gambar terlalu besar: ${(bytes.length / 1024 / 1024).toFixed(2)} MB, batas maksimal 5 MB. Kompres atau perkecil gambar lalu unggah lagi.`,
    );
  }
  if (!hasMagic(mime, bytes)) {
    throw new Error(
      mime === 'image/svg+xml'
        ? 'Isi file bukan SVG yang valid (atau mengandung <script>).'
        : `Isi file tidak cocok dengan format ${mime} untuk ${path}.`,
    );
  }
  return { dataUrl: `data:${mime};base64,${base64}`, mime, bytes: bytes.length };
}
