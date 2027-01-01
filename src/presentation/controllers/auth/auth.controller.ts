import {
  Body,
  Controller,
  HttpException,
  HttpStatus,
  Ip,
  Post,
  UnauthorizedException,
  SetMetadata,
} from '@nestjs/common';
import {
  ApiExtraModels,
  ApiResponse,
  ApiTags,
  getSchemaPath,
} from '@nestjs/swagger';

import { SessionOverDto } from 'src/main/dto/auth/session-over';
import { LoginResponseDto } from 'src/main/dto/auth/login-response.dto';
import { ApiErrorDecorator } from 'src/main/decorators/error.decorator';
import { LoginDto } from 'src/main/dto/auth/login.dto';
import { RefreshTokenDto } from 'src/main/dto/auth/refresh-token.dto';
import { AuthService } from 'src/main/usecases/auth/auth.service';
import { Throttle } from '@nestjs/throttler';
import { AccountAttempts } from 'src/infra/http/security/account-attempts';
import { LOGIN_RATE_LIMIT } from 'src/infra/http/security/rate-limits';

export const IS_PUBLIC_KEY = 'isPublic';
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

@ApiExtraModels(LoginResponseDto, UnauthorizedException)
@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly attempts: AccountAttempts,
  ) {}

  @Public()
  @Throttle(LOGIN_RATE_LIMIT)
  @Post('login')
  @ApiResponse({
    status: 201,
    description: 'User authorized successful',
    schema: { $ref: getSchemaPath(LoginResponseDto) },
  })
  @ApiErrorDecorator(HttpStatus.BAD_REQUEST, 'Bad Request')
  @ApiErrorDecorator(HttpStatus.INTERNAL_SERVER_ERROR, 'Internal Server')
  async login(@Body() body: LoginDto, @Ip() ip?: string) {
    try {
      return await this.attempts.login(body.email, ip, async () => {
        const userValidation = await this.authService.loginWithCredentials({
          email: body.email,
          password: body.password,
        });
        if (!userValidation) {
          throw new UnauthorizedException();
        }
        return userValidation;
      });
    } catch (err) {
      if (err instanceof HttpException) {
        throw new HttpException(err.message, err.getStatus());
      } else {
        throw new HttpException('Server error', 500);
      }
    }
  }

  @Public()
  @Post('refresh-token')
  @ApiResponse({
    status: 201,
    description: 'User authorized successful',
    schema: { $ref: getSchemaPath(LoginResponseDto) },
  })
  @ApiResponse({
    status: 401,
    type: SessionOverDto,
    description:
      'The student has to sign in again: `error` is `SESSION_ENDED` (the password changed or the account is gone) or `SESSION_EXPIRED` (too old); show `message`',
  })
  @ApiErrorDecorator(HttpStatus.BAD_REQUEST, 'Bad Request')
  @ApiErrorDecorator(HttpStatus.INTERNAL_SERVER_ERROR, 'Internal Server')
  async refreshToken(@Body() body: RefreshTokenDto) {
    try {
      const userValidation = await this.authService.refreshToken(
        body.refreshToken,
      );
      if (!userValidation) {
        throw new UnauthorizedException();
      }
      return userValidation;
    } catch (err) {
      if (err instanceof HttpException) {
        // As it is: the body says why the session is over.
        throw err;
      } else {
        throw new HttpException('Server error', 500);
      }
    }
  }
}
