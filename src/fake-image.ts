import type { CreateFakeImageFileOptions } from './types';
import childProcess from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import util from 'node:util';
import zlib from 'node:zlib';

const gzipAsync = util.promisify(zlib.gzip);

function runFfmpeg(args: string[]): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const proc = childProcess.spawn('ffmpeg', args, {
      stdio: ['ignore', 'pipe', 'pipe']
    });

    const chunks: Buffer[] = [];
    let stderr = '';
    proc.stdout.on('data', chunk => {
      chunks.push(chunk);
    });
    proc.stderr.on('data', data => {
      stderr += data.toString();
    });

    proc.on('error', reject);
    proc.on('close', code => {
      if (code === 0) {
        resolve(Buffer.concat(chunks));
        return;
      }

      reject(new Error(stderr || `ffmpeg exited with code ${code}`));
    });
  });
}

function getOutputArgs(filepath: string): string[] {
  const ext = path.extname(filepath).toLowerCase();

  switch (ext) {
    case '.avif':
    case '.avifs':
      return ['-frames:v', '1', '-c:v', 'libsvtav1', '-pix_fmt', 'yuv420p', '-f', 'avif'];
    case '.bmp':
    case '.dib':
      return ['-frames:v', '1', '-c:v', 'bmp', '-f', 'image2'];
    case '.gif':
      return ['-frames:v', '1', '-c:v', 'gif', '-f', 'image2'];
    case '.ico':
    case '.cur':
      return ['-frames:v', '1', '-c:v', 'bmp', '-f', 'ico'];
    case '.j2c':
    case '.j2k':
    case '.jpc':
      return ['-frames:v', '1', '-c:v', 'jpeg2000', '-f', 'image2'];
    case '.jp2':
    case '.jpf':
    case '.jpm':
    case '.mj2':
      return ['-frames:v', '1', '-c:v', 'jpeg2000', '-f', 'image2'];
    case '.jfi':
    case '.jfif':
    case '.jif':
    case '.jpe':
    case '.jpeg':
    case '.jpg':
      return ['-frames:v', '1', '-c:v', 'mjpeg', '-f', 'image2'];
    case '.pam':
      return ['-frames:v', '1', '-c:v', 'pam', '-f', 'image2'];
    case '.pbm':
      return ['-frames:v', '1', '-c:v', 'pbm', '-f', 'image2'];
    case '.pfm':
      return ['-frames:v', '1', '-c:v', 'pfm', '-f', 'image2'];
    case '.pgm':
      return ['-frames:v', '1', '-c:v', 'pgm', '-f', 'image2'];
    case '.pnm':
    case '.ppm':
      return ['-frames:v', '1', '-c:v', 'ppm', '-f', 'image2'];
    case '.png':
      return ['-frames:v', '1', '-c:v', 'png', '-f', 'image2'];
    case '.tga':
    case '.icb':
    case '.vda':
    case '.vst':
      return ['-frames:v', '1', '-c:v', 'targa', '-f', 'image2'];
    case '.tif':
    case '.tiff':
      return ['-frames:v', '1', '-c:v', 'tiff', '-f', 'image2'];
    case '.webp':
      return ['-frames:v', '1', '-c:v', 'libwebp', '-lossless', '1', '-f', 'webp'];
    default: {
      throw new Error(`Unsupported fake image extension: ${ext}`);
    }
  }
}

async function createSvg(extension: string, options: CreateFakeImageFileOptions): Promise<Buffer> {
  const { width, height, color = 'black' } = options;
  const escapedColor = color
    .replaceAll('&', '&amp;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');

  const svg = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
    `<rect width="${width}" height="${height}" fill="${escapedColor}"/>`,
    '</svg>',
    ''
  ].join('\n');

  if (path.extname(extension).toLowerCase() === '.svgz') {
    return gzipAsync(svg);
  }

  return Buffer.from(svg);
}

async function runFfmpegWithSeekableOutput(args: string[], extension: string): Promise<Buffer> {
  const directory = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'fake-image-'));
  const outputExtension = extension === '.avifs' ? '.avif' : extension === '.cur' ? '.ico' : extension;
  const output = path.join(directory, `image${outputExtension}`);

  try {
    await runFfmpeg([...args, output]);
    return await fs.promises.readFile(output);
  } finally {
    await fs.promises.rm(directory, { recursive: true, force: true });
  }
}

async function createRgba(options: CreateFakeImageFileOptions): Promise<Buffer> {
  const { width, height, color = 'black' } = options;

  return runFfmpeg([
    '-f',
    'lavfi',
    '-i',
    `nullsrc=s=${width}x${height}:d=1,format=rgba,drawbox=color=${color}:t=fill:replace=1`,
    '-frames:v',
    '1',
    '-an',
    '-c:v',
    'rawvideo',
    '-pix_fmt',
    'rgba',
    '-f',
    'rawvideo',
    'pipe:1'
  ]);
}

