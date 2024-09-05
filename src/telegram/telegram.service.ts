import { Injectable, LoggerService } from '@nestjs/common';
import { Ctx, On, Start, Update, Hears } from 'nestjs-telegraf';
import { EsimService } from 'src/esim/esim.service';
import { Context as TelegrafContext } from 'telegraf';
import { PlansService } from 'src/plans/plans.service';
import { Esim, Plan } from '@prisma/client';
import { ProductService } from 'src/product/product.service';
import { OtpService } from 'src/otp/otp.service';
import { RedisService } from '@app/common/redis/redis.service';
import { UserService } from 'src/user/user.service';

interface MyContext extends TelegrafContext {
  match: RegExpExecArray | null;
}

@Update()
@Injectable()
export class TelegramService {
  private verificationCodes = new Map<string, string>();
  constructor(
    private readonly planService: PlansService,
    private readonly esimService: EsimService,
    private readonly productService: ProductService,
    private readonly otpService: OtpService,
    private readonly redisService: RedisService,
    private readonly userService: UserService,
  ) {}

  private async renewSession(ctx: MyContext): Promise<void> {
    const telegramUserId = ctx.from?.id;
    if (telegramUserId) {
      const session = await this.redisService.getSession(telegramUserId);
      if (session) {
        await this.redisService.setSession(telegramUserId, session, 1800);
      }
    }
  }

  private async isUserAuthenticated(ctx: MyContext): Promise<boolean> {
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

    return true;
  }

  @Start()
  async start(@Ctx() ctx: MyContext) {
    await ctx.reply(
      'Welcome to the eSIM Bot! Use /help to see available commands.',
    );
  }

  @Hears(/\/authenticate (\S+)/)
  async authenticate(@Ctx() ctx: MyContext) {
    const phone = ctx.match ? ctx.match[1] : '';

    if (!phone) {
      await ctx.reply('Please provide a valid phone number.');
      return;
    }

    try {
      const telegramUserId = ctx.from?.id;

      if (!telegramUserId) {
        await ctx.reply('Failed to authenticate. Please try again.');
        return;
      }

      await this.otpService.sendOtp(phone, telegramUserId);

      await ctx.reply(
        `An OTP has been sent to your phone number: ${phone}. Please enter the OTP using /verify [otp] command.`,
      );
    } catch (error) {
      await ctx.reply('Failed to send OTP. Please try again.');
    }
  }

  @Hears(/\/verify (\d+)/)
  async verifyOtp(@Ctx() ctx: MyContext) {
    const inputOtp = ctx.match ? ctx.match[1] : '';
    const phone = await this.redisService.get(
      'otp',
      `user:${ctx.from.id}:phone`,
    );

    if (!phone) {
      await ctx.reply('Please authenticate first using /authenticate [phone].');
      return;
    }

    const isValid = await this.otpService.verifyOtpByPhone(phone, inputOtp);
    if (isValid) {
      await this.redisService.setSession(ctx.from.id, { phone }, 1800);
      await ctx.reply('Your phone number is successfully verified!');

      await this.sendAuthenticatedMenu(ctx);
    } else {
      await ctx.reply('Invalid OTP. Please try again.');
    }
  }

  @Hears('/help')
  async help(@Ctx() ctx: MyContext) {
    await ctx.reply(
      `/start - Start the bot
      /help - Get help
      /echo [message] - Echoes your message
      /getdata [ICCID] [planId] - Returns remaining data for a plan
      /price - Returns the price of a plan
      /instinfo - Returns installation information
      /authenticate [phone] - Sends an OTP to the phone number
      `,
    );
  }

  @Hears(/\/echo (.+)/)
  async echo(@Ctx() ctx: MyContext) {
    const message = ctx.match ? ctx.match[1] : '';
    await ctx.reply(message);
  }

  @Hears(/\/getdata (\S+)(?: (\S+))?/)
  async getData(@Ctx() ctx: MyContext) {
    const iccid = ctx.match ? ctx.match[1] : '';
    const planId = ctx.match ? ctx.match[2] : '';

    const esim = await this.esimService.findByIccid(iccid);
    if (!esim) {
      await ctx.reply('ICCID not found');
      return;
    }

    if (planId) {
      const plan = await this.planService.findPlanByEsimIdAndPlanId(
        esim.id,
        planId,
      );
      if (!plan) {
        await ctx.reply('Plan not found');
        return;
      }

      const formattedPlan = this.formatPlanData(plan);
      await ctx.reply(formattedPlan);
    } else {
      const plans = await this.planService.findPlansByEsimId(esim.id);
      if (plans.length === 0) {
        await ctx.reply('No plans found for this ICCID');
        return;
      }

      const formattedPlans = plans
        .map(this.formatPlanData.bind(this))
        .join('\n\n');
      await ctx.reply(`<pre>${formattedPlans}</pre>`, { parse_mode: 'HTML' });
    }
  }

