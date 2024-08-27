import { Module } from '@nestjs/common';
import { TicketService } from './ticket.service';
import { TicketController } from './ticket.controller';
import { JwtService } from '@nestjs/jwt';

@Module({
  imports: [],
  providers: [TicketService, JwtService],
  controllers: [TicketController],
})
export class TicketModule {}
