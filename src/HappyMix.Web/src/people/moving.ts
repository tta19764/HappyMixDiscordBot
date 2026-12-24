/** Whether the first bytes of a file are those of a GIF, or of a WebP with several pictures. */
export function isMoving(head: Uint8Array) {
  const text = String.fromCharCode(...head.slice(0, 21));
  return text.startsWith('GIF8') || (text.slice(8, 16) === 'WEBPVP8X' && ((head[20] ?? 0) & 2) !== 0);
}
