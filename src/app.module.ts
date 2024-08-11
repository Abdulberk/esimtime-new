import {
  MiddlewareConsumer,
  Module,
  RequestMethod,
  NestModule,
} from '@nestjs/common';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { ConfigModule, LoggerModule } from '@app/common';
import {
  RawBodyMiddleware,
  RawBodyMiddlewareOptions,
} from './middlewares/raw-body.middleware';
import { AuthModule } from './auth/auth.module';
import { UserModule } from './user/user.module';
import { DatabaseModule } from './database/database.module';
import { PlansModule } from './plans/plans.module';
import { WebhookModule } from './webhook/webhook.module';
import { StripeModule } from './payment/stripe.module';
import { ProductModule } from './product/product.module';
import { SchedulerModule } from './scheduler/scheduler.module';
import { EsimModule } from './esim/esim.module';

@Module({
  imports: [
    ConfigModule,
    LoggerModule,
    AuthModule,
    UserModule,
    DatabaseModule,
    PlansModule,
    WebhookModule,
    StripeModule,
    ProductModule,
    SchedulerModule,
    EsimModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
