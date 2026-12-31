import {
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  DeleteObjectCommand,
  GetObjectCommand,
  NoSuchKey,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { type StorageConfig } from '../config/configuration';

/**
 * Keeps files in a Cloudflare R2 bucket or, without its keys, in a folder on
 * this computer. Knows nothing about the database.
 */
@Injectable()
export class StorageService {
  private readonly logger = new Logger(StorageService.name);
  private readonly config: StorageConfig;
  private readonly bucket: S3Client | null;

  constructor(configService: ConfigService) {
    this.config = configService.getOrThrow<StorageConfig>('storage');
    const { endpoint, accessKeyId, secretAccessKey, bucket } = this.config;
    this.bucket =
      endpoint && accessKeyId && secretAccessKey && bucket
        ? new S3Client({
            region: 'auto',
            endpoint,
            forcePathStyle: true,
            credentials: { accessKeyId, secretAccessKey },
          })
        : null;
  }

  async put(name: string, content: Buffer, type: string): Promise<void> {
    if (this.bucket) {
      try {
        await this.bucket.send(
          new PutObjectCommand({
            Bucket: this.config.bucket,
            Key: name,
            Body: content,
            ContentType: type,
          }),
        );
      } catch (error) {
        this.logger.error(`R2: ${String(error)}`);
        throw new ServiceUnavailableException(
          "The photo couldn't be saved in R2. Check the R2 keys and the name of the bucket.",
        );
      }
      return;
    }
    await mkdir(this.config.folder, { recursive: true });
    await writeFile(this.path(name), content);
  }

  async get(name: string): Promise<Buffer> {
    if (this.bucket) {
      try {
        const { Body } = await this.bucket.send(
          new GetObjectCommand({ Bucket: this.config.bucket, Key: name }),
        );
        return Buffer.from(await Body!.transformToByteArray());
      } catch (error) {
        if (!(error instanceof NoSuchKey)) throw error;
        // Maybe from before there was a bucket
      }
    }
    try {
      return await readFile(this.path(name));
    } catch {
      throw new NotFoundException('No such file');
    }
  }

  async remove(name: string): Promise<void> {
    await this.bucket?.send(
      new DeleteObjectCommand({ Bucket: this.config.bucket, Key: name }),
    );
    await rm(this.path(name), { force: true });
  }

  private path(name: string): string {
    return join(this.config.folder, name);
  }
}
