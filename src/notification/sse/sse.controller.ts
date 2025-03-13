// src/notification/sse/sse.controller.ts
import { Controller, Sse, UseGuards, Req } from '@nestjs/common';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { SSEService } from './sse.service';
import { Observable } from 'rxjs';
import { Request } from 'express';

@Controller('sse')
export class SSEController {
  constructor(private readonly sseService: SSEService) {}

  @Sse('notifications')
  @UseGuards(JwtAuthGuard)
  subscribeToNotifications(@Req() req: any): Observable<MessageEvent> {
    const userId = req.user.sub;
    const client = this.sseService.addClient(userId);

    req.on('close', () => {
      this.sseService.removeClient(userId);
    });

    return client.asObservable();
  }
}