  @Hears(/\/price (\S+)/)
  async getPrice(@Ctx() ctx: MyContext) {
    const productId = ctx.match ? ctx.match[1] : '';

    try {
      const product = await this.productService.getProductById(
        Number(productId),
      );
      if (!product) {
        await ctx.reply('Product not found');
        return;
      }

      const price = product.price;
      await ctx.reply(`
        Product: ${product.templateName}
        Price: ${price} USD`);
    } catch (error) {
      await ctx.reply(`Error: ${error.message}`);
    }
  }

  @Hears(/\/instinfo/)
  async getInstallationInfo(@Ctx() ctx: MyContext) {
    const installationInfo = this.esimService.getInstallationInfo();
    await ctx.reply(installationInfo, { parse_mode: 'MarkdownV2' });
  }

  private formatPlanData(plan: Plan): string {
    return `Plan ID: ${plan.id}\nRemaining data: ${plan.dataBytesRemaining} bytes (${this.dataInMb(Number(plan.dataBytesRemaining))} MB) of ${plan.dataQuotaBytes} bytes (${this.dataInMb(Number(plan.dataQuotaBytes))} MB)`;
  }

  private formatEsimData(esim: Esim): string {
    return `ICCID: ${esim.iccid}\nStatus: ${esim.status}`;
  }

  private dataInMb(data: number): string {
    return (data / 1024 / 1024).toFixed(2);
  }

  @Hears(/\/getmyplans/)
  async getMyPlans(@Ctx() ctx: MyContext) {
    const telegramUserId = ctx.from?.id;
    if (!telegramUserId) {
      await ctx.reply('Unable to verify user.');
      return;
    }

    const isUserValid = await this.isUserAuthenticated(ctx);
    if (!isUserValid) {
      return;
    }

    const session = await this.redisService.getSession(telegramUserId);

    if (!session) {
      await ctx.reply(
        'Session expired or not found. Please authenticate again using /authenticate [phone].',
      );
      return;
    }

    const phone = session.phone;

    const getPlans = await this.planService.findPlansByPhoneNumber(phone);
    if (!getPlans) {
      await ctx.reply('No plans found for this user');
      return;
    }

    const formattedPlans = getPlans
      .map(this.formatPlanData.bind(this))
      .join('\n\n');

    if (!formattedPlans) {
      await ctx.reply('No plans to display.');
      return;
    }

    await ctx.reply(`<pre>${formattedPlans}</pre>`, { parse_mode: 'HTML' });
  }

  @Hears(/\/getmyesims/)
  async getMyEsims(@Ctx() ctx: MyContext) {
    const telegramUserId = ctx.from?.id;
    if (!telegramUserId) {
      await ctx.reply('Unable to verify user.');
      return;
    }

    const isUserValid = await this.isUserAuthenticated(ctx);
    if (!isUserValid) {
      return;
    }

    const session = await this.redisService.getSession(telegramUserId);

    if (!session) {
      await ctx.reply(
        'Session expired or not found. Please authenticate again using /authenticate [phone].',
      );
      return;
    }

    const phone = session.phone;

    const getEsims = await this.esimService.findEsimsByPhoneNumber(phone);
    if (!getEsims) {
      await ctx.reply('No eSIMs found for this user');
      return;
    }

    const formattedEsims = getEsims
      .map(this.formatEsimData.bind(this))
      .join('\n\n');

    if (!formattedEsims) {
      await ctx.reply('No eSIMs to display.');
      return;
    }
  }

  @Hears(/\/getbalance/)
  async getBalance(@Ctx() ctx: MyContext) {
    const telegramUserId = ctx.from?.id;
    if (!telegramUserId) {
      await ctx.reply('Unable to verify user.');
      return;
    }

    const isUserValid = await this.isUserAuthenticated(ctx);
    if (!isUserValid) {
      return;
    }

    const session = await this.redisService.getSession(telegramUserId);

    if (!session) {
      await ctx.reply(
        'Session expired or not found. Please authenticate again using /authenticate [phone].',
      );
      return;
    }

    const phone = session.phone;

    const getBalance = await this.userService.getBalanceByPhoneNumber(phone);

    if (!getBalance) {
      await ctx.reply('No balance found for this user');
      return;
    }

    await ctx.reply(`Balance: ${getBalance} USD`);
  }

  private async sendAuthenticatedMenu(ctx: MyContext) {
    await ctx.reply(
      `Welcome! You are now authenticated. Here are your available commands:
      /getmyplans - View your plans
      /getmyesims - View your eSIMs
      /getbalance - Check your balance`,
    );
  }
}
