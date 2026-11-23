import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus } from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';

@Catch()
export class HttpErrorFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const response = http.getResponse<FastifyReply>();
    const request = http.getRequest<FastifyRequest>();
    const status =
      exception instanceof HttpException ? exception.getStatus() : HttpStatus.INTERNAL_SERVER_ERROR;

    let message: unknown;
    if (status >= 500) {
      message = 'Internal server error';
      console.error('Unhandled API error', {
        method: request.method,
        url: request.url,
        status,
        requestId: request.id,
      });
    } else {
      message =
        exception instanceof HttpException ? exception.getResponse() : 'Internal server error';
    }

    response.status(status).send({
      error: {
        statusCode: status,
        message,
        requestId: request.id,
      },
    });
  }
}
