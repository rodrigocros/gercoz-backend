import { ValidationError } from '@nestjs/common';
import { buildValidationExceptionFactory } from './validation';

describe('buildValidationExceptionFactory', () => {
  it('devolve message e fieldErrors por campo, inclusive aninhados', () => {
    const factory = buildValidationExceptionFactory();
    const errors: ValidationError[] = [
      {
        property: 'name',
        constraints: { isNotEmpty: 'Nome é obrigatório' },
        children: [],
      },
      {
        property: 'items',
        children: [
          {
            property: '0',
            children: [
              {
                property: 'quantity',
                constraints: { min: 'Quantidade deve ser maior que zero' },
                children: [],
              },
            ],
          },
        ],
      },
    ];

    const exception = factory(errors);
    const response = exception.getResponse() as {
      message: string;
      fieldErrors: Record<string, string>;
    };

    expect(response).toEqual({
      message: 'Nome é obrigatório',
      fieldErrors: {
        name: 'Nome é obrigatório',
        'items.0.quantity': 'Quantidade deve ser maior que zero',
      },
    });
  });
});
