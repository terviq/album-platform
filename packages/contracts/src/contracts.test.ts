import assert from 'node:assert/strict';
import test from 'node:test';
import {
  Actor,
  BranchScope,
  ClassScope,
  ERROR_STATUS,
  ErrorResponse,
  grantsCovering,
  HealthResponse,
  Id,
  ListQuery,
  listOf,
  Photo,
  PositiveInt,
  SchoolScope,
  Sha256,
  SpreadFormat,
  StudentScope,
} from './index.js';

const ok = (schema: { safeParse(v: unknown): { success: boolean } }, value: unknown) =>
  schema.safeParse(value).success;

const branch = { partnerId: 'demo-partner', branchId: 'demo-branch' };
const school = { ...branch, schoolId: 'demo-tenant' };
const klass = { ...school, classId: 'demo-class' };
const scope = { ...klass, studentId: 'demo-student' };
// Grants name schools and classes without the branch.
const schoolGrant = { partnerId: 'demo-partner', schoolId: 'demo-tenant' };
const classGrant = { ...schoolGrant, classId: 'demo-class' };
const photo = { ...school, photoId: 'demo-photo' };
const ready = {
  ...photo,
  state: 'READY',
  widthPx: 2400,
  heightPx: 1600,
  imageUrl: 'https://files.example.test/demo-photo',
  thumbnailUrl: '/api/v1/files/demo-thumbnail',
};

test('health response rejects wrong status and unexpected fields', () => {
  assert.equal(ok(HealthResponse, { status: 'unknown' }), false);
  assert.equal(ok(HealthResponse, { status: 'ok', details: {} }), false);
});

test('ids, counts and hashes keep the CD-01 formats and scopes need every key', () => {
  assert.equal(ok(Id, 'Demo-1'), true);
  for (const bad of ['', 'a b', ' a', 'a\n', 1, null]) assert.equal(ok(Id, bad), false);
  assert.equal(ok(PositiveInt, Number.MAX_SAFE_INTEGER), true);
  for (const bad of [0, 1.5, '1', Number.MAX_SAFE_INTEGER + 1]) {
    assert.equal(ok(PositiveInt, bad), false, String(bad));
  }
  assert.equal(ok(Sha256, 'a'.repeat(64)), true);
  for (const bad of ['a'.repeat(63), 'A'.repeat(64), `${'a'.repeat(64)}\n`]) {
    assert.equal(ok(Sha256, bad), false);
  }
  assert.equal(ok(StudentScope, scope), true);
  assert.equal(ok(StudentScope, { ...scope, schoolId: undefined }), false);
  assert.equal(ok(StudentScope, { ...scope, branchId: undefined }), false);
  assert.equal(ok(SchoolScope, { partnerId: 'demo-partner', schoolId: 'demo-tenant' }), false);
  assert.equal(ok(BranchScope, branch), true);
  assert.equal(ok(BranchScope, school), false);
  assert.equal(ok(StudentScope, { ...scope, tenantId: 'demo-tenant' }), false);
  assert.equal(ok(ClassScope, klass), true);
  assert.equal(ok(ClassScope, scope), false);
});

test('a grant covers only targets inside its own partner, branch, school and class', () => {
  const teacher = Actor.parse({
    userId: 'demo-teacher',
    grants: [{ role: 'TEACHER', scope: classGrant }],
  });
  const roles = (target: Parameters<typeof grantsCovering>[1], actor = teacher) =>
    grantsCovering(actor, target).map((grant) => grant.role);
  assert.deepEqual(roles(scope), ['TEACHER']);
  assert.deepEqual(roles({ ...scope, schoolId: 'other-school' }), []);
  assert.deepEqual(roles({ ...scope, partnerId: 'other-partner' }), []);
  assert.deepEqual(roles({ ...scope, classId: 'other-class' }), []);
  assert.deepEqual(roles(photo), []);

  const staff = Actor.parse({
    userId: 'demo-staff',
    grants: [
      { role: 'PARTNER_STAFF', scope: schoolGrant },
      { role: 'TEACHER', scope: { ...classGrant, classId: 'other-class' } },
    ],
  });
  assert.deepEqual(roles(scope, staff), ['PARTNER_STAFF']);
  assert.deepEqual(roles(photo, staff), ['PARTNER_STAFF']);
  assert.deepEqual(roles({ ...scope, schoolId: 'other-school' }, staff), []);
  assert.deepEqual(roles({ partnerId: 'demo-partner' }, staff), []);
  assert.deepEqual(roles(scope, { userId: 'demo-nobody', grants: [] }), []);
  assert.deepEqual(roles({} as never, staff), []);

  const branchStaff = Actor.parse({
    userId: 'demo-branch-staff',
    grants: [{ role: 'PARTNER_STAFF', scope: branch }],
  });
  assert.deepEqual(roles(scope, branchStaff), ['PARTNER_STAFF']);
  assert.deepEqual(roles(photo, branchStaff), ['PARTNER_STAFF']);
  // Same partner and school ID, other branch: the school is not this branch's now.
  assert.deepEqual(roles({ ...scope, branchId: 'other-branch' }, branchStaff), []);
  assert.deepEqual(roles({ ...photo, branchId: 'other-branch' }, branchStaff), []);
  const { branchId: _, ...unassigned } = scope;
  assert.deepEqual(roles(unassigned, branchStaff), []);
  // A school moved to another branch keeps its school and class grants (access.md: principal
  // and teacher are judged by school and class only).
  assert.deepEqual(roles({ ...scope, branchId: 'other-branch' }), ['TEACHER']);
  // A grant that names the branch on a school or class is not a valid shape.
  for (const bad of [school, klass]) {
    assert.equal(ok(Actor, { userId: 'demo-x', grants: [{ role: 'TEACHER', scope: bad }] }), false);
  }

  assert.equal(
    ok(Actor, { userId: 'demo-guardian', grants: [{ role: 'GUARDIAN', scope }] }),
    false,
  );
  const classOnly = {
    role: 'TEACHER',
    scope: { partnerId: 'demo-partner', classId: 'demo-class' },
  };
  assert.equal(ok(Actor, { userId: 'demo-teacher', grants: [classOnly] }), false);
  assert.equal(ok(Actor, { userId: 'demo-teacher' }), false);
});

