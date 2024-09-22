import { Controller, Get, UseGuards, Req, Query } from '@nestjs/common';
import { OrderService } from './order.service';
import { JwtAuthGuard } from 'src/auth/guards/jwt-auth.guard';
import { Request } from 'src/plans/plans.controller';
import { Roles } from 'src/auth/decorators/role.decorator';
import { Role } from '@prisma/client';
import { RoleGuard } from 'src/auth/guards/role.guard';
import { GetOrdersQueryDto } from './dto/get-orders-query.dto';

@Controller('orders')
export class OrderController {
  constructor(private readonly ordersService: OrderService) {}

  @UseGuards(JwtAuthGuard, RoleGuard)
  @Roles(Role.USER)
  @Get('my-orders')
  async getMyOrders(@Req() req: Request, @Query() query: GetOrdersQueryDto) {
    const { page, limit } = query;
    const userId = req?.user?.sub;
    const orders = await this.ordersService.getOrdersByUserId(
      userId,
      page,
      limit,
    );
    return { orders };
  }

  @UseGuards(JwtAuthGuard, RoleGuard)
  @Roles(Role.ADMIN)
  @Get('admin')
  async getAllOrders(@Query() query: GetOrdersQueryDto) {
    const { page, limit } = query;
    const orders = await this.ordersService.getAllOrders(page, limit);
    return orders;
  }
}
