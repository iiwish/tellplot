import { describe, expect, it } from 'vitest';

import type { ImportErrorCode } from '../../src/import/importErrors';
import {
  exactDecimalSum,
  parseNumberText,
  shiftDecimal,
  type NumberForm,
  type NumberUnit,
} from '../../src/import/numberText';

interface Accepted {
  readonly raw: string;
  readonly value: number;
  readonly decimal: string;
  readonly form?: NumberForm;
  readonly unit?: NumberUnit | null;
}

function expectAccepted(cases: readonly Accepted[]): void {
  for (const entry of cases) {
    const result = parseNumberText(entry.raw);
    expect(result, JSON.stringify(entry.raw)).toEqual({
      ok: true,
      value: entry.value,
      decimal: entry.decimal,
      form: entry.form ?? 'plain',
      unit: entry.unit ?? null,
    });
  }
}

function expectRejected(cases: readonly (readonly [string, ImportErrorCode])[]): void {
  for (const [raw, code] of cases) {
    expect(parseNumberText(raw), JSON.stringify(raw)).toEqual({ ok: false, code });
  }
}

describe('parseNumberText R2.1 basic numbers', () => {
  it('accepts integers, decimals and thousands grouping', () => {
    expectAccepted([
      { raw: '0', value: 0, decimal: '0' },
      { raw: '42', value: 42, decimal: '42' },
      { raw: '007', value: 7, decimal: '7' },
      { raw: '1234567', value: 1234567, decimal: '1234567' },
      { raw: '1,234', value: 1234, decimal: '1234' },
      { raw: '12,345,678.25', value: 12345678.25, decimal: '12345678.25' },
      { raw: '0.1', value: 0.1, decimal: '0.1' },
      { raw: '3.50', value: 3.5, decimal: '3.50' },
      { raw: '9,007,199,254,740,991', value: 9007199254740991, decimal: '9007199254740991' },
    ]);
  });

  it('trims ASCII whitespace, NBSP and ideographic space', () => {
    expectAccepted([
      { raw: '  12 ', value: 12, decimal: '12' },
      { raw: '\t12\r\n', value: 12, decimal: '12' },
      { raw: ' 12 ', value: 12, decimal: '12' },
      { raw: '　12　', value: 12, decimal: '12' },
    ]);
  });

  it('accepts one sign of each supported kind and parenthesized negatives', () => {
    expectAccepted([
      { raw: '+12', value: 12, decimal: '12' },
      { raw: '-12', value: -12, decimal: '-12' },
      { raw: '−12.5', value: -12.5, decimal: '-12.5' },
      { raw: '－1,234', value: -1234, decimal: '-1234' },
      { raw: '(1,234.5)', value: -1234.5, decimal: '-1234.5' },
    ]);
  });

  it('strips the five currency prefixes with the sign before or after them', () => {
    expectAccepted([
      { raw: '¥1,234', value: 1234, decimal: '1234' },
      { raw: '￥1,234', value: 1234, decimal: '1234' },
      { raw: '$1,234', value: 1234, decimal: '1234' },
      { raw: '€1,234', value: 1234, decimal: '1234' },
      { raw: '£1,234', value: 1234, decimal: '1234' },
      { raw: '-¥1,234', value: -1234, decimal: '-1234' },
      { raw: '¥-1,234', value: -1234, decimal: '-1234' },
      { raw: '+$5', value: 5, decimal: '5' },
      { raw: '(¥1,234)', value: -1234, decimal: '-1234' },
    ]);
  });

  it('normalizes negative zero to zero', () => {
    const results = ['-0', '(0)', '-0.00', '−0'].map(raw => parseNumberText(raw));
    for (const result of results) {
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(Object.is(result.value, -0)).toBe(false);
        expect(result.value).toBe(0);
        expect(result.decimal.startsWith('-')).toBe(false);
      }
    }
    expect(parseNumberText('-0.00')).toMatchObject({ decimal: '0.00' });
  });

  it('accepts accounting-format spaces around the currency prefix and parentheses', () => {
    expectAccepted([
      { raw: '¥ 1,234', value: 1234, decimal: '1234' },
      { raw: ' $   1,234.00 ', value: 1234, decimal: '1234.00' },
      { raw: '¥ (1,234.00)', value: -1234, decimal: '-1234.00' },
      { raw: '$  (1,234.50)', value: -1234.5, decimal: '-1234.50' },
      { raw: '¥ -5', value: -5, decimal: '-5' },
      { raw: '- ¥ 5', value: -5, decimal: '-5' },
      { raw: '¥　1,234', value: 1234, decimal: '1234' },
      { raw: '( 1,234 )', value: -1234, decimal: '-1234' },
      { raw: '( ¥ 1,234 )', value: -1234, decimal: '-1234' },
    ]);
  });

  it('still rejects spaces inside the number body and other loose forms', () => {
    expectRejected([
      ['1 234', 'UNKNOWN_SUFFIX'],
      ['1, 234', 'INVALID_GROUPING'],
      ['- 5', 'UNRECOGNIZED_NUMBER'],
      ['¥ - 5', 'UNRECOGNIZED_NUMBER'],
      ['-¥ (5)', 'UNRECOGNIZED_NUMBER'],
      ['¥ (¥5)', 'UNRECOGNIZED_NUMBER'],
      ['¥ (5) 万', 'UNRECOGNIZED_NUMBER'],
    ]);
  });
});

