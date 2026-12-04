/**
 * TellPlot 匿名度量 contract：客户端（apps/playground）与接收端（apps/collector）共享的唯一事实源。
 *
 * 约束：本文件只依赖 ES2022 语言能力（由 tsconfig.contract.json 以 `lib: ["ES2022"]` 单独校验），
 * 不得引用 Worker、DOM 或 Node 专属 API，因为浏览器会直接打包它。
 *
 * 事件与属性按 TDR-027-D 与 spec R9：属性只允许枚举值、布尔值或分桶值，不允许自由文本、金额、
 * 标签、序列名称、注释、文件名、图表名称、URL、referrer、User-Agent 或屏幕尺寸。
 * 任何新增事件、属性或枚举值都必须同时改本文件并重新部署接收端，否则接收端会拒绝整批事件。
 */

/** contract 版本；只描述本文件的线上格式，不随 app 版本变化。 */
export const TELEMETRY_CONTRACT_VERSION = 1;

/** 事件端点路径（`POST`）。 */
export const EVENTS_ENDPOINT_PATH = '/v1/events';

/** 请求体 Content-Type。使用 CORS safelisted 类型，`navigator.sendBeacon` 不触发预检。 */
export const EVENTS_CONTENT_TYPE = 'text/plain';

/** 请求体上限（UTF-8 字节）。 */
export const MAX_BODY_BYTES = 4096;

/** 每批事件上限。 */
export const MAX_EVENTS_PER_BATCH = 20;

export const CHART_SOURCES = ['paste', 'sample', 'file'] as const;
export const CHART_FAMILIES = ['waterfall', 'categorical'] as const;
export const SERIES_COUNTS = [1, 2, 3, 4] as const;
export const ROW_BUCKETS = ['1-10', '11-30', '31-100', '101-200'] as const;
export const ELAPSED_BUCKETS = ['<30s', '30-60s', '60-120s', '>120s', 'none'] as const;
export const DATA_UPDATE_MODES = ['panel', 'repaste'] as const;
export const EXPORT_FORMATS = ['png', 'svg', 'copy', 'file'] as const;
export const EXPORT_SCALES = [1, 2, 3, 'none'] as const;
export const EXPORT_TRANSPARENCY = [true, false, 'none'] as const;
export const PRO_PLACEMENTS = ['workbench', 'home'] as const;
const BOOLEAN_VALUES = [true, false] as const;

/**
 * 导入错误码（spec R4）。它同时是 `import_failed.code` 的枚举；
 * `apps/playground/src/import/importErrors.ts` 的错误码必须与此列表一一对应（同序）。
 */
export const IMPORT_ERROR_CODES = [
  // R1 表格文本结构
  'EMPTY_TABLE',
  'UNCLOSED_QUOTE',
  'MALFORMED_QUOTE',
  'BLANK_ROW',
  'TOO_MANY_ROWS',
  'EMPTY_LABEL',
  // R2 单元格数值
  'EMPTY_CELL',
  'UNRECOGNIZED_NUMBER',
  'SCIENTIFIC_NOTATION',
  'INVALID_GROUPING',
  'COMMA_DECIMAL',
  'MULTIPLE_SIGNS',
  'SPREADSHEET_ERROR',
  'AMBIGUOUS_UNIT',
  'UNKNOWN_SUFFIX',
  'FORMAT_CONFLICT',
  'OUT_OF_RANGE',
  // R2 表格层一致性
  'MIXED_PERCENT',
  // R3 表格到图表数据
  'NO_DATA_ROWS',
  'NO_VALUE_COLUMN',
  'WATERFALL_COLUMN_COUNT',
  'TOO_MANY_SERIES',
  'WATERFALL_TOO_FEW_ROWS',
  'INVALID_ROLE',
  'DUPLICATE_LABEL',
  'EMPTY_SERIES_LABEL',
  'DUPLICATE_SERIES_LABEL',
  'ANCHOR_MISMATCH',
  'CHART_VALIDATION_FAILED',
] as const;

/** 导出失败码（`export_failed.code`）。前两项与引擎 `ExportError` 码一致，后两项为复制图片。 */
export const EXPORT_FAILURE_CODES = [
  'EXPORT_FAILED',
  'EXPORT_UNAVAILABLE',
  'CLIPBOARD_UNSUPPORTED',
  'CLIPBOARD_REJECTED',
] as const;

type PropertyValue = string | number | boolean;

/** 每个事件的闭合属性定义：键为全部必填属性，值为允许取值的完整列表。 */
export const EVENT_PROPERTY_SCHEMAS = {
  workbench_opened: {},
  chart_created: {
    source: CHART_SOURCES,
    family: CHART_FAMILIES,
    series: SERIES_COUNTS,
    rows: ROW_BUCKETS,
    first: BOOLEAN_VALUES,
    elapsed: ELAPSED_BUCKETS,
  },
  import_failed: {
    source: CHART_SOURCES,
    code: IMPORT_ERROR_CODES,
  },
  data_updated: {
    mode: DATA_UPDATE_MODES,
    reset: BOOLEAN_VALUES,
  },
  view_edited: {},
  chart_reopened: {},
  exported: {
    format: EXPORT_FORMATS,
    scale: EXPORT_SCALES,
    transparent: EXPORT_TRANSPARENCY,
  },
  export_failed: {
    format: EXPORT_FORMATS,
    code: EXPORT_FAILURE_CODES,
  },
  copy_fallback_shown: {},
  pro_opened: {
    placement: PRO_PLACEMENTS,
  },
  pro_email_submitted: {},
} as const satisfies Readonly<Record<string, Readonly<Record<string, readonly PropertyValue[]>>>>;

