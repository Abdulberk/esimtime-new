import { Module } from '@nestjs/common';
import { PolicyController } from './policy.controller';
import { PolicyService } from './policy.service';
import { RedisModule } from '@app/common/redis/redis.module';
import { JwtModule } from '@nestjs/jwt';

@Module({
  imports: [RedisModule, JwtModule.register({})],
  controllers: [PolicyController],
  providers: [PolicyService],
})
export class PolicyModule {}
