import { Injectable, NotFoundException } from '@nestjs/common';
import * as Handlebars from 'handlebars';
import * as puppeteer from 'puppeteer';
import { S3Service } from 'src/s3/s3.service';
import { v4 as uuidv4 } from 'uuid';
import { CreateInvoiceDto } from './dto/create-invoice.dto';
import { DatabaseService } from 'src/database/database.service';
import { OrderResult, UserInvoiceData } from 'src/order/types/order.types';

@Injectable()
export class InvoiceService {
  constructor(
    private readonly s3Service: S3Service,
    private readonly databaseService: DatabaseService,
  ) {}

  async generateBulkInvoice(
    orders: OrderResult[],
    user: UserInvoiceData,
  ): Promise<string> {
    const invoiceId = uuidv4();

    const invoiceItems = orders.map((order) => ({
      description: order.plan.planType.name,
      startDate: new Date().toISOString(),
      quantity: 1,
      rate: order.order.amount,
      total: order.order.amount,
    }));

    const totalAmount = orders.reduce(
      (sum, order) => sum + order.order.amount,
      0,
    );

    const createInvoiceDto: CreateInvoiceDto = {
      userId: user.id,
      invoiceDate: new Date().toISOString(),
      dueDate: new Date(
        new Date().setDate(new Date().getDate() + 7),
      ).toISOString(),
      totalAmount,
      currency: 'USD',
      customerInfo: {
        name: user.name,
        address: 'User Address',
        taxId: 'Tax ID',
      },
      items: invoiceItems,
    };

    const invoiceUrl = await this.generateInvoice(createInvoiceDto);
    await this.createInvoice(createInvoiceDto, Number(invoiceId));

    return invoiceUrl;
  }

  async generateInvoice(createInvoiceDto: CreateInvoiceDto): Promise<string> {
    const invoiceId = uuidv4();

    const htmlContent = await this.generateInvoiceHtml({
      invoiceId,
      ...createInvoiceDto,
    });

    const pdfBuffer = await this.generatePdfFromHtml(htmlContent);

    const buffer = Buffer.from(pdfBuffer);

    const s3Key = `invoices/invoice-${invoiceId}.pdf`;
    await this.s3Service.uploadFile(s3Key, buffer, 'application/pdf');

    return this.s3Service.getPresignedDownloadUrl(s3Key);
  }

  private async generateInvoiceHtml(invoiceData: any): Promise<string> {
    const templateHtml = `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8" />
        <title>Invoice</title>
        <style>
          .invoice-box {
            max-width: 800px;
            margin: auto;
            padding: 30px;
            border: 1px solid #eee;
            box-shadow: 0 0 10px rgba(0, 0, 0, 0.15);
            font-size: 16px;
            line-height: 24px;
            font-family: 'Helvetica Neue', 'Helvetica', Helvetica, Arial, sans-serif;
            color: #555;
          }
          .invoice-box table {
            width: 100%;
            line-height: inherit;
            text-align: left;
          }
          .invoice-box table td {
            padding: 5px;
            vertical-align: top;
          }
          .invoice-box table tr td:nth-child(2) {
            text-align: right;
          }
          .invoice-box table tr.top table td {
            padding-bottom: 20px;
          }
          .invoice-box table tr.top table td.title {
            font-size: 45px;
            line-height: 45px;
            color: #333;
          }
          .invoice-box table tr.information table td {
            padding-bottom: 40px;
          }
          .invoice-box table tr.heading td {
            background: #eee;
            border-bottom: 1px solid #ddd;
            font-weight: bold;
          }
          .invoice-box table tr.details td {
            padding-bottom: 20px;
          }
          .invoice-box table tr.item td {
            border-bottom: 1px solid #eee;
          }
          .invoice-box table tr.item.last td {
            border-bottom: none;
          }
          .invoice-box table tr.total td:nth-child(2) {
            border-top: 2px solid #eee;
            font-weight: bold;
          }
        </style>
      </head>
      <body>
        <div class="invoice-box">
          <table cellpadding="0" cellspacing="0">
            <tr class="top">
              <td colspan="2">
                <table>
                  <tr>
                    <td class="title">
                      <img src="https://do23ht5tkvefc.cloudfront.net/img/SingleLineLogo.png" style="width: 100%; max-width: 300px" />
                    </td>
                    <td>
                      Invoice #: {{invoiceId}}<br />
                      Created: {{invoiceDate}}<br />
                      Due: {{dueDate}}
                    </td>
                  </tr>
                </table>
              </td>
            </tr>
            <tr class="information">
              <td colspan="2">
                <table>
                  <tr>
                    <td>
									Herman Poladyan.<br />
									Bozkurt Mahallesi Ergenekon Caddesi No:41 Muratoglu Carsisi,<br />
									Kat:5 Daire: 123 - 124 Pangalti / Sisli <br/>
									Istanbul, Istanbul<br/>
									TR 34380
								</td>
                    <td>
                     Acme Corp. <br />
                    John Doe <br />
                    john@example.com <br />
                    </td>
                  </tr>
                </table>
              </td>
            </tr>
            <tr class="heading">
              <td>Payment Method</td>
              <td>{{paymentMethod}}</td>
            </tr>
            <tr class="details">
              <td>{{paymentMethod}}</td>
              <td>{{paymentReference}}</td>
            </tr>
            <tr class="heading">
              <td>Item</td>
              <td>Price</td>
            </tr>
            {{#each items}}
            <tr class="item">
              <td>{{this.description}}</td>
              <td>{{this.total}}</td>
            </tr>
            {{/each}}
            <tr class="total">
              <td></td>
              <td>Total: {{totalAmount}}</td>
            </tr>
          </table>
        </div>
      </body>
    </html>`;

    const template = Handlebars.compile(templateHtml);
    return template(invoiceData);
  }

