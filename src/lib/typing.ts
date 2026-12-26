/**
 * Rencana animasi "AI mengetik" di editor.
 *
 * Diff sederhana prefix/suffix bersama: bagian tengah lama dihapus bertahap
 * lalu bagian tengah baru diketik bertahap. Jumlah frame dibatasi agar
 * perubahan sebesar apa pun selesai dalam ~3,5 detik.
 */

export interface TypingFrame {
  content: string;
  /** Offset karakter posisi kursor setelah frame ini. */
  cursorOffset: number;
}

export const TYPING_FRAME_MS = 28;
export const TYPING_MAX_MS = 3500;

export function typingFrames(
  before: string,
  after: string,
  maxDurationMs = TYPING_MAX_MS,
  frameMs = TYPING_FRAME_MS,
): TypingFrame[] {
  if (before === after) return [{ content: after, cursorOffset: after.length }];

  let prefix = 0;
  const maxPrefix = Math.min(before.length, after.length);
  while (prefix < maxPrefix && before[prefix] === after[prefix]) prefix += 1;

  let suffix = 0;
  const maxSuffix = Math.min(before.length - prefix, after.length - prefix);
  while (
    suffix < maxSuffix
    && before[before.length - 1 - suffix] === after[after.length - 1 - suffix]
  ) suffix += 1;

  const head = after.slice(0, prefix);
  const tail = suffix > 0 ? after.slice(after.length - suffix) : '';
  const removed = before.slice(prefix, before.length - suffix);
  const inserted = after.slice(prefix, after.length - suffix);

  const maxFrames = Math.max(2, Math.floor(maxDurationMs / frameMs));
  // Hapus lebih cepat daripada mengetik: maksimal seperempat frame.
  const deleteFrames = removed.length === 0
    ? 0
    : Math.min(Math.max(1, Math.floor(maxFrames / 4)), removed.length);
  const typeFrames = inserted.length === 0
    ? 0
    : Math.min(maxFrames - deleteFrames, inserted.length);

  const frames: TypingFrame[] = [];
  for (let i = 1; i <= deleteFrames; i += 1) {
    const keep = Math.round(removed.length * (1 - i / deleteFrames));
    frames.push({
      content: head + removed.slice(0, keep) + tail,
      cursorOffset: prefix + keep,
    });
  }
  for (let i = 1; i <= typeFrames; i += 1) {
    const shown = Math.round(inserted.length * (i / typeFrames));
    frames.push({
      content: head + inserted.slice(0, shown) + tail,
      cursorOffset: prefix + shown,
    });
  }
  if (frames.length === 0 || frames[frames.length - 1].content !== after) {
    frames.push({ content: after, cursorOffset: prefix + inserted.length });
  }
  return frames;
}

export function typingDurationMs(before: string, after: string): number {
  return typingFrames(before, after).length * TYPING_FRAME_MS;
}
