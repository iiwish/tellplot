import { describe, expect, it } from 'vitest';

import { addDays, isoWeekOfDay, shanghaiDay } from '../src/calendar';

describe('shanghaiDay', () => {
  it('uses Asia/Shanghai (UTC+8) natural days', () => {
    expect(shanghaiDay(new Date('2026-12-31T15:59:59.999Z'))).toBe('2026-12-31');
    expect(shanghaiDay(new Date('2026-12-31T16:00:00.000Z'))).toBe('2027-01-01');
    expect(shanghaiDay(new Date('2026-11-29T16:30:00.000Z'))).toBe('2026-11-30');
  });

  it('matches Intl for Asia/Shanghai across a year of samples', () => {
    const format = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Shanghai',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    for (let hour = 0; hour < 24 * 366; hour += 7) {
      const date = new Date(Date.UTC(2026, 0, 1) + hour * 3_600_000);
      expect(shanghaiDay(date)).toBe(format.format(date));
    }
  });
});

describe('isoWeekOfDay', () => {
  it.each([
    ['2026-11-30', '2026-W49'],
    ['2026-12-06', '2026-W49'],
    ['2026-12-07', '2026-W50'],
    ['2026-01-01', '2026-W01'],
    ['2025-12-29', '2026-W01'],
    ['2025-12-28', '2025-W52'],
    ['2026-12-31', '2026-W53'],
    ['2027-01-03', '2026-W53'],
    ['2027-01-04', '2027-W01'],
    ['2021-01-03', '2020-W53'],
    ['2024-12-30', '2025-W01'],
  ])('%s is in %s', (day, week) => {
    expect(isoWeekOfDay(day)).toBe(week);
  });
});

describe('addDays', () => {
  it('moves across month and year boundaries', () => {
    expect(addDays('2026-11-30', -180)).toBe('2026-06-03');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2028-03-01', -1)).toBe('2028-02-29');
  });
});
