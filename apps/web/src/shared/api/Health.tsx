import { HealthResponse } from '@album/contracts';
import { useQuery } from '@tanstack/react-query';

export function Health() {
  const query = useQuery({
    queryKey: ['health'],
    async queryFn({ signal }) {
      const response = await fetch('/api/health', { signal });
      if (!response.ok) throw new Error('API unavailable');
      return HealthResponse.parse(await response.json());
    },
    retry: 1,
  });
  if (query.isError) {
    return (
      <p role="alert">
        API에 연결할 수 없습니다.{' '}
        <button type="button" onClick={() => query.refetch()}>
          다시 시도
        </button>
      </p>
    );
  }
  return <p role="status">{query.isPending ? 'API 연결 확인 중…' : 'API 연결 정상'}</p>;
}
