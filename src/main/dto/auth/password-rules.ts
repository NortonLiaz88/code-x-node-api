import { applyDecorators } from '@nestjs/common';
import { IsStrongPassword, MaxLength } from 'class-validator';

// The rule login checks, so every password a user can set also logs in.
export const PASSWORD_RULES = {
  minLength: 6,
  minLowercase: 0,
  minUppercase: 0,
  minNumbers: 1,
  minSymbols: 0,
};

/** More than anyone types or a password manager makes. */
export const PASSWORD_MAX = 128;

export const IsAppPassword = () =>
  applyDecorators(
    IsStrongPassword(PASSWORD_RULES, {
      message: 'password must have at least 6 characters and one number',
    }),
    MaxLength(PASSWORD_MAX, {
      message: `A senha pode ter até ${PASSWORD_MAX} caracteres.`,
    }),
  );
