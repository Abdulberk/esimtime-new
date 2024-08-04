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
  ],
  controllers: [AppController],
  providers: [
    AppService,
    {
      provide: 'RAW_BODY_MIDDLEWARE_OPTIONS',
      useValue: {
        limit: '20mb',
        rawBodyUrls: ['/webhook/stripe'],
      } as RawBodyMiddlewareOptions,
    },
    RawBodyMiddleware,
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer
      .apply(RawBodyMiddleware)
      .forRoutes({ path: '/webhook/stripe', method: RequestMethod.POST });
  }
}
