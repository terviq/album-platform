# Album Platform

Terviq 앨범 플랫폼 개발 저장소입니다. 세 명이 기능별로 화면, API, 데이터 처리와 테스트를 함께 담당합니다.

## 개발 환경 시작하기

Node.js 24.x(`.node-version` 권장)와 pnpm 11.25.0을 준비하고 저장소 루트에서 실행하세요. 웹과 API 점검에는 Docker가 필요하지 않습니다.

```sh
pnpm install --frozen-lockfile
pnpm check
```

[개발 환경과 기능별 패키지 경로](docs/development.md) · [AI 공통 지침](AGENTS.md)

별도 터미널에서 `pnpm dev`를 실행하면 [로컬 웹](http://127.0.0.1:5173/)에서 API 연결과 공통 레이아웃 계산을 확인할 수 있습니다. PostgreSQL은 개발 가이드의 별도 절차를 사용하세요.

## AI와 작업 시작하기

사용하는 AI 에이전트를 저장소 루트에서 열고 다음과 같이 요청하세요. 지침은 [AGENTS.md](AGENTS.md) 하나이며 `CLAUDE.md`와 `GEMINI.md`는 이를 가리킵니다.

> 현재 스프린트에서 next로 내 작업을 한 건 고르고 start로 재검사해 줘. 고정된 명세와 인수 조건을 읽고 구현·검증 계획을 알려줘. 배정 전이면 sync로 내 역할의 초안을 찾아 상세 이슈를 제안해 줘.

| 목적 | 확인할 곳 |
| --- | --- |
| 스프린트별 세 사람의 작업과 데모 목표 | [스프린트 계획](planning/sprints.json) |
| 담당자 배정, 작업 시작, PR과 고객 피드백 | [개발 워크플로우](docs/ai-workflow.md) |
| AI 공통 지침 | [AGENTS.md](AGENTS.md) |
| 기능별 명세와 계약 | [album-context](https://github.com/terviq/album-context) |
| S0 공통 도메인 및 데이터 계약 · 검토 대기 | [CD-01 설계](https://github.com/terviq/album-context/blob/b131e6e5a31c590f19b32a2b544d640889f678bd/contracts/common.md) · [가상 데이터](https://github.com/terviq/album-context/blob/b131e6e5a31c590f19b32a2b544d640889f678bd/samples/common-v1.json) · [검토 PR](https://github.com/terviq/album-context/pull/1) |

계획은 역할별 초안입니다. [담당자 설정](planning/owners.json)에 GitHub 아이디를 연결하고 각 Issue의 Assignee를 일치시키세요. 공개 저장소에 실명 명부, 실제 사진, 인증 정보, 비공개 계약 자료를 올리지 마세요.

## 빠른 조회

아래 작업 조회 스크립트만 사용할 때는 Node.js 20 이상에서 별도 패키지 설치 없이 실행합니다. 온라인 조회에는 [프로젝트](https://github.com/orgs/terviq/projects/1)와 두 저장소를 읽을 수 있는 GitHub CLI 계정이 필요합니다. 조회 명령은 보드를 변경하지 않습니다.

```sh
node scripts/work.mjs plan            # 현재 스프린트 전체
node scripts/work.mjs plan S2 B       # S2의 B 담당 범위
node scripts/work.mjs sync S0 B       # B의 보드 초안과 열린 이슈 대조
node scripts/work.mjs context 12      # 배정 전에도 이슈 본문과 고정 명세 검사
node scripts/work.mjs mine            # 내 이슈, 정렬 순서와 대기 사유
node scripts/work.mjs next            # 진행 중인 작업 우선, 착수 가능한 한 건
node scripts/work.mjs start 12        # 지정한 이슈 재검사
node scripts/work.mjs validate        # 계획 및 계정 매핑 검사
node --test scripts/work.test.mjs     # 워크플로우 회귀 테스트
```