function createTiff(options: CreateFakeImageFileOptions, rgba: Buffer): Buffer {
  const { width, height } = options;
  const bytesPerPixel = 3;
  const entries = [
    [256, 4, 1, width],
    [257, 4, 1, height],
    [258, 3, 3, 122],
    [259, 3, 1, 1],
    [262, 3, 1, 2],
    [273, 4, 1, 128],
    [277, 3, 1, 3],
    [278, 4, 1, height],
    [279, 4, 1, width * height * bytesPerPixel]
  ];
  const ifdLength = 2 + entries.length * 12 + 4;
  const bitsPerSampleOffset = 8 + ifdLength;
  const pixelOffset = bitsPerSampleOffset + 6;
  const buffer = Buffer.alloc(pixelOffset + width * height * bytesPerPixel);

  buffer.write('II', 0, 'ascii');
  buffer.writeUInt16LE(42, 2);
  buffer.writeUInt32LE(8, 4);
  buffer.writeUInt16LE(entries.length, 8);

  entries.forEach(([tag, type, count, value], index) => {
    const offset = 10 + index * 12;
    buffer.writeUInt16LE(tag, offset);
    buffer.writeUInt16LE(type, offset + 2);
    buffer.writeUInt32LE(count, offset + 4);
    buffer.writeUInt32LE(tag === 258 ? bitsPerSampleOffset : tag === 273 ? pixelOffset : value, offset + 8);
  });

  buffer.writeUInt16LE(8, bitsPerSampleOffset);
  buffer.writeUInt16LE(8, bitsPerSampleOffset + 2);
  buffer.writeUInt16LE(8, bitsPerSampleOffset + 4);

  for (let source = 0, target = pixelOffset; source < rgba.length; source += 4) {
    buffer[target++] = rgba[source];
    buffer[target++] = rgba[source + 1];
    buffer[target++] = rgba[source + 2];
  }

  return buffer;
}

function createDds(options: CreateFakeImageFileOptions, rgba: Buffer): Buffer {
  const { width, height } = options;
  const bytesPerPixel = 4;
  const headerLength = 128;
  const buffer = Buffer.alloc(headerLength + width * height * bytesPerPixel);

  buffer.write('DDS ', 0, 'ascii');
  buffer.writeUInt32LE(124, 4);
  buffer.writeUInt32LE(0x100f, 8);
  buffer.writeUInt32LE(height, 12);
  buffer.writeUInt32LE(width, 16);
  buffer.writeUInt32LE(width * bytesPerPixel, 20);
  buffer.writeUInt32LE(32, 76);
  buffer.writeUInt32LE(0x41, 80);
  buffer.writeUInt32LE(32, 88);
  buffer.writeUInt32LE(0x00ff0000, 92);
  buffer.writeUInt32LE(0x0000ff00, 96);
  buffer.writeUInt32LE(0x000000ff, 100);
  buffer.writeUInt32LE(0xff000000, 104);
  buffer.writeUInt32LE(0x1000, 108);

  for (let source = 0, target = headerLength; source < rgba.length; source += 4) {
    buffer[target++] = rgba[source + 2];
    buffer[target++] = rgba[source + 1];
    buffer[target++] = rgba[source];
    buffer[target++] = rgba[source + 3];
  }

  return buffer;
}

function createKtx(options: CreateFakeImageFileOptions, rgba: Buffer): Buffer {
  const { width, height } = options;
  const bytesPerPixel = 4;
  const imageSize = width * height * bytesPerPixel;
  const headerLength = 64;
  const buffer = Buffer.alloc(headerLength + 4 + imageSize);

  Buffer.from([0xab, 0x4b, 0x54, 0x58, 0x20, 0x31, 0x31, 0xbb, 0x0d, 0x0a, 0x1a, 0x0a]).copy(buffer, 0);
  buffer.writeUInt32LE(0x04030201, 12);
  buffer.writeUInt32LE(0x1401, 16);
  buffer.writeUInt32LE(1, 20);
  buffer.writeUInt32LE(0x1908, 24);
  buffer.writeUInt32LE(0x1908, 28);
  buffer.writeUInt32LE(0x1908, 32);
  buffer.writeUInt32LE(width, 36);
  buffer.writeUInt32LE(height, 40);
  buffer.writeUInt32LE(1, 52);
  buffer.writeUInt32LE(1, 56);
  buffer.writeUInt32LE(imageSize, headerLength);
  rgba.copy(buffer, headerLength + 4);
  return buffer;
}

