import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { type Actor, ErrorResponse } from '@album/contracts';
import {
  Body,
  ConflictException,
  Controller,
  ForbiddenException,
  Get,
  HttpException,
  Module,
  Param,
  Post,
} from '@nestjs/common';
import { createApi } from './bootstrap.js';
import { requireGrants } from './infrastructure/auth/access.js';
import {
  CurrentActor,
  DEV_ACTOR_HEADER,
  fakeAuthEnabled,
  Public,
} from './infrastructure/auth/fake-auth.guard.js';
import { ApiError } from './infrastructure/http/api-error.js';
import { HttpModule } from './infrastructure/http/http.module.js';

const klass = {
  partnerId: 'demo-partner',
  branchId: 'demo-branch',
  schoolId: 'demo-tenant',
  classId: 'demo-class',
};
const stored = new Map([
  ['demo-class', klass],
  ['other-class', { ...klass, schoolId: 'other-school', classId: 'other-class' }],
  [
    'other-branch-class',
    {
      ...klass,
      branchId: 'other-branch',
      schoolId: 'other-branch-school',
      classId: 'other-branch-class',
    },
  ],
]);

@Controller('v1')
class ProbeController {
  @Get('classes/:classId')
  read(@CurrentActor() actor: Actor, @Param('classId') classId: string) {
    const scope = stored.get(classId);
    if (!scope) throw new ApiError('NOT_FOUND');
    return { roles: requireGrants(actor, scope).map((grant) => grant.role) };
  }

  @Public()
  @Get('conflict')
  conflict() {
    throw new ApiError('VERSION_CONFLICT', { currentVersion: 2 });
  }

  @Public()
  @Get('stale')
  stale() {
    throw new ApiError('VERSION_CONFLICT', { currentVersion: 0 });
  }

  @Public()
  @Get('busy')
  busy() {
    throw new ApiError('TEMPORARILY_UNAVAILABLE', { retryable: true });
  }

  @Public()
  @Get('framework/:status')
  framework(@Param('status') status: string) {
    if (status === '403') throw new ForbiddenException('secret reason');
    if (status === '409') throw new ConflictException('secret reason');
    throw new HttpException('secret reason', Number(status));
  }

  @Public()
  @Get('crash')
  crash() {
    throw new Error('secret connection string');
  }

  @Public()
  @Post('echo')
  echo(@Body() body: unknown) {
    return body;
  }
}

@Module({ imports: [HttpModule], controllers: [ProbeController] })
class ProbeModule {}

const { branchId: _, ...classGrant } = klass;
const teacher = { userId: 'demo-teacher', grants: [{ role: 'TEACHER', scope: classGrant }] };

