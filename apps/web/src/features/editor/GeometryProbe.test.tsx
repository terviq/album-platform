import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { GeometryProbe } from './GeometryProbe';

test('renders the synthetic sample resolution from the shared calculation', () => {
  expect(renderToStaticMarkup(<GeometryProbe />)).toContain('<strong>300 DPI</strong>');
});
