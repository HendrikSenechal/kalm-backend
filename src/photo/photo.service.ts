import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import { type AuthConfig } from '../config/configuration';
import {
  mayOpen,
  PHOTO_TYPES,
  photoPath,
  photoType,
  type PhotoType,
} from './photo.rules';
import { StorageService } from './storage.service';

/** Photos that belong to something, which keeps their name. */
@Injectable()
export class PhotoService {
  private readonly logger = new Logger(PhotoService.name);
  private readonly secret: string;

  constructor(
    private readonly storage: StorageService,
    config: ConfigService,
  ) {
    this.secret = config.getOrThrow<AuthConfig>('auth').jwt.secret;
  }

  /** Keeps a photo, and gives the name to find it back. */
  async save(of: string, file?: Express.Multer.File): Promise<string> {
    const type = file && photoType(file.buffer);
    if (!type) throw new BadRequestException('This is not a photo');
    const name = `${of}-${randomUUID()}.${type}`;
    await this.storage.put(name, file.buffer, PHOTO_TYPES[type]);
    return name;
  }

  /** Nothing points to it anymore: when this fails, only the file stays. */
  async remove(name: string | null): Promise<void> {
    if (!name) return;
    try {
      await this.storage.remove(name);
    } catch (error) {
      this.logger.warn(`Photo ${name} is still there: ${String(error)}`);
    }
  }

  /** Where the app gets it, from the API's own address on. */
  getPath(name: string | null): string | null {
    return name && photoPath(name, this.secret, Date.now());
  }

  /** The photo at such an address; null when it isn't a valid one. */
  async open(address: { name: string; until: string; key: string }) {
    if (!mayOpen(address, this.secret, Date.now())) return null;
    const type = PHOTO_TYPES[address.name.split('.').at(-1) as PhotoType];
    return { type, content: await this.storage.get(address.name) };
  }
}
