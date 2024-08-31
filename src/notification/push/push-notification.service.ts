import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NotificationPayloadDto } from '../dto/notification-payload.dto';
import {
  SNSClient,
  PublishCommand,
  PublishCommandOutput,
} from '@aws-sdk/client-sns';

@Injectable()
export class PushNotificationService {
  constructor(
    @Inject('SNS_CLIENT') private sns: SNSClient,
    private configService: ConfigService,
  ) {}

  async sendNotification(
    payload: NotificationPayloadDto,
  ): Promise<PublishCommandOutput> {
    const command = new PublishCommand({
      Message: JSON.stringify(payload),
      TopicArn: this.configService.get('PUSH_NOTIFICATION_TOPIC_ARN'),
    });

    const message = await this.sns.send(command);
    return message;
  }
}
