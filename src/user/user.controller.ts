import {
  Controller,
  Post,
  Body,
  UseGuards,
  Get,
  Put,
  Patch,
  Param,
  Req,
  Query,
  ParseIntPipe,
  BadRequestException,
  NotFoundException,
  DefaultValuePipe,
} from '@nestjs/common';
import { UserService } from './user.service';
import { Prisma } from '@prisma/client';
import { JwtAuthGuard } from 'src/auth/guards/jwt-auth.guard';
import { UpdateCommunicationSettingsDto } from './dto/communication-settings.dto';
import { Role } from '@prisma/client';
import { Roles } from 'src/auth/decorators/role.decorator';
import { RoleGuard } from 'src/auth/guards/role.guard';
import { UserFilterDto } from './dto/user-filter.dto';
import { DatabaseService } from 'src/database/database.service';
import { NotificationService } from 'src/notification/notification.service';
import { SendUserMessageDto } from './dto/send-user-message.dto';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';

@Controller('user')
export class UserController {
  constructor(
    private readonly userService: UserService,
    private readonly databaseService: DatabaseService,
    private readonly notificationService: NotificationService,
    private readonly configService: ConfigService,
  ) {}

  @Post('/create')
  @UseGuards(JwtAuthGuard)
  async createUser(@Body() createUserDto: Prisma.UserCreateInput) {
    return await this.userService.create(createUserDto);
  }

  @Get('/all')
  async findAll() {
    return this.userService.findAll();
  }

  @Get('/balance')
  @UseGuards(JwtAuthGuard, RoleGuard)
  @Roles(Role.ADMIN)
  async getAccountBalance() {
    return await this.userService.getAccountBalance();
  }

  @Get('me/preferences')
  @UseGuards(JwtAuthGuard)
  async getCommunicationSettings(@Req() req: any) {
    const userId = req?.user?.sub;
    return this.userService.getCommunicationSettings(userId);
  }

  @Get('daily-stats')
  @UseGuards(JwtAuthGuard)
  async getDailyStats(@Req() req: any) {
    const userId = req?.user?.sub;
    return this.userService.getDailyStats(userId);
  }

  @Get('/admin/users')
  @UseGuards(JwtAuthGuard, RoleGuard)
  @Roles(Role.ADMIN)
  async findUsers(@Query() filters: UserFilterDto) {
    return this.userService.findUsers(filters);
  }

  @Get('/admin/users/search')
  @UseGuards(JwtAuthGuard, RoleGuard)
  @Roles(Role.ADMIN)
  async searchUsers(@Query() queryParams) {
    const query = queryParams.query || '';

    const limit = queryParams.limit || 5;

    return this.userService.searchUsers(query, limit);
  }

  @Get('/admin/quicksearch')
  @UseGuards(JwtAuthGuard, RoleGuard)
  @Roles(Role.ADMIN)
  async quickSearchUsers(
    @Query('q') query: string,
    @Query(
      'size',
      new DefaultValuePipe(5),
      new ParseIntPipe({ optional: true }),
    )
    size?: number,
  ) {
    try {
      const safeSize = size && !isNaN(size) && size > 0 ? size : 5;
      return this.userService.searchUsers(query || '', safeSize);
    } catch (error) {
      return { data: [], meta: { total: 0, error: error.message } };
    }
  }

  @Get('/admin/users/:userId/balance')
  @UseGuards(JwtAuthGuard, RoleGuard)
  @Roles(Role.ADMIN)
  async getUserBalance(@Param('userId', ParseIntPipe) userId: number) {
    const balance = await this.userService.getUserBalance(userId);
    return { balance };
  }

  @Get('/admin/users/:userId')
  @UseGuards(JwtAuthGuard, RoleGuard)
  @Roles(Role.ADMIN)
  async getUserDetails(@Param('userId', ParseIntPipe) userId: number) {
    return this.userService.findById(userId);
  }

  @Patch('/admin/users/:userId/activate')
  @UseGuards(JwtAuthGuard, RoleGuard)
  @Roles(Role.ADMIN)
  async activateUser(@Param('userId', ParseIntPipe) userId: number) {
    return this.userService.activateUser(userId);
  }

