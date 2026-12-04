import type { ImportErrorCode } from './importErrors';

/** How a cell expressed its number (spec R2). */
export type NumberForm = 'plain' | 'dashZero' | 'percent';

/** Quantity units accepted by spec R2.4; `k` is normalized to `K`. */
export type NumberUnit = '千' | '万' | '百万' | '千万' | '亿' | 'K';

/** Power of ten for each accepted quantity unit. */
export const NUMBER_UNIT_EXPONENTS: Readonly<Record<NumberUnit, number>> = {
  千: 3,
  万: 4,
  百万: 6,
  千万: 7,
  亿: 8,
  K: 3,
};

export interface NumberParseSuccess {
  readonly ok: true;
  /** Surface number obtained by one `Number()` call on {@link decimal}. */
  readonly value: number;
  /** Normalized decimal text: optional `-`, digits without separators, optional fraction. */
  readonly decimal: string;
  readonly form: NumberForm;
  readonly unit: NumberUnit | null;
}

export interface NumberParseFailure {
  readonly ok: false;
  readonly code: ImportErrorCode;
}

export type NumberParseResult = NumberParseSuccess | NumberParseFailure;

const SPACE_CLASS = '\\t\\n\\v\\f\\r \\u00A0\\u3000';
const EDGE_SPACES = new RegExp(`^[${SPACE_CLASS}]+|[${SPACE_CLASS}]+$`, 'g');
const LEADING_SPACES = new RegExp(`^[${SPACE_CLASS}]+`);
const ONLY_SPACES = new RegExp(`^[${SPACE_CLASS}]*$`);
const DASH_ZERO = new RegExp(`^(?:[¥￥$€£][${SPACE_CLASS}]*)?[-\\u2014\\u2013]$`);
const SPREADSHEET_ERROR =
  /^#(?:N\/A|DIV\/0!|VALUE!|REF!|NAME\?|NUM!|NULL!|SPILL!|CALC!|FIELD!|BLOCKED!|CONNECT!|BUSY!|UNKNOWN!|GETTING_DATA)$/i;
const SCIENTIFIC = /^\d[\d,]*(?:\.\d+)?[eE][+-]?\d+/;
const NUMBER_TOKEN = /^[\d,.]+/;
const VALID_BODY = /^(\d+|\d{1,3}(?:,\d{3})+)(?:\.(\d+))?$/;
const COMMA_DECIMAL = /^(?:\d+,\d|\d{1,3}(?:\.\d{3})+,\d+)$/;
const DECIMAL_TEXT = /^(-?)(\d+)(?:\.(\d+))?$/;

const CURRENCY_PREFIXES: ReadonlySet<string> = new Set(['¥', '￥', '$', '€', '£']);
const SIGNS: Readonly<Record<string, 1 | -1>> = { '+': 1, '-': -1, '−': -1, '－': -1 };
const CHINESE_UNITS: Readonly<Record<string, NumberUnit>> = {
  千: '千',
  万: '万',
  百万: '百万',
  千万: '千万',
  亿: '亿',
};
const LATIN_UNITS: Readonly<Record<string, NumberUnit>> = { K: 'K', k: 'K' };
const AMBIGUOUS_UNITS: ReadonlySet<string> = new Set([
  'M',
  'm',
  'MM',
  'mm',
  'B',
  'b',
  'bn',
  'Bn',
  'BN',
]);
const PERCENT_SIGNS: ReadonlySet<string> = new Set(['%', '％']);

function failure(code: ImportErrorCode): NumberParseFailure {
  return { ok: false, code };
}

function ownValue<TValue>(
  record: Readonly<Record<string, TValue>>,
  key: string,
): TValue | undefined {
  return Object.hasOwn(record, key) ? record[key] : undefined;
}

/** Removes ASCII whitespace, NBSP and ideographic spaces from both ends. */
export function trimCellSpaces(text: string): string {
  return text.replace(EDGE_SPACES, '');
}

/** True when a cell is empty after removing the spaces listed in spec R2. */
export function isBlankCell(text: string): boolean {
  return ONLY_SPACES.test(text);
}

