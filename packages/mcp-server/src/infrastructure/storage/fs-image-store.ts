import { mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

import type { ImageMimeType, ImageStore, RawImage, StoredImage } from '../../domain/creative/ports.js';
import type { IdGenerator } from '../../domain/shared/ports.js';

const EXTENSION_BY_MIME: Record<ImageMimeType, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};
const MIME_BY_EXTENSION = Object.fromEntries(
  Object.entries(EXTENSION_BY_MIME).map(([mime, ext]) => [ext, mime as ImageMimeType]),
);

/** Ids que acepta el store. Bloquea path traversal (`../`, rutas absolutas…) por construcción. */
const IMAGE_ID = /^[a-z0-9-]{8,64}$/;

/** Guarda las imágenes generadas en `<dataDir>/images/<id>.<ext>`. */
export class FileSystemImageStore implements ImageStore {
  private readonly dir: string;

  constructor(
    dataDir: string,
    private readonly ids: IdGenerator,
  ) {
    this.dir = resolve(dataDir, 'images');
  }

  async save(image: RawImage): Promise<StoredImage> {
    await mkdir(this.dir, { recursive: true });
    const id = this.ids.next();
    const location = join(this.dir, `${id}.${EXTENSION_BY_MIME[image.mimeType]}`);
    await writeFile(location, image.bytes, { flag: 'wx' });
    return {
      id,
      mimeType: image.mimeType,
      sizeBytes: image.bytes.byteLength,
      createdAt: new Date(),
      location,
    };
  }

  async load(id: string): Promise<(StoredImage & { bytes: Uint8Array }) | null> {
    if (!IMAGE_ID.test(id)) return null;
    const meta = (await this.list()).find((image) => image.id === id);
    if (!meta) return null;
    return { ...meta, bytes: new Uint8Array(await readFile(meta.location)) };
  }

  async list(): Promise<StoredImage[]> {
    let entries: string[];
    try {
      entries = await readdir(this.dir);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
      throw error;
    }

    const images = await Promise.all(
      entries.map(async (file): Promise<StoredImage | null> => {
        const [id, ext] = file.split('.');
        const mimeType = ext ? MIME_BY_EXTENSION[ext] : undefined;
        if (!id || !mimeType || !IMAGE_ID.test(id)) return null;
        const location = join(this.dir, file);
        const info = await stat(location);
        return { id, mimeType, sizeBytes: info.size, createdAt: info.birthtime, location };
      }),
    );
    return images
      .filter((image): image is StoredImage => image !== null)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  }
}