  @Patch('/admin/users/:userId/deactivate')
  @UseGuards(JwtAuthGuard, RoleGuard)
  @Roles(Role.ADMIN)
  async deactivateUser(@Param('userId', ParseIntPipe) userId: number) {
    return this.userService.deactivateUser(userId);
  }

  // E-posta doğrulama
  @Patch('/admin/users/:userId/verify-email')
  @UseGuards(JwtAuthGuard, RoleGuard)
  @Roles(Role.ADMIN)
  async verifyUserEmail(@Param('userId', ParseIntPipe) userId: number) {
    return this.userService.verifyUserEmail(userId);
  }

  // Kullanıcı aktivitelerini getir
  @Get('/admin/users/:userId/activity')
  @UseGuards(JwtAuthGuard, RoleGuard)
  @Roles(Role.ADMIN)
  async getUserActivity(
    @Param('userId', ParseIntPipe) userId: number,
    @Query('limit') limit: string,
  ) {
    const limitNum = limit ? parseInt(limit, 10) : 50;
    return this.userService.getUserActivity(userId, limitNum);
  }

  @Get('/admin/users/:userId/payments')
  @UseGuards(JwtAuthGuard, RoleGuard)
  @Roles(Role.ADMIN)
  async getUserPaymentHistory(
    @Param('userId', ParseIntPipe) userId: number,
    @Query('page') page: string,
    @Query('limit') limit: string,
  ) {
    const pageNum = page ? parseInt(page, 10) : 1;
    const limitNum = limit ? parseInt(limit, 10) : 10;
    return this.userService.getUserPaymentHistory(userId, pageNum, limitNum);
  }

  @Get('/admin/users/:userId/esims')
  @UseGuards(JwtAuthGuard, RoleGuard)
  @Roles(Role.ADMIN)
  async getUserEsims(@Param('userId', ParseIntPipe) userId: number) {
    return this.userService.getUserEsims(userId);
  }

  // Kullanıcının planlarını getir
  @Get('/admin/users/:userId/plans')
  @UseGuards(JwtAuthGuard, RoleGuard)
  @Roles(Role.ADMIN)
  async getUserPlans(
    @Param('userId', ParseIntPipe) userId: number,
    @Query('status') status: string,
  ) {
    return this.userService.getUserPlans(userId, status);
  }

  // Bakiye yönetimi
  @Patch('/admin/users/:userId/balance')
  @UseGuards(JwtAuthGuard, RoleGuard)
  @Roles(Role.ADMIN)
  async updateUserBalance(
    @Param('userId', ParseIntPipe) userId: number,
    @Body('amount') amount: number,
    @Body('description') description: string,
  ) {
    if (!amount) {
      throw new BadRequestException('Amount is required');
    }
    return this.userService.updateUserBalance(userId, amount);
  }

  @Patch('admin/communication-settings/:userId')
  @Roles(Role.ADMIN) // Yetkilendirme kontrolü
  async updateCommunicationSettings(
    @Param('userId', ParseIntPipe) userId: number,
    @Body() updateSettingsDto: UpdateCommunicationSettingsDto,
  ) {
    return this.userService.updateCommunicationSettings(
      userId,
      updateSettingsDto,
    );
  }

  @Post('admin/test-data-alert/:userId')
  @Roles(Role.ADMIN)
  async testDataAlert(
    @Param('userId', ParseIntPipe) userId: number,
    @Body() testData: { planId: number; usagePercent: number },
  ) {
    const plan = await this.databaseService.prisma.plan.findFirst({
      where: {
        id: String(testData.planId),
        userId,
      },
    });

    if (!plan) {
      throw new NotFoundException('Plan not found');
    }

    await this.notificationService.notifyUserForPlanThreshold(
      userId,
      testData.usagePercent,
    );

    return { success: true, message: 'Test notification triggered' };
  }

  @Put('me/preferences')
  @UseGuards(JwtAuthGuard)
  async updateMyCommunicationSettings(
    @Req() req: any,
    @Body() updateSettingsDto: UpdateCommunicationSettingsDto,
  ) {
    const userId = req?.user?.sub;
    return this.userService.updateCommunicationSettings(
      userId,
      updateSettingsDto,
    );
  }

