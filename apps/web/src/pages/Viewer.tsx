import { Health } from '../shared/api/Health';

export default function Viewer() {
  return (
    <main>
      <small>TERVIQ / S0</small>
      <h1>학부모 뷰어 개발 환경</h1>
      <Health />
      <a href="/">작업 화면으로 돌아가기</a>
    </main>
  );
}
