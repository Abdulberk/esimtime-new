import {
  Controller,
  Get,
  Post,
  Delete,
  Body,
  Param,
  UseGuards,
  ParseIntPipe,
} from '@nestjs/common';
import { CartService } from './cart.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AddToCartDto } from './dto/add-to-cart.dto';
import { UpdateQuantityDto } from './dto/update-quantity.dto';
import { ApplyCouponDto } from '../coupon/dto/apply-coupon.dto';

@Controller('cart')
@UseGuards(JwtAuthGuard)
export class CartController {
  constructor(private readonly cartService: CartService) {}

  @Get()
  async getCart(@CurrentUser() userId: number) {
    return this.cartService.getCart(userId);
  }

  @Post('add')
  async addToCart(
    @CurrentUser() userId: number,
    @Body() addToCartDto: AddToCartDto,
  ) {
    return this.cartService.addToCart(
      userId,
      addToCartDto.productId,
      addToCartDto.quantity,
    );
  }

  @Post('update-quantity')
  async updateQuantity(
    @CurrentUser() userId: number,
    @Body() updateQuantityDto: UpdateQuantityDto,
  ) {
    return this.cartService.updateQuantity(
      userId,
      updateQuantityDto.productId,
      updateQuantityDto.quantity,
    );
  }

  @Post('apply-coupon')
  async applyCoupon(
    @CurrentUser() userId: number,
    @Body() applyCouponDto: ApplyCouponDto,
  ) {
    return this.cartService.applyCoupon(userId, applyCouponDto.code);
  }

  @Delete('remove-coupon')
  async removeCoupon(@CurrentUser() userId: number) {
    return this.cartService.removeCoupon(userId);
  }

  @Post('checkout')
  async checkout(@CurrentUser() userId: number) {
    return this.cartService.checkout(userId);
  }

  @Delete(':productId')
  async removeFromCart(
    @CurrentUser() userId: number,
    @Param('productId', ParseIntPipe) productId: number,
  ) {
    return this.cartService.removeFromCart(userId, productId);
  }

  @Delete()
  async clearCart(@CurrentUser() userId: number) {
    return this.cartService.clearCart(userId);
  }
}