describe('parseNumberText R2.2 dash zero', () => {
  it('reads a single dash, em dash or en dash as zero', () => {
    expectAccepted([
      { raw: '-', value: 0, decimal: '0', form: 'dashZero' },
      { raw: ' - ', value: 0, decimal: '0', form: 'dashZero' },
      { raw: '—', value: 0, decimal: '0', form: 'dashZero' },
      { raw: '–', value: 0, decimal: '0', form: 'dashZero' },
      { raw: '¥ -', value: 0, decimal: '0', form: 'dashZero' },
      { raw: ' ¥ -   ', value: 0, decimal: '0', form: 'dashZero' },
      { raw: '$-', value: 0, decimal: '0', form: 'dashZero' },
      { raw: '￥　—', value: 0, decimal: '0', form: 'dashZero' },
    ]);
  });

  it('rejects truly empty cells instead of treating them as zero', () => {
    expectRejected([
      ['', 'EMPTY_CELL'],
      ['   ', 'EMPTY_CELL'],
      [' 　\t', 'EMPTY_CELL'],
    ]);
  });

  it('rejects other dash-like texts', () => {
    expectRejected([
      ['−', 'UNRECOGNIZED_NUMBER'],
      ['－', 'UNRECOGNIZED_NUMBER'],
      ['+', 'UNRECOGNIZED_NUMBER'],
      ['--', 'UNRECOGNIZED_NUMBER'],
      ['- -', 'UNRECOGNIZED_NUMBER'],
      ['-x', 'UNRECOGNIZED_NUMBER'],
      ['¥¥-', 'UNRECOGNIZED_NUMBER'],
    ]);
  });
});

describe('parseNumberText R2.3 percentages', () => {
  it('returns the surface number without dividing by 100', () => {
    expectAccepted([
      { raw: '12.5%', value: 12.5, decimal: '12.5', form: 'percent' },
      { raw: '(3.2%)', value: -3.2, decimal: '-3.2', form: 'percent' },
      { raw: '-0.5%', value: -0.5, decimal: '-0.5', form: 'percent' },
      { raw: '12.5％', value: 12.5, decimal: '12.5', form: 'percent' },
      { raw: '0%', value: 0, decimal: '0', form: 'percent' },
      { raw: '12 %', value: 12, decimal: '12', form: 'percent' },
      { raw: '(3.2 %)', value: -3.2, decimal: '-3.2', form: 'percent' },
      { raw: '( 3.2 ％ )', value: -3.2, decimal: '-3.2', form: 'percent' },
    ]);
  });

  it('rejects percentages combined with currency or units', () => {
    expectRejected([
      ['¥12%', 'FORMAT_CONFLICT'],
      ['¥ 12 %', 'FORMAT_CONFLICT'],
      ['5万%', 'FORMAT_CONFLICT'],
      ['5 万 %', 'FORMAT_CONFLICT'],
      ['12元%', 'FORMAT_CONFLICT'],
    ]);
  });
});

