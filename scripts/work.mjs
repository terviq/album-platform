import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const roles = ['A', 'B', 'C'];
const repo = 'terviq/album-platform';
const read = name => JSON.parse(readFileSync(new URL('../planning/' + name + '.json', import.meta.url), 'utf8'));
const filled = x => typeof x === 'string' && x.trim().length > 0;

export class WorkError extends Error {}

function requireThat(ok, message) {
  if (!ok) throw new WorkError(message);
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
  const deps = (issue.body ?? '').replace(/<!--[\s\S]*?-->/g, '').split(/\r?\n/).filter(line => /^Depends on:/i.test(line));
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

const projectUrl = 'https://github.com/orgs/terviq/projects/1';
const contextRepo = 'terviq/album-context';

// Sprint is a manual select on this board.
const boardQuery = `query WorkBoard($after: String) {
  organization(login: "terviq") {
    projectV2(number: 1) {
      items(first: 50, after: $after) {
        pageInfo { hasNextPage endCursor }
        nodes {
          isArchived
          sprint: fieldValueByName(name: "Sprint") { ... on ProjectV2ItemFieldSingleSelectValue { name } }
          role: fieldValueByName(name: "Role") { ... on ProjectV2ItemFieldSingleSelectValue { name } }
          status: fieldValueByName(name: "Status") { ... on ProjectV2ItemFieldSingleSelectValue { name } }
          ready: fieldValueByName(name: "AI Ready") { ... on ProjectV2ItemFieldSingleSelectValue { name } }
          order: fieldValueByName(name: "Order") { ... on ProjectV2ItemFieldNumberValue { number } }
          content {
            __typename
            ... on DraftIssue { title }
            ... on Issue {
              number title state repository { nameWithOwner }
              blockedBy(first: 100) {
                totalCount nodes { number state stateReason repository { nameWithOwner } }
              }
            }
          }
        }
      }
    }
  }
}`;

export function readBoard(request) {
  const drafts = [], tickets = new Map(), cursors = new Set();
  let after;
  do {
    const response = request('graphql', boardQuery, after);
    const page = response?.data?.organization?.projectV2?.items;
    requireThat(!response?.errors?.length && page?.nodes && page.pageInfo,
      'Project #1 응답을 확인할 수 없습니다. 조직 및 read:project 권한을 확인하세요.');
    for (const card of page.nodes) {
      if (card?.isArchived) continue;
      const item = card?.content;
      requireThat(item, '읽을 수 없는 카드가 있습니다. 프로젝트 및 연결된 저장소 권한을 확인하세요.');
      const row = {
        title: item.title, sprint: card.sprint?.name, role: card.role?.name,
        status: card.status?.name, ready: card.ready?.name,
        order: card.order?.number, blockers: item.blockedBy
      };
      if (item.__typename === 'DraftIssue') drafts.push(row);
      if (item.__typename !== 'Issue' || item.repository.nameWithOwner !== repo || item.state !== 'OPEN') continue;
      requireThat(!tickets.has(item.number), '보드에 중복된 이슈가 있습니다. 다시 조회하세요.');
      tickets.set(item.number, row);
    }
    if (!page.pageInfo.hasNextPage) break;
    after = page.pageInfo.endCursor;
    requireThat(after && !cursors.has(after), '보드 페이지를 끝까지 조회할 수 없습니다.');
    cursors.add(after);
  } while (after);
  return { drafts, tickets };
}

function checkCard(card, sprint, role) {
  requireThat(card, 'Project #1에 열린 이슈를 추가하거나 보관 상태를 확인하세요.');
  requireThat(card.sprint === sprint && card.role === role,
    '보드 Sprint·Role 불일치 또는 누락 (' + (card.sprint ?? '-') + '/' + (card.role ?? '-') + ')');
  requireThat(['Ready', 'In progress'].includes(card.status), '보드 상태 ' + (card.status ?? '미지정'));
  requireThat(card.ready === 'Yes', 'AI Ready가 Yes가 아닙니다.');
  const blockers = card.blockers;
  requireThat(blockers?.nodes && blockers.nodes.length === blockers.totalCount, 'Blocked by 목록이 불완전합니다.');
  for (const dep of blockers.nodes) {
    requireThat(dep?.state === 'CLOSED' && dep.stateReason === 'COMPLETED',
      'Blocked by 선행 작업 미완료 · ' + (dep ? dep.repository.nameWithOwner + '#' + dep.number : '권한 확인'));
  }
}

// The templates use comments for prompts, so an untouched issue cannot pass.
export function brief(body, sprint) {
  const text = (body ?? '').replace(/<!--[\s\S]*?-->/g, '').replaceAll('\r', '');
  const sections = text.split(/^## /m).slice(1);
  for (const title of ['사용자 목표', '작업 범위', '인수 조건']) {
    const section = sections.find(s => s.startsWith(title + '\n'))?.slice(title.length).trim();
    requireThat(section && (title !== '인수 조건' || /^- \[[ xX]\] +\S/m.test(section)),
      '이슈의 ' + title + '을 작성하세요.');
  }
  const refs = text.split('\n').filter(line => /^Context:/i.test(line));
  requireThat(refs.length > 0, 'Context: 커밋 고정 링크가 필요합니다.');
  return refs.map(line => {
    const match = line.trim().match(/^Context: https:\/\/github\.com\/terviq\/album-context\/blob\/([0-9a-f]{40})\/(experiments\/S0\.md|features\/(F-\d{2})\.md)$/);
    requireThat(match && (match[3] || sprint === 'S0'), 'Context 경로·40자리 SHA 확인 필요. 실험 자료는 S0만 허용합니다.');
    return {sha: match[1], path: match[2], id: match[3], url: line.slice(9).trim()};
  });
}

function checkContext(refs, request) {
  const base = 'repos/' + contextRepo;
  for (const {sha, path, id} of refs) {
    // A commit outside main disappears with its branch, so a fresh clone could not read the pinned text.
    const lineage = request(base + '/compare/main...' + sha);
    requireThat(['behind', 'identical'].includes(lineage?.status),
      '고정 SHA ' + sha.slice(0, 7) + '가 album-context main 계보에 없습니다.');
    const file = request(base + '/contents/' + path + '?ref=' + sha);
    requireThat(file?.type === 'file' && file.size > 0, path + ' 파일을 확인하세요.');
    if (!id) continue;
    const index = request(base + '/contents/context.json?ref=' + sha);
    const spec = JSON.parse(Buffer.from(index.content, 'base64').toString('utf8')).features?.[id];
    const evidence = spec?.approval?.match(/^https:\/\/github\.com\/terviq\/album-context\/pull\/([1-9]\d*)$/);
    requireThat(spec?.path === path && spec.status === 'approved' && evidence,
      id + '의 고정 버전에서 approved 상태와 승인 근거를 확인하세요.');
    const pr = request(base + '/pulls/' + evidence[1]);
    requireThat(pr.merged === true && pr.base?.ref === 'main', id + ' 승인 근거 PR이 main에 병합되지 않았습니다.');
  }
}

function rank(a, b) {
  return Number(b.status === 'In progress') - Number(a.status === 'In progress')
    || (a.order ?? Infinity) - (b.order ?? Infinity) || a.number - b.number;
}

function inspect(issue, card, sprint, role, login, request) {
  const task = { ...card, number: issue.number, title: issue.title };
  try {
    checkCard(card, sprint, role);
    checkIssue(issue, sprint + '-' + role, login, n => request('repos/' + repo + '/issues/' + n));
    task.refs = brief(issue.body, sprint);
    checkContext(task.refs, request);
  } catch (error) {
    if (!(error instanceof WorkError)) throw error;
    task.wait = error.message;
  }
  return task;
}

function describe(task) {
  return '#' + task.number + ' ' + task.title + ' · ' + (task.status ?? '-') +
    ' · Order ' + (task.order ?? '-') +
    ' — ' + (task.wait ? '대기 · ' + task.wait : '착수 조건 충족');
}

// Read-only reconciliation. Draft titles help split work but never count as implementation issues.
function sync(plan, owners, sprint, role, request) {
  const summary = scope(plan, sprint, role);
  const {drafts, tickets} = readBoard(request);
  const keys = (role ? [role] : roles).map(r => sprint + '-' + r);
  const relevant = (title, card) => keys.some(k => title.startsWith('[' + k + '] ') ||
    (card && k === card.sprint + '-' + card.role));
  const lines = [summary, projectUrl];
  for (const card of drafts.filter(c => relevant(c.title, c))) {
    const key = card.sprint + '-' + card.role;
    lines.push('계획 초안 · ' + card.title + (keys.includes(key) && card.title.startsWith('[' + key + '] ') ? '' : ' · Sprint/Role 확인'));
  }
  const issues = pages(request, 'repos/' + repo + '/issues?state=open');
  for (const issue of issues) {
    const card = tickets.get(issue.number);
    if (issue.pull_request || !relevant(issue.title, card)) continue;
    const assignedRole = issue.title.match(/^\[S\d+-([ABC])\] /)?.[1];
    const login = owners[assignedRole];
    if (!login) lines.push('#' + issue.number + ' · 제목 또는 계정 매핑 확인');
    else lines.push(describe(inspect(issue, card, sprint, assignedRole, login, request)));
  }
  return lines.join('\n');
}

// A missing issue, file or commit is a problem with one item. Other failures stop the whole lookup.
export function lookupError(path, detail) {
  if (/\(HTTP 404\)/.test(detail)) return new WorkError('GitHub에서 찾을 수 없음 · ' + path + ' · 번호·SHA·경로를 확인하세요.');
  return new Error('GitHub 조회 실패 · ' + path + ' · gh auth status와 저장소/프로젝트 읽기 권한 확인. ' + detail);
}

function api(path, query, after) {
  const args = ['api', '--hostname', 'github.com', path];
  if (query) args.push('-f', 'query=' + query);
  if (after) args.push('-f', 'after=' + after);
  try {
    return JSON.parse(execFileSync('gh', args, {
      encoding: 'utf8', maxBuffer: 16 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe']
    }));
  } catch (e) {
    if (e.code === 'ENOENT') throw new Error('GitHub CLI(gh)를 설치하세요.');
    throw lookupError(path, e.stderr?.trim().split('\n')[0] ?? '');
  }
}

function personal(cmd, arg, plan, owners, request) {
  const login = request('user').login;
  const role = roleOf(owners, login);
  const sprint = plan.active;
  const key = sprint + '-' + role;
  const summary = scope(plan, sprint, role);
  const base = 'repos/' + repo + '/issues';
  const {tickets} = readBoard(request);
  let selected;
  if (cmd === 'start') {
    requireThat(/^[1-9]\d*$/.test(arg ?? ''), 'start 뒤에 이슈 번호를 입력하세요.');
    const issue = request(base + '/' + arg);
    selected = inspect(issue, tickets.get(issue.number), sprint, role, login, request);
    requireThat(!selected.wait, '#' + arg + ' 대기 · ' + selected.wait);
  } else {
    const issues = pages(request, base + '?state=open&assignee=' + encodeURIComponent(login));
    const tasks = issues.filter(i => {
      const card = tickets.get(i.number);
      return !i.pull_request && (i.title.startsWith('[' + key + '] ') ||
        (card?.sprint === sprint && card.role === role));
    }).map(i => inspect(i, tickets.get(i.number), sprint, role, login, request)).sort(rank);
    selected = tasks.find(t => !t.wait);
    if (cmd === 'mine' || !selected) {
      return [summary, ...tasks.map(describe), selected ? '추천 #' + selected.number :
        '착수 가능한 이슈가 없습니다. sync로 보드와 이슈를 확인하세요.'].join('\n');
    }
  }
  return [summary, describe(selected), 'https://github.com/' + repo + '/issues/' + selected.number,
    ...selected.refs.map(r => r.url), '브랜치 work/' + key + '/' + selected.number + '-<slug>'].join('\n');
}

export function run(args, plan, owners, request = api, event) {
  validate(plan, owners);
  const [cmd, arg, role] = args;
  if (cmd === 'validate') return '계획과 매핑 형식 정상. 미연결 역할 ' + (roles.filter(r => !owners[r]).join(', ') || '없음');
  if (cmd === 'plan') return scope(plan, arg ?? plan.active, role);
  // Cache only within this invocation. Every start performs a fresh lookup.
  const cache = new Map();
  const source = request;
  request = (path, ...rest) => {
    if (rest.length) return source(path, ...rest);
    if (!cache.has(path)) cache.set(path, source(path));
    return cache.get(path);
  };
  if (cmd === 'context') {
    requireThat(/^[1-9]\d*$/.test(arg ?? ''), 'context 뒤에 이슈 번호를 입력하세요.');
    const issue = request('repos/' + repo + '/issues/' + arg);
    const sprint = issue.title.match(/^\[(S\d+)-[ABC]\] /)?.[1];
    requireThat(!issue.pull_request && plan.sprints.some(s => s.id === sprint), '계획에 있는 스프린트의 개발 이슈를 지정하세요.');
    const refs = brief(issue.body, sprint);
    checkContext(refs, request);
    return ['본문 및 명세 확인 #' + arg + ' · 착수 전 start로 배정과 보드 상태를 확인하세요.', ...refs.map(r => r.url)].join('\n');
  }
  if (cmd === 'sync') return sync(plan, owners, arg ?? plan.active, role, request);
  if (['mine', 'next', 'start'].includes(cmd)) return personal(cmd, arg, plan, owners, request);
  requireThat(cmd === 'pr', '명령은 plan, validate, sync [S0] [A], context <번호>, mine, next, start <번호>, pr 중 하나입니다.');
  // Repository CI gets no private organization Project token.
  const pr = (event ?? JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8'))).pull_request;
  if (/^(docs|chore)\//.test(pr.head.ref)) {
    const files = pages(request, 'repos/' + repo + '/pulls/' + pr.number + '/files');
    // Root tooling and workspace manifests are operations work. Source under apps/*/src and packages/*/src is not.
    const adminPath = p => /^(docs\/|planning\/|\.github\/|scripts\/[^/]+\.mjs$|(README|CLAUDE|AGENTS|GEMINI)\.md$|\.(gitattributes|gitignore|node-version|env\.example)$|(package|biome|tsconfig|tsconfig\.base)\.json$|pnpm-(lock|workspace)\.yaml$|compose\.yaml$|(apps|packages)\/[^/]+\/(package|tsconfig)\.json$)/.test(p);
    requireThat(files.length === pr.changed_files && files.every(f =>
      adminPath(f.filename) && (!f.previous_filename || adminPath(f.previous_filename))),
      'docs/ 및 chore/ 브랜치는 워크플로우·계획·문서·루트 설정 변경 전용입니다.');
    return '운영 문서·설정 PR';
  }
  const login = pr.user.login;
  const key = plan.active + '-' + roleOf(owners, login);
  const getIssue = n => request('repos/' + repo + '/issues/' + n);
  const number = pr.head.ref.match(/^work\/(S\d+-[ABC])\/([1-9]\d*)-[a-z0-9-]+$/)?.[2];
  requireThat(number && pr.head.ref.startsWith('work/' + key + '/'), 'PR 작성자와 작업 브랜치의 스프린트·역할을 확인하세요.');
  const links = (pr.body ?? '').match(/^Closes #[1-9]\d* *\r?$/gmi) ?? [];
  requireThat(links.length === 1 && links[0].trim().toLowerCase() === 'closes #' + number, 'PR 본문에 Closes #' + number + '를 한 줄로 작성하세요.');
  const issue = getIssue(number);
  checkIssue(issue, key, login, getIssue);
  brief(issue.body, plan.active);
  return '배정·선행 이슈·명세 링크 형식 확인 #' + number;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    console.log(run(process.argv.slice(2), read('sprints'), read('owners')));
  } catch (e) {
    console.error(e.message);
    process.exitCode = 1;
  }
}
