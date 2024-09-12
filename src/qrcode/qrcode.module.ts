import { Module } from '@nestjs/common';
import { QRCodeService } from './qrcode.service';
import { QrcodeController } from './qrcode.controller';

@Module({
  providers: [QRCodeService],
  controllers: [QrcodeController],
  exports: [QRCodeService],
})
export class QrcodeModule {}
