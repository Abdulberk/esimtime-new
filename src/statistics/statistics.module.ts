import { Module } from '@nestjs/common';
import { StatisticsService } from './statistics.service';
import { StatisticsController } from './statistics.controller';
import { DatabaseModule } from 'src/database/database.module';
import { AccessModule } from '@app/common/access-control/access.module';
import { JwtModule } from '@nestjs/jwt';

@Module({
  imports: [DatabaseModule, AccessModule, JwtModule.register({})],
  providers: [StatisticsService],
  controllers: [StatisticsController],
})
export class StatisticsModule {}
