import { Injectable } from '@nestjs/common';
import {
  Ticket,
  TicketComment,
  TicketPriority,
  TicketStatus,
} from '@prisma/client';
import { DatabaseService } from 'src/database/database.service';
import {
  NotFoundException,
  BadRequestException,
  InternalServerErrorException,
} from '@nestjs/common';

@Injectable()
export class TicketService {
  constructor(private readonly databaseService: DatabaseService) {}

  async createTicket(
    userId: number,
    title: string,
    content: string,
    priority: TicketPriority,
  ): Promise<Ticket> {
    try {
      return await this.databaseService.client.ticket.create({
        data: {
          title,
          content,
          priority,
          userId,
        },
      });
    } catch (error) {
      throw new InternalServerErrorException('Failed to create ticket.');
    }
  }

  async getAllTickets(): Promise<Ticket[]> {
    try {
      return await this.databaseService.client.ticket.findMany({
        include: {
          user: true,
          ticketComments: true,
        },
      });
    } catch (error) {
      throw new InternalServerErrorException('Failed to fetch tickets.');
    }
  }

  async updateTicketStatus(
    ticketId: number,
    status: TicketStatus,
  ): Promise<Ticket> {
    try {
      const ticket = await this.databaseService.client.ticket.findUnique({
        where: { id: ticketId },
      });

      if (!ticket) {
        throw new NotFoundException(`Ticket with ID ${ticketId} not found.`);
      }

      return await this.databaseService.client.ticket.update({
        where: { id: ticketId },
        data: { status },
      });
    } catch (error) {
      if (error instanceof NotFoundException) {
        throw error;
      }
      throw new InternalServerErrorException('Failed to update ticket status.');
    }
  }

  async createTicketComment(
    userId: number,
    ticketId: number,
    comment: string,
  ): Promise<TicketComment> {
    try {
      const ticket = await this.databaseService.client.ticket.findUnique({
        where: { id: ticketId },
      });

      if (!ticket) {
        throw new NotFoundException('Ticket not found.');
      }

      return await this.databaseService.client.ticketComment.create({
        data: {
          comment,
          ticketId,
          userId,
        },
      });
    } catch (error) {
      if (error instanceof NotFoundException) {
        throw error;
      }
      throw new InternalServerErrorException(
        'Failed to create ticket comment.',
      );
    }
  }

  async getTicketById(ticketId: number, userId: number): Promise<Ticket> {
    try {
      return await this.databaseService.client.ticket.findUnique({
        where: { id: ticketId, userId },
        include: {
          user: true,
          ticketComments: true,
        },
      });
    } catch (error) {
      throw new InternalServerErrorException('Failed to fetch ticket.');
    }
  }
}

