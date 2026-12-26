import assert from 'node:assert/strict';
import test from 'node:test';
import { imageWarnings } from './imageCheck.ts';

const seg = (marker: number, body: Buffer) => {
  const head = Buffer.from([0xff, marker, 0, 0]);
  head.writeUInt16BE(body.length + 2, 2);
  return Buffer.concat([head, body]);
};
const jpeg = (width: number, height: number, ...meta: string[]) => {
  const sof = Buffer.alloc(6);
  sof.writeUInt16BE(height, 1);
  sof.writeUInt16BE(width, 3);
  return Buffer.concat([Buffer.from([0xff, 0xd8]), ...meta.map((m) => seg(0xe1, Buffer.from(m, 'latin1'))), seg(0xc0, sof), Buffer.from([0xff, 0xda])]);
};

test('a camera photo raises nothing', () => assert.deepEqual(imageWarnings(jpeg(4000, 3000, 'Exif\0\0Samsung SM-A52')), []));
test('editors, AI marks and screenshots are reported', () => {
  assert.match(imageWarnings(jpeg(4000, 3000, 'Exif\0\0Adobe Photoshop 25'))[0], /Edited/);
  assert.match(imageWarnings(jpeg(1024, 1024, 'xmp trainedAlgorithmicMedia'))[0], /AI/);
  assert.match(imageWarnings(jpeg(1080, 2400))[0], /phone screenshot/);
});
test('a broken file does not crash the check', () => assert.ok(Array.isArray(imageWarnings(Buffer.from([0xff, 0xd8, 0xff, 0xe1, 0xff])))));
