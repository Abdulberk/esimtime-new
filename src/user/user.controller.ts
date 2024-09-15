import {
  Controller,
  Post,
  Body,
  UseGuards,
  Get,
  Put,
  Param,
  Req,
} from '@nestjs/common';
import { UserService } from './user.service';
import { Prisma } from '@prisma/client';
import { JwtAuthGuard } from 'src/auth/guards/jwt-auth.guard';
import { UpdateCommunicationSettingsDto } from './dto/communication-settings.dto';

@Controller('user')
export class UserController {
  constructor(private readonly userService: UserService) {}

  @Post('/create')
  @UseGuards(JwtAuthGuard)
  async createUser(@Body() createUserDto: Prisma.UserCreateInput) {
    return await this.userService.create(createUserDto);
  }

  @Get('/all')
  async findAll() {
    return this.userService.findAll();
  }

  @Get('me/preferences')
  @UseGuards(JwtAuthGuard)
  async getCommunicationSettings(@Req() req: any) {
    const userId = req?.user?.sub;
    return this.userService.getCommunicationSettings(userId);
  }

  @Put('me/preferences')
  @UseGuards(JwtAuthGuard)
  async updateCommunicationSettings(
    @Req() req: any,
    @Body() updateSettingsDto: UpdateCommunicationSettingsDto,
  ) {
    const userId = req?.user?.sub;
    console.log(userId);
    return this.userService.updateCommunicationSettings(
      userId,
      updateSettingsDto,
    );
  }
}
