/**
 * Validasi gambar sisi server untuk tool MCP upload_image.
 * Gambar disimpan sebagai data URL di kolom content project_files yang
 * sama dengan file teks, sehingga sync/checkpoint/realtime yang sudah ada
 * membawanya utuh tanpa migration baru. ZIP/GitHub men-decode-nya kembali
 * menjadi biner asli.
 */

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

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

export interface ParsedImageDataUrl {
  mime: string;
  base64: string;
  bytes: number;
}

export function parseImageDataUrl(content: string): ParsedImageDataUrl | null {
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
  return imageExtension(path) === 'svg' && /<svg[\s>]/i.test(content);
}

export function imageByteLength(path: string, content: string): number {
  const parsed = parseImageDataUrl(content);
  if (parsed) return parsed.bytes;
  return Buffer.byteLength(content, 'utf8');
}

/** Base64 biner asli file untuk GitHub blob; teks di-encode utf8. */
export function fileContentBase64(path: string, content: string): string {
  const parsed = parseImageDataUrl(content);
  if (parsed && isImagePath(path)) return parsed.base64;
  return Buffer.from(content, 'utf8').toString('base64');
}

function hasMagic(mime: string, bytes: Buffer): boolean {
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
      const text = bytes.subarray(0, 4096).toString('utf8');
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
 * Validasi unggahan gambar AI. Menerima data URL atau base64 mentah;
 * ekstensi path harus cocok dengan isi gambar sebenarnya, maks 5 MB.
 */
export function validateImageUpload(path: string, data: string): ValidatedImage {
  const mime = imageMimeOf(path);
  if (!mime) {
    throw new Error(
      `Unsupported image format for ${path}. Use .png, .jpg, .jpeg, .webp, .gif, or .svg.`,
    );
  }
  const trimmed = data.trim();
  let base64: string;
  const parsed = parseImageDataUrl(trimmed);
  if (parsed) {
    if (parsed.mime !== mime) {
      throw new Error(
        `Image content (${parsed.mime}) does not match the extension of ${path} (${mime}). Rename the file to match.`,
      );
    }
    base64 = parsed.base64;
  } else if (/^data:/i.test(trimmed)) {
    throw new Error('Invalid image data URL. Send data:image/...;base64,... or raw base64.');
  } else {
    base64 = trimmed.replace(/\s+/g, '');
  }
  if (!base64 || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64) || base64.length % 4 === 1) {
    throw new Error('Image data is not valid base64.');
  }
  const bytes = Buffer.from(base64, 'base64');
  // Buffer.from menelan karakter rusak diam-diam; round-trip memastikan utuh.
  if (bytes.toString('base64').replace(/=+$/, '') !== base64.replace(/=+$/, '')) {
    throw new Error('Image data is not valid base64.');
  }
  if (bytes.length === 0) throw new Error('Image is empty.');
  if (bytes.length > MAX_IMAGE_BYTES) {
    throw new Error(
      `Image too large: ${(bytes.length / 1024 / 1024).toFixed(2)} MB, maximum is 5 MB. Compress or resize it and upload again.`,
    );
  }
  if (!hasMagic(mime, bytes)) {
    throw new Error(
      mime === 'image/svg+xml'
        ? 'File content is not a valid SVG (or contains <script>).'
        : `File content does not match ${mime} for ${path}.`,
    );
  }
  return { dataUrl: `data:${mime};base64,${base64}`, mime, bytes: bytes.length };
}
