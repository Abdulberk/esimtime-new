import { Module } from '@nestjs/common';
import { TelegrafModule } from 'nestjs-telegraf';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TelegramService } from './telegram.service';
import { PlansModule } from 'src/plans/plans.module';
import { EsimModule } from 'src/esim/esim.module';
import { ProductModule } from 'src/product/product.module';
import { OtpModule } from 'src/otp/otp.module';
import { RedisModule } from '@app/common/redis/redis.module';
import { UserModule } from 'src/user/user.module';
import { session } from 'telegraf';

@Module({
  imports: [
    PlansModule,
    EsimModule,
    ConfigModule,
    ProductModule,
    OtpModule,
    RedisModule,
    UserModule,
    TelegrafModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        token: configService.get<string>('TELEGRAM_BOT_TOKEN'),
        middlewares: [session()],
      }),
    }),
  ],
  providers: [TelegramService],
  exports: [TelegramService],
})
export class TelegramModule {}
