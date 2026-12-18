import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const roles = ['A', 'B', 'C'];
const repo = 'terviq/album-platform';
const read = name => JSON.parse(readFileSync(new URL('../planning/' + name + '.json', import.meta.url), 'utf8'));
const filled = x => typeof x === 'string' && x.trim().length > 0;

function requireThat(ok, message) {
  if (!ok) throw new Error(message);
}

export function validate(plan, owners) {
  requireThat(Object.keys(owners).sort().join(',') === 'A,B,C', 'owners.json에는 A, B, C가 필요합니다.');
  const assigned = new Set();
  for (const role of roles) {
    const login = owners[role];
    if (login === null) continue;
    requireThat(typeof login === 'string' && /^(?!-)(?!.*--)[a-z0-9-]{1,39}(?<!-)$/i.test(login),
      role + '에 @ 없는 GitHub ID 또는 null을 사용하세요.');
    requireThat(!assigned.has(login.toLowerCase()), '동일한 계정을 두 역할에 연결할 수 없습니다.');
    assigned.add(login.toLowerCase());
  }
  const ids = new Set();
  for (const sprint of plan.sprints) {
    requireThat(/^S(0|[1-9]\d*)$/.test(sprint.id) && !ids.has(sprint.id), '스프린트 ID 오류 또는 중복');
    ids.add(sprint.id);
    for (const key of ['weeks', 'demo', ...roles]) {
      requireThat(filled(sprint[key]), sprint.id + ' 누락 항목 ' + key);
    }
  }
  requireThat(ids.has(plan.active), '활성 스프린트를 찾을 수 없습니다.');
}

export function roleOf(owners, login) {
  const role = roles.find(r => owners[r] && owners[r].toLowerCase() === login.toLowerCase());
  requireThat(role, '현재 계정이 planning/owners.json에 연결되지 않았습니다. plan으로 범위를 조회하세요.');
  return role;
}

export function scope(plan, id, role) {
  const sprint = plan.sprints.find(s => s.id === id);
  requireThat(sprint && (!role || roles.includes(role)), '스프린트 또는 역할을 확인하세요.');
  return [id + ' (' + sprint.weeks + '주차) ' + sprint.demo,
    ...(role ? [role] : roles).map(r => '[' + id + '-' + r + '] ' + sprint[r])].join('\n');
}

export function checkIssue(issue, key, login, getIssue) {
  requireThat(!issue.pull_request && issue.state === 'open', '열린 Issue만 착수할 수 있습니다.');
  requireThat(issue.title.startsWith('[' + key + '] ') && issue.title.slice(key.length + 3).trim(),
    '현재 담당 범위 [' + key + ']와 이슈 제목이 일치하지 않습니다.');
  requireThat(issue.assignees?.length === 1 && issue.assignees[0].login.toLowerCase() === login.toLowerCase(),
    'Assignee는 현재 담당자 한 명이어야 합니다.');
  const deps = (issue.body ?? '').split(/\r?\n/).filter(line => /^Depends on:/i.test(line));
  requireThat(deps.length === 1 && /^Depends on: (none|#[1-9]\d*(, *#[1-9]\d*)*) *$/i.test(deps[0]),
    '선행 작업을 Depends on: none 또는 Depends on: #1, #2 형식으로 한 줄에 작성하세요.');
  for (const n of deps[0].match(/\d+/g) ?? []) {
    const dep = getIssue(n);
    requireThat(!dep.pull_request && dep.state === 'closed' && dep.state_reason === 'completed',
      '선행 이슈 #' + n + ' 완료를 확인하세요.');
  }
}

function pages(request, path) {
  const all = [];
  for (let page = 1; ; page++) {
    const rows = request(path + (path.includes('?') ? '&' : '?') + 'per_page=100&page=' + page);
    all.push(...rows);
    if (rows.length < 100) return all;
  }
}

function api(path) {
  return JSON.parse(execFileSync('gh', ['api', path], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 }));
}

export function run(args, plan, owners, request = api, event) {
  validate(plan, owners);
  const [cmd, arg, role] = args;
  if (cmd === 'validate') return '계획과 매핑 형식 정상. 미연결 역할 ' + (roles.filter(r => !owners[r]).join(', ') || '없음');
  if (cmd === 'plan') return scope(plan, arg ?? plan.active, role);
  requireThat(['mine', 'start', 'pr'].includes(cmd), '명령은 plan [S0] [A], validate, mine, start <번호>, pr 중 하나입니다.');
  const pr = cmd === 'pr' ? (event ?? JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8'))).pull_request : null;
  if (pr && /^(docs|chore)\//.test(pr.head.ref)) {
    const files = pages(request, 'repos/' + repo + '/pulls/' + pr.number + '/files');
    const adminPath = p => /^(docs\/|planning\/|\.github\/|scripts\/work(\.test)?\.mjs$|(?:README|CLAUDE|AGENTS)\.md$)/.test(p);
    requireThat(files.length === pr.changed_files && files.every(f =>
      adminPath(f.filename) && (!f.previous_filename || adminPath(f.previous_filename))),
      'docs/ 및 chore/ 브랜치는 워크플로우·계획·문서 변경 전용입니다.');
    return '운영 문서·설정 PR';
  }
  const login = pr ? pr.user.login : request('user').login;
  const key = plan.active + '-' + roleOf(owners, login);
  const base = 'repos/' + repo + '/issues';
  const getIssue = n => request(base + '/' + n);
  const summary = scope(plan, plan.active, key.split('-')[1]);
  if (cmd === 'mine') {
    const issues = pages(request, base + '?state=open&assignee=' + encodeURIComponent(login));
    const lines = issues.filter(i => !i.pull_request && i.title.startsWith('[' + key + '] ')).map(i => {
      let state = '착수 조건 충족';
      try { checkIssue(i, key, login, getIssue); } catch (e) { state = '대기 · ' + e.message; }
      return '#' + i.number + ' ' + i.title + ' — ' + state;
    });
    return summary + '\n' + (lines.join('\n') || '배정된 현재 범위의 열린 이슈가 없습니다.');
  }
  const number = pr ? pr.head.ref.match(/^work\/(S\d+-[ABC])\/([1-9]\d*)-[a-z0-9-]+$/)?.[2] : arg;
  requireThat(/^[1-9]\d*$/.test(number ?? ''), '이슈 번호 또는 브랜치 형식 확인 필요 (work/' + key + '/12-short-name)');
  if (pr) {
    requireThat(pr.head.ref.startsWith('work/' + key + '/'), 'PR 작성자와 작업 브랜치의 스프린트·역할이 다릅니다.');
    const links = (pr.body ?? '').match(/^Closes #[1-9]\d* *\r?$/gmi) ?? [];
    requireThat(links.length === 1 && links[0].trim().toLowerCase() === 'closes #' + number, 'PR 본문에 Closes #' + number + '를 한 줄로 작성하세요.');
  }
  const issue = getIssue(number);
  checkIssue(issue, key, login, getIssue);
  return summary + '\n#' + number + ' ' + issue.title + '\n브랜치 work/' + key + '/' + number + '-<slug>';
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    console.log(run(process.argv.slice(2), read('sprints'), read('owners')));
  } catch (e) {
    console.error(e.message);
    process.exitCode = 1;
  }
}
