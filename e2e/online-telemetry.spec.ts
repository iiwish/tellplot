import { expect, test, type BrowserContext, type Page } from '@playwright/test';

import { TELEMETRY_EVENT_NAMES } from '../apps/collector/src/contract';
import { activateInspectorPanel, activateOutlinePanel } from './editorPanels';

/**
 * T156 anonymous telemetry (spec R9, NFR-005, NFR-010).
 *
 * The client only sends from `https://tellplot.com`. These tests therefore serve the locally built
 * site under that origin through `context.route`, point the E2E build at the reserved collector
 * `https://collector.tellplot.test` (see `playwright.config.ts`), and intercept every request: nothing
 * leaves the machine, and any request to another host fails the test.
 */

const PRODUCTION_ORIGIN = 'https://tellplot.com';
const COLLECTOR_ENDPOINT = 'https://collector.tellplot.test/v1/events';
const LOCAL_ORIGIN = `http://127.0.0.1:${process.env['TELLPLOT_E2E_PORT'] ?? '4174'}`;
const FLUSH_WAIT_MS = 12_000;
const ALLOWED_BATCH_KEYS = ['anonymousId', 'appVersion', 'events'];
const WHITELISTED_EVENTS: readonly string[] = TELEMETRY_EVENT_NAMES;
const MULTI_SELECT_MODIFIER: 'Meta' | 'Control' =
  process.platform === 'darwin' ? 'Meta' : 'Control';

const ANONYMOUS_ID_KEY = 'tellplot.telemetry.anonymousId';
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;

interface Capture {
  /** Request bodies sent to the collector; `''` when Playwright cannot expose the beacon body. */
  readonly bodies: string[];
  readonly contentTypes: string[];
  /**
   * Every request the browser issued to the collector, including beacons sent while a page unloads:
   * Chromium does not pass those through `context.route`, so this is the authoritative count.
   */
  readonly requests: string[];
  readonly unexpected: string[];
}

/**
 * Playwright's WebKit does not expose `sendBeacon` request bodies (`postDataBuffer()` is empty), so
 * on WebKit the tests observe the request itself, its content type and the stored identifier.
 */
function bodiesObservable(browserName: string): boolean {
  return browserName !== 'webkit';
}

async function storedAnonymousId(page: Page): Promise<string | null> {
  return page.evaluate(key => window.localStorage.getItem(key), ANONYMOUS_ID_KEY);
}

async function interceptAll(context: BrowserContext): Promise<Capture> {
  const capture: Capture = { bodies: [], contentTypes: [], requests: [], unexpected: [] };
  context.on('request', request => {
    if (new URL(request.url()).hostname === new URL(COLLECTOR_ENDPOINT).hostname) {
      capture.requests.push(request.url());
    }
  });
  await context.route('**/*', async route => {
    const request = route.request();
    const url = new URL(request.url());
    if (request.url() === COLLECTOR_ENDPOINT) {
      capture.bodies.push(request.postDataBuffer()?.toString('utf8') ?? '');
      capture.contentTypes.push((await request.allHeaders())['content-type'] ?? '');
      await route.fulfill({ status: 204 });
      return;
    }
    if (url.origin === PRODUCTION_ORIGIN) {
      // Firefox keeps the original Host header on a redirected fetch; Vite preview rejects
      // unknown hosts with 403, so address the local server explicitly.
      const response = await route.fetch({
        url: `${LOCAL_ORIGIN}${url.pathname}${url.search}`,
        headers: { ...request.headers(), host: new URL(LOCAL_ORIGIN).host },
      });
      await route.fulfill({ response });
      return;
    }
    if (url.origin === LOCAL_ORIGIN || url.protocol === 'data:' || url.protocol === 'blob:') {
      await route.continue();
      return;
    }
    capture.unexpected.push(request.url());
    await route.abort();
  });
  return capture;
}

interface SentBatch {
  readonly anonymousId: string;
  readonly appVersion: string;
  readonly events: readonly { readonly event: string; readonly props: Record<string, unknown> }[];
}

