/**
 * Camera and editing information survives shrinking, so the admin's photo checker can still read it: the original
 * JPEG's Exif, XMP, Photoshop, content-credential and comment blocks are copied into the smaller copy.
 */
export function carryMetadata(original: Uint8Array, shrunk: Uint8Array): Uint8Array {
  if (original[0] !== 0xff || original[1] !== 0xd8 || shrunk[0] !== 0xff || shrunk[1] !== 0xd8) return shrunk;
  const kept: Uint8Array[] = [];
  for (let i = 2; i + 4 <= original.length && original[i] === 0xff && original[i + 1] !== 0xda; ) {
    const marker = original[i + 1];
    const end = i + 2 + ((original[i + 2] << 8) | original[i + 3]);
    if (end > original.length) break;
    if (marker === 0xe1 || marker === 0xeb || marker === 0xed || marker === 0xfe) {
      const block = original.slice(i, end);
      if (marker === 0xe1 && String.fromCharCode(...block.subarray(4, 8)) === 'Exif') setUpright(block);
      kept.push(block);
    }
    i = end;
  }
  if (!kept.length) return shrunk;
  const out = new Uint8Array(kept.reduce((n, k) => n + k.length, shrunk.length));
  out.set(shrunk.subarray(0, 2), 0);
  let at = 2;
  for (const block of kept) {
    out.set(block, at);
    at += block.length;
  }
  out.set(shrunk.subarray(2), at);
  return out;
}

/** The shrunk picture is already turned the right way, so the copied "rotate me" tag must say upright. */
function setUpright(segment: Uint8Array): void {
  const tiff = 10; // marker (2) + length (2) + "Exif\0\0" (6)
  if (segment.length < tiff + 8) return;
  const view = new DataView(segment.buffer, segment.byteOffset, segment.byteLength);
  const little = segment[tiff] === 0x49;
  const dir = tiff + view.getUint32(tiff + 4, little);
  if (dir + 2 > segment.length) return;
  for (let n = 0, at = dir + 2; n < view.getUint16(dir, little) && at + 12 <= segment.length; n++, at += 12) {
    if (view.getUint16(at, little) === 0x0112) view.setUint16(at + 8, 1, little);
  }
}
