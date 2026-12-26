/**
 * Warning signs on an uploaded verification photo, for the admin reviewing it. It reads only the file's own
 * information (size and metadata), locally. It cannot prove a photo is real: a clean result means nothing was
 * found, and a warning is a reason to look closer, not to reject on its own.
 */
const EDITORS = ['Adobe Photoshop', 'Photopea', 'GIMP', 'Canva', 'PicsArt', 'Snapseed', 'Lightroom', 'Pixelmator', 'Affinity Photo', 'Paint.NET', 'FaceApp'];
const AI_MARKS = ['trainedAlgorithmicMedia', 'Midjourney', 'DALL-E', 'DALL·E', 'Stable Diffusion', 'ComfyUI', 'Adobe Firefly', 'Made with Google AI', 'OpenAI', 'negative prompt'];

/** The metadata blocks and pixel size of a JPEG, PNG or WebP (picture data is skipped). */
function read(buf: Buffer): { meta: string; width: number; height: number; exif: boolean } {
  const parts: Buffer[] = [];
  let width = 0;
  let height = 0;
  let exif = false;
  if (buf[0] === 0xff && buf[1] === 0xd8) {
    for (let i = 2; i + 4 <= buf.length && buf[i] === 0xff; ) {
      const marker = buf[i + 1];
      if (marker === 0xda) break;
      const size = buf.readUInt16BE(i + 2);
      const body = buf.subarray(i + 4, i + 2 + size);
      if ((marker >= 0xe0 && marker <= 0xef) || marker === 0xfe) {
        parts.push(body);
        if (body.toString('latin1', 0, 4) === 'Exif') exif = true;
      }
      if (marker >= 0xc0 && marker <= 0xc3 && body.length >= 5) {
        height = body.readUInt16BE(1);
        width = body.readUInt16BE(3);
      }
      i += 2 + size;
    }
  } else if (buf.toString('latin1', 1, 4) === 'PNG') {
    for (let i = 8; i + 8 <= buf.length; ) {
      const size = buf.readUInt32BE(i);
      const type = buf.toString('latin1', i + 4, i + 8);
      const body = buf.subarray(i + 8, i + 8 + size);
      if (type === 'IHDR' && body.length >= 8) {
        width = body.readUInt32BE(0);
        height = body.readUInt32BE(4);
      } else if (type !== 'IDAT') {
        parts.push(Buffer.from(type), body);
        if (type === 'eXIf') exif = true;
      }
      i += 12 + size;
    }
  } else if (buf.toString('latin1', 0, 4) === 'RIFF') {
    for (let i = 12; i + 8 <= buf.length; ) {
      const type = buf.toString('latin1', i, i + 4);
      const size = buf.readUInt32LE(i + 4);
      const body = buf.subarray(i + 8, i + 8 + size);
      if (type === 'VP8X' && body.length >= 10) {
        width = body.readUIntLE(4, 3) + 1;
        height = body.readUIntLE(7, 3) + 1;
      } else if (type === 'VP8 ' && body.length >= 10) {
        width = body.readUInt16LE(6) & 0x3fff;
        height = body.readUInt16LE(8) & 0x3fff;
      } else if (type !== 'VP8L' && type !== 'ALPH') {
        parts.push(Buffer.from(type), body);
        if (type === 'EXIF') exif = true;
      }
      i += 8 + size + (size % 2);
    }
  }
  return { meta: Buffer.concat(parts).toString('latin1'), width, height, exif };
}

export function imageWarnings(buf: Buffer): string[] {
  const { meta, width, height, exif } = read(buf);
  const low = meta.toLowerCase();
  const found = (list: string[]) => list.filter((m) => low.includes(Buffer.from(m).toString('latin1').toLowerCase()));
  const out: string[] = [];
  const ai = found(AI_MARKS);
  if (ai.length) out.push(`Possibly AI-made: the file mentions ${ai.join(', ')}.`);
  const editors = found(EDITORS);
  if (editors.length) out.push(`Edited: saved with ${editors.join(', ')}.`);
  const long = Math.max(width, height);
  const short = Math.min(width, height);
  if (low.includes('screenshot')) out.push('Screenshot: the file is marked as one.');
  else if (!exif && short >= 700 && long / short >= 1.95) out.push('Looks like a phone screenshot (screen shape, no camera information).');
  else if (!exif) out.push('No camera information. Normal for photos sent through chat apps, but also for screenshots and generated images.');
  if (short && short < 600) out.push(`Very small image (${width}x${height}), details may be unreadable.`);
  return out;
}
