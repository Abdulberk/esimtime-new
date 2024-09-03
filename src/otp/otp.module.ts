import { Module } from '@nestjs/common';
import { OtpService } from './otp.service';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { UserService } from 'src/user/user.service';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { NotificationService } from 'src/notification/notification.service';
import { NotificationModule } from 'src/notification/notification.module';
import { UserModule } from 'src/user/user.module';
import { RedisModule } from '@app/common/redis/redis.module';


@Module({
  imports: [
    RedisModule,
    NotificationModule,
    UserModule,
    JwtModule.register({}),
    ConfigModule,
  ],
  providers: [OtpService],
  exports: [OtpService],
})
export class OtpModule {}
