import { IsNotEmpty, IsString } from 'class-validator';

export class CreateTicketCommentDTO {
  @IsNotEmpty()
  @IsString()
  comment: string;

  @IsNotEmpty()
  ticketId: number;
}
