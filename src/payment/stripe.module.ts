import { Module, DynamicModule } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { StripeService } from './stripe.service';
import {
  ConfigurableModuleClass,
  MODULE_OPTIONS_TOKEN,
} from './interfaces/stripe.module-definition';
import { StripeController } from './stripe.controller';
import { JwtModule } from '@nestjs/jwt';
import { NotificationModule } from 'src/notification/notification.module';
import { CoinbaseModule } from './coinbase/coinbase.module';

@Module({
  imports: [CoinbaseModule],
})
export class StripeModule extends ConfigurableModuleClass {
  static forRootAsync(): DynamicModule {
    return {
      module: StripeModule,
      imports: [ConfigModule, JwtModule.register({})],
      providers: [
        {
          provide: MODULE_OPTIONS_TOKEN,
          useFactory: async (configService: ConfigService) => ({
            apiKey: configService.get<string>('STRIPE_SECRET_KEY'),
            options: {
              apiVersion: '2024-12-18.acacia',
            },
          }),
          inject: [ConfigService],
        },
        StripeService,
      ],
      controllers: [StripeController],
      exports: [StripeService],
    };
  }
}