describe('parseNumberText R2.4 quantity units', () => {
  it('accepts the unambiguous units and keeps the surface number', () => {
    expectAccepted([
      { raw: '3千', value: 3, decimal: '3', unit: '千' },
      { raw: '12.5万', value: 12.5, decimal: '12.5', unit: '万' },
      { raw: '2百万', value: 2, decimal: '2', unit: '百万' },
      { raw: '1.5千万', value: 1.5, decimal: '1.5', unit: '千万' },
      { raw: '3亿', value: 3, decimal: '3', unit: '亿' },
      { raw: '3.3K', value: 3.3, decimal: '3.3', unit: 'K' },
      { raw: '3.3k', value: 3.3, decimal: '3.3', unit: 'K' },
      { raw: '12.5 万', value: 12.5, decimal: '12.5', unit: '万' },
      { raw: '1,250 K', value: 1250, decimal: '1250', unit: 'K' },
      { raw: '¥12.5万', value: 12.5, decimal: '12.5', unit: '万' },
      { raw: '(3万)', value: -3, decimal: '-3', unit: '万' },
      { raw: '-¥3K', value: -3, decimal: '-3', unit: 'K' },
    ]);
  });

  it('strips the currency suffix 元 after numbers and Chinese units', () => {
    expectAccepted([
      { raw: '12元', value: 12, decimal: '12' },
      { raw: '12.5万元', value: 12.5, decimal: '12.5', unit: '万' },
      { raw: '3亿元', value: 3, decimal: '3', unit: '亿' },
      { raw: '(3万元)', value: -3, decimal: '-3', unit: '万' },
      { raw: '12 元', value: 12, decimal: '12' },
      { raw: '12.5 万 元', value: 12.5, decimal: '12.5', unit: '万' },
      { raw: '12.5万　元', value: 12.5, decimal: '12.5', unit: '万' },
    ]);
  });

  it('rejects ambiguous units', () => {
    expectRejected(
      ['5M', '5m', '5MM', '5mm', '5B', '5b', '5bn', '5Bn', '5BN', '¥5 M'].map(
        raw => [raw, 'AMBIGUOUS_UNIT'] as const,
      ),
    );
  });

  it('rejects conflicts and unknown suffixes', () => {
    expectRejected([
      ['¥12元', 'FORMAT_CONFLICT'],
      ['¥ 12 元', 'FORMAT_CONFLICT'],
      ['12K 元', 'UNKNOWN_SUFFIX'],
      ['12美元', 'UNKNOWN_SUFFIX'],
      ['12万亿', 'UNKNOWN_SUFFIX'],
      ['12T', 'UNKNOWN_SUFFIX'],
      ['12pcs', 'UNKNOWN_SUFFIX'],
      ['12K元', 'UNKNOWN_SUFFIX'],
      ['12万)', 'UNKNOWN_SUFFIX'],
      ['(3)万', 'UNRECOGNIZED_NUMBER'],
    ]);
  });
});

