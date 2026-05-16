import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { mediaSize } from '@jonschlinkert/media-size';
import { fakeImage } from '~/fake-image';
import { fixtures } from './helpers/create-images';

function fixture(filename: string): string {
  return path.resolve(__dirname, 'fixtures', filename);
}

async function makeImage(
  filename: string,
  width: number,
  height: number
): Promise<string> {
  const filepath = fixture(filename);
  if (fs.existsSync(filepath)) return filepath;
  await fakeImage(filepath, { width, height });
  return filepath;
}

describe('fake-image', () => {
  for (const image of fixtures) {
    it(`creates a fake ${image.width}x${image.height} ${path.extname(image.filename)} file`, async () => {
      const filepath = await makeImage(image.filename, image.width, image.height);
      const dimensions = await mediaSize(filepath);

      assert.equal(dimensions.width, image.width);
      assert.equal(dimensions.height, image.height);
      assert.equal(dimensions.orientation, image.orientation);
    });
  }
});
