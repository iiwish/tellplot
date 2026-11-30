import { Check, Copy, Download, FileDown, Image, LoaderCircle, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { PNG_SCALES, type ExportSettings } from './exportSettings';

const MENU_ITEM_SELECTOR = '[role="menuitem"], [role="menuitemradio"], [role="menuitemcheckbox"]';

export interface ExportMenuProps {
  readonly disabled: boolean;
  readonly busy: boolean;
  readonly settings: ExportSettings;
  readonly reminder: string | null;
  readonly onSettingsChange: (settings: ExportSettings) => void;
  readonly onExportImage: (format: 'svg' | 'png') => void;
  /** Called synchronously from the click so the clipboard write keeps the user activation. */
  readonly onCopyImage: () => void;
  readonly onExportViewSpec: () => void;
}

export function ExportMenu(props: ExportMenuProps): React.JSX.Element {
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const controlRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const { settings } = props;

  useEffect(() => {
    if (!open) {
      return undefined;
    }
    const closeWithKeyboard = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    const closeOutside = (event: PointerEvent): void => {
      if (event.target instanceof Node && !controlRef.current?.contains(event.target)) {
        setOpen(false);
      }
    };
    document.addEventListener('keydown', closeWithKeyboard);
    document.addEventListener('pointerdown', closeOutside);
    window.requestAnimationFrame(() => {
      menuRef.current?.querySelector<HTMLButtonElement>(MENU_ITEM_SELECTOR)?.focus();
    });
    return () => {
      document.removeEventListener('keydown', closeWithKeyboard);
      document.removeEventListener('pointerdown', closeOutside);
    };
  }, [open]);

  const navigate = (event: React.KeyboardEvent<HTMLDivElement>): void => {
    const items = [
      ...(menuRef.current?.querySelectorAll<HTMLButtonElement>(MENU_ITEM_SELECTOR) ?? []),
    ];
    if (items.length === 0) {
      return;
    }
    const current = items.indexOf(document.activeElement as HTMLButtonElement);
    let target: number;
    if (event.key === 'ArrowDown') {
      target = (current + 1) % items.length;
    } else if (event.key === 'ArrowUp') {
      target = (current - 1 + items.length) % items.length;
    } else if (event.key === 'Home') {
      target = 0;
    } else if (event.key === 'End') {
      target = items.length - 1;
    } else {
      return;
    }
    event.preventDefault();
    items[target]?.focus();
  };

  const run = (action: () => void): void => {
    setOpen(false);
    action();
  };

  return (
    <div className="playground-export-control" ref={controlRef}>
      <button
        ref={buttonRef}
        className="playground-tool-button playground-tool-button--primary"
        type="button"
        aria-label="导出"
        aria-haspopup="menu"
        aria-expanded={open}
        disabled={props.disabled || props.busy}
        onClick={() => setOpen(value => !value)}
      >
        {props.busy ? (
          <LoaderCircle className="playground-spin" size={17} aria-hidden="true" />
        ) : (
          <Download size={17} aria-hidden="true" />
        )}
        <span>导出</span>
      </button>
      {open ? (
        <div className="playground-export-popover">
          <div
            className="playground-export-menu"
            ref={menuRef}
            role="menu"
            aria-label="导出格式"
            onKeyDown={navigate}
          >
            <button
              type="button"
              role="menuitem"
              onClick={() => run(() => props.onExportImage('svg'))}
            >
              <Image size={16} aria-hidden="true" />
              <span>SVG 图像</span>
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => run(() => props.onExportImage('png'))}
            >
              <Image size={16} aria-hidden="true" />
              <span>PNG 图像</span>
              <small aria-hidden="true">
                {settings.scale}x{settings.transparent ? ' 透明' : ''}
              </small>
            </button>
            <button type="button" role="menuitem" onClick={() => run(props.onCopyImage)}>
              <Copy size={16} aria-hidden="true" />
              <span>复制图片</span>
            </button>
            <div role="separator" className="playground-export-separator" />
            <div role="group" aria-label="PNG 倍率" className="playground-export-scales">
              {PNG_SCALES.map(scale => (
                <button
                  key={scale}
                  type="button"
                  role="menuitemradio"
                  aria-checked={settings.scale === scale}
                  onClick={() => props.onSettingsChange({ ...settings, scale })}
                >
                  <span>{scale}x</span>
                </button>
              ))}
            </div>
            <button
              type="button"
              role="menuitemcheckbox"
              aria-checked={settings.transparent}
              onClick={() =>
                props.onSettingsChange({ ...settings, transparent: !settings.transparent })
              }
            >
              <span className="playground-export-check" aria-hidden="true">
                {settings.transparent ? <Check size={14} /> : null}
              </span>
              <span>透明背景</span>
            </button>
            <div role="separator" className="playground-export-separator" />
            <button type="button" role="menuitem" onClick={() => run(props.onExportViewSpec)}>
              <FileDown size={16} aria-hidden="true" />
              <span>ViewSpec JSON</span>
            </button>
          </div>
          <p className="playground-export-note">复制图片固定为白底 2x；透明背景只用于下载。</p>
          {props.reminder !== null ? (
            <p className="playground-export-reminder">{props.reminder}</p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

export interface CopyFallbackDialogProps {
  /** Object URL of the copied PNG; created and revoked by the owner. */
  readonly url: string;
  readonly width: number;
  readonly height: number;
  readonly onDownload: () => void;
  readonly onClose: () => void;
}

/** Shown when the clipboard refuses the image: the user can right-click copy or download it. */
export function CopyFallbackDialog(props: CopyFallbackDialogProps): React.JSX.Element {
  const closeRef = useRef<HTMLButtonElement>(null);
  const { onClose } = props;

  useEffect(() => {
    closeRef.current?.focus();
    const closeWithKeyboard = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    document.addEventListener('keydown', closeWithKeyboard);
    return () => document.removeEventListener('keydown', closeWithKeyboard);
  }, [onClose]);

  return (
    <div
      className="playground-copy-fallback"
      role="dialog"
      aria-modal="false"
      aria-label="复制图片"
    >
      <header>
        <strong>浏览器没能直接复制图片</strong>
        <button
          ref={closeRef}
          type="button"
          className="playground-icon-button"
          aria-label="关闭复制图片"
          onClick={onClose}
        >
          <X size={16} aria-hidden="true" />
        </button>
      </header>
      <p>请在下面的图片上点右键，选择“复制图片”；或者下载 PNG 后插入到文档中。</p>
      <img
        src={props.url}
        alt="图表图片（白底 2x PNG）"
        width={Math.round(props.width / 2)}
        height={Math.round(props.height / 2)}
      />
      <div className="playground-data-actions">
        <button
          type="button"
          className="playground-tool-button playground-tool-button--primary"
          onClick={props.onDownload}
        >
          <Download size={15} aria-hidden="true" />
          <span>下载 PNG</span>
        </button>
      </div>
    </div>
  );
}
