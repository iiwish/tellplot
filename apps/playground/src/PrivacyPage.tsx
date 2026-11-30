import { useState } from 'react';

import { SiteFooter } from './SiteFooter';
import { resetTelemetryAnonymousId, setTelemetryEnabled, useTelemetryState } from './telemetry';
import './telemetry/telemetry.css';

const ISSUES_URL = 'https://github.com/iiwish/tellplot/issues';
const DISCUSSIONS_URL = 'https://github.com/iiwish/tellplot/discussions';

function statusText(enabled: boolean, gpc: boolean, preference: string): string {
  if (enabled) {
    return '使用统计：已开启';
  }
  if (gpc && preference === 'default') {
    return '使用统计：已关闭（浏览器发出了“全局隐私控制”信号）';
  }
  return '使用统计：已关闭';
}

export function PrivacyPage(): React.JSX.Element {
  const state = useTelemetryState();
  const [message, setMessage] = useState('');

  const toggle = (): void => {
    setTelemetryEnabled(!state.enabled);
    setMessage(
      state.enabled
        ? '已关闭使用统计，本机保存的匿名标识已删除。'
        : '已开启使用统计。下次发送时会生成新的匿名标识。',
    );
  };

  const reset = (): void => {
    resetTelemetryAnonymousId();
    setMessage('已重置匿名标识。之后的事件会使用新的随机标识，与之前的记录无法关联。');
  };

  return (
    <>
      <main className="site-privacy" aria-labelledby="privacy-title">
        <h1 id="privacy-title">隐私说明</h1>
        <p className="site-privacy__lead">
          TellPlot 在线工具在你的浏览器中处理数据。粘贴的表格、图表和导出的图片不会上传到 TellPlot
          服务器。为了判断工具是否有用，TellPlot
          会发送少量匿名使用统计，本页说明具体内容和关闭方法。
        </p>

        <section aria-labelledby="privacy-controls">
          <h2 id="privacy-controls">关闭统计与重置标识</h2>
          <div className="site-privacy__controls">
            <p className="site-privacy__status" data-testid="telemetry-status">
              {statusText(state.enabled, state.globalPrivacyControl, state.preference)}
            </p>
            {state.transportAvailable ? null : (
              <p>当前页面不是 https://tellplot.com 正式站点，不会发送任何事件。</p>
            )}
            <div className="site-privacy__actions">
              <button
                className={
                  state.enabled
                    ? 'site-privacy__button'
                    : 'site-privacy__button site-privacy__button--primary'
                }
                type="button"
                onClick={toggle}
              >
                {state.enabled ? '关闭使用统计' : '开启使用统计'}
              </button>
              <button
                className="site-privacy__button"
                type="button"
                onClick={reset}
                disabled={!state.enabled}
              >
                重置匿名标识
              </button>
            </div>
            <p role="status" aria-live="polite">
              {message}
            </p>
          </div>
          <p>
            关闭后不再发送任何事件，并删除本机保存的匿名标识；选择保存在本机浏览器中，清除站点数据后会恢复默认。
            重置会删除当前标识，之后的事件使用新的随机标识。如果浏览器开启了“全局隐私控制”（Global
            Privacy Control），默认不发送；只有你在这里主动开启后才会发送。
          </p>
        </section>

        <section aria-labelledby="privacy-collected">
          <h2 id="privacy-collected">收集什么</h2>
          <ul>
            <li>
              固定清单内的操作事件：进入工作台、生成图表、导入失败、更新数据、编辑视图、重新打开图表、导出或复制图片、导出失败、出现复制降级、打开或提交专业版入口。
            </li>
            <li>
              事件的属性只取固定选项或区间，例如数据来源（粘贴、示例、文件）、图表类别、序列数（1 至
              4）、行数区间（如 11-30 行）、首次成图耗时区间（如 30
              秒以内）、导出格式与倍率、导入错误类型。
            </li>
            <li>匿名标识：浏览器内随机生成并只保存在本机的随机值，不包含任何个人信息。</li>
            <li>构建版本（代码提交的短哈希）。</li>
            <li>服务器收到事件时记录的日期与所在周（按北京时间），不记录精确时间。</li>
          </ul>
        </section>

        <section aria-labelledby="privacy-not-collected">
          <h2 id="privacy-not-collected">不收集什么</h2>
          <ul>
            <li>
              你的表格数据：金额、项目名称、标签、序列名称、注释、图表名称、文件名称或任何自由文本。
            </li>
            <li>导出的图片、图表文件和剪贴板内容。</li>
            <li>
              网址、来源页面（referrer）、IP 地址、浏览器标识（User-Agent）、屏幕尺寸、语言、时区和
              cookie。接收服务不把 IP 地址写入数据库；云服务商作为网络基础设施仍能看到连接地址。
            </li>
            <li>匿名标识不与邮箱或任何账号关联。</li>
          </ul>
        </section>

        <section aria-labelledby="privacy-retention">
          <h2 id="privacy-retention">保存多久</h2>
          <p>
            使用统计事件保存 180 天后自动删除。事件发送到 TellPlot
            自己的接收服务（api.tellplot.com），
            不提供给第三方统计或广告服务。广告拦截或网络不可达时事件会直接丢弃，不会重试。
          </p>
        </section>

        <section aria-labelledby="privacy-contact">
          <h2 id="privacy-contact">联系方式</h2>
          <p>
            对隐私有疑问或请求，请在 GitHub 提交 <a href={ISSUES_URL}>Issue</a> 或在{' '}
            <a href={DISCUSSIONS_URL}>Discussions</a> 中留言。TellPlot 不另设联系邮箱。
          </p>
          <p>
            Issues 和 Discussions
            是公开页面，请不要在其中写出邮箱地址、金额、业务名称或其他个人与业务信息。
          </p>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
