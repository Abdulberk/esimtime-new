import { Module } from '@nestjs/common';
import { EsimController } from './esim.controller';
import { EsimService } from './esim.service';
import { JwtService } from '@nestjs/jwt';

@Module({
  controllers: [EsimController],
  providers: [EsimService, JwtService],
  exports: [EsimService],
})
export class EsimModule {}
