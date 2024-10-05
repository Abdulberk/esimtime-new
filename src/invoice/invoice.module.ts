import { Module } from '@nestjs/common';
import { InvoiceController } from './invoice.controller';
import { InvoiceService } from './invoice.service';
import { S3Module } from 'src/s3/s3.module';
import { JwtModule } from '@nestjs/jwt';

@Module({
  imports: [S3Module, JwtModule.register({})],
  controllers: [InvoiceController],
  providers: [InvoiceService],
  exports: [InvoiceService],
})
export class InvoiceModule {}
