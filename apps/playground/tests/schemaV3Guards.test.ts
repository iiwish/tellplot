import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const workbenchSource = readFileSync(
  new URL('../src/workbench/OnlineWorkbench.tsx', import.meta.url),
  'utf8',
);
const workbenchConfigSource = readFileSync(
  new URL('../src/workbench/composeConfig.ts', import.meta.url),
  'utf8',
);
const showcaseConfigSource = readFileSync(
  new URL('../src/showcaseConfig.ts', import.meta.url),
  'utf8',
);

describe('schema 3 playground compile guards', () => {
  it('routes comparison data before the legacy waterfall fallback', () => {
    expect(workbenchConfigSource).toContain("source.schemaVersion === '3.0.0'");
    expect(workbenchConfigSource).toContain('legend: true');
    expect(showcaseConfigSource).toContain("sourceData.schemaVersion === '1.0.0'");
    expect(showcaseConfigSource).toContain("sourceData.dataKind === 'waterfall'");
  });

  it('keeps comparison examples on public entrypoints without a private projector', () => {
    expect(workbenchSource).toContain("from 'tellplot'");
    expect(workbenchSource).not.toContain('projectCategoricalComparison');
    expect(workbenchSource).not.toContain('@tellplot/');
    expect(workbenchConfigSource).toContain("from 'tellplot'");
    expect(workbenchConfigSource).not.toContain('@tellplot/');
  });
});
