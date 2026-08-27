import { CreateFakeImageFileOptions } from './types.js';

declare function fakeImage(filepath: string, options: CreateFakeImageFileOptions): Promise<Buffer>;
declare function fakeImageFile(filepath: string, options: CreateFakeImageFileOptions): Promise<void>;

export { fakeImage, fakeImageFile };
