import { Module } from '@nestjs/common';
import { UserService } from './user.service';
import { UserController } from './user.controller';
import { JwtService } from '@nestjs/jwt';
import { NotificationModule } from 'src/notification/notification.module';
import { BullModule } from '@nestjs/bull';
@Module({
  imports: [
    NotificationModule,
    BullModule.registerQueue({
      name: 'notifications',
    }),
  ],
  controllers: [UserController],
  providers: [UserService, JwtService],
  exports: [UserService],
})
export class UserModule {}
