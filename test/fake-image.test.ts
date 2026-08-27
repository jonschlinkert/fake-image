import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { mediaSize } from '@jonschlinkert/media-size';
import { fakeImage, fakeImageFile } from '~/fake-image';
import { fixtures } from './helpers/create-images';

function fixture(filename: string): string {
  return path.resolve(os.tmpdir(), 'fake-image-files', `${process.pid}`, filename);
}

async function makeImageFile(
  filename: string,
  width: number,
  height: number
): Promise<string> {
  const filepath = fixture(filename);
  await fakeImageFile(filepath, { width, height });
  return filepath;
}

describe('fake-image', () => {
  for (const image of fixtures) {
    it(`creates a fake ${image.width}x${image.height} ${path.extname(image.filename)} buffer`, async () => {
      const filepath = path.resolve(
        os.tmpdir(),
        'fake-image-buffers',
        `${process.pid}`,
        image.filename
      );
      const buffer = await fakeImage(filepath, {
        width: image.width,
        height: image.height
      });
      const inspectionFilepath = path.resolve(
        os.tmpdir(),
        'fake-image-buffer-inspections',
        `${process.pid}`,
        image.filename
      );
      await fs.promises.mkdir(path.dirname(inspectionFilepath), { recursive: true });
      await fs.promises.writeFile(inspectionFilepath, buffer);
      const dimensions = await mediaSize(inspectionFilepath);

      assert.equal(fs.existsSync(filepath), false);
      assert.equal(dimensions.width, image.width);
      assert.equal(dimensions.height, image.height);
      assert.equal(dimensions.orientation, image.orientation);
    });

    it(`writes a fake ${image.width}x${image.height} ${path.extname(image.filename)} file`, async () => {
      const filepath = await makeImageFile(image.filename, image.width, image.height);
      const dimensions = await mediaSize(filepath);

      assert.equal(dimensions.width, image.width);
      assert.equal(dimensions.height, image.height);
      assert.equal(dimensions.orientation, image.orientation);
    });
  }

  it('sets the cursor hotspot to the top-left pixel', async () => {
    const buffer = await fakeImage('fake-image.cur', {
      width: 32,
      height: 32
    });

    assert.equal(buffer.readUInt16LE(10), 0);
    assert.equal(buffer.readUInt16LE(12), 0);
  });

  it('writes a complete KTX2 level index and pixel payload', async () => {
    const buffer = await fakeImage('fake-image.ktx2', {
      width: 2,
      height: 2,
      color: 'red'
    });
    const imageOffset = Number(buffer.readBigUInt64LE(80));

    assert.equal(buffer.readBigUInt64LE(88), 16n);
    assert.equal(buffer.readBigUInt64LE(96), 16n);
    assert.deepEqual(buffer.subarray(imageOffset, imageOffset + 4), Buffer.from([255, 0, 0, 255]));
  });

  for (const image of [
    { extension: '.tif', pixelOffset: 128, pixel: [255, 0, 0] },
    { extension: '.dds', pixelOffset: 128, pixel: [0, 0, 255, 255] },
    { extension: '.ktx', pixelOffset: 68, pixel: [255, 0, 0, 255] },
    { extension: '.psd', pixelOffset: 40, pixel: [255] }
  ]) {
    it(`writes the requested color to ${image.extension} pixel data`, async () => {
      const buffer = await fakeImage(`fake-image${image.extension}`, {
        width: 2,
        height: 2,
        color: 'red'
      });

      assert.deepEqual(
        buffer.subarray(image.pixelOffset, image.pixelOffset + image.pixel.length),
        Buffer.from(image.pixel)
      );
    });
  }

  it('escapes markup in SVG colors', async () => {
    const buffer = await fakeImage('fake-image.svg', {
      width: 2,
      height: 2,
      color: 'red\"/><script>'
    });
    const svg = buffer.toString();

    assert.equal(svg.includes('<script>'), false);
    assert.equal(svg.includes('fill="red&quot;/&gt;&lt;script&gt;"'), true);
  });

  it('rejects a non-positive width', async () => {
    await assert.rejects(fakeImage('fake-image.png', { width: 0, height: 1 }), {
      name: 'RangeError',
      message: 'width must be a positive integer'
    });
  });

  it('rejects a non-integer height', async () => {
    await assert.rejects(fakeImage('fake-image.png', { width: 1, height: 1.5 }), {
      name: 'RangeError',
      message: 'height must be a positive integer'
    });
  });

  it('rejects an unsupported extension', async () => {
    await assert.rejects(fakeImage('fake-image.txt', { width: 1, height: 1 }), {
      message: 'Unsupported fake image extension: .txt'
    });
  });
});
