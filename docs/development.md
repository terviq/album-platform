# 로컬 개발과 패키지 구조

[ADR 0001](https://github.com/terviq/album-context/blob/a71e16ab15cbfb84437fec24bd939e1afa3c249a/decisions/0001-application-boundaries.md)에 따라 웹·API·워커를 분리한다. 이 브랜치의 화면과 HTTP 응답은 개발 환경 점검용이다. 기능 승인과 배정은 [AI 작업 절차](ai-workflow.md)를 따른다.

## 처음 실행할 때

저장소 루트에서 Node.js 24.x와 pnpm 11.25.0을 사용한다. CI는 `.node-version`의 버전으로 검사하므로 같은 버전을 권장한다. pnpm 버전은 `package.json`에 고정했다. pnpm이 없는 환경에서는 `npm install --global pnpm@11.25.0`으로 설치하거나 Node에 포함된 Corepack으로 `corepack pnpm install --frozen-lockfile`, `corepack pnpm check`처럼 실행한다. 루트 스크립트는 하위 단계를 `node --run`으로 호출하므로 PATH에 pnpm이 없어도 된다. Node 24.x가 아니면 설치 때 `Unsupported engine` 경고가 나온다.

줄바꿈은 `.gitattributes`가 LF로 고정한다. 이 파일이 추가되기 전에 Windows에서 받은 작업 트리는 변경 사항이 없는 상태에서 `git rm -rq --cached . && git reset -q --hard`로 한 번 다시 체크아웃한다.

```sh
pnpm install --frozen-lockfile
pnpm check
pnpm dev
```

- [작업 화면](http://127.0.0.1:5173/)에서 API 연결과 합성 예시 300 DPI를 확인한다. [학부모 뷰어](http://127.0.0.1:5173/viewer)는 편집기를 불러오지 않는다. 실제 인증과 앨범 데이터는 연결하지 않았다.
- Vite가 `/api` 요청을 [로컬 NestJS](http://127.0.0.1:3000/api/health)로 전달한다. 이 응답은 프로세스 상태만 표시한다. 5173과 3000 포트를 비운 뒤 실행한다. 종료는 Ctrl+C다.
- `pnpm check`는 계획 검증, Biome, TypeScript 빌드, Vite 번들, Node 테스트, 웹 테스트(Vitest), 워커 점검을 실행한다. 웹 테스트는 `apps/web/src` 아래 `*.test.ts(x)`에 둔다. 브라우저 DOM 환경과 컴포넌트 테스트 도구는 UI 스택 결정 뒤에 추가한다. 개별 명령은 `pnpm lint`, `pnpm typecheck`, `pnpm build`, `pnpm test`, `pnpm worker:check`다. DB나 클라우드 계정 없이 실행된다.

## PostgreSQL 연결

Docker Compose v2에서 처음 한 번만 `.env.example`을 루트 `.env`로 복사하고 로컬 전용 `ALBUM_DB_PASSWORD`를 입력한다. 5432가 사용 중이면 `ALBUM_DB_PORT`를 변경한다. 비밀번호는 최초 볼륨 초기화에 쓰이며 이후 환경 파일만 바꿔도 기존 DB 비밀번호는 유지된다.

```sh
pnpm db:up
pnpm db:check
pnpm db:down
```

PostgreSQL 16을 루프백 인터페이스에서 시작하고 `album_dev`에 `SELECT 1`을 실행한다. 종료 후에도 볼륨은 보존한다.

### 마이그레이션

ORM은 Drizzle이다([결정 기록](https://github.com/terviq/album-context/blob/main/decisions/README.md)). 제품 테이블은 [CD-01 검토](https://github.com/terviq/album-context/pull/1)의 해당 구간이 승인된 뒤 기능 이슈에서 추가하며 지금은 마이그레이션이 0건이다.

```sh
pnpm db:generate   # schema.ts 변경에서 apps/api/migrations에 SQL 생성. DB 연결 불필요
pnpm db:migrate    # 커밋된 마이그레이션 전체를 로컬 DB에 적용
```

- 테이블은 소유 모듈의 `apps/api/src/modules/<기능>/schema.ts`에만 선언한다. 다른 모듈의 테이블을 직접 읽거나 쓰지 않는다.
- 마이그레이션은 `pnpm db:generate`로만 만들고 `apps/api/migrations` 전체를 함께 커밋한다. main에 병합된 마이그레이션 파일은 고치지 않고 새 파일로 바꾼다.
- 두 브랜치가 각자 마이그레이션을 추가해 충돌하면 나중에 병합하는 쪽이 자기 마이그레이션 파일과 스냅샷을 지우고 최신 main 위에서 다시 생성한다.
- 적용기는 DB에 기록된 마지막 마이그레이션보다 늦게 만든 파일만 실행한다. 다른 사람의 마이그레이션을 받았거나 자기 것을 다시 생성했으면 `docker compose down -v`로 로컬 볼륨을 지우고 처음부터 적용한다.
- CI는 빈 DB에 전체 마이그레이션을 적용한다. 적용에 실패하는 PR은 병합하지 않는다.

## 기능별 작업 위치

웹은 `apps/web/src/features/<기능>`, 서버는 `apps/api/src/modules/<기능>`을 사용한다. 폴더명은 개발 경로이며 URL이나 DB 테이블명을 결정하지 않는다.

| 역할 | 기능 폴더 | 워커 경로 |
| --- | --- | --- |
| A | F-01 partners · F-02 roster · F-06 review | 승인·권한 확인은 API 책임 |
| B | F-03 photos · F-07 viewer · F-09 transfer | `apps/worker/src/jobs/photos`, `transfer` |
| C | F-04 editor · F-05 preview · F-08 print | `apps/worker/src/jobs/print` |

- 웹은 `app`에서 공통 설정을 연결하고 `pages`에서 기능을 조합한다. TanStack Query에는 서버 조회 결과를, 편집 기능 내부에는 저장 전 작업 상태를 둔다. 보호자 경로는 별도 번들로 유지하며 열람 권한은 서버에서도 확인한다.
- API는 NestJS 단일 앱이다. 새 모듈은 `AppModule`에 연결하고 소유 모듈만 데이터를 변경한다. 복잡한 상태 전이와 외부 I/O는 포트와 어댑터로 분리한다. DB 연결 코드는 `infrastructure/database`에 둔다.
- API의 실패 응답은 전역 필터가 `@album/contracts`의 오류 봉투로 바꾼다. 모듈에서는 `infrastructure/http`의 `ApiError`를 던진다. `HttpModule`을 가져온 앱의 등록된 경로는 Actor가 있어야 하고 로그인 없이 여는 경로에만 `@Public()`을 붙인다. `@Public()` 경로에서는 Actor를 읽지 않는다. 실제 인증 전까지는 가짜 가드를 쓴다. `ALBUM_FAKE_AUTH=1`과 `NODE_ENV=development`(또는 `test`)를 함께 준 채 API를 띄우고 `x-album-dev-actor` 헤더에 Actor JSON을 보낸다. 둘 중 하나라도 다르면 보호된 경로는 401이다. 대상 접근은 저장된 범위를 읽어 `infrastructure/auth`의 `requireGrants`로 확인한다. 범위 밖 대상은 없는 대상과 같이 404로 답한다.
- 워커는 합성 이미지로 Sharp 실행을 확인하고 종료한다. 실제 큐 소비와 전송은 구현 전이다. 향후 업무 변경과 발행 대기 기록은 같은 트랜잭션에 넣고 재전달 시 작업 ID와 상태를 대조한다. 전송 중 DB 잠금을 유지하지 않는다.

## 공통 패키지

| 패키지 | 책임 |
| --- | --- |
| `@album/contracts` | 웹과 API가 함께 검증하는 HTTP 스키마의 정본. 기능별 파일에 두고 `index.ts`가 다시 내보낸다. 현재는 환경 점검 응답과 S1 최소 계약(ID·범위, Actor와 권한 부여, 오류 봉투, 경로 접두, 목록, 사진, 판형)을 포함 |
| `@album/album-document` | 편집 SDK와 독립적인 문서 계산. 현재는 메모리상의 크기와 배치 해상도만 포함 |
| `@album/shared-layout` | 좌표·픽셀·DPI 계산. 중간 계산에서 정수로 반올림하지 않음 |

각 패키지는 `packages/<이름>/src/index.ts`를 공개한다. 앱 간 소스 직접 참조와 웹의 DB 모델 의존을 피한다. `scripts/architecture.test.mjs`가 다음을 검사한다. 선언하지 않은 패키지 이름이나 경로 별칭으로 가져오지 않는다. 기능 폴더(`modules/*`, `features/*`, `jobs/*`)끼리 직접 가져올 때는 상대 폴더의 `index.ts`만 참조한다. 다른 폴더를 거친 간접 참조는 검사하지 않으므로 리뷰에서 확인한다. 공통 패키지는 캔버스 라이브러리를 가져오지 않고, 테스트 외 소스는 `node:` 내장 모듈을 쓰지 않는다. 뷰어 진입점에서 편집기 폴더와 캔버스 라이브러리에 닿지 않는다. 새 내부 의존성은 `workspace:*`와 TypeScript 프로젝트 참조를 함께 추가한다. 공용 계산을 변경하면 웹과 서버, 워커에서 같은 합성 입력으로 검증한다.

편집 SDK는 React-Konva, HTTP 계약의 정본은 `@album/contracts`의 Zod 스키마, ORM은 Drizzle로 정했다([결정 기록](https://github.com/terviq/album-context/blob/main/decisions/README.md)). React-Konva는 편집 기능 이슈에서 추가한다. UI 키트, 인쇄 엔진, 영구 문서 형식은 미정이다. [S0 비교 결과](https://github.com/terviq/album-context/blob/a71e16ab15cbfb84437fec24bd939e1afa3c249a/experiments/S0-results.md)를 참고한다.
