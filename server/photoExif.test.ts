import assert from 'node:assert/strict';
import test from 'node:test';
import { carryMetadata } from '../src/lib/photoExif.ts';
import { imageWarnings } from './imageCheck.ts';

/** A JPEG whose Exif says "rotate me" (orientation 6). */
const exif = [0x45, 0x78, 0x69, 0x66, 0, 0, 0x4d, 0x4d, 0, 0x2a, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, 6, 0, 0];
const original = new Uint8Array([0xff, 0xd8, 0xff, 0xe1, 0, exif.length + 2, ...exif, 0xff, 0xda]);
const shrunk = new Uint8Array([0xff, 0xd8, 0xff, 0xda]);

test('camera information is kept and marked upright', () => {
  const out = carryMetadata(original, shrunk);
  assert.equal(out.length, shrunk.length + exif.length + 4);
  assert.equal(out[2 + 4 + 25], 1);
  assert.equal(original[4 + 2 + 25], 6, 'the original is not changed');
  assert.deepEqual(imageWarnings(Buffer.from(out)), []);
});
test('files without camera information are left as they are', () => {
  assert.equal(carryMetadata(shrunk, shrunk), shrunk);
});
test('editing marks outside Exif are kept too', () => {
  const xmp = [...Buffer.from('xmp Adobe Photoshop')];
  const edited = new Uint8Array([0xff, 0xd8, 0xff, 0xe1, 0, xmp.length + 2, ...xmp, 0xff, 0xda]);
  assert.match(imageWarnings(Buffer.from(carryMetadata(edited, shrunk)))[0], /Edited/);
});
