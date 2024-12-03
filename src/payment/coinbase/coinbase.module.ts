// src/payment/coinbase/coinbase.module.ts
import { Module, DynamicModule } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { CoinbaseService } from './coinbase.service';
import {
  ConfigurableModuleClass,
  MODULE_OPTIONS_TOKEN,
} from './interfaces/coinbase.module-definition';
import { CoinbaseController } from './coinbase.controller';
import { JwtModule } from '@nestjs/jwt';

@Module({})
export class CoinbaseModule extends ConfigurableModuleClass {
  static forRootAsync(): DynamicModule {
    return {
      module: CoinbaseModule,
      imports: [ConfigModule, JwtModule.register({})],
      providers: [
        {
          provide: MODULE_OPTIONS_TOKEN,
          useFactory: async (configService: ConfigService) => ({
            apiKey: configService.get<string>('COINBASE_API_KEY'),
            webhookSecret: configService.get<string>('COINBASE_WEBHOOK_SECRET'),
            options: {
              environment:
                configService.get('NODE_ENV') === 'production'
                  ? 'production'
                  : 'test',
            },
          }),
          inject: [ConfigService],
        },
        CoinbaseService,
      ],
      controllers: [CoinbaseController],
      exports: [CoinbaseService],
    };
  }
}
