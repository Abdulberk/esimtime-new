export enum NotificationType {
  EMAIL = 'EMAIL',
  SMS = 'SMS',
  PUSH = 'PUSH',
}

export class NotificationPayloadDto {
  recipient: string;
  subject?: string;
  message: string;
  type: NotificationType;
  context?: Record<string, any>;
  template?: string;
}
