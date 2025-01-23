import { Injectable, InternalServerErrorException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  ListObjectsV2Command,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { NodeHttpHandler } from '@smithy/node-http-handler';
@Injectable()
export class S3Service {
  private readonly s3Client: S3Client;
  private readonly bucketName: string;

  constructor(private readonly configService: ConfigService) {
    this.s3Client = new S3Client({
      region: this.configService.get<string>('AWS_S3_REGION'),
      credentials: {
        accessKeyId: this.configService.get<string>('AWS_ACCESS_KEY'),
        secretAccessKey: this.configService.get<string>(
          'AWS_SECRET_ACCESS_KEY',
        ),
      },
      requestHandler: new NodeHttpHandler({
        connectionTimeout: 5000,
        requestTimeout: 10000,
        socketAcquisitionWarningTimeout: 15000,
        httpAgent: {
          maxSockets: 200,
          keepAlive: true,
          timeout: 60000,
        },
        httpsAgent: {
          maxSockets: 200,
          keepAlive: true,
          timeout: 60000,
        },
      }),
    });

    this.bucketName = this.configService.get<string>('AWS_S3_BUCKET_NAME');
  }

  async uploadFile(key: string, fileBuffer: Buffer, contentType: string) {
    const command = new PutObjectCommand({
      Bucket: this.bucketName,
      Key: key,
      Body: fileBuffer,
      ContentType: contentType,
    });
    await this.s3Client.send(command);
  }

  async getPresignedUploadUrl(
    key: string,
    contentType: string,
    expiresIn = 86400,
  ): Promise<string> {
    const command = new PutObjectCommand({
      Bucket: this.bucketName,
      Key: key,
      ContentType: contentType,
    });

    return getSignedUrl(this.s3Client, command, { expiresIn });
  }

  async getPresignedDownloadUrl(
    key: string,
    expiresIn = 86400,
  ): Promise<string> {
    const command = new GetObjectCommand({
      Bucket: this.bucketName,
      Key: key,
    });

    return getSignedUrl(this.s3Client, command, { expiresIn });
  }

  async getRandomImageFromFolder(folderPath: string): Promise<string> {
    const command = new ListObjectsV2Command({
      Bucket: 'esimtime-public',
      Prefix: folderPath,
    });

    try {
      const data = await this.s3Client.send(command);
      const images = data.Contents?.map((item) => item.Key).filter(
        (key) => key.endsWith('.jpeg') || key.endsWith('.png'),
      );

      if (!images || images.length === 0) {
        throw new Error('No images found in the specified S3 folder');
      }

      const randomImageKey = images[Math.floor(Math.random() * images.length)];

      return `https://do23ht5tkvefc.cloudfront.net/${randomImageKey}`;
    } catch (error) {
      console.error('Error fetching random image from S3:', error.message);
      throw new InternalServerErrorException('Failed to fetch image from S3');
    }
  }
}
