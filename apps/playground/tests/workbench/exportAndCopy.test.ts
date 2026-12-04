import { describe, expect, it } from 'vitest';

import { writePngToClipboard, type ClipboardEnvironment } from '../../src/workbench/copyImage';
import {
  chartFileName,
  copyImageExportOptions,
  DEFAULT_EXPORT_SETTINGS,
  imageExportOptions,
} from '../../src/workbench/exportSettings';

describe('export settings', () => {
  it('defaults PNG to 2x with a white background and names the file after the chart', () => {
    expect(imageExportOptions('png', DEFAULT_EXPORT_SETTINGS, ' 利润桥 ')).toEqual({
      format: 'png',
      filename: '利润桥',
      pixelRatio: 2,
      background: '#ffffff',
    });
    expect(chartFileName(undefined)).toBe('TellPlot 图表');
  });

  it('omits the background for transparent PNG and keeps SVG white', () => {
    const transparent = imageExportOptions('png', { scale: 3, transparent: true }, 'A');
    expect(transparent).toEqual({ format: 'png', filename: 'A', pixelRatio: 3 });
    expect(imageExportOptions('svg', { scale: 3, transparent: true }, 'A')).toEqual({
      format: 'svg',
      filename: 'A',
      background: '#ffffff',
    });
  });

  it('copies a white 2x PNG regardless of download settings', () => {
    expect(copyImageExportOptions('A')).toMatchObject({ pixelRatio: 2, background: '#ffffff' });
  });
});

describe('copy image', () => {
  const blob = Promise.resolve(new Blob(['png'], { type: 'image/png' }));

  it('constructs the ClipboardItem synchronously with the pending PNG promise', async () => {
    const written: unknown[] = [];
    class FakeItem {
      constructor(readonly items: Record<string, Promise<Blob>>) {}
    }
    const environment: ClipboardEnvironment = {
      ClipboardItem: FakeItem,
      clipboard: {
        write: items => {
          written.push(...items);
          return Promise.resolve();
        },
      },
    };
    const outcome = writePngToClipboard(blob, environment);
    expect(written).toHaveLength(1);
    expect((written[0] as FakeItem).items['image/png']).toBe(blob);
    await expect(outcome).resolves.toEqual({ ok: true });
  });

  it('reports unsupported when ClipboardItem or clipboard.write is missing', async () => {
    await expect(
      writePngToClipboard(blob, { ClipboardItem: undefined, clipboard: undefined }),
    ).resolves.toEqual({ ok: false, reason: 'unsupported' });
  });

  it('reports rejected when the write is denied or throws', async () => {
    class FakeItem {
      constructor(readonly items: Record<string, Promise<Blob>>) {}
    }
    await expect(
      writePngToClipboard(blob, {
        ClipboardItem: FakeItem,
        clipboard: { write: () => Promise.reject(new Error('NotAllowedError')) },
      }),
    ).resolves.toEqual({ ok: false, reason: 'rejected' });
    await expect(
      writePngToClipboard(blob, {
        ClipboardItem: FakeItem,
        clipboard: {
          write: () => {
            throw new Error('sync');
          },
        },
      }),
    ).resolves.toEqual({ ok: false, reason: 'rejected' });
  });
});
