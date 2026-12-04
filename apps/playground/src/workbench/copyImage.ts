type ClipboardItemConstructor = new (items: Record<string, Promise<Blob>>) => unknown;

interface ClipboardWriter {
  write(items: unknown[]): Promise<void>;
}

/** The browser capabilities used to copy an image; injectable for tests. */
export interface ClipboardEnvironment {
  readonly ClipboardItem: ClipboardItemConstructor | undefined;
  readonly clipboard: ClipboardWriter | undefined;
}

export type CopyImageOutcome =
  { readonly ok: true } | { readonly ok: false; readonly reason: 'unsupported' | 'rejected' };

export function browserClipboardEnvironment(): ClipboardEnvironment {
  const constructor: unknown = Reflect.get(globalThis, 'ClipboardItem');
  const clipboard =
    typeof navigator === 'undefined' ? undefined : (navigator.clipboard as Clipboard | undefined);
  return {
    ClipboardItem:
      typeof constructor === 'function' ? (constructor as ClipboardItemConstructor) : undefined,
    clipboard:
      clipboard !== undefined && typeof clipboard.write === 'function'
        ? { write: items => clipboard.write(items as ClipboardItem[]) }
        : undefined,
  };
}

/**
 * Writes a PNG to the system clipboard (TDR-027-E). Must be called synchronously inside the click
 * handler: the `ClipboardItem` is built at once with the still-pending PNG promise, which Safari
 * requires to keep the user activation. Never throws; failure means the fallback panel is shown.
 */
export function writePngToClipboard(
  png: Promise<Blob>,
  environment: ClipboardEnvironment = browserClipboardEnvironment(),
): Promise<CopyImageOutcome> {
  const { ClipboardItem: Item, clipboard } = environment;
  if (Item === undefined || clipboard === undefined) {
    return Promise.resolve({ ok: false, reason: 'unsupported' });
  }
  let pending: Promise<void>;
  try {
    pending = clipboard.write([new Item({ 'image/png': png })]);
  } catch {
    return Promise.resolve({ ok: false, reason: 'rejected' });
  }
  return pending.then(
    (): CopyImageOutcome => ({ ok: true }),
    (): CopyImageOutcome => ({ ok: false, reason: 'rejected' }),
  );
}
