import { BadRequestException } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';

/** One file in the form field "file", kept in memory only. */
export const Upload = (types: string[], maxMb: number) =>
  FileInterceptor('file', {
    limits: { fileSize: maxMb * 1024 * 1024, files: 1 },
    fileFilter: (_req, file, done) =>
      types.includes(file.mimetype)
        ? done(null, true)
        : done(
            new BadRequestException('This kind of file is not supported'),
            false,
          ),
  });
