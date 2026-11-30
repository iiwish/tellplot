import { EVENTS_ENDPOINT_PATH, MAX_BODY_BYTES, validateTelemetryBatch } from './contract';
import type { D1DatabaseLike } from './d1';
import { buildEventRows, writeEventRows } from './storage';

/** 唯一允许的来源（TDR-027-A）。不接受 `www`、Preview、本地或其他源。 */
export const ALLOWED_ORIGIN = 'https://tellplot.com';

export interface CollectorDependencies {
  readonly db: D1DatabaseLike;
  /** 服务端时钟；只用于计算 `Asia/Shanghai` 日期与 ISO 周。 */
  readonly now: () => Date;
}

export type CollectorErrorCode =
  | 'NOT_FOUND'
  | 'METHOD_NOT_ALLOWED'
  | 'ORIGIN_NOT_ALLOWED'
  | 'UNSUPPORTED_CONTENT_TYPE'
  | 'PAYLOAD_TOO_LARGE'
  | 'INVALID_BODY'
  | 'STORAGE_UNAVAILABLE'
  | 'INTERNAL_ERROR';

const BASE_HEADERS = {
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
} as const;

function corsHeaders(): Record<string, string> {
  return { 'access-control-allow-origin': ALLOWED_ORIGIN, vary: 'Origin' };
}

function errorResponse(
  status: number,
  error: CollectorErrorCode,
  extraHeaders: Record<string, string> = {},
): Response {
  // 响应体只含固定错误码，从不回显请求内容。
  return new Response(JSON.stringify({ error }), {
    status,
    headers: { ...BASE_HEADERS, 'content-type': 'application/json', ...extraHeaders },
  });
}

function isTextPlain(contentType: string | null): boolean {
  if (contentType === null) {
    return false;
  }
  const mediaType = contentType.split(';', 1)[0]?.trim().toLowerCase();
  return mediaType === 'text/plain';
}

type BodyReadResult =
  | { readonly kind: 'ok'; readonly text: string }
  | { readonly kind: 'too_large' }
  | { readonly kind: 'invalid' };

/** 流式读取请求体，超过上限立即停止读取；按 UTF-8 严格解码。 */
async function readBodyWithLimit(request: Request, limit: number): Promise<BodyReadResult> {
  const declared = request.headers.get('content-length');
  if (declared !== null) {
    const length = Number(declared);
    if (!Number.isFinite(length) || length < 0) {
      return { kind: 'invalid' };
    }
    if (length > limit) {
      return { kind: 'too_large' };
    }
  }
  if (request.body === null) {
    return { kind: 'invalid' };
  }
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) {
      break;
    }
    total += value.byteLength;
    if (total > limit) {
      await reader.cancel();
      return { kind: 'too_large' };
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  try {
    return { kind: 'ok', text: new TextDecoder('utf-8', { fatal: true }).decode(bytes) };
  } catch {
    return { kind: 'invalid' };
  }
}

function parseJson(
  text: string,
): { readonly ok: true; readonly value: unknown } | { readonly ok: false } {
  try {
    return { ok: true, value: JSON.parse(text) as unknown };
  } catch {
    // V8 的 JSON 错误消息会包含输入片段，因此只返回失败标记，不保留或记录错误对象。
    return { ok: false };
  }
}

async function handleEvents(request: Request, deps: CollectorDependencies): Promise<Response> {
  const body = await readBodyWithLimit(request, MAX_BODY_BYTES);
  if (body.kind === 'too_large') {
    return errorResponse(413, 'PAYLOAD_TOO_LARGE', corsHeaders());
  }
  if (body.kind === 'invalid') {
    return errorResponse(400, 'INVALID_BODY', corsHeaders());
  }
  const parsed = parseJson(body.text);
  if (!parsed.ok) {
    return errorResponse(400, 'INVALID_BODY', corsHeaders());
  }
  const batch = validateTelemetryBatch(parsed.value);
  if (!batch.ok) {
    return errorResponse(400, 'INVALID_BODY', corsHeaders());
  }
  const rows = buildEventRows(batch.value, deps.now());
  try {
    await writeEventRows(deps.db, rows);
  } catch {
    // 不记录错误：D1 错误消息可能包含绑定参数。
    return errorResponse(503, 'STORAGE_UNAVAILABLE', corsHeaders());
  }
  return new Response(null, { status: 204, headers: { ...BASE_HEADERS, ...corsHeaders() } });
}

function handlePreflight(request: Request): Response {
  if (request.headers.get('origin') !== ALLOWED_ORIGIN) {
    return errorResponse(403, 'ORIGIN_NOT_ALLOWED');
  }
  return new Response(null, {
    status: 204,
    headers: {
      ...BASE_HEADERS,
      ...corsHeaders(),
      'access-control-allow-methods': 'POST',
      'access-control-allow-headers': 'Content-Type',
      'access-control-max-age': '86400',
    },
  });
}

async function route(request: Request, deps: CollectorDependencies): Promise<Response> {
  const url = new URL(request.url);
  if (url.pathname !== EVENTS_ENDPOINT_PATH) {
    return errorResponse(404, 'NOT_FOUND');
  }
  if (request.method === 'OPTIONS') {
    return handlePreflight(request);
  }
  if (request.method !== 'POST') {
    return errorResponse(405, 'METHOD_NOT_ALLOWED', { allow: 'POST, OPTIONS' });
  }
  if (request.headers.get('origin') !== ALLOWED_ORIGIN) {
    return errorResponse(403, 'ORIGIN_NOT_ALLOWED');
  }
  if (!isTextPlain(request.headers.get('content-type'))) {
    return errorResponse(415, 'UNSUPPORTED_CONTENT_TYPE', corsHeaders());
  }
  return handleEvents(request, deps);
}

/**
 * 接收端请求处理：`Request` → `Response` 的纯函数，D1 与时钟以依赖注入。
 *
 * 隐私约束：只读取 `Origin`、`Content-Type`、`Content-Length` 与请求体；不读取、不保存 IP、
 * User-Agent、referrer、cookie 或其他请求头；不写任何日志。
 */
export async function handleCollectorRequest(
  request: Request,
  deps: CollectorDependencies,
): Promise<Response> {
  try {
    return await route(request, deps);
  } catch {
    // 兜底：未捕获异常会被 Workers 运行时记录，可能带出请求内容，因此在此吞掉且不记录。
    return errorResponse(500, 'INTERNAL_ERROR');
  }
}