async function start(t: TestContext, fakeAuth: string | undefined, nodeEnv: string | undefined) {
  for (const [key, value] of Object.entries({ ALBUM_FAKE_AUTH: fakeAuth, NODE_ENV: nodeEnv })) {
    const before = process.env[key];
    t.after(() => {
      if (before === undefined) delete process.env[key];
      else process.env[key] = before;
    });
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  const app = await createApi(ProbeModule);
  t.after(() => app.close());
  await app.listen(0, '127.0.0.1');
  const url = `${await app.getUrl()}/api/v1`;
  return async (path: string, actor?: unknown, init: RequestInit = {}) => {
    const headers = {
      ...init.headers,
      ...(actor === undefined
        ? {}
        : { [DEV_ACTOR_HEADER]: typeof actor === 'string' ? actor : JSON.stringify(actor) }),
    };
    const response = await fetch(url + path, { ...init, headers });
    return { status: response.status, text: await response.text() };
  };
}

const failure = (result: { text: string }) => ErrorResponse.parse(JSON.parse(result.text));
const untraced = (result: { text: string }) => ({ ...failure(result), traceId: '' });

test('fake guard admits a stated actor and hides targets outside its grants', async (t) => {
  const call = await start(t, '1', 'test');
  const own = await call('/classes/demo-class', teacher);
  assert.equal(own.status, 200);
  assert.deepEqual(JSON.parse(own.text), { roles: ['TEACHER'] });

  const other = await call('/classes/other-class', teacher);
  const missing = await call('/classes/no-such-class', teacher);
  assert.equal(other.status, 404);
  assert.equal(failure(other).code, 'NOT_FOUND');
  assert.equal(missing.status, 404);
  assert.deepEqual(untraced(other), untraced(missing), 'out of scope must look like missing');
  const branchStaff = {
    userId: 'demo-branch-staff',
    grants: [
      { role: 'PARTNER_STAFF', scope: { partnerId: 'demo-partner', branchId: 'demo-branch' } },
    ],
  };
  assert.equal((await call('/classes/demo-class', branchStaff)).status, 200);
  const otherBranch = await call('/classes/other-branch-class', branchStaff);
  assert.deepEqual(untraced(otherBranch), untraced(missing), 'other branch must look like missing');
  const nobody = await call('/classes/demo-class', { userId: 'demo-nobody', grants: [] });
  assert.equal(nobody.status, 404);

  for (const actor of [undefined, 'not json', '{"userId":"x"}', { ...teacher, admin: true }]) {
    const refused = await call('/classes/demo-class', actor);
    assert.equal(refused.status, 401, JSON.stringify(actor));
    assert.equal(failure(refused).code, 'UNAUTHENTICATED');
  }
  assert.equal((await call('/conflict')).status, 409, 'public routes need no actor');
});

test('fake guard is on only when switched on in a development or test process', async (t) => {
  assert.equal(fakeAuthEnabled({ ALBUM_FAKE_AUTH: '1', NODE_ENV: 'development' }), true);
  assert.equal(fakeAuthEnabled({ ALBUM_FAKE_AUTH: '1', NODE_ENV: 'test' }), true);
  for (const NODE_ENV of [undefined, 'production', 'Production', 'prod', 'staging', '']) {
    assert.equal(fakeAuthEnabled({ ALBUM_FAKE_AUTH: '1', NODE_ENV }), false, String(NODE_ENV));
  }
  assert.equal(fakeAuthEnabled({ ALBUM_FAKE_AUTH: 'true', NODE_ENV: 'test' }), false);
  assert.equal(fakeAuthEnabled({ NODE_ENV: 'test' }), false);
  for (const [fakeAuth, nodeEnv] of [
    [undefined, 'test'],
    ['1', undefined],
    ['1', 'production'],
  ]) {
    await t.test(`ALBUM_FAKE_AUTH=${fakeAuth} NODE_ENV=${nodeEnv}`, async (t) => {
      const call = await start(t, fakeAuth, nodeEnv);
      assert.equal((await call('/classes/demo-class', teacher)).status, 401);
    });
  }
});

test('every failure answers with the contract envelope and leaks no detail', async (t) => {
  const call = await start(t, undefined, undefined);
  const conflict = await call('/conflict');
  assert.equal(conflict.status, 409);
  const { traceId, ...rest } = failure(conflict);
  assert.deepEqual(rest, { code: 'VERSION_CONFLICT', retryable: false, currentVersion: 2 });
  assert.notEqual(traceId, failure(await call('/conflict')).traceId);

  const busy = await call('/busy');
  assert.equal(busy.status, 503);
  assert.equal(failure(busy).retryable, true);

  const stale = await call('/stale');
  assert.equal(stale.status, 500, 'an ApiError outside the contract is a server fault');
  assert.equal(failure(stale).code, 'INTERNAL');

  for (const [status, code] of [
    [403, 'FORBIDDEN'],
    [409, 'INVALID_REQUEST'],
    [429, 'INVALID_REQUEST'],
    [503, 'TEMPORARILY_UNAVAILABLE'],
    [504, 'INTERNAL'],
  ] as const) {
    const framework = await call(`/framework/${status}`);
    assert.equal(framework.status, status);
    assert.deepEqual(untraced(framework), { code, traceId: '', retryable: false });
    assert.doesNotMatch(framework.text, /secret/);
  }

  const crash = await call('/crash');
  assert.equal(crash.status, 500);
  assert.equal(failure(crash).code, 'INTERNAL');
  assert.doesNotMatch(crash.text, /secret|Error|stack/);

  const unknownRoute = await call('/nowhere');
  assert.equal(unknownRoute.status, 404);
  assert.equal(failure(unknownRoute).code, 'NOT_FOUND');

  const malformed = await call('/echo', undefined, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: '{"broken"',
  });
  assert.equal(malformed.status, 400);
  assert.equal(failure(malformed).code, 'INVALID_REQUEST');
  assert.doesNotMatch(malformed.text, /broken|JSON|Unexpected/);
});
