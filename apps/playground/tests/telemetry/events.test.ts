import { describe, expect, it } from 'vitest';

import {
  IMPORT_ERROR_CODES as CONTRACT_IMPORT_ERROR_CODES,
  validateTelemetryEvent,
} from '@tellplot/collector/contract';

import { IMPORT_ERROR_CODES as PLAYGROUND_IMPORT_ERROR_CODES } from '../../src/import/importErrors';
import {
  chartCreatedProps,
  chartFamilyOf,
  dataUpdatedProps,
  exportFailedProps,
  exportedProps,
  importFailedProps,
  proOpenedProps,
} from '../../src/telemetry/events';

describe('telemetry event property builders', () => {
  it('keeps the import error codes identical to the shared telemetry contract', () => {
    expect([...PLAYGROUND_IMPORT_ERROR_CODES]).toEqual([...CONTRACT_IMPORT_ERROR_CODES]);
  });

  it('maps every playground chart type to a contract chart family', () => {
    expect(chartFamilyOf('waterfall')).toBe('waterfall');
    expect(chartFamilyOf('column')).toBe('categorical');
    expect(chartFamilyOf('bar')).toBe('categorical');
  });

  it('builds chart_created properties from bucketed counts only', () => {
    const props = chartCreatedProps({
      source: 'paste',
      family: 'categorical',
      seriesCount: 2,
      rowCount: 37,
      first: true,
      elapsedMs: 41_500,
    });

    expect(props).toEqual({
      source: 'paste',
      family: 'categorical',
      series: 2,
      rows: '31-100',
      first: true,
      elapsed: '30-60s',
    });
    expect(validateTelemetryEvent({ event: 'chart_created', props }).ok).toBe(true);
  });

  it.each([
    ['zero rows', { seriesCount: 1, rowCount: 0 }],
    ['too many rows', { seriesCount: 1, rowCount: 201 }],
    ['fractional rows', { seriesCount: 1, rowCount: 2.5 }],
    ['zero series', { seriesCount: 0, rowCount: 5 }],
    ['too many series', { seriesCount: 5, rowCount: 5 }],
    ['fractional series', { seriesCount: 1.5, rowCount: 5 }],
  ])('returns null instead of an out-of-contract chart_created for %s', (_name, counts) => {
    expect(
      chartCreatedProps({
        source: 'sample',
        family: 'waterfall',
        first: false,
        elapsedMs: null,
        ...counts,
      }),
    ).toBeNull();
  });

  it('buckets an unknown chart creation time as none', () => {
    expect(
      chartCreatedProps({
        source: 'file',
        family: 'waterfall',
        seriesCount: 1,
        rowCount: 200,
        first: false,
        elapsedMs: null,
      }),
    ).toMatchObject({ rows: '101-200', elapsed: 'none' });
  });

  it('only exposes the scale and transparency of raster exports', () => {
    expect(exportedProps({ format: 'png', scale: 3, transparent: true })).toEqual({
      format: 'png',
      scale: 3,
      transparent: true,
    });
    expect(exportedProps({ format: 'copy', scale: 2, transparent: false })).toEqual({
      format: 'copy',
      scale: 2,
      transparent: false,
    });
    expect(exportedProps({ format: 'svg' })).toEqual({
      format: 'svg',
      scale: 'none',
      transparent: 'none',
    });
    expect(exportedProps({ format: 'file' })).toEqual({
      format: 'file',
      scale: 'none',
      transparent: 'none',
    });
  });

  it('builds the remaining event properties as closed enums', () => {
    const events = [
      { event: 'import_failed', props: importFailedProps('paste', 'AMBIGUOUS_UNIT') },
      { event: 'data_updated', props: dataUpdatedProps('repaste', true) },
      { event: 'export_failed', props: exportFailedProps('copy', 'CLIPBOARD_REJECTED') },
      { event: 'pro_opened', props: proOpenedProps('workbench') },
    ];

    for (const event of events) {
      expect(validateTelemetryEvent(event)).toMatchObject({ ok: true, value: event });
    }
  });
});
