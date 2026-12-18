// r2.service.ts
import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import * as AWS from 'aws-sdk';

@Injectable()
export class S3Service {
  private readonly s3: AWS.S3;

  constructor(private readonly prisma: PrismaService) {
    const config: AWS.S3.ClientConfiguration = {
      accessKeyId: process.env.S3_ACCESS_KEY_ID,
      secretAccessKey: process.env.S3_SECRET_ACCESS_KEY,
      region: 'auto',
      signatureVersion: 'v4',
    };
    // The local Docker stack has no R2 endpoint; without this guard the
    // whole API fails to start there.
    if (process.env.AWS_ENDPOINT) {
      config.endpoint = new AWS.Endpoint(process.env.AWS_ENDPOINT);
    }
    this.s3 = new AWS.S3(config);
  }

  async generatePresignedUrl(filename: string, contentType: string) {
    const params = {
      Bucket: 'nijat-resume',
      Key: filename,
      Expires: 60,
      ContentType: contentType,
    };

    return this.s3.getSignedUrlPromise('putObject', params);
  }

  /**
   * A download URL for the résumé. Anyone may ask, so only keys a Resume row
   * points at are signed; other objects in the bucket stay private.
   */
  async generateResumeDownloadUrl(filename: string) {
    const resume =
      typeof filename === 'string' && filename !== ''
        ? await this.prisma.resume.findFirst({
            where: { link: filename },
            select: { id: true },
          })
        : null;
    if (!resume) {
      throw new NotFoundException('No résumé with that file.');
    }
    return this.generateDownloadUrl(filename);
  }

  async generateDownloadUrl(filename: string) {
    const params = {
      Bucket: 'nijat-resume',
      Key: filename,
      Expires: 60,
      ResponseContentDisposition: 'attachment',
    };
    return this.s3.getSignedUrlPromise('getObject', params);
  }

  async generateViewUrl(key: string): Promise<string> {
    const params = {
      Bucket: 'nijat-resume',
      Key: key,
      Expires: 60 * 60,
      ResponseContentDisposition: 'inline',
    };
    return this.s3.getSignedUrlPromise('getObject', params);
  }
}
