import { GeometryProbe } from '../features/editor/GeometryProbe';
import { Health } from '../shared/api/Health';

export default function Studio() {
  return (
    <main>
      <small>TERVIQ / S0</small>
      <h1>앨범 개발 환경</h1>
      <Health />
      <GeometryProbe />
      <a href="/viewer">학부모 뷰어 연결 확인 →</a>
    </main>
  );
}
