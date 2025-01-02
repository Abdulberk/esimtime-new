import { ErrorCode } from './error-codes.enum';

//libs/common/src/exceptions/api-exception.ts

export class ApiException extends Error {
  constructor(
    public readonly message: string,
    public readonly code: ErrorCode,
    public readonly status: number,
    public readonly details?: any,
  ) {
    super(message);
  }
}