function createKtx2(options: CreateFakeImageFileOptions, rgba: Buffer): Buffer {
  const { width, height } = options;
  const headerLength = 80;
  const levelIndexLength = 24;
  const descriptorOffset = headerLength + levelIndexLength;
  const descriptorLength = 92;
  const imageOffset = descriptorOffset + descriptorLength + 4;
  const buffer = Buffer.alloc(imageOffset + rgba.length);

  Buffer.from([0xab, 0x4b, 0x54, 0x58, 0x20, 0x32, 0x30, 0xbb, 0x0d, 0x0a, 0x1a, 0x0a]).copy(buffer, 0);
  buffer.writeUInt32LE(37, 12);
  buffer.writeUInt32LE(1, 16);
  buffer.writeUInt32LE(width, 20);
  buffer.writeUInt32LE(height, 24);
  buffer.writeUInt32LE(1, 36);
  buffer.writeUInt32LE(1, 40);
  buffer.writeUInt32LE(descriptorOffset, 48);
  buffer.writeUInt32LE(descriptorLength, 52);

  buffer.writeBigUInt64LE(BigInt(imageOffset), headerLength);
  buffer.writeBigUInt64LE(BigInt(rgba.length), headerLength + 8);
  buffer.writeBigUInt64LE(BigInt(rgba.length), headerLength + 16);

  buffer.writeUInt32LE(descriptorLength, descriptorOffset);
  buffer.writeUInt16LE(2, descriptorOffset + 8);
  buffer.writeUInt16LE(descriptorLength - 4, descriptorOffset + 10);
  buffer[descriptorOffset + 12] = 1;
  buffer[descriptorOffset + 13] = 1;
  buffer[descriptorOffset + 14] = 1;
  buffer[descriptorOffset + 20] = 4;

  const channels = [0, 1, 2, 15];
  channels.forEach((channel, index) => {
    const sampleOffset = descriptorOffset + 28 + index * 16;
    buffer.writeUInt16LE(index * 8, sampleOffset);
    buffer[sampleOffset + 2] = 7;
    buffer[sampleOffset + 3] = channel;
    buffer.writeUInt32LE(255, sampleOffset + 12);
  });

  rgba.copy(buffer, imageOffset);
  return buffer;
}

function createPsd(options: CreateFakeImageFileOptions, rgba: Buffer): Buffer {
  const { width, height } = options;
  const channels = 3;
  const headerLength = 26;
  const sectionLength = 4 + 4 + 4 + 2;
  const buffer = Buffer.alloc(headerLength + sectionLength + width * height * channels);

  buffer.write('8BPS', 0, 'ascii');
  buffer.writeUInt16BE(1, 4);
  buffer.writeUInt16BE(channels, 12);
  buffer.writeUInt32BE(height, 14);
  buffer.writeUInt32BE(width, 18);
  buffer.writeUInt16BE(8, 22);
  buffer.writeUInt16BE(3, 24);

  const pixelCount = width * height;
  for (let pixel = 0; pixel < pixelCount; pixel++) {
    const source = pixel * 4;
    buffer[headerLength + sectionLength + pixel] = rgba[source];
    buffer[headerLength + sectionLength + pixelCount + pixel] = rgba[source + 1];
    buffer[headerLength + sectionLength + pixelCount * 2 + pixel] = rgba[source + 2];
  }

  return buffer;
}

function createCursor(input: Buffer): Buffer {
  const cursor = Buffer.from(input);
  cursor.writeUInt16LE(2, 2);
  cursor.writeUInt16LE(0, 10);
  cursor.writeUInt16LE(0, 12);
  return cursor;
}

export async function fakeImage(
  filepath: string,
  options: CreateFakeImageFileOptions
): Promise<Buffer> {
  const { width, height, color = 'black' } = options;

  if (!Number.isInteger(width) || width <= 0) {
    throw new RangeError('width must be a positive integer');
  }

  if (!Number.isInteger(height) || height <= 0) {
    throw new RangeError('height must be a positive integer');
  }

  const ext = path.extname(filepath).toLowerCase();

  if (['.svg', '.svgz'].includes(ext)) {
    return createSvg(filepath, { width, height, color });
  }

  if (['.tif', '.tiff', '.dds', '.ktx', '.ktx2', '.psd'].includes(ext)) {
    const rgba = await createRgba({ width, height, color });

    switch (ext) {
      case '.tif':
      case '.tiff':
        return createTiff({ width, height, color }, rgba);
      case '.dds':
        return createDds({ width, height, color }, rgba);
      case '.ktx':
        return createKtx({ width, height, color }, rgba);
      case '.ktx2':
        return createKtx2({ width, height, color }, rgba);
      case '.psd':
        return createPsd({ width, height, color }, rgba);
      default: {
        break;
      }
    }
  }

  const ffmpegArgs = [
    '-y',
    '-f',
    'lavfi',
    '-i',
    `color=c=${color}:s=${width}x${height}:d=1`,
    '-an',
    ...getOutputArgs(filepath)
  ];

  const requiresSeekableOutput = ext === '.avif' || ext === '.avifs' || ext === '.ico' || ext === '.cur';
  const image = requiresSeekableOutput
    ? await runFfmpegWithSeekableOutput(ffmpegArgs, ext)
    : await runFfmpeg([...ffmpegArgs, 'pipe:1']);

  if (ext === '.cur') {
    return createCursor(image);
  }

  return image;
}

export async function fakeImageFile(
  filepath: string,
  options: CreateFakeImageFileOptions
): Promise<void> {
  const image = await fakeImage(filepath, options);

  await fs.promises.mkdir(path.dirname(filepath), { recursive: true });
  await fs.promises.writeFile(filepath, image);
}
