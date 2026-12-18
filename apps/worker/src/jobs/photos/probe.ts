import sharp from 'sharp';

// Only a synthetic in-memory image. Does not consume any jobs.
export async function checkImageRuntime() {
  const pixels = await sharp({
    create: { width: 24, height: 16, channels: 3, background: '#40604f' },
  })
    .resize(12)
    .webp()
    .toBuffer();
  const { width, height, format } = await sharp(pixels).metadata();
  if (format !== 'webp' || width !== 12 || height !== 8) {
    throw new Error('Unexpected WebP output');
  }
}
