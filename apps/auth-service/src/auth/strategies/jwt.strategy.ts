import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { ConfigService } from '@nestjs/config';

export interface JwtPayload {
  sub: string;
  email: string;
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy, 'jwt') {
  constructor(private configService: ConfigService) {
    super({
      jwtFromRequest: ExtractJwt.fromExtractors([
        (request) => {
          // Try Authorization header first
          let token = ExtractJwt.fromAuthHeaderAsBearerToken()(request);
          if (token) {
            return token;
          }

          // Fall back to cookies
          if (request && request.headers?.cookie) {
            const cookies: { [key: string]: string } = {};
            request.headers.cookie.split(';').forEach((cookie: string) => {
              const [name, value] = cookie.trim().split('=');
              cookies[name] = value;
            });
            return cookies['access_token'];
          }

          return null;
        },
      ]),
      ignoreExpiration: false,
      secretOrKey: configService.get<string>('JWT_SECRET'),
    });
  }

  async validate(payload: JwtPayload) {
    if (!payload.sub) {
      throw new UnauthorizedException();
    }
    return { userId: payload.sub, email: payload.email };
  }
}
