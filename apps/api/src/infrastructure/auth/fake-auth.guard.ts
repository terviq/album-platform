import { Actor } from '@album/contracts';
import {
  type CanActivate,
  createParamDecorator,
  type ExecutionContext,
  Injectable,
  Logger,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ApiError } from '../http/api-error.js';

export const DEV_ACTOR_HEADER = 'x-album-dev-actor';

const PUBLIC = 'album:public';
type ActorRequest = { headers: Record<string, string | string[] | undefined>; actor?: Actor };

// Marks a route that needs no actor. Every other route is refused without one.
// The guard does not read the actor on a public route, so CurrentActor is undefined there.
export const Public = () => SetMetadata(PUBLIC, true);

export const CurrentActor = createParamDecorator(
  (_data: unknown, context: ExecutionContext) =>
    context.switchToHttp().getRequest<ActorRequest>().actor,
);

// The header is trusted only when switched on in a development or test process.
export function fakeAuthEnabled(env: NodeJS.ProcessEnv = process.env) {
  return env.ALBUM_FAKE_AUTH === '1' && (env.NODE_ENV === 'development' || env.NODE_ENV === 'test');
}

export function readDevActor(header: string | string[] | undefined) {
  if (typeof header !== 'string') return undefined;
  try {
    return Actor.safeParse(JSON.parse(header)).data;
  } catch {
    return undefined;
  }
}

// Stands in for login until real authentication exists: the caller states its own actor.
// With the switch off there is no way to authenticate, so protected routes answer 401.
@Injectable()
export class FakeAuthGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {
    if (fakeAuthEnabled()) {
      new Logger(FakeAuthGuard.name).warn(`Fake auth is on: ${DEV_ACTOR_HEADER} is trusted`);
    }
  }

  canActivate(context: ExecutionContext) {
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(PUBLIC, targets)) return true;
    const request = context.switchToHttp().getRequest<ActorRequest>();
    const actor = fakeAuthEnabled() ? readDevActor(request.headers[DEV_ACTOR_HEADER]) : undefined;
    if (!actor) throw new ApiError('UNAUTHENTICATED');
    request.actor = actor;
    return true;
  }
}
