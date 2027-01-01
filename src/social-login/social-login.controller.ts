import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Ip,
  Param,
  ParseEnumPipe,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiOperation,
  ApiParam,
  ApiProduces,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { SocialProvider } from '@prisma/client';
import {
  AUTH_RATE_LIMIT,
  SOCIAL_LOGIN_RATE_LIMIT,
} from 'src/infra/http/security/rate-limits';
import { Public } from 'src/main/usecases/auth/auth.guard';
import { pagePolicy } from 'src/web/page';
import {
  SocialFinishDto,
  SocialLinkDto,
  SocialRegisterDto,
} from './dto/social-login.dto';
import { RETURN_PAGE_SCRIPT, returnPage } from './return-page';
import { SocialLoginService } from './social-login.service';

const Provider = () =>
  Param(
    'provider',
    new ParseEnumPipe(SocialProvider, { errorHttpStatusCode: 404 }),
  );

@Public()
@Throttle(SOCIAL_LOGIN_RATE_LIMIT)
@ApiTags('auth')
@Controller('auth/social')
export class SocialLoginController {
  constructor(private readonly socialLogin: SocialLoginService) {}

  @Get()
  @ApiOperation({ summary: 'The providers that are on, for the app’s buttons' })
  list() {
    return { providers: this.socialLogin.available() };
  }

  @Post(':provider/start')
  @HttpCode(200)
  @ApiParam({ name: 'provider', enum: SocialProvider })
  @ApiOperation({
    summary: 'Starts a sign-in: open `url` in the browser and keep `secret`',
  })
  start(@Provider() provider: SocialProvider) {
    return this.socialLogin.start(provider);
  }

  @Get(':provider/callback')
  @Header('Content-Type', 'text/html; charset=utf-8')
  @Header('Content-Security-Policy', pagePolicy(RETURN_PAGE_SCRIPT))
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'provider', enum: SocialProvider })
  @ApiOperation({ summary: 'Where the provider sends the browser back' })
  @ApiProduces('text/html')
  async callback(
    @Provider() provider: SocialProvider,
    @Query() query: Record<string, unknown>,
  ) {
    return returnPage(await this.socialLogin.comeBack(provider, query));
  }

  @Post('finish')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Trades the code of the link for what comes next',
    description:
      '`signed_in` has the tokens. `account_exists` asks for the password ' +
      '(`link`). `new_account` goes on to sign-up (`register`).',
  })
  @ApiResponse({
    status: 410,
    description: '`SOCIAL_LOGIN_EXPIRED`: start again',
  })
  finish(@Body() { secret, code }: SocialFinishDto) {
    return this.socialLogin.finish(secret, code);
  }

  @Post('link')
  @Throttle(AUTH_RATE_LIMIT)
  @HttpCode(200)
  @ApiOperation({
    summary: 'Links the provider to the account with the same email',
  })
  @ApiResponse({ status: 404, description: 'Wrong password' })
  link(@Body() { secret, password }: SocialLinkDto, @Ip() ip?: string) {
    return this.socialLogin.link(secret, password, ip);
  }

  @Post('register')
  @HttpCode(200)
  @ApiOperation({ summary: 'Signs up without a password, and signs in' })
  register(@Body() body: SocialRegisterDto) {
    return this.socialLogin.register(body);
  }
}