function parseBatch(body: string): SentBatch {
  const parsed: unknown = JSON.parse(body);
  expect(typeof parsed === 'object' && parsed !== null).toBe(true);
  expect(Object.keys(parsed as object).sort()).toEqual(ALLOWED_BATCH_KEYS);
  return parsed as SentBatch;
}

async function openWorkbench(page: Page, origin = PRODUCTION_ORIGIN): Promise<void> {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${origin}/playground`);
  await expect(page.locator('[data-tellplot="editor"][data-editor-state="ready"]')).toBeVisible();
}

async function waitPastFlush(page: Page): Promise<void> {
  // The client flushes 5 seconds after the first queued event, or when the page is hidden.
  await page.waitForTimeout(6_000);
  await page.goto('about:blank');
}

test.describe('online tool anonymous telemetry', () => {
  test('shows the notice before the first batch and sends only whitelisted fields', async ({
    browserName,
    context,
    page,
  }) => {
    const capture = await interceptAll(context);
    await openWorkbench(page);

    const notice = page.getByRole('region', { name: '使用统计说明' });
    await expect(notice).toBeVisible();
    await expect(notice.getByRole('link', { name: '隐私说明' })).toHaveAttribute(
      'href',
      '/privacy',
    );
    await expect(notice.getByRole('button', { name: '关闭统计' })).toBeVisible();
    expect(capture.bodies).toHaveLength(0);

    await expect.poll(() => capture.bodies.length, { timeout: FLUSH_WAIT_MS }).toBe(1);
    expect(capture.contentTypes[0]).toMatch(/^text\/plain\b/u);
    const storedId = await storedAnonymousId(page);
    expect(storedId).toMatch(UUID_V4);
    if (bodiesObservable(browserName)) {
      const batch = parseBatch(capture.bodies[0] ?? '');
      expect(batch.anonymousId).toBe(storedId);
      expect(batch.appVersion).toBe('e2e0000');
      expect(batch.events).toEqual([{ event: 'workbench_opened', props: {} }]);
    }
    expect(capture.unexpected).toEqual([]);

    await notice.getByRole('button', { name: '知道了' }).click();
    await expect(notice).toBeHidden();
    await page.reload();
    await expect(page.locator('[data-tellplot="editor"]')).toBeVisible();
    await expect(page.getByRole('region', { name: '使用统计说明' })).toHaveCount(0);
  });

  test('sends nothing after statistics are turned off in the notice', async ({ context, page }) => {
    const capture = await interceptAll(context);
    await openWorkbench(page);

    await page
      .getByRole('region', { name: '使用统计说明' })
      .getByRole('button', { name: '关闭统计' })
      .click();
    await expect(page.getByRole('region', { name: '使用统计说明' })).toHaveCount(0);
    await waitPastFlush(page);
    await openWorkbench(page);
    await waitPastFlush(page);

    expect(capture.bodies).toEqual([]);
    expect(capture.requests).toEqual([]);
    expect(capture.unexpected).toEqual([]);
  });

  test('turns statistics off and resets the identifier on the privacy page', async ({
    browserName,
    context,
    page,
  }) => {
    const capture = await interceptAll(context);
    await openWorkbench(page);
    await expect.poll(() => capture.bodies.length, { timeout: FLUSH_WAIT_MS }).toBe(1);
    const firstId = await storedAnonymousId(page);
    expect(firstId).toMatch(UUID_V4);

    await page.goto(`${PRODUCTION_ORIGIN}/privacy`);
    await expect(page.getByTestId('telemetry-status')).toHaveText('使用统计：已开启');
    await page.getByRole('button', { name: '重置匿名标识' }).click();
    await expect(page.getByRole('status')).toContainText('已重置匿名标识');
    expect(await storedAnonymousId(page)).toBeNull();

    await openWorkbench(page);
    await expect.poll(() => capture.bodies.length, { timeout: FLUSH_WAIT_MS }).toBe(2);
    const secondId = await storedAnonymousId(page);
    expect(secondId).toMatch(UUID_V4);
    expect(secondId).not.toBe(firstId);
    if (bodiesObservable(browserName)) {
      expect(parseBatch(capture.bodies[0] ?? '').anonymousId).toBe(firstId);
      expect(parseBatch(capture.bodies[1] ?? '').anonymousId).toBe(secondId);
    }

    await page.goto(`${PRODUCTION_ORIGIN}/privacy`);
    await page.getByRole('button', { name: '关闭使用统计' }).click();
    await expect(page.getByTestId('telemetry-status')).toHaveText('使用统计：已关闭');
    expect(await storedAnonymousId(page)).toBeNull();
    await page.reload();
    await expect(page.getByTestId('telemetry-status')).toHaveText('使用统计：已关闭');

    await openWorkbench(page);
    await waitPastFlush(page);
    expect(capture.bodies).toHaveLength(2);
    expect(capture.requests).toHaveLength(2);
    expect(capture.unexpected).toEqual([]);
  });

  test('does not send by default when Global Privacy Control is on', async ({ context, page }) => {
    await context.addInitScript(() => {
      Object.defineProperty(Navigator.prototype, 'globalPrivacyControl', {
        configurable: true,
        get: () => true,
      });
    });
    const capture = await interceptAll(context);
    await openWorkbench(page);
    await expect(page.getByRole('region', { name: '使用统计说明' })).toContainText(
      '使用统计已关闭',
    );
    await waitPastFlush(page);

    await page.goto(`${PRODUCTION_ORIGIN}/privacy`);
    await expect(page.getByTestId('telemetry-status')).toContainText('全局隐私控制');
    expect(capture.bodies).toEqual([]);
    expect(capture.requests).toEqual([]);
  });

  test('never sends from a non-production origin', async ({ context, page }) => {
    const capture = await interceptAll(context);
    await openWorkbench(page, LOCAL_ORIGIN);
    await expect(page.getByRole('region', { name: '使用统计说明' })).toBeVisible();
    await waitPastFlush(page);

    expect(capture.bodies).toEqual([]);
    expect(capture.requests).toEqual([]);
    expect(capture.unexpected).toEqual([]);
  });

  test('serves the privacy page on direct visits and reloads', async ({ context, page }) => {
    const capture = await interceptAll(context);
    for (const origin of [PRODUCTION_ORIGIN, LOCAL_ORIGIN]) {
      const response = await page.goto(`${origin}/privacy`);
      expect(response?.status()).toBe(200);
      await expect(page.getByRole('heading', { level: 1, name: '隐私说明' })).toBeVisible();
      await expect(page).toHaveTitle('隐私说明 | TellPlot');
      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
        'href',
        'https://tellplot.com/privacy',
      );
      await page.reload();
      await expect(page.getByRole('heading', { level: 1, name: '隐私说明' })).toBeVisible();
      await expect(page.getByText('保存 180 天后自动删除', { exact: false })).toBeVisible();
    }
    expect(capture.unexpected).toEqual([]);
  });

  test('never sends amounts, names or notes after a paste, edit and export session', async ({
    browserName,
    context,
    page,
  }) => {
    test.skip(
      !bodiesObservable(browserName),
      'Playwright WebKit does not expose sendBeacon bodies; content is asserted on Chromium and Firefox.',
    );
    // Only Chromium lets Playwright grant clipboard permissions; elsewhere the copy step is skipped.
    const canCopy = browserName === 'chromium';
    if (canCopy) {
      await context.grantPermissions(['clipboard-read', 'clipboard-write'], {
        origin: PRODUCTION_ORIGIN,
      });
    }
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const capture = await interceptAll(context);
    const rows = [
      ['项目', '金额'],
      ['华东渠道期初利润', '1,234,567.89'],
      ['星海旗舰销量增长', '98,765.43'],
      ['云杉系列价格提升', '54,321.09'],
      ['北极原材料成本', '(12,345.67)'],
      ['华东渠道期末利润', '1,375,308.74'],
    ];
    const groupName = '蓝鲸增长驱动组合';
    const note = '季度承压原因待复核备注';
    const sensitive = [
      ...rows.flat(),
      '1234567.89',
      '98765.43',
      '54321.09',
      '12345.67',
      '-12345.67',
      '1375308.74',
      groupName,
      note,
    ];

    await openWorkbench(page);
    const dataPanel = page.getByRole('region', { name: '数据' });
    await dataPanel.getByRole('radio', { name: '瀑布图' }).check();
    await dataPanel.getByRole('textbox', { name: '粘贴表格数据' }).evaluate(
      (element, value) => {
        const data = new DataTransfer();
        data.setData('text/plain', value);
        const event = new ClipboardEvent('paste', {
          clipboardData: data,
          bubbles: true,
          cancelable: true,
        });
        // Firefox ignores `clipboardData` passed to the constructor of a synthetic event.
        if (event.clipboardData?.getData('text/plain') !== value) {
          Object.defineProperty(event, 'clipboardData', { value: data });
        }
        element.dispatchEvent(event);
      },
      rows.map(row => row.join('\t')).join('\r\n'),
    );
    await expect(page.getByRole('status', { name: '文件状态' })).toHaveAttribute(
      'data-status',
      'CHART_CREATED',
    );

    // Edit on the chart structure: create a named group and add an annotation.
    await page.getByRole('treeitem', { name: /星海旗舰销量增长/ }).click();
    await page
      .getByRole('treeitem', { name: /云杉系列价格提升/ })
      .click({ modifiers: [MULTI_SELECT_MODIFIER] });
    const inspector = await activateInspectorPanel(page);
    await inspector.getByRole('textbox', { name: '分组名称' }).fill(groupName);
    await inspector.getByRole('button', { name: '创建分组' }).click();
    await activateOutlinePanel(page);
    await page.getByRole('treeitem', { name: /北极原材料成本/ }).click();
    const annotationInspector = await activateInspectorPanel(page);
    await annotationInspector.getByRole('textbox', { name: '注释' }).fill(note);
    await annotationInspector.getByRole('button', { name: '保存注释' }).click();
    await expect(page.locator('[data-tellplot="editor"]')).toHaveAttribute(
      'data-view-revision',
      '2',
    );

    // Export PNG and SVG, then copy the image.
    for (const name of ['PNG 图像', 'SVG 图像'] as const) {
      await page.getByRole('button', { name: '导出' }).click();
      const download = page.waitForEvent('download');
      await page.getByRole('menuitem', { name }).click();
      await download;
    }
    if (canCopy) {
      await page.getByRole('button', { name: '导出' }).click();
      await page.getByRole('menuitem', { name: '复制图片' }).click();
      await expect(page.getByRole('status', { name: '文件状态' })).toHaveAttribute(
        'data-status',
        'IMAGE_COPIED',
      );
    }

    // Wait for the timed flush while the page is alive: a beacon sent during unload is not routed
    // (and therefore not inspectable) in Chromium.
    const expectedCount = canCopy ? 6 : 5;
    await expect
      .poll(() => capture.bodies.flatMap(body => parseBatch(body).events).length, {
        timeout: FLUSH_WAIT_MS,
      })
      .toBe(expectedCount);
    await page.goto('about:blank');
    expect(capture.requests).toHaveLength(capture.bodies.length);

    const events = capture.bodies.flatMap(body => parseBatch(body).events);
    for (const event of events) {
      expect(WHITELISTED_EVENTS).toContain(event.event);
    }
    const exportFormats = canCopy ? ['png', 'svg', 'copy'] : ['png', 'svg'];
    expect(events.map(event => event.event)).toEqual([
      'workbench_opened',
      'chart_created',
      'view_edited',
      ...exportFormats.map(() => 'exported'),
    ]);
    expect(events[1]?.props).toEqual({
      source: 'paste',
      family: 'waterfall',
      series: 1,
      rows: '1-10',
      first: true,
      elapsed: '<30s',
    });
    expect(events.slice(3).map(event => event.props['format'])).toEqual(exportFormats);
    for (const body of capture.bodies) {
      for (const text of sensitive) {
        expect(body).not.toContain(text);
      }
    }
    expect(capture.unexpected).toEqual([]);
  });
});
