import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { AdminGuard } from 'src/auth/admin.guard';
import { S3Service } from './s3.service';

@Controller('s3')
export class S3Controller {
  constructor(private readonly s3Service: S3Service) {}

  /** Upload URLs are for the admin only. */
  @UseGuards(AdminGuard)
  @Get('presigned-url')
  async getPresignedUrl(
    @Query('filename') filename: string,
    @Query('type') type: string,
  ) {
    const url = await this.s3Service.generatePresignedUrl(filename, type);
    return { url };
  }

  @Get('download-url')
  async getDownloadUrl(@Query('filename') filename: string) {
    const url = await this.s3Service.generateResumeDownloadUrl(filename);
    return { url };
  }
}
