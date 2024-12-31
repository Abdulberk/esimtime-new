// src/policy/policy.controller.ts
import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Query,
  UseGuards,
  Logger,
  HttpStatus,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiQuery,
  ApiParam,
} from '@nestjs/swagger';
import { PolicyService } from './policy.service';
import { PolicyType } from '@prisma/client';
import { UpdatePolicyDto } from './dto/update-policy.dto';
import { PolicyResponse } from './interfaces/policy.interface';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RoleGuard } from 'src/auth/guards/role.guard';
import { Roles } from '../auth/decorators/role.decorator';
import { Role } from '@prisma/client';
import { CurrentUser } from '../auth/decorators/current-user.decorator';

@ApiTags('Policies')
@Controller('policies')
export class PolicyController {
  private readonly logger = new Logger(PolicyController.name);
  constructor(private readonly policyService: PolicyService) {}
}

