import {
  Controller,
  Post,
  Body,
  Get,
  UseGuards,
  Delete,
  Param,
  Req,
  Patch,
} from '@nestjs/common';
import { EsimService } from './esim.service';
import { CreateEsimDto } from './dto/create-esim.dto';
import { SendSMSDto } from './dto/send-sms.dto';
import { Role } from '@prisma/client';
import { RoleGuard } from 'src/auth/guards/role.guard';
import { Roles } from 'src/auth/decorators/role.decorator';
import { JwtAuthGuard } from 'src/auth/guards/jwt-auth.guard';
import { FindEsimByIccidDto } from './dto/find-by-iccid.dto';
import { UpdateEsimDto } from './dto/update-esim.dto';
@Controller('esim')
export class EsimController {
  constructor(private readonly esimService: EsimService) {}

  @Post('create')
  async createEsim(@Body() createEsimDto: CreateEsimDto) {
    return this.esimService.createEsim(createEsimDto);
  }

  @Post('send-sms')
  async sendSMS(@Body() SendSMSDto: SendSMSDto) {
    return this.esimService.sendSMS(SendSMSDto);
  }

  @Get('find-by-iccid')
  async findByIccid(@Body() findEsimByIccidDto: FindEsimByIccidDto) {
    const { iccid } = findEsimByIccidDto;
    return this.esimService.findByIccid(iccid);
  }

  @UseGuards(JwtAuthGuard, RoleGuard)
  @Roles(Role.USER, Role.ADMIN)
  @Delete(':iccid')
  async deleteEsim(@Param('iccid') iccid: string, @Req() req: any) {
    const userId = req.user.sub;
    return this.esimService.deleteEsim(iccid, userId);
  }

  @UseGuards(JwtAuthGuard, RoleGuard)
  @Roles(Role.USER)
  @Get('list')
  async listMyEsims(@Req() req: any) {
    const userId = req.user.sub;
    return this.esimService.getMyEsims(userId);
  }

  @UseGuards(JwtAuthGuard, RoleGuard)
  @Roles(Role.USER, Role.ADMIN)
  @Patch(':iccid/update')
  async updateEsim(
    @Param('iccid') iccid: string,
    @Body() updateEsimDto: UpdateEsimDto,
    @Req() req: any,
  ) {
    const userId = req.user.sub;
    return this.esimService.updateEsim(iccid, updateEsimDto, userId);
  }
}
