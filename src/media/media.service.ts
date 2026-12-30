import { BadRequestException, Injectable, NotFoundException, UnsupportedMediaTypeException } from '@nestjs/common';
import type { AuthUser } from '../auth/auth.types.js';
import { unique } from '../common/batch.js';
import { Database } from '../database/database.service.js';
import type { MediaDto } from './media.dto.js';

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

/** The file multer hands over, kept in memory. */
export interface UploadedImage {
  buffer: Buffer;
  size: number;
  mimetype: string;
  originalname: string;
}

/** What a file really is, from its first bytes: the type a browser claims can be anything. */
function sniff(bytes: Buffer): string | undefined {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  if (bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (bytes.length >= 12 && bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  if (bytes.length >= 6 && /^GIF8[79]a$/.test(bytes.toString('ascii', 0, 6))) return 'image/gif';
  return undefined;
}

const MEDIA_PATH = /^\/api\/media\/([0-9a-f-]{36})$/;
export const mediaSrc = (id: string) => `/api/media/${id}`;

/**
 * Photos people upload: report photos, institution logos. They are kept in
 * Postgres, so the API needs no file storage of its own, and are served with
 * long cache headers, since an id always names the same bytes.
 */
@Injectable()
export class MediaService {
  constructor(private readonly db: Database) {}

  async upload(actor: AuthUser, file: UploadedImage | undefined): Promise<MediaDto> {
    if (!file?.buffer?.length) throw new BadRequestException('Send the image in a multipart field named "file"');
    if (file.size > MAX_UPLOAD_BYTES) throw new BadRequestException('Images can be up to 5 MB');
    const mime = sniff(file.buffer);
    if (!mime) throw new UnsupportedMediaTypeException('Send a JPEG, PNG, WebP or GIF image');
    const row = await this.db.orm.Media.create({ mime, size: file.size, data: new Uint8Array(file.buffer), byId: actor.id });
    return { id: row.id, src: mediaSrc(row.id), mime, size: file.size };
  }

  async get(id: string): Promise<{ mime: string; data: Uint8Array; createdAt: Date }> {
    if (!/^[0-9a-f-]{36}$/.test(id)) throw new NotFoundException('Image not found');
    const row = await this.db.orm.Media.select('mime', 'data', 'createdAt').where({ id }).first();
    if (!row) throw new NotFoundException('Image not found');
    return row;
  }

  /**
   * Checks that every uploaded photo among `srcs` exists and was uploaded by
   * the person using it (administrators may use anyone's). Library photos
   * (/photos/…) ship with the frontend and need no check.
   */
  async assertUsable(actor: AuthUser, srcs: (string | null | undefined)[]): Promise<void> {
    const ids = unique(srcs.map((src) => (src ? MEDIA_PATH.exec(src)?.[1] : undefined)));
    if (ids.length === 0) return;
    const rows = await this.db.orm.Media.select('id', 'byId').where((m) => m.id.in(ids)).all();
    const found = new Map(rows.map((r) => [r.id, r.byId]));
    for (const id of ids) {
      if (!found.has(id)) throw new BadRequestException(`No uploaded image has the id ${id}`);
      if (actor.role !== 'admin' && found.get(id) !== actor.id) throw new BadRequestException(`Image ${id} was uploaded by someone else`);
    }
  }
}
