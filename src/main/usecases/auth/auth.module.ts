import { AccountAttemptsModule } from 'src/infra/http/security/account-attempts';
import { Module } from '@nestjs/common';
import { AuthController } from '../../../presentation/controllers/auth/auth.controller';
import { AuthService } from './auth.service';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { JwtStrategy } from './jwt/jwtStrategy';
import { APP_GUARD } from '@nestjs/core';
import { AuthGuard } from './auth.guard';
import { RolesGuard } from './roles.guard';
import { TokenDecoderAdapter } from 'src/infra/cryptography/token-decoder';
import { PrismaModule } from 'src/infra/orm/prisma/prisma.module';
import { UserModule } from '../user/user.module';
import { makeDbAuthentication } from 'src/main/factory/auth/db-auth';
import { makeDbRefreshToken } from 'src/main/factory/auth/db-refresh-token';

@Module({
  imports: [
    PrismaModule,
    UserModule,
    PassportModule,
    AccountAttemptsModule,
    JwtModule.register({
      global: true,
      secret: `${process.env.JWT_SECRET_KEY}`,
      signOptions: { expiresIn: '24h' },
    }),
  ],
  controllers: [AuthController],
  providers: [
    {
      provide: AuthService,
      useFactory: () => {
        const dbAuthentication = makeDbAuthentication();
        const dbRefreshToken = makeDbRefreshToken();
        const jwtService = new JwtService();
        const tokenDecoder = new TokenDecoderAdapter(jwtService);
        return new AuthService(dbAuthentication, dbRefreshToken, tokenDecoder);
      },
    },
    JwtStrategy,
    {
      provide: APP_GUARD,
      useClass: AuthGuard,
    },
    {
      provide: APP_GUARD,
      useClass: RolesGuard,
    },
  ],
  exports: [AuthService],
})
export class AuthModule {}
