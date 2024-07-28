import { Injectable, NestMiddleware, Inject } from '@nestjs/common';
import { Request, Response, NextFunction } from 'express';
import * as express from 'express';

export interface RawBodyMiddlewareOptions {
  limit: string;
  rawBodyUrls: string[];
}

@Injectable()
export class RawBodyMiddleware implements NestMiddleware {
  constructor(
    @Inject('RAW_BODY_MIDDLEWARE_OPTIONS')
    private readonly options: RawBodyMiddlewareOptions,
  ) {}

  use(req: Request, res: Response, next: NextFunction): void {
    const rawBodyUrls = new Set(this.options.rawBodyUrls);

    express.json({
      limit: this.options.limit,
      verify: (request: Request, _: Response, buffer: Buffer) => {
        if (rawBodyUrls.has(request.url) && Buffer.isBuffer(buffer)) {
          (request as any).rawBody = Buffer.from(buffer);
        }
      },
    })(req, res, next);
  }
}
