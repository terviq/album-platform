import { placementDpi } from '@album/album-document';

export function GeometryProbe() {
  const dpi = placementDpi({ width: 600, height: 300 }, { width: 50.8, height: 25.4 });
  return (
    <p>
      샘플 배치 해상도 <strong>{dpi} DPI</strong>
    </p>
  );
}
