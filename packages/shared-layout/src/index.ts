const MM_PER_INCH = 25.4;

function positive(value: number) {
  if (!Number.isFinite(value) || value <= 0) throw new RangeError('Expected a positive length');
  return value;
}

// Keep fractional coordinates until the renderer chooses a pixel boundary.
export function millimetersToPixels(mm: number, dpi: number) {
  if (!Number.isFinite(mm)) throw new RangeError('Invalid coordinate');
  return (mm / MM_PER_INCH) * positive(dpi);
}

export function effectiveDpi(sourcePixels: number, printMillimeters: number) {
  return positive(sourcePixels) / (positive(printMillimeters) / MM_PER_INCH);
}
