import {
  Controller,
  ForbiddenException,
  Get,
  Param,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { InvoiceService } from './invoice.service';
import { JwtAuthGuard } from 'src/auth/guards/jwt-auth.guard';
import { RoleGuard } from 'src/auth/guards/role.guard';
import { Role } from '@prisma/client';
import { Roles } from 'src/auth/decorators/role.decorator';
import { Request } from 'express';

@Controller('invoices')
export class InvoiceController {
  constructor(private readonly invoiceService: InvoiceService) {}

  @UseGuards(JwtAuthGuard)
  @Get('user')
  async getUserInvoices(@Req() req: Request) {
    const userId = req.user['sub'];
    return this.invoiceService.getUserInvoices(userId);
  }

  @UseGuards(JwtAuthGuard)
  @Get(':invoiceId')
  async getInvoice(@Param('invoiceId') invoiceId: number, @Req() req: Request) {
    const userId = req.user['sub'];
    const invoice = await this.invoiceService.getInvoice(invoiceId, userId);

    return invoice;
  }

  @UseGuards(JwtAuthGuard)
  @Get(':invoiceId/download')
  async downloadInvoice(
    @Param('invoiceId') invoiceId: number,
    @Req() req: Request,
  ) {
    const userId = req.user['sub'];
    const pdfUrl = await this.invoiceService.generateInvoicePdfForDownload(
      invoiceId,
      userId,
    );
    return { url: pdfUrl };
  }
}