type EventSchemas = typeof EVENT_PROPERTY_SCHEMAS;

export type TelemetryEventName = keyof EventSchemas;

export const TELEMETRY_EVENT_NAMES = Object.freeze(
  Object.keys(EVENT_PROPERTY_SCHEMAS) as TelemetryEventName[],
);

/** SC-010 的“使用事件”；只打开页面不算使用。 */
export const USAGE_EVENT_NAMES = Object.freeze([
  'chart_created',
  'data_updated',
  'view_edited',
  'chart_reopened',
  'exported',
] as const satisfies readonly TelemetryEventName[]);

export type TelemetryEventProps<E extends TelemetryEventName> = {
  readonly [K in keyof EventSchemas[E]]: EventSchemas[E][K] extends readonly (infer V)[]
    ? V
    : never;
};

export type TelemetryEvent = {
  [E in TelemetryEventName]: { readonly event: E; readonly props: TelemetryEventProps<E> };
}[TelemetryEventName];

export interface TelemetryBatch {
  /** 浏览器内 `crypto.randomUUID()` 生成的匿名标识（小写 v4 UUID）。 */
  readonly anonymousId: string;
  /** 构建提交短哈希（小写十六进制，7 至 40 位）。 */
  readonly appVersion: string;
  /** 1 至 `MAX_EVENTS_PER_BATCH` 个事件。 */
  readonly events: readonly TelemetryEvent[];
}

export type RowBucket = (typeof ROW_BUCKETS)[number];
export type ElapsedBucket = (typeof ELAPSED_BUCKETS)[number];
export type ImportErrorCode = (typeof IMPORT_ERROR_CODES)[number];
export type ExportFailureCode = (typeof EXPORT_FAILURE_CODES)[number];

export type ValidationReason =
  | 'not_object'
  | 'unknown_field'
  | 'missing_field'
  | 'invalid_value'
  | 'unknown_event'
  | 'no_events'
  | 'too_many_events'
  | 'invalid_anonymous_id'
  | 'invalid_app_version';

export interface ValidationIssue {
  /** 出错位置，如 `events[2].props.scale`；空串表示输入本身。只用于本地诊断，接收端不回显。 */
  readonly path: string;
  readonly reason: ValidationReason;
}

export type ValidationResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly issues: readonly ValidationIssue[] };

const ANONYMOUS_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const APP_VERSION_PATTERN = /^[0-9a-f]{7,40}$/;

export function isAnonymousId(value: unknown): value is string {
  return typeof value === 'string' && ANONYMOUS_ID_PATTERN.test(value);
}

export function isAppVersion(value: unknown): value is string {
  return typeof value === 'string' && APP_VERSION_PATTERN.test(value);
}

function isPlainRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function hasOwn(record: Readonly<Record<string, unknown>>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(record, key);
}

function isEventName(value: unknown): value is TelemetryEventName {
  return typeof value === 'string' && hasOwn(EVENT_PROPERTY_SCHEMAS, value);
}

function joinPath(prefix: string, key: string): string {
  return prefix === '' ? key : `${prefix}.${key}`;
}

function validateEventAt(input: unknown, prefix: string): ValidationResult<TelemetryEvent> {
  if (!isPlainRecord(input)) {
    return { ok: false, issues: [{ path: prefix, reason: 'not_object' }] };
  }
  const issues: ValidationIssue[] = [];
  for (const key of Object.keys(input)) {
    if (key !== 'event' && key !== 'props') {
      issues.push({ path: joinPath(prefix, key), reason: 'unknown_field' });
    }
  }
  const name = input['event'];
  if (!isEventName(name)) {
    issues.push({ path: joinPath(prefix, 'event'), reason: 'unknown_event' });
    return { ok: false, issues };
  }
  const propsPath = joinPath(prefix, 'props');
  if (!hasOwn(input, 'props')) {
    issues.push({ path: propsPath, reason: 'missing_field' });
    return { ok: false, issues };
  }
  const props = input['props'];
  if (!isPlainRecord(props)) {
    issues.push({ path: propsPath, reason: 'not_object' });
    return { ok: false, issues };
  }
  const schema: Readonly<Record<string, readonly PropertyValue[]>> = EVENT_PROPERTY_SCHEMAS[name];
  const copy: Record<string, PropertyValue> = {};
  for (const key of Object.keys(props)) {
    if (!hasOwn(schema, key)) {
      issues.push({ path: `${propsPath}.${key}`, reason: 'unknown_field' });
    }
  }
  for (const [key, allowed] of Object.entries(schema)) {
    if (!hasOwn(props, key)) {
      issues.push({ path: `${propsPath}.${key}`, reason: 'missing_field' });
      continue;
    }
    const value = props[key];
    // `includes` 使用 SameValueZero：数字 2 与字符串 "2"、true 与 "true" 不相等。
    if (
      (typeof value !== 'string' && typeof value !== 'number' && typeof value !== 'boolean') ||
      !allowed.includes(value)
    ) {
      issues.push({ path: `${propsPath}.${key}`, reason: 'invalid_value' });
      continue;
    }
    copy[key] = value;
  }
  if (issues.length > 0) {
    return { ok: false, issues };
  }
  // 运行时已逐键校验为该事件的闭合属性集合。
  return { ok: true, value: { event: name, props: copy } as TelemetryEvent };
}

