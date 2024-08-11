import {
  Controller,
  Post,
  Body,
  Get,
  Param,
  Delete,
  Patch,
} from '@nestjs/common';
import { EsimService } from './esim.service';
import { CreateEsimDto } from './dto/create-esim.dto';

@Controller('esim')
export class EsimController {
  constructor(private readonly esimService: EsimService) {}

  @Post('create')
  async createEsim(@Body() createEsimDto: CreateEsimDto) {
    return this.esimService.createEsim(createEsimDto);
  }
}
