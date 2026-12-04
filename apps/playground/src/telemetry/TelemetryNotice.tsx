import type { MouseEvent } from 'react';

import { dismissTelemetryNotice, setTelemetryEnabled, useTelemetryState } from './index';
import './telemetry.css';

export type TelemetryNoticeVariant = 'header' | 'inline';

export interface TelemetryNoticeProps {
  readonly onNavigate: (href: string) => void;
  /**
   * `header` sits inside the site header row on wide screens, so the workbench keeps its full height;
   * `inline` is a compact row under the header on narrow screens. Both render; CSS shows exactly one.
   */
  readonly variant: TelemetryNoticeVariant;
}

export const TELEMETRY_NOTICE_ENABLED_TEXT =
  'TellPlot 发送匿名使用统计以改进工具，不含你的数据、名称、金额或注释。';
export const TELEMETRY_NOTICE_DISABLED_TEXT =
  '使用统计已关闭，TellPlot 不发送任何事件；你的数据只留在本机浏览器。';

/** Whether the first-visit notice should render (not dismissed yet). */
export function useTelemetryNoticeVisible(): boolean {
  return !useTelemetryState().noticeDismissed;
}

/**
 * Non-blocking first-visit notice (spec R9 “告知 + 可关闭”). Sending does not wait for it; the user can
 * dismiss it, turn statistics off here, or read the privacy page.
 */
export function TelemetryNotice({
  onNavigate,
  variant,
}: TelemetryNoticeProps): React.JSX.Element | null {
  const state = useTelemetryState();
  if (state.noticeDismissed) {
    return null;
  }

  const text = state.enabled ? TELEMETRY_NOTICE_ENABLED_TEXT : TELEMETRY_NOTICE_DISABLED_TEXT;
  const turnOff = (): void => {
    setTelemetryEnabled(false);
    dismissTelemetryNotice();
  };
  const openPrivacy = (event: MouseEvent<HTMLAnchorElement>): void => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
      return;
    }
    event.preventDefault();
    onNavigate('/privacy');
  };

  return (
    <section
      className={`telemetry-notice telemetry-notice--${variant}`}
      aria-label="使用统计说明"
      data-testid={`telemetry-notice-${variant}`}
    >
      <p className="telemetry-notice__text" title={text}>
        {text}
      </p>
      <a className="telemetry-notice__link" href="/privacy" onClick={openPrivacy}>
        隐私说明
      </a>
      {state.enabled ? (
        <button className="telemetry-notice__button" type="button" onClick={turnOff}>
          关闭统计
        </button>
      ) : null}
      <button
        className="telemetry-notice__button telemetry-notice__button--primary"
        type="button"
        onClick={dismissTelemetryNotice}
      >
        知道了
      </button>
    </section>
  );
}