  private async generatePdfFromHtml(htmlContent: string): Promise<Buffer> {
    const browser = await puppeteer.launch({
      headless: true,
      args: ['--no-sandbox', '--disable-setuid-sandbox'],
    });

    const page = await browser.newPage();
    await page.setContent(htmlContent, { waitUntil: 'networkidle0' });

    const pdfBuffer = await page.pdf({
      format: 'A4',
      printBackground: true,
    });

    await browser.close();

    return Buffer.from(pdfBuffer);
  }

  async createInvoice(createInvoiceDto: CreateInvoiceDto, invoiceId: number) {
    console.log(createInvoiceDto);
    await this.databaseService.prisma.invoice.create({
      data: {
        id: invoiceId,
        userId: createInvoiceDto.userId,
        invoiceDate: createInvoiceDto.invoiceDate,
        dueDate: createInvoiceDto.dueDate,
        totalAmount: createInvoiceDto.totalAmount,
        currency: createInvoiceDto.currency,
        items: {
          create: createInvoiceDto.items.map((item) => ({
            description: item.description,
            quantity: item.quantity,
            rate: item.rate,
            total: item.total,
            startDate: item.startDate,
          })),
        },
      },
    });
  }
  async getUserInvoices(userId: number) {
    const invoices = await this.databaseService.prisma.invoice.findMany({
      where: { userId },
      select: {
        id: true,
        invoiceDate: true,
        dueDate: true,
        totalAmount: true,
        currency: true,
        items: {
          select: {
            id: true,
            description: true,
            quantity: true,
            rate: true,
            total: true,
          },
        },
      },
    });

    if (!invoices || invoices.length === 0) {
      throw new NotFoundException('Kullanıcıya ait fatura bulunamadı.');
    }

    return invoices;
  }

  async getInvoice(invoiceId: number, userId: number) {
    const invoice = await this.databaseService.prisma.invoice.findUnique({
      where: { id: invoiceId, userId: userId },
      select: {
        id: true,
        invoiceDate: true,
        dueDate: true,
        totalAmount: true,
        currency: true,
        items: {
          select: {
            id: true,
            description: true,
            quantity: true,
            rate: true,
            total: true,
          },
        },
      },
    });

    if (!invoice) {
      throw new NotFoundException('Fatura bulunamadı.');
    }

    return invoice;
  }

  async generateInvoicePdfForDownload(
    invoiceId: number,
    userId: number,
  ): Promise<string> {
    const invoice = await this.getInvoice(invoiceId, userId);
    if (!invoice) {
      throw new NotFoundException('Fatura bulunamadı.');
    }

    const htmlContent = await this.generateInvoiceHtml({
      invoiceId: invoice.id,
      invoiceDate: invoice.invoiceDate,
      dueDate: invoice.dueDate,
      items: invoice.items,
      totalAmount: invoice.totalAmount,
      currency: invoice.currency,
    });

    const pdfBuffer = await this.generatePdfFromHtml(htmlContent);

    const s3Key = `invoices/invoice-${invoiceId}-${Date.now()}.pdf`;
    await this.s3Service.uploadFile(s3Key, pdfBuffer, 'application/pdf');

    return this.s3Service.getPresignedDownloadUrl(s3Key);
  }
}
