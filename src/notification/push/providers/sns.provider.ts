import { SNSClient } from '@aws-sdk/client-sns';
import { ConfigService } from '@nestjs/config';

export const snsProvider = {
  provide: 'SNS_CLIENT',
  useFactory: (configService: ConfigService) => {
    return new SNSClient({
      region: configService.get<string>('AWS_SNS_REGION'),
      credentials: {
        accessKeyId: configService.get<string>('AWS_ACCESS_KEY'),
        secretAccessKey: configService.get<string>('AWS_SECRET_ACCESS_KEY'),
      },
    });
  },
  inject: [ConfigService],
};