  @Get('me/activity')
  @UseGuards(JwtAuthGuard)
  async getMyActivity(@Req() req: any, @Query('limit') limit: string) {
    const userId = req?.user?.sub;
    const limitNum = limit ? parseInt(limit, 10) : 50;
    return this.userService.getUserActivity(userId, limitNum);
  }

  @Post('me/test-notification')
  @UseGuards(JwtAuthGuard)
  async testMyNotification(@Req() req: any) {
    const userId = req?.user?.sub;
    return this.notificationService.sendTestNotification(userId);
  }

  @Post('admin/users/:userId/send-message')
  @UseGuards(JwtAuthGuard, RoleGuard)
  @Roles(Role.ADMIN)
  async sendMessageToUser(
    @Param('userId', ParseIntPipe) userId: number,
    @Body() messageDto: SendUserMessageDto,
  ) {
    return this.userService.sendMessageToUser(userId, messageDto);
  }

  @Get('me/notifications')
  @UseGuards(JwtAuthGuard)
  async getMyNotifications(
    @Req() req: any,
    @Query('includeRead') includeRead: boolean,
    @Query('page') page: string,
    @Query('limit') limit: string,
  ) {
    const userId = req?.user?.sub;
    const pageNum = page ? parseInt(page, 10) : 1;
    const limitNum = limit ? parseInt(limit, 10) : 20;
    return this.userService.getUserNotifications(
      userId,
      includeRead === true,
      pageNum,
      limitNum,
    );
  }

  @Patch('me/notifications/:id/read')
  @UseGuards(JwtAuthGuard)
  async markNotificationAsRead(
    @Req() req: any,
    @Param('id') notificationId: string,
  ) {
    const userId = req?.user?.sub;
    return this.userService.markNotificationAsRead(userId, notificationId);
  }

  @Patch('me/notifications/read-all')
  @UseGuards(JwtAuthGuard)
  async markAllNotificationsAsRead(@Req() req: any) {
    const userId = req?.user?.sub;
    return this.userService.markAllNotificationsAsRead(userId);
  }

  @Post('admin/direct-mail')
  @UseGuards(JwtAuthGuard, RoleGuard)
  @Roles(Role.ADMIN)
  async sendDirectMail(
    @Body() data: { userId: number; subject: string; message: string },
  ) {
    try {
      // Kullanıcıyı bul
      const user = await this.databaseService.prisma.user.findUnique({
        where: { id: data.userId },
        select: { id: true, email: true, name: true },
      });

      if (!user) {
        throw new NotFoundException(`User with ID ${data.userId} not found`);
      }

      if (!user.email) {
        throw new BadRequestException('User does not have an email address');
      }

      // Mesajı kaydet
      const messageRecord =
        await this.databaseService.prisma.userMessage.create({
          data: {
            userId: user.id,
            subject: data.subject,
            content: data.message,
            sendEmail: true,
            sendInApp: true,
            priority: 'HIGH',
            status: 'PENDING',
          },
        });

      // In-app notification oluştur
      await this.databaseService.prisma.userNotification.create({
        data: {
          userId: user.id,
          title: data.subject,
          content: data.message,
          isRead: false,
        },
      });

      // Doğrudan nodemailer kullan
      const transporter = nodemailer.createTransport({
        host: this.configService.get('SMTP_HOST'),
        port: parseInt(this.configService.get('SMTP_PORT')),
        secure: false, // true for 465, false for other ports
        auth: {
          user: this.configService.get('AWS_SES_SMTP_USERNAME'),
          pass: this.configService.get('AWS_SES_SMTP_PASSWORD'),
        },
      });

      // Mail gönder
      const info = await transporter.sendMail({
        from: this.configService.get('EMAIL_SENDER'),
        to: user.email,
        subject: data.subject,
        html: data.message,
      });

      // Mesaj durumunu güncelle
      await this.databaseService.prisma.userMessage.update({
        where: { id: messageRecord.id },
        data: { status: 'SENT' },
      });

      return {
        success: true,
        messageId: messageRecord.id,
        emailInfo: info.messageId,
        recipientEmail: user.email,
      };
    } catch (error) {
      console.error('Direct mail error:', error);
      return {
        success: false,
        error: error.message,
        stack: error.stack,
      };
    }
  }
}
