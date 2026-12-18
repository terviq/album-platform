# Album Platform

Terviq 앨범 플랫폼 개발 저장소입니다. 세 명이 기능별로 화면, API, 데이터 처리와 테스트를 함께 담당합니다.

## AI와 작업 시작하기

Codex 또는 Claude Code에서 다음과 같이 요청하세요.

> 현재 스프린트에서 내 GitHub 계정에 배정된 이슈를 찾아줘. 선행 작업과 변경 범위를 확인하고, 착수할 수 있는 작업 한 건의 구현·검증 계획을 알려줘.

| 목적 | 확인할 곳 |
| --- | --- |
| 스프린트별 세 사람의 작업과 데모 목표 | [스프린트 계획](planning/sprints.json) |
| 담당자 배정, 작업 시작, PR과 고객 피드백 | [개발 워크플로우](docs/ai-workflow.md) |
| AI 공통 지침 | [AGENTS.md](AGENTS.md) |
| 기능별 명세와 계약 | [album-context](https://github.com/terviq/album-context) |

계획은 역할별 초안입니다. [담당자 설정](planning/owners.json)에 GitHub 아이디를 연결하고 각 Issue의 Assignee를 일치시키세요. 공개 저장소에 실명 명부, 실제 사진, 인증 정보, 비공개 계약 자료를 올리지 마세요.

## 빠른 조회

Node.js 20 이상에서 별도 패키지 설치 없이 실행합니다. 계정 확인에는 로그인한 GitHub CLI가 필요합니다.

```sh
node scripts/work.mjs plan            # 현재 스프린트 전체
node scripts/work.mjs plan S2 B       # S2의 B 담당 범위
node scripts/work.mjs mine            # 연결된 내 역할과 현재 범위
node scripts/work.mjs validate        # 계획 및 계정 매핑 검사
node --test scripts/work.test.mjs     # 워크플로우 회귀 테스트
```
