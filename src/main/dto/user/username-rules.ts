import { applyDecorators } from '@nestjs/common';
import { Length, Matches } from 'class-validator';

/** The same rule at sign-up, in the profile and in the app. */
export const IsUsername = () =>
  applyDecorators(
    Length(3, 32, {
      message: 'O nome de usuário precisa ter de 3 a 32 caracteres.',
    }),
    Matches(/^[\w.-]+$/, {
      message: 'Use só letras, números, ponto, hífen ou sublinhado.',
    }),
  );
