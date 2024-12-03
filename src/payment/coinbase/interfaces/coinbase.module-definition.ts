import { ConfigurableModuleBuilder } from '@nestjs/common';
import { CoinbaseModuleOptions } from './coinbase-options.interface';

export const { ConfigurableModuleClass, MODULE_OPTIONS_TOKEN } =
  new ConfigurableModuleBuilder<CoinbaseModuleOptions>()
    .setClassMethodName('forRoot')
    .build();