describe('parseNumberText R2.5 rejected formats', () => {
  it('rejects scientific notation', () => {
    expectRejected([
      ['1.2E+05', 'SCIENTIFIC_NOTATION'],
      ['3e5', 'SCIENTIFIC_NOTATION'],
      ['-1,200E-3', 'SCIENTIFIC_NOTATION'],
    ]);
  });

  it('rejects irregular grouping and comma decimals', () => {
    expectRejected([
      ['1,23', 'INVALID_GROUPING'],
      ['12,3456', 'INVALID_GROUPING'],
      ['1,2345,678', 'INVALID_GROUPING'],
      ['1234,567', 'INVALID_GROUPING'],
      ['1,5', 'COMMA_DECIMAL'],
      ['1.234,56', 'COMMA_DECIMAL'],
    ]);
  });

  it('rejects multiple signs and signs combined with parentheses', () => {
    expectRejected([
      ['--5', 'MULTIPLE_SIGNS'],
      ['+-5', 'MULTIPLE_SIGNS'],
      ['-¥-5', 'MULTIPLE_SIGNS'],
      ['(-5)', 'MULTIPLE_SIGNS'],
      ['-(5)', 'UNRECOGNIZED_NUMBER'],
    ]);
  });

  it('rejects the spreadsheet error values', () => {
    expectRejected(
      ['#N/A', '#DIV/0!', '#VALUE!', '#REF!', '#NAME?', '#NUM!', '#NULL!', '#n/a'].map(
        raw => [raw, 'SPREADSHEET_ERROR'] as const,
      ),
    );
  });

  it('rejects values beyond the safe integer range', () => {
    expectRejected([
      ['9007199254740992', 'OUT_OF_RANGE'],
      ['-9,007,199,254,740,993', 'OUT_OF_RANGE'],
      [`1${'0'.repeat(400)}`, 'OUT_OF_RANGE'],
    ]);
  });

  it('rejects other unparseable texts', () => {
    expectRejected([
      ['abc', 'UNRECOGNIZED_NUMBER'],
      ['.5', 'UNRECOGNIZED_NUMBER'],
      ['5.', 'UNRECOGNIZED_NUMBER'],
      ['1.2.3', 'UNRECOGNIZED_NUMBER'],
      ['１２', 'UNRECOGNIZED_NUMBER'],
      ['(12', 'UNRECOGNIZED_NUMBER'],
    ]);
  });
});

describe('shiftDecimal', () => {
  it('moves the decimal point without floating-point multiplication', () => {
    expect(shiftDecimal('1.1', 4)).toBe('11000');
    expect(shiftDecimal('0.07', 4)).toBe('700');
    expect(shiftDecimal('12.345678', 8)).toBe('1234567800');
    expect(shiftDecimal('3.3', 3)).toBe('3300');
    expect(shiftDecimal('1.23456', 4)).toBe('12345.6');
    expect(shiftDecimal('-0.5', 3)).toBe('-500');
    expect(shiftDecimal('0', 8)).toBe('0');
    expect(shiftDecimal('0.00', 4)).toBe('0');
    expect(shiftDecimal('12', 0)).toBe('12');
  });

  it('matches Number() of the directly typed base value', () => {
    const pairs = [
      ['1.1', 4, '11000'],
      ['0.07', 4, '700'],
      ['12.345678', 8, '1234567800'],
      ['3.3', 3, '3300'],
      ['0.123456789', 4, '1234.56789'],
    ] as const;
    for (const [decimal, exponent, base] of pairs) {
      expect(Number(shiftDecimal(decimal, exponent))).toBe(Number(base));
    }
    // Floating-point multiplication is exactly what the decimal shift avoids.
    expect(0.07 * 10_000).not.toBe(700);
  });

  it('rejects invalid input', () => {
    expect(() => shiftDecimal('1,000', 3)).toThrow(RangeError);
    expect(() => shiftDecimal('1', -1)).toThrow(RangeError);
    expect(() => shiftDecimal('1', 1.5)).toThrow(RangeError);
  });
});

describe('exactDecimalSum', () => {
  it('sums decimal texts exactly at the largest fraction width', () => {
    expect(exactDecimalSum(['0.1', '0.2'])).toBe('0.3');
    expect(exactDecimalSum(['1.5', '2.50'])).toBe('4.00');
    expect(exactDecimalSum(['100', '-0.25', '20'])).toBe('119.75');
    expect(exactDecimalSum(['-1', '1'])).toBe('0');
    expect(exactDecimalSum(['-1.0', '0.5'])).toBe('-0.5');
    expect(exactDecimalSum(['-0.05', '0.05'])).toBe('0.00');
    expect(exactDecimalSum([])).toBe('0');
    expect(exactDecimalSum(['9007199254740991', '1'])).toBe('9007199254740992');
  });

  it('rejects invalid decimal text', () => {
    expect(() => exactDecimalSum(['1e5'])).toThrow(RangeError);
  });
});