type UnitPart =
  | { readonly kind: 'none' }
  | { readonly kind: 'unit'; readonly unit: NumberUnit | null; readonly yuan: boolean }
  | { readonly kind: 'error'; readonly code: ImportErrorCode };

function readUnitPart(suffix: string): UnitPart {
  if (suffix.length === 0) {
    return { kind: 'none' };
  }
  const text = trimCellSpaces(suffix);
  if (text.length === 0) {
    return { kind: 'error', code: 'UNRECOGNIZED_NUMBER' };
  }
  if (text.endsWith('元')) {
    const base = trimCellSpaces(text.slice(0, -1));
    if (base.length === 0) {
      return { kind: 'unit', unit: null, yuan: true };
    }
    const unit = ownValue(CHINESE_UNITS, base);
    return unit === undefined
      ? { kind: 'error', code: 'UNKNOWN_SUFFIX' }
      : { kind: 'unit', unit, yuan: true };
  }
  const unit = ownValue(CHINESE_UNITS, text) ?? ownValue(LATIN_UNITS, text);
  if (unit !== undefined) {
    return { kind: 'unit', unit, yuan: false };
  }
  return { kind: 'error', code: AMBIGUOUS_UNITS.has(text) ? 'AMBIGUOUS_UNIT' : 'UNKNOWN_SUFFIX' };
}

function normalizedDecimal(integerText: string, fraction: string, negative: boolean): string {
  const integer = integerText.replace(/^0+(?=\d)/, '');
  const zero = /^0*$/.test(integer + fraction);
  const sign = negative && !zero ? '-' : '';
  return `${sign}${integer}${fraction.length > 0 ? `.${fraction}` : ''}`;
}

/**
 * Parses one cell's text under spec R2.1 to R2.5 without looking at any other cell.
 * Currency prefixes and the `元` suffix are stripped and never reported.
 */
export function parseNumberText(raw: string): NumberParseResult {
  const text = trimCellSpaces(raw);
  if (text.length === 0) {
    return failure('EMPTY_CELL');
  }
  if (SPREADSHEET_ERROR.test(text)) {
    return failure('SPREADSHEET_ERROR');
  }
  if (DASH_ZERO.test(text)) {
    return { ok: true, value: 0, decimal: '0', form: 'dashZero', unit: null };
  }
  if (!/\d/.test(text)) {
    return failure('UNRECOGNIZED_NUMBER');
  }

  let signCount = 0;
  let negative = false;
  let currency = false;
  /**
   * Reads `sign? (spaces currency spaces sign?)?` from `source`. Spaces are only allowed next to
   * the currency prefix (accounting formats pad it); a bare sign stays tight to what follows.
   */
  const readPrefix = (source: string): number | undefined => {
    let position = 0;
    const readSigns = (): void => {
      for (let sign = ownValue(SIGNS, source.charAt(position)); sign !== undefined;) {
        signCount += 1;
        negative = negative || sign < 0;
        position += 1;
        sign = ownValue(SIGNS, source.charAt(position));
      }
    };
    const skipSpaces = (): void => {
      position += LEADING_SPACES.exec(source.slice(position))?.[0].length ?? 0;
    };
    readSigns();
    const beforeSpaces = position;
    skipSpaces();
    if (CURRENCY_PREFIXES.has(source.charAt(position))) {
      if (currency) {
        return undefined;
      }
      currency = true;
      position += 1;
      skipSpaces();
      readSigns();
    } else {
      position = beforeSpaces;
    }
    return position;
  };

  let rest: string;
  let parenthesized = false;
  const outerEnd = readPrefix(text) ?? 0;
  if (text.charAt(outerEnd) === '(') {
    if (signCount > 0 || !text.endsWith(')') || text.length - outerEnd < 3) {
      return failure('UNRECOGNIZED_NUMBER');
    }
    parenthesized = true;
    negative = true;
    const inner = trimCellSpaces(text.slice(outerEnd + 1, -1));
    const innerEnd = readPrefix(inner);
    if (innerEnd === undefined) {
      return failure('UNRECOGNIZED_NUMBER');
    }
    rest = inner.slice(innerEnd);
  } else {
    rest = text.slice(outerEnd);
  }
  if (signCount > 1 || (signCount > 0 && parenthesized)) {
    return failure('MULTIPLE_SIGNS');
  }

  if (SCIENTIFIC.test(rest)) {
    return failure('SCIENTIFIC_NOTATION');
  }
  const token = NUMBER_TOKEN.exec(rest)?.[0];
  if (token === undefined || !/^\d/.test(token)) {
    return failure('UNRECOGNIZED_NUMBER');
  }
  const body = VALID_BODY.exec(token);
  if (body === null) {
    if (!token.includes(',')) {
      return failure('UNRECOGNIZED_NUMBER');
    }
    return failure(COMMA_DECIMAL.test(token) ? 'COMMA_DECIMAL' : 'INVALID_GROUPING');
  }

  let suffix = rest.slice(token.length);
  let percent = false;
  const lastCharacter = suffix.charAt(suffix.length - 1);
  if (PERCENT_SIGNS.has(lastCharacter)) {
    percent = true;
    suffix = trimCellSpaces(suffix.slice(0, -1));
  }
  const unitPart = readUnitPart(suffix);
  if (unitPart.kind === 'error') {
    return failure(unitPart.code);
  }
  if (percent && (currency || unitPart.kind === 'unit')) {
    return failure('FORMAT_CONFLICT');
  }
  if (unitPart.kind === 'unit' && unitPart.yuan && currency) {
    return failure('FORMAT_CONFLICT');
  }

  const integerText = (body[1] ?? '').replaceAll(',', '');
  const decimal = normalizedDecimal(integerText, body[2] ?? '', negative);
  const value = Number(decimal);
  if (!Number.isFinite(value) || Math.abs(value) > Number.MAX_SAFE_INTEGER) {
    return failure('OUT_OF_RANGE');
  }
  return {
    ok: true,
    value: value === 0 ? 0 : value,
    decimal,
    form: percent ? 'percent' : 'plain',
    unit: unitPart.kind === 'unit' ? unitPart.unit : null,
  };
}

