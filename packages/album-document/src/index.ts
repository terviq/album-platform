import { effectiveDpi } from '@album/shared-layout';

// In-memory geometry only. No persistence format or editor SDK dependency.
export type Size = Readonly<{ width: number; height: number }>;

export function placementDpi(croppedPixels: Size, printedMm: Size) {
  return Math.min(
    effectiveDpi(croppedPixels.width, printedMm.width),
    effectiveDpi(croppedPixels.height, printedMm.height),
  );
}
