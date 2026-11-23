import { ValidationPipe, type ValidationPipeOptions } from '@nestjs/common';

export const globalValidationPipeOptions: ValidationPipeOptions = {
  whitelist: true,
  forbidNonWhitelisted: true,
  transform: true,
  forbidUnknownValues: true,
};

export function createGlobalValidationPipe(): ValidationPipe {
  return new ValidationPipe(globalValidationPipeOptions);
}
