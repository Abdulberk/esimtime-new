// src/notification/sse/sse.service.ts
import { Injectable } from '@nestjs/common';
import { Subject } from 'rxjs';

@Injectable()
export class SSEService {
  private clients = new Map<number, Subject<MessageEvent>>();

  addClient(userId: number): Subject<MessageEvent> {
    const client = new Subject<MessageEvent>();
    this.clients.set(userId, client);
    console.log(`SSE client connected for user ${userId}`);
    return client;
  }

  removeClient(userId: number): boolean {
    console.log(`SSE client disconnected for user ${userId}`);
    return this.clients.delete(userId);
  }

  sendNotificationToUser(userId: number, notification: any): boolean {
    const client = this.clients.get(userId);
    if (client) {
      client.next({
        data: JSON.stringify(notification),
      } as MessageEvent);
      console.log(`Notification sent to user ${userId} via SSE`);
      return true;
    }
    console.log(`No active SSE connection for user ${userId}`);
    return false;
  }
}
