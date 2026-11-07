import {
  ExceptionFilter,
  Catch,
  ArgumentsHost,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { requestLang, translateText } from '../i18n/translator';

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest();

    const status =
      exception instanceof HttpException
        ? exception.getStatus()
        : HttpStatus.INTERNAL_SERVER_ERROR;

    const message =
      exception instanceof HttpException
        ? exception.message
        : 'Internal server error';

    const lang = requestLang(request?.headers);
    const errorResponse = {
      error: {
        code: this.getErrorCode(exception),
        message: lang && typeof message === 'string' ? translateText(message, lang) : message,
        details: this.getErrorDetails(exception),
      },
      meta: {
        requestId: uuidv4(),
        timestamp: new Date().toISOString(),
        path: request.url,
      },
    };

    // Log error
    if (status >= 500) {
      this.logger.error(
        `${request.method} ${request.url}`,
        exception instanceof Error ? exception.stack : exception,
      );
    } else {
      this.logger.warn(`${request.method} ${request.url} - ${message}`);
    }

    response.status(status).json(errorResponse);
  }

  private getErrorCode(exception: unknown): string {
    if (exception instanceof HttpException) {
      const response = exception.getResponse();
      if (typeof response === 'object' && 'code' in response) {
        return response['code'] as string;
      }
      
      // Map common HTTP status codes to error codes
      const status = exception.getStatus();
      switch (status) {
        case HttpStatus.BAD_REQUEST:
          return 'VALIDATION_ERROR';
        case HttpStatus.UNAUTHORIZED:
          return 'UNAUTHORIZED';
        case HttpStatus.FORBIDDEN:
          return 'FORBIDDEN';
        case HttpStatus.NOT_FOUND:
          return 'NOT_FOUND';
        case HttpStatus.CONFLICT:
          return 'CONFLICT';
        case HttpStatus.TOO_MANY_REQUESTS:
          return 'RATE_LIMIT_EXCEEDED';
        default:
          return 'BAD_REQUEST';
      }
    }
    return 'INTERNAL_ERROR';
  }

  private getErrorDetails(exception: unknown): any {
    if (exception instanceof HttpException) {
      const response = exception.getResponse();
      if (typeof response === 'object') {
        const { message: _message, ...details } = response as any;
        return Object.keys(details).length > 0 ? details : {};
      }
    }
    return {};
  }
}
