import { Injectable, CanActivate, ExecutionContext } from '@nestjs/common';
import { RedisService } from '@app/common/redis/redis.service';
import { MyContext } from '../telegram.service';

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private readonly redisService: RedisService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const ctx = context.switchToHttp().getRequest<MyContext>();
    const telegramUserId = ctx.from?.id;

    if (!telegramUserId) {
      await ctx.reply('Unable to verify user.');
      return false;
    }

    const session = await this.redisService.getSession(telegramUserId);
    if (!session) {
      await ctx.reply(
        'Session expired or not found. Please authenticate again using /authenticate [phone].',
      );
      return false;
    }

 
    ctx.state.session = session;
    return true;
  }
}
