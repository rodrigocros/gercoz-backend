import { BadRequestException, ValidationError } from '@nestjs/common';

export interface ValidationErrorPayload {
  message: string;
  fieldErrors: Record<string, string>;
}

const collectFieldErrors = (
  errors: ValidationError[],
  parent = '',
  acc: Record<string, string> = {},
): Record<string, string> => {
  for (const error of errors) {
    const path = parent ? `${parent}.${error.property}` : error.property;
    if (error.constraints) {
      const first = Object.values(error.constraints)[0];
      if (first) acc[path] = first;
    }
    if (error.children?.length) {
      collectFieldErrors(error.children, path, acc);
    }
  }
  return acc;
};

export function buildValidationExceptionFactory() {
  return (errors: ValidationError[]) => {
    const fieldErrors = collectFieldErrors(errors);
    return new BadRequestException({
      message:
        Object.values(fieldErrors)[0] ?? 'Verifique os campos destacados',
      fieldErrors,
    });
  };
}