/** 校验单个事件 `{ event, props }`；成功时返回只含白名单键的新对象。 */
export function validateTelemetryEvent(input: unknown): ValidationResult<TelemetryEvent> {
  return validateEventAt(input, '');
}

const BATCH_KEYS = new Set(['anonymousId', 'appVersion', 'events']);

/** 校验一批事件（接收端请求体解析后的 JSON）；成功时返回只含白名单键的新对象。 */
export function validateTelemetryBatch(input: unknown): ValidationResult<TelemetryBatch> {
  if (!isPlainRecord(input)) {
    return { ok: false, issues: [{ path: '', reason: 'not_object' }] };
  }
  const issues: ValidationIssue[] = [];
  for (const key of Object.keys(input)) {
    if (!BATCH_KEYS.has(key)) {
      issues.push({ path: key, reason: 'unknown_field' });
    }
  }
  const anonymousId = input['anonymousId'];
  if (!isAnonymousId(anonymousId)) {
    issues.push({ path: 'anonymousId', reason: 'invalid_anonymous_id' });
  }
  const appVersion = input['appVersion'];
  if (!isAppVersion(appVersion)) {
    issues.push({ path: 'appVersion', reason: 'invalid_app_version' });
  }
  const events = input['events'];
  const validEvents: TelemetryEvent[] = [];
  if (!Array.isArray(events)) {
    issues.push({
      path: 'events',
      reason: hasOwn(input, 'events') ? 'invalid_value' : 'missing_field',
    });
  } else if (events.length === 0) {
    issues.push({ path: 'events', reason: 'no_events' });
  } else if (events.length > MAX_EVENTS_PER_BATCH) {
    issues.push({ path: 'events', reason: 'too_many_events' });
  } else {
    events.forEach((event: unknown, index) => {
      const result = validateEventAt(event, `events[${index}]`);
      if (result.ok) {
        validEvents.push(result.value);
      } else {
        issues.push(...result.issues);
      }
    });
  }
  if (issues.length > 0 || !isAnonymousId(anonymousId) || !isAppVersion(appVersion)) {
    return { ok: false, issues };
  }
  return { ok: true, value: { anonymousId, appVersion, events: validEvents } };
}

/** 序列化为请求体；只输出 contract 字段。调用方应先用 `utf8ByteLength` 检查是否超过上限。 */
export function serializeTelemetryBatch(batch: TelemetryBatch): string {
  return JSON.stringify({
    anonymousId: batch.anonymousId,
    appVersion: batch.appVersion,
    events: batch.events.map(event => ({ event: event.event, props: event.props })),
  });
}

/** 字符串的 UTF-8 字节数（孤立代理项按替换字符 U+FFFD 计 3 字节，与 `TextEncoder` 一致）。 */
export function utf8ByteLength(text: string): number {
  let bytes = 0;
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    if (code < 0x80) {
      bytes += 1;
    } else if (code < 0x800) {
      bytes += 2;
    } else if (code >= 0xd800 && code <= 0xdbff) {
      const next = text.charCodeAt(index + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        bytes += 4;
        index += 1;
      } else {
        bytes += 3;
      }
    } else {
      bytes += 3;
    }
  }
  return bytes;
}

/** 行数分桶；只接受 1 至 200 的整数（R1 行数上限），其他输入返回 `null`，调用方不应发送。 */
export function bucketRows(rows: number): RowBucket | null {
  if (!Number.isInteger(rows) || rows < 1 || rows > 200) {
    return null;
  }
  if (rows <= 10) return '1-10';
  if (rows <= 30) return '11-30';
  if (rows <= 100) return '31-100';
  return '101-200';
}

/**
 * 耗时分桶（毫秒，半开区间）：[0, 30s) → `<30s`，[30s, 60s) → `30-60s`，[60s, 120s) → `60-120s`，
 * ≥120s → `>120s`；`null`、负数或非有限值 → `none`。
 */
export function bucketElapsed(elapsedMs: number | null): ElapsedBucket {
  if (elapsedMs === null || !Number.isFinite(elapsedMs) || elapsedMs < 0) {
    return 'none';
  }
  if (elapsedMs < 30_000) return '<30s';
  if (elapsedMs < 60_000) return '30-60s';
  if (elapsedMs < 120_000) return '60-120s';
  return '>120s';
}
