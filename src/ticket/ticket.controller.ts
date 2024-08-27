import {
  Body,
  Controller,
  Post,
  UseGuards,
  Req,
  Get,
  Patch,
  Param,
} from '@nestjs/common';
import { TicketService } from './ticket.service';
import { JwtAuthGuard } from 'src/auth/guards/jwt-auth.guard';
import { Role, Ticket, TicketStatus } from '@prisma/client';
import { CreateTicketDto } from './dto/create-ticket.dto';
import { Roles } from 'src/auth/decorators/role.decorator';
import { RoleGuard } from 'src/auth/guards/role.guard';
import { CreateTicketCommentDTO } from './dto/create-ticket-comment.dto';

@Controller('ticket')
export class TicketController {
  constructor(private readonly ticketService: TicketService) {}

  @UseGuards(JwtAuthGuard)
  @Post('create')
  async createTicket(
    @Body() createTicketDto: CreateTicketDto,
    @Req() req: any,
  ): Promise<Ticket> {
    const userId = req.user.sub;
    return this.ticketService.createTicket(
      userId,
      createTicketDto.title,
      createTicketDto.content,
      createTicketDto.priority,
    );
  }

  @UseGuards(JwtAuthGuard, RoleGuard)
  @Roles(Role.ADMIN)
  @Get('all')
  async getAllTickets(): Promise<Ticket[]> {
    return this.ticketService.getAllTickets();
  }

  @UseGuards(JwtAuthGuard, RoleGuard)
  @Roles(Role.ADMIN)
  @Patch('update-status/:id')
  async updateTicketStatus(
    @Param('id') ticketId: number,
    @Body('status') status: TicketStatus,
  ): Promise<Ticket> {
    return this.ticketService.updateTicketStatus(ticketId, status);
  }

  @Post(':id/comments')
  @UseGuards(JwtAuthGuard)
  async addComment(
    @Param('id') ticketId: number,
    @Body() createTicketCommentDto: CreateTicketCommentDTO,
    @Req() req: any,
  ) {
    const userId = req.user.sub;
    return this.ticketService.createTicketComment(
      userId,
      ticketId,
      createTicketCommentDto.comment,
    );
  }

  @Get(':id')
  @UseGuards(JwtAuthGuard)
  async getTicketById(@Param('id') id: number, @Req() req: any) {
    const userId = req.user.sub;
    return this.ticketService.getTicketById(id, userId);
  }
}