interface DecimalParts {
  readonly negative: boolean;
  readonly integer: string;
  readonly fraction: string;
}

function readDecimal(decimal: string): DecimalParts {
  const match = DECIMAL_TEXT.exec(decimal);
  if (match === null) {
    throw new RangeError(`Invalid decimal text: ${decimal}`);
  }
  return { negative: match[1] === '-', integer: match[2] ?? '0', fraction: match[3] ?? '' };
}

/**
 * Multiplies normalized decimal text by 10^exponent by moving the decimal point, so that
 * `Number(shiftDecimal('1.1', 4))` is exactly `Number('11000')`.
 */
export function shiftDecimal(decimal: string, exponent: number): string {
  if (!Number.isSafeInteger(exponent) || exponent < 0) {
    throw new RangeError(`Invalid decimal exponent: ${exponent}`);
  }
  const parts = readDecimal(decimal);
  const digits = `${parts.integer}${parts.fraction.padEnd(exponent, '0')}`;
  const point = parts.integer.length + exponent;
  return normalizedDecimal(digits.slice(0, point), digits.slice(point), parts.negative);
}

/**
 * Adds decimal texts exactly with `BigInt` after aligning them to the largest fraction width.
 * The result keeps that width so that copying it back passes the waterfall anchor check.
 */
export function exactDecimalSum(decimals: readonly string[]): string {
  const parts = decimals.map(readDecimal);
  const scale = parts.reduce((width, part) => Math.max(width, part.fraction.length), 0);
  let total = 0n;
  for (const part of parts) {
    const scaled = BigInt(`${part.integer}${part.fraction.padEnd(scale, '0')}`);
    total += part.negative ? -scaled : scaled;
  }
  const negative = total < 0n;
  const digits = (negative ? -total : total).toString().padStart(scale + 1, '0');
  const integer = digits.slice(0, digits.length - scale);
  const fraction = digits.slice(digits.length - scale);
  return normalizedDecimal(integer, fraction, negative);
}
