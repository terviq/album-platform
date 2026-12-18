import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { run, validate } from './work.mjs';

const plan = JSON.parse(readFileSync(new URL('../planning/sprints.json', import.meta.url)));
const owners = { A: 'dev-a', B: 'dev-b', C: 'dev-c' };
const empty = { A: null, B: null, C: null };
const user = { login: 'Dev-A' };
const key = plan.active + '-A';
const issue = { number: 12, title: '[' + key + '] example', assignees: [user], state: 'open', body: 'Depends on: none' };
const pr = { user, number: 20, head: { ref: 'work/' + key + '/12-example' }, body: 'Closes #12\r\n' };
const start = (changes, dep) => run(['start', '12'], plan, owners, path =>
  path === 'user' ? user : path.endsWith('/12') ? { ...issue, ...changes } : dep);
const review = (changes, data = issue) => run(['pr'], plan, owners, () => data, { pull_request: { ...pr, ...changes } });

test('계정 연결 전에는 역할별 계획만 조회', () => {
  assert.match(run(['plan', plan.active, 'B'], plan, empty), /-B\]/);
  assert.throws(() => run(['mine'], plan, empty, () => user), /연결/);
});
test('계정 중복 및 잘못된 ID 거부', () => {
  for (const B of ['DEV-A', '@dev-b', '', 'b--b']) assert.throws(() => validate(plan, { ...owners, B }));
});
test('누락된 역할, 잘못된 활성 스프린트, 중복 스프린트 거부', () => {
  assert.throws(() => validate({ ...plan, active: 'missing' }, owners));
  assert.throws(() => validate({ ...plan, sprints: [...plan.sprints, plan.sprints[0]] }, owners));
  assert.throws(() => validate({ ...plan, sprints: [{ ...plan.sprints[0], C: '' }] }, owners));
});
test('현재 역할과 일치하는 열린 이슈 허용', () => assert.match(start({}), /12-example|12-<slug>/));
test('다른 스프린트·역할 또는 잘못된 담당자 거부', () => {
  for (const changes of [{ title: '[S999-A] title' }, { title: '[' + plan.active + '-C] title' },
    { assignees: [] }, { assignees: [user, user] }, { assignees: [{ login: 'dev-b' }] },
    { state: 'closed' }, { pull_request: {} }]) assert.throws(() => start(changes));
});
test('선행 작업 누락·미완료·취소·잘못된 형식 거부', () => {
  for (const body of ['', 'Depends on: #1, bad', 'Depends on: none\nDepends on: #1']) assert.throws(() => start({ body }));
  const changes = { body: 'Depends on: #1, #2' };
  assert.throws(() => start(changes, { state: 'open' }));
  assert.throws(() => start(changes, { state: 'closed', state_reason: 'not_planned' }));
  assert.match(start(changes, { state: 'closed', state_reason: 'completed' }), /work\//);
});
test('내 작업 조회에서 다른 역할·PR 제외, 다음 페이지와 대기 사유 표시', () => {
  const output = run(['mine'], plan, owners, path => {
    if (path === 'user') return user;
    if (path.endsWith('page=1')) return Array(100).fill({ ...issue, title: '[S999-B] other' });
    return [issue, { ...issue, number: 13, pull_request: {} }, { ...issue, number: 14, assignees: [] }];
  });
  assert.match(output, /#12 .*착수 조건 충족/);
  assert.match(output, /#14 .*대기/);
  assert.doesNotMatch(output, /#13|other/);
});
test('PR 작성자·브랜치·연결된 이슈 일치 확인', () => {
  assert.match(review({}), /#12/);
  assert.throws(() => review({ user: { login: 'dev-b' } }));
  assert.throws(() => review({ body: 'Closes #11' }));
  assert.throws(() => review({ head: { ref: 'feature/example' } }));
});
test('운영 PR에 기능 코드나 이동된 기능 파일을 포함할 수 없음', () => {
  const changes = { head: { ref: 'chore/owners' }, changed_files: 1 };
  assert.match(review(changes, [{ filename: 'planning/owners.json' }]), /운영/);
  assert.throws(() => review(changes, [{ filename: 'apps/api/example.ts' }]));
  assert.throws(() => review(changes, [{ filename: 'docs/a.md', previous_filename: 'apps/web/app.ts' }]));
});
