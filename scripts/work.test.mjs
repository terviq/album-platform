import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { lookupError, run, validate, WorkError } from './work.mjs';

const plan = JSON.parse(readFileSync(new URL('../planning/sprints.json', import.meta.url)));
const owners = { A: 'dev-a', B: 'dev-b', C: 'dev-c' };
const empty = { A: null, B: null, C: null };
const user = { login: 'Dev-A' };
const key = plan.active + '-A';
const sha = 'a'.repeat(40);
const context = 'https://github.com/terviq/album-context/blob/' + sha + '/';
const details = '\n## 사용자 목표\n사진 선택\n## 작업 범위\n사진 API\n## 인수 조건\n- [ ] 사진 선택 성공\nContext: ' + context + 'features/F-03.md';
const deps = prefix => prefix + details;
const issue = { number: 12, title: '[' + key + '] example', assignees: [user], state: 'open', body: deps('Depends on: none') };
const pr = { user, number: 20, head: { ref: 'work/' + key + '/12-example' }, body: 'Closes #12\r\n' };
const ticket = (number = 12, patch = {}) => ({
  content: { __typename: 'Issue', title: issue.title, number, state: 'OPEN',
    repository: {nameWithOwner:'terviq/album-platform'}, blockedBy: {totalCount:0, nodes:[]} },
  sprint: {name:plan.active}, role: {name:'A'}, ready: {name:'Yes'}, status: {name:'Ready'},
  ...patch
});
const page = (nodes, endCursor) => ({data:{organization:{projectV2:{items:{
  nodes, pageInfo:{hasNextPage:!!endCursor,endCursor}
}}}}});
const feature = {status:'approved',path:'features/F-03.md',approval:'https://github.com/terviq/album-context/pull/2'};
function mock({cards=[ticket()],issues=[issue],spec=feature,merged=true,dep,graph,lineage='behind'}={}) {
  return (path,query,after) => {
    if (path === 'user') return user;
    if (path === 'graphql') return graph ? graph(query,after) : page(cards);
    if (path.includes('issues?')) return issues;
    if (path.includes('/issues/')) return issues.find(i=>path.endsWith('/'+i.number)) ?? dep;
    if (path.endsWith('/pulls/2')) return {merged,base:{ref:'main'}};
    if (path.endsWith('/compare/main...'+sha)) return {status:lineage};
    if (path.includes('context.json?ref='+sha)) {
      const content=Buffer.from(JSON.stringify({features:{'F-03':spec}})).toString('base64');
      return {content};
    }
    if (path.includes('/contents/') && path.endsWith('?ref='+sha)) return {type:'file',size:100};
    throw Error('unexpected request ' + path);
  };
}
const start = (changes, dep) => run(['start', '12'], plan, owners, mock({issues:[{...issue,...changes}],dep}));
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
  const changes = { body: deps('Depends on: #1, #2') };
  assert.throws(() => start(changes, { state: 'open' }));
  assert.throws(() => start(changes, { state: 'closed', state_reason: 'not_planned' }));
  assert.match(start(changes, { state: 'closed', state_reason: 'completed' }), /work\//);
});
test('내 작업 조회에서 다른 역할·PR 제외, 다음 페이지와 대기 사유 표시', () => {
  const output = run(['mine'], plan, owners, path => {
    if (path === 'user') return user;
    if (!path.includes('issues?')) return mock({cards:[ticket(),ticket(14)]})(path);
    if (path.endsWith('page=1')) return Array.from({length:100}, (_, i) => ({ ...issue, number: 100+i, title: '[S999-B] other' }));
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
test('운영 PR은 루트 설정·잠금 파일·포인터·워크스페이스 선언을 바꿀 수 있고 소스는 바꿀 수 없음', () => {
  const allowed = ['.gitattributes', '.gitignore', 'GEMINI.md', 'package.json', 'pnpm-lock.yaml', 'pnpm-workspace.yaml',
    'biome.json', 'tsconfig.base.json', 'scripts/architecture.test.mjs', 'apps/web/package.json', 'packages/contracts/tsconfig.json'];
  const changes = files => ({ head: { ref: 'chore/tooling' }, changed_files: files.length });
  assert.match(review(changes(allowed), allowed.map(filename => ({ filename }))), /운영/);
  for (const filename of ['apps/web/src/main.tsx', 'packages/contracts/src/index.ts', 'apps/web/vite.config.ts',
    'scripts/nested/tool.mjs', 'apps/api/src/package.json', '.env', 'LICENSE']) {
    assert.throws(() => review(changes([filename]), [{ filename }]), /전용/);
  }
});

test('동일한 보드 검사를 mine, next, start에 적용', () => {
  for (const cards of [
    [], [ticket(12, {isArchived:true})], [ticket(12,{role:{name:'B'}})],
    [ticket(12,{sprint:{name:'S999'}})], [ticket(12,{status:{name:'Backlog'}})],
    [ticket(12,{status:{name:'Review'}})], [ticket(12,{ready:null})],
    [ticket(12,{ready:{name:'No'}})], [ticket(12,{content:{__typename:'PullRequest'}})],
    [ticket(12,{content:{...ticket().content,repository:{nameWithOwner:'terviq/album-context'}}})]
  ]) {
    for (const command of ['mine','next']) assert.match(run([command], plan, owners, mock({cards})), /대기/);
    assert.throws(() => run(['start','12'], plan, owners, mock({cards})), /대기/);
  }
});
test('미배정 상태에서 보드 초안을 조회하고 구현 대상에서는 제외', () => {
  const cards = [ticket(12,{content:{__typename:'DraftIssue',title:issue.title}})];
  assert.match(run(['sync',plan.active,'A'],plan,empty,mock({cards,issues:[]})),/계획 초안/);
  assert.match(run(['next'],plan,owners,mock({cards})), /보관 상태/);
  assert.match(run(['sync'],plan,owners,mock({cards:[]})), /보관 상태/);
});
test('In progress → Order → 번호, 미지정은 뒤로', () => {
  const sorted = [
    {status:{name:'In progress'}},
    {order:{number:0}},
    {order:{number:1}},
    {order:{number:10}},
    {order:{number:10}},
    {},
    {},
    {},
    {}
  ];
  const cards = sorted.map((patch,i)=>ticket(i+1,patch)).reverse();
  const issues = cards.map(c=>({...issue,number:c.content.number}));
  const result = run(['mine'],plan,owners,mock({cards,issues}));
  assert.deepEqual([...result.matchAll(/^#(\d+)/gm)].map(m=>Number(m[1])), [1,2,3,4,5,6,7,8,9]);
  assert.match(run(['next'],plan,owners,mock({cards,issues})),/issues\/1\n/);
  issues.at(-1).body = 'Depends on: none';
  assert.match(run(['next'],plan,owners,mock({cards,issues})),/issues\/2\n/);
});
test('보드 페이지를 끝까지 조회하고 접근 오류나 불완전한 응답 시 중단', () => {
  const graph = (query,after) => {
    assert.match(query,/organization\(login: "terviq"\)/);
    assert.match(query,/projectV2\(number: 1\)/);
    return after ? page([ticket()]) : page([], 'next');
  };
  assert.match(run(['next'],plan,owners,mock({graph})),/issues\/12/);
  for (const bad of [{}, {...page([ticket()]),errors:[{}]}, page([{}]),page([],'loop')]) {
    assert.throws(()=>run(['next'],plan,owners,mock({graph:()=>bad})));
  }
});
test('GitHub Blocked by가 남아 있거나 취소되면 Depends on none이어도 대기', () => {
  const check = (state, stateReason, totalCount=1) => {
    const nodes = [{...ticket().content,state,stateReason}];
    const cards=[ticket(12,{content:{...ticket().content,blockedBy:{totalCount,nodes}}})];
    return run(['start','12'],plan,owners,mock({cards}));
  };
  assert.throws(()=>check('OPEN',null),/Blocked by/);
  assert.throws(()=>check('CLOSED','NOT_PLANNED'),/Blocked by/);
  assert.throws(()=>check('CLOSED','COMPLETED',2),/불완전/);
  assert.match(check('CLOSED','COMPLETED'),/착수 조건 충족/);
});
test('인수 조건·고정 링크·승인 근거 및 병합 여부 검사', () => {
  for (const body of ['Depends on: none',issue.body.replace('사진 선택 성공',''),issue.body.replace(sha,'main'),
    issue.body.replace('사진 API','<!-- 범위 -->'),issue.body.replace('terviq/','example/')]) {
    assert.throws(()=>start({body}));
    assert.throws(()=>review({}, {...issue,body}));
  }
  for (const options of [{spec:{...feature,status:'draft'}},{spec:{...feature,approval:null}},{merged:false}]) {
    assert.throws(()=>run(['start','12'],plan,owners,mock(options)),/승인/);
  }
});
test('main 계보 밖 커밋에 고정한 명세는 거부', () => {
  for (const lineage of ['diverged','ahead',null]) {
    assert.throws(()=>run(['start','12'],plan,owners,mock({lineage})),/main 계보/);
    assert.throws(()=>run(['context','12'],plan,empty,mock({lineage})),/main 계보/);
  }
  assert.match(run(['start','12'],plan,owners,mock({lineage:'identical'})),/착수 조건 충족/);
});
test('없는 SHA·선행 번호는 해당 이슈만 대기시키고 그 밖의 조회 실패는 전체를 중단', () => {
  assert.ok(lookupError('repos/x', 'gh: Not Found (HTTP 404)') instanceof WorkError);
  assert.ok(!(lookupError('repos/x', 'gh: Bad credentials (HTTP 401)') instanceof WorkError));
  const other = {...issue,number:14,body:issue.body.replace('Depends on: none','Depends on: #999')};
  const base = mock({cards:[ticket(),ticket(14)],issues:[issue,other]});
  const failing = error => (path,...rest) => {
    if (path.endsWith('/issues/999')) throw error;
    return base(path,...rest);
  };
  const output = run(['mine'],plan,owners,failing(lookupError('issues/999','gh: Not Found (HTTP 404)')));
  assert.match(output,/#12 .*착수 조건 충족/);
  assert.match(output,/#14 .*대기 · GitHub에서 찾을 수 없음/);
  assert.throws(()=>run(['mine'],plan,owners,failing(lookupError('issues/999','gh: Bad credentials (HTTP 401)'))),/조회 실패/);
});
test('S0 실험 링크는 S0에서만 허용', () => {
  for (const active of ['S0','S1']) {
    const issues=[{...issue,title:'['+active+'-A] 실험',body:issue.body.replace('features/F-03.md','experiments/S0.md')}];
    const cards=[ticket(12,{sprint:{name:active}})];
    const output=run(['next'],{...plan,active},owners,mock({cards,issues}));
    assert.match(output,active==='S0'?/착수 조건 충족/:/대기/);
  }
});

test('실제 템플릿의 안내 문구를 지우지 않아도 검증하고 빈 양식은 거부', () => {
  const template = readFileSync(new URL('../.github/ISSUE_TEMPLATE/task.md', import.meta.url), 'utf8');
  const body = template.replace('<SHA>',sha).replaceAll('F-01.md','F-03.md')
    .replace('## 사용자 목표','## 사용자 목표\n교사가 사진을 확인한다.')
    .replace('## 작업 범위','## 작업 범위\n사진함 조회 API')
    .replace('- [ ]','- [ ] 다른 원에서 조회할 수 없다.');
  const check = value => run(['context','12'],plan,empty,mock({issues:[{...issue,body:value}]}));
  assert.throws(()=>check(template),/사용자 목표/);
  assert.match(check(body),/features\/F-03/);
  assert.match(start({body}),/착수 조건 충족/);
});

test('계정과 역할별로 다른 작업을 선택하고 지정 번호도 재검사', () => {
  for (const role of ['A','B','C']) {
    const login = owners[role];
    const issueB = {...issue,title:'['+plan.active+'-'+role+'] example',assignees:[{login}]};
    const request = mock({issues:[issueB], cards:[ticket(12,{role:{name:role}})]});
    const asOwner = (path,...rest) => path==='user' ? {login} : request(path,...rest);
    for (const args of [['next'],['start','12']]) {
      assert.ok(run(args,plan,owners,asOwner).includes('work/'+plan.active+'-'+role+'/12-'));
    }
  }
});
