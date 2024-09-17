import {
  Controller,
  Get,
  Query,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { S3Service } from './s3.service';

@Controller('s3')
export class S3Controller {
  constructor(private readonly s3Service: S3Service) {}

  @Get('upload-url')
  async getPresignedUploadUrl(
    @Query('key') key: string,
    @Query('contentType') contentType: string,
    @Query('expiresIn') expiresIn?: number,
  ): Promise<string> {
    try {
      if (!key || !contentType) {
        throw new HttpException(
          'Key and ContentType are required',
          HttpStatus.BAD_REQUEST,
        );
      }

      const url = await this.s3Service.getPresignedUploadUrl(
        key,
        contentType,
        expiresIn,
      );
      return url;
    } catch (error) {
      throw new HttpException(error.message, HttpStatus.INTERNAL_SERVER_ERROR);
    }
  }

  @Get('download-url')
  async getPresignedDownloadUrl(
    @Query('key') key: string,
    @Query('expiresIn') expiresIn?: number,
  ): Promise<string> {
    try {
      if (!key) {
        throw new HttpException('Key is required', HttpStatus.BAD_REQUEST);
      }

      const url = await this.s3Service.getPresignedDownloadUrl(key, expiresIn);
      return url;
    } catch (error) {
      throw new HttpException(error.message, HttpStatus.INTERNAL_SERVER_ERROR);
    }
  }
}
