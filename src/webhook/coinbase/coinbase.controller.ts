import {
  Controller,
  Post,
  RawBodyRequest,
  Req,
  Res,
  Headers,
  Logger,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { ConfigService } from '@nestjs/config';
import { CoinbaseService } from '../../payment/coinbase/coinbase.service';
import { UserService } from '../../user/user.service';
import { NotificationService } from '../../notification/notification.service';
import { NotificationType } from '../../notification/dto/notification-payload.dto';
import { EmailTemplates } from '../../notification/email/enums/templates.enum';

@Controller('webhook/coinbase')
export class CoinbaseWebhookController {
  private readonly logger = new Logger(CoinbaseWebhookController.name);

  constructor(
    private readonly configService: ConfigService,
    private readonly coinbaseService: CoinbaseService,
    private readonly userService: UserService,
    private readonly notificationService: NotificationService,
  ) {}

  @Post()
  async handleCoinbaseWebhook(
    @Headers('x-cc-webhook-signature') signature: string,
    @Req() request: RawBodyRequest<Request>,
    @Res() response: Response,
  ) {
    try {
      this.logger.log('Coinbase webhook received');

      if (!request.rawBody) {
        this.logger.error('No raw body found in webhook request');
        return response.status(400).send('No raw body found');
      }

      if (!signature) {
        this.logger.error('No signature found in webhook request');
        return response.status(400).send('No signature found');
      }

      this.logger.debug('Webhook body:', request.rawBody.toString());
      this.logger.debug('Webhook signature:', signature);

      const result = await this.coinbaseService.handleWebhook(
        request.rawBody.toString(),
        signature,
      );

      if (!result || !result.chargeId) {
        this.logger.error('Invalid webhook processing result');
        return response.status(400).send('Invalid webhook result');
      }

      const charge = await this.coinbaseService.getCharge(result.chargeId);

      if (!charge || !charge.charge) {
        this.logger.error('Could not retrieve charge details');
        return response.status(400).send('Invalid charge details');
      }

      if (charge.charge.status === 'COMPLETED') {
        try {
          const userId = parseInt(charge.charge.metadata.userId);
          const amount = parseFloat(charge.charge.pricing.local.amount);

          if (isNaN(userId) || isNaN(amount)) {
            throw new Error('Invalid userId or amount in charge metadata');
          }

          const user = await this.userService.findById(userId);

          if (user) {
            await this.notificationService.sendNotification({
              recipient: user.email,
              subject: 'Crypto Payment Successful',
              message: 'Your crypto payment has been processed successfully',
              type: NotificationType.EMAIL,
              template: EmailTemplates.PAYMENT_SUCCESS,
              context: {
                name: user.name,
                amount,
                transactionId: charge.charge.id,
                date: new Date().toLocaleString('tr-TR'),
                paymentMethod: 'Cryptocurrency',
                logoUrl: this.configService.get('APP_LOGO_URL'),
                supportUrl: this.configService.get('SUPPORT_URL'),
                year: new Date().getFullYear(),
              },
            });

            this.logger.log(`Notification sent to user ${userId}`);
          } else {
            this.logger.warn(`User not found for userId: ${userId}`);
          }
        } catch (notificationError) {
          this.logger.error(
            'Error processing notification:',
            notificationError,
          );
       
        }
      }

      this.logger.log('Webhook processed successfully');
      return response.status(200).send({
        received: true,
        status: charge.charge.status,
        chargeId: result.chargeId,
      });
    } catch (error) {
      this.logger.error('Webhook processing error:', {
        error: error.message,
        stack: error.stack,
        body: request.rawBody?.toString(),
        signature,
      });

    
      return response.status(500).send({
        received: true,
        error: 'Webhook processing failed',
      });
    }
  }
}
