import { JwtService } from '@nestjs/jwt';
import { JwtPayload, RoleCode } from '@toeic/common';
import { Request, RequestHandler } from 'express';
import { sendGatewayError } from './http-error';
import { isPublicPath, matchPrefix } from './route-policy';

export interface JwtMiddlewareOptions {
  secret: string;
  algorithm: 'RS256';
  issuer: string;
  audience: string;
}

type AuthenticatedRequest = Request & { user?: JwtPayload };

function stripClientUserHeaders(req: Request): void {
  for (const header of Object.keys(req.headers)) {
    if (header.startsWith('x-user-')) {
      delete req.headers[header];
    }
  }
}

function extractBearerToken(req: Request): string | undefined {
  const [type, token] = req.headers.authorization?.split(' ') ?? [];
  return type === 'Bearer' && token ? token : undefined;
}

export function createJwtMiddleware(
  jwt: JwtService,
  options: JwtMiddlewareOptions,
): RequestHandler {
  return async (req, res, next) => {
    stripClientUserHeaders(req);
    const path = req.path;
    if (matchPrefix(path, '/api/v1/guest')) {
      if (!isPublicPath(path, req.method)) {
        sendGatewayError(req, res, 404, 'NOT_FOUND', 'Route not found');
        return;
      }
      // Strip credentials before proxy creation, including on queued sockets.
      delete req.headers.authorization;
      delete req.headers.cookie;
      if (req.method === 'POST') {
        const secret = req.headers['x-guest-secret'];
        if (typeof secret !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(secret)) {
          sendGatewayError(req, res, 400, 'VALIDATION_ERROR', 'Invalid guest session');
          return;
        }
      } else delete req.headers['x-guest-secret'];
      return next();
    }
    delete req.headers['x-guest-secret'];

    if (req.method === 'OPTIONS') {
      return next();
    }

    if (isPublicPath(path, req.method) || !path.startsWith('/api/v1')) {
      return next();
    }

    const token = extractBearerToken(req);
    if (!token) {
      sendGatewayError(req, res, 401, 'UNAUTHORIZED', 'Missing access token');
      return;
    }

    try {
      const payload = await jwt.verifyAsync<JwtPayload>(token, {
        algorithms: [options.algorithm],
        secret: options.secret,
        issuer: options.issuer,
        audience: options.audience,
      });

      const claims = payload as JwtPayload & { exp?: number; iat?: number };
      if (
        payload.type !== 'access' ||
        typeof payload.sub !== 'string' ||
        payload.sub.length === 0 ||
        typeof claims.exp !== 'number' ||
        !Number.isFinite(claims.exp) ||
        typeof claims.iat !== 'number' ||
        typeof payload.sid !== 'string' ||
        !payload.sid ||
        typeof payload.jti !== 'string' ||
        !payload.jti ||
        typeof payload.userVersion !== 'string' ||
        !/^(0|[1-9]\d{0,18})$/.test(payload.userVersion) ||
        typeof payload.sessionVersion !== 'string' ||
        !/^(0|[1-9]\d{0,18})$/.test(payload.sessionVersion) ||
        !Array.isArray(payload.roles) ||
        payload.roles.length === 0 ||
        !payload.roles.every((role) => Object.values(RoleCode).includes(role))
      ) {
        throw new Error('Invalid access token payload');
      }

      (req as AuthenticatedRequest).user = payload;
      req.headers['x-user-id'] = payload.sub;
      req.headers['x-user-roles'] = (payload.roles ?? []).join(',');
      return next();
    } catch {
      sendGatewayError(req, res, 401, 'UNAUTHORIZED', 'Invalid or expired access token');
      return;
    }
  };
}
