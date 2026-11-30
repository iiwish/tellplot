import './telemetry/telemetry.css';

export function SiteFooter(): React.JSX.Element {
  return (
    <footer className="site-footer">
      <div className="site-footer__brand">
        <strong>TellPlot</strong>
        <span>基于 AntV G2 的轻量可编辑基础图表库</span>
      </div>
      <span className="site-footer__meta">
        React 18/19 · G2 5 · TypeScript · MIT ·{' '}
        <a className="site-footer__privacy" href="/privacy">
          隐私说明
        </a>
      </span>
    </footer>
  );
}