test('error envelope carries a known code and exposes currentVersion only on version conflict', () => {
  const conflict = { code: 'VERSION_CONFLICT', traceId: 'demo-trace', retryable: false };
  assert.equal(ok(ErrorResponse, { ...conflict, currentVersion: 2 }), true);
  assert.equal(ok(ErrorResponse, conflict), true);
  assert.equal(ok(ErrorResponse, { ...conflict, code: 'NOT_FOUND' }), true);
  assert.equal(ok(ErrorResponse, { ...conflict, code: 'NOT_FOUND', currentVersion: 2 }), false);
  assert.equal(ok(ErrorResponse, { ...conflict, code: 'UNKNOWN' }), false);
  assert.equal(ok(ErrorResponse, { code: 'FORBIDDEN', retryable: false }), false);
  assert.equal(ok(ErrorResponse, { ...conflict, message: 'stack trace' }), false);
  // Restated so that a changed status fails here. CD-01 lists every code except
  // INVALID_REQUEST and INTERNAL, which this package adds.
  assert.deepEqual(ERROR_STATUS, {
    INVALID_REQUEST: 400,
    UNAUTHENTICATED: 401,
    FORBIDDEN: 403,
    CONSENT_REQUIRED: 403,
    NOT_FOUND: 404,
    VERSION_CONFLICT: 409,
    IDEMPOTENCY_CONFLICT: 409,
    PHOTO_NOT_READY: 409,
    INVALID_DOCUMENT: 422,
    INTERNAL: 500,
    TEMPORARILY_UNAVAILABLE: 503,
  });
});

test('list query takes a plain decimal limit within bounds and pages end with a null cursor', () => {
  assert.deepEqual(ListQuery.parse({ limit: '20', cursor: 'abc' }), { limit: 20, cursor: 'abc' });
  assert.deepEqual(ListQuery.parse({ limit: '100' }), { limit: 100 });
  assert.deepEqual(ListQuery.parse({}), {});
  for (const limit of ['0', '101', '1.5', 'x', '', ' 20', '0x10', '1e2', '+5', '05', 20, ['5']]) {
    assert.equal(ok(ListQuery, { limit }), false, String(limit));
  }
  assert.equal(ok(ListQuery, { offset: '10' }), false);
  const page = listOf(Photo);
  assert.equal(ok(page, { items: [ready], nextCursor: null }), true);
  assert.equal(ok(page, { items: [], nextCursor: 'next' }), true);
  assert.equal(ok(page, { items: [ready] }), false);
  assert.equal(ok(page, { items: [{ ...ready, widthPx: 0 }], nextCursor: null }), false);
});

test('photo exposes size and URLs only when ready', () => {
  assert.equal(ok(Photo, ready), true);
  assert.equal(ok(Photo, { ...photo, state: 'PROCESSING' }), true);
  assert.equal(ok(Photo, { ...photo, state: 'FAILED' }), true);
  assert.equal(ok(Photo, { ...ready, state: 'PROCESSING' }), false);
  assert.equal(ok(Photo, { ...photo, state: 'READY' }), false);
  assert.equal(ok(Photo, { ...ready, schoolId: undefined }), false);
  assert.equal(ok(Photo, { ...ready, branchId: undefined }), false);
  assert.equal(ok(Photo, { ...ready, thumbnailId: 'demo-thumbnail' }), false);
  for (const imageUrl of [
    'demo-photo',
    '/',
    '//other.example.test/a',
    '/\\other.example.test/a',
    'https:///other.example.test',
    'https://\\other.example.test',
    'javascript:alert(1)',
    '/a b',
  ]) {
    assert.equal(ok(Photo, { ...ready, imageUrl }), false, imageUrl);
  }
});

test('spread format needs a positive trim size', () => {
  const format = { formatId: 'demo-format', trimMm: { width: 400, height: 200 } };
  assert.equal(ok(SpreadFormat, format), true);
  assert.equal(ok(SpreadFormat, { ...format, trimMm: { width: 0, height: 200 } }), false);
  assert.equal(ok(SpreadFormat, { ...format, trimMm: { width: 400 } }), false);
  assert.equal(ok(SpreadFormat, { ...format, trimMm: { width: Infinity, height: 200 } }), false);
});
