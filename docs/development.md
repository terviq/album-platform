# 로컬 개발과 패키지 구조

[ADR 0001](https://github.com/terviq/album-context/blob/3c6b1232213f51411a99983de8b7df3f144f962e/decisions/0001-application-boundaries.md)에 따라 웹·API·워커를 분리한다. 이 브랜치의 화면과 HTTP 응답은 개발 환경 점검용이다. 기능 승인과 배정은 [AI 작업 절차](ai-workflow.md)를 따른다.

## 처음 실행할 때

저장소 루트에서 Node.js 24.24.x 이상 24.x와 pnpm 11.25.0을 사용한다. Node 버전은 `.node-version`, pnpm 버전은 `package.json`에 고정했다. pnpm이 없는 환경에서는 `npm install --global pnpm@11.25.0`으로 설치할 수 있다.

```sh
pnpm install --frozen-lockfile
pnpm check
pnpm dev
```

- [작업 화면](http://127.0.0.1:5173/)에서 API 연결과 합성 예시 300 DPI를 확인한다. [학부모 뷰어](http://127.0.0.1:5173/viewer)는 편집기를 불러오지 않는다. 실제 인증과 앨범 데이터는 연결하지 않았다.
- Vite가 `/api` 요청을 [로컬 NestJS](http://127.0.0.1:3000/api/health)로 전달한다. 이 응답은 프로세스 상태만 표시한다. 5173과 3000 포트를 비운 뒤 실행한다. 종료는 Ctrl+C다.
- `pnpm check`는 계획 검증, Biome, TypeScript 빌드, Vite 번들, Node 테스트, 워커 점검을 실행한다. 개별 명령은 `pnpm lint`, `pnpm typecheck`, `pnpm build`, `pnpm test`, `pnpm worker:check`다. DB나 클라우드 계정 없이 실행된다.

## PostgreSQL 연결

Docker Compose v2에서 처음 한 번만 `.env.example`을 루트 `.env`로 복사하고 로컬 전용 `ALBUM_DB_PASSWORD`를 입력한다. 5432가 사용 중이면 `ALBUM_DB_PORT`를 변경한다. 비밀번호는 최초 볼륨 초기화에 쓰이며 이후 환경 파일만 바꿔도 기존 DB 비밀번호는 유지된다.

```sh
pnpm db:up
pnpm db:check
pnpm db:down
```

PostgreSQL 16을 루프백 인터페이스에서 시작하고 `album_dev`에 `SELECT 1`을 실행한다. 종료 후에도 볼륨은 보존한다. `pg`는 연결 확인용이다. ORM과 마이그레이션, 제품 테이블은 [CD-01 검토](https://github.com/terviq/album-context/pull/1)와 후속 결정에 따라 추가한다.

## 기능별 작업 위치

웹은 `apps/web/src/features/<기능>`, 서버는 `apps/api/src/modules/<기능>`을 사용한다. 폴더명은 개발 경로이며 URL이나 DB 테이블명을 결정하지 않는다.

| 역할 | 기능 폴더 | 워커 경로 |
| --- | --- | --- |
| A | F-01 partners · F-02 roster · F-06 review | 승인·권한 확인은 API 책임 |
| B | F-03 photos · F-07 viewer · F-09 transfer | `apps/worker/src/jobs/photos`, `transfer` |
| C | F-04 editor · F-05 preview · F-08 print | `apps/worker/src/jobs/print` |

- 웹은 `app`에서 공통 설정을 연결하고 `pages`에서 기능을 조합한다. TanStack Query에는 서버 조회 결과를, 편집 기능 내부에는 저장 전 작업 상태를 둔다. 보호자 경로는 별도 번들로 유지하며 열람 권한은 서버에서도 확인한다.
- API는 NestJS 단일 앱이다. 새 모듈은 `AppModule`에 연결하고 소유 모듈만 데이터를 변경한다. 복잡한 상태 전이와 외부 I/O는 포트와 어댑터로 분리한다. DB 연결 코드는 `infrastructure/database`에 둔다.
- 워커는 합성 이미지로 Sharp 실행을 확인하고 종료한다. 실제 큐 소비와 전송은 구현 전이다. 향후 업무 변경과 발행 대기 기록은 같은 트랜잭션에 넣고 재전달 시 작업 ID와 상태를 대조한다. 전송 중 DB 잠금을 유지하지 않는다.

## 공통 패키지

| 패키지 | 책임 |
| --- | --- |
| `@album/contracts` | 웹과 API가 함께 검증하는 HTTP 스키마. 현재는 환경 점검 응답만 포함 |
| `@album/album-document` | 편집 SDK와 독립적인 문서 계산. 현재는 메모리상의 크기와 배치 해상도만 포함 |
| `@album/shared-layout` | 좌표·픽셀·DPI 계산. 중간 계산에서 정수로 반올림하지 않음 |

각 패키지는 `packages/<이름>/src/index.ts`를 공개한다. 앱 간 소스 직접 참조와 웹의 DB 모델 의존을 피한다. 새 내부 의존성은 `workspace:*`와 TypeScript 프로젝트 참조를 함께 추가한다. 공용 계산을 변경하면 웹과 서버, 워커에서 같은 합성 입력으로 검증한다.

UI 키트, ORM, React-Konva와 Fabric.js 중 편집 SDK 선택, 인쇄 엔진, 영구 문서 형식은 미정이다. [S0 비교 결과](https://github.com/terviq/album-context/blob/3c6b1232213f51411a99983de8b7df3f144f962e/experiments/S0-results.md)를 참고한다.
