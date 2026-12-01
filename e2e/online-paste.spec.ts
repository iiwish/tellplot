import { expect, test, type Locator, type Page } from '@playwright/test';

import { activateInspectorPanel, activateOutlinePanel } from './editorPanels';

const EDITOR = '[data-tellplot="editor"]';
const MULTI_SELECT_MODIFIER: 'Meta' | 'Control' =
  process.platform === 'darwin' ? 'Meta' : 'Control';

function tsv(rows: readonly (readonly string[])[]): string {
  return rows.map(row => row.join('\t')).join('\r\n');
}

const WATERFALL = tsv([
  ['项目', '金额'],
  ['期初利润', '1,000'],
  ['销量增长', '300'],
  ['价格提升', '200'],
  ['原材料成本', '(150)'],
  ['运输费用', '-50'],
  ['期末利润', '1,300'],
]);

async function openWorkbench(page: Page): Promise<void> {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/playground');
  await expect(page.locator(`${EDITOR}[data-editor-state="ready"]`)).toBeVisible();
}

function dataPanel(page: Page): Locator {
  return page.getByRole('region', { name: '数据' });
}

/**
 * Dispatches a paste event carrying only `text/plain`, as Excel/WPS selections do. This avoids the
 * shared OS pasteboard (WebKit and Firefox write to it), so parallel workers cannot interfere.
 * Firefox ignores the `clipboardData` constructor option of script-created events, so the data is
 * attached as an own property there. Real keyboard paste is covered by a dedicated test.
 */
async function paste(page: Page, text: string): Promise<void> {
  await dataPanel(page)
    .getByRole('textbox', { name: '粘贴表格数据' })
    .evaluate((element, value) => {
      const data = new DataTransfer();
      data.setData('text/plain', value);
      const event = new ClipboardEvent('paste', {
        clipboardData: data,
        bubbles: true,
        cancelable: true,
      });
      if (event.clipboardData?.getData('text/plain') !== value) {
        Object.defineProperty(event, 'clipboardData', { value: data });
      }
      element.dispatchEvent(event);
    }, text);
}

async function chooseType(page: Page, name: '瀑布图' | '柱状图' | '条形图'): Promise<void> {
  await dataPanel(page).getByRole('radio', { name }).check();
}

async function treeLabels(page: Page): Promise<readonly string[]> {
  return page.getByRole('tree', { name: '结构大纲' }).getByRole('treeitem').allInnerTexts();
}

async function panelValues(page: Page): Promise<readonly string[]> {
  return dataPanel(page)
    .getByRole('table', { name: '图表数据' })
    .locator('input[type="text"]')
    .evaluateAll(inputs => inputs.map(input => (input as HTMLInputElement).value));
}

test('pasting a waterfall table draws the chart without opening any documentation', async ({
  page,
}) => {
  const started = Date.now();
  await openWorkbench(page);
  await chooseType(page, '瀑布图');
  await paste(page, WATERFALL);

  const editor = page.locator(EDITOR);
  await expect(page.getByRole('status', { name: '文件状态' })).toHaveAttribute(
    'data-status',
    'CHART_CREATED',
  );
  await expect(editor).toHaveAttribute('data-chart-type', 'waterfall');
  await expect(page.getByRole('treeitem', { name: /销量增长/ })).toBeVisible();
  await expect(page.getByRole('treeitem', { name: /运输费用/ })).toBeVisible();
  await expect(dataPanel(page).getByRole('textbox', { name: '第 5 行，金额' })).toHaveValue(
    '(150)',
  );
  // Regression signal only (SC-012 is measured in production): paste-to-chart stays well below 60s.
  expect(Date.now() - started).toBeLessThan(60_000);
});

test('a real keyboard copy and paste reaches the import pipeline', async ({
  page,
  browserName,
}) => {
  test.skip(
    browserName !== 'chromium',
    'Firefox and WebKit write to the shared macOS pasteboard, so a real copy/paste would race with ' +
      'parallel workers and overwrite the user clipboard; real paste was verified manually there.',
  );
  await openWorkbench(page);
  await page.evaluate(value => {
    const source = document.createElement('textarea');
    source.id = 'e2e-copy-source';
    source.value = value;
    document.body.append(source);
  }, WATERFALL);
  const modifier = process.platform === 'darwin' ? 'Meta' : 'Control';
  await page.locator('#e2e-copy-source').focus();
  await page.keyboard.press(`${modifier}+A`);
  await page.keyboard.press(`${modifier}+C`);
  await dataPanel(page).getByRole('textbox', { name: '粘贴表格数据' }).focus();
  await page.keyboard.press(`${modifier}+V`);
  await expect(page.getByRole('status', { name: '文件状态' })).toHaveAttribute(
    'data-status',
    'CHART_CREATED',
  );
  await expect(page.getByRole('treeitem', { name: /运输费用/ })).toBeVisible();
});

test('pasting a four-series table draws a multi-series column chart', async ({ page }) => {
  await openWorkbench(page);
  await chooseType(page, '柱状图');
  await paste(
    page,
    tsv([
      ['业务线', '2024', '2025', '预算', '预测'],
      ['订阅', '120', '135', '140', '150'],
      ['服务', '80', '76', '90', '88'],
      ['硬件', '45', '52', '50', '55'],
    ]),
  );
  // Year headers parse as numbers, so the header row is not assumed (R1); the user switches it on.
  const headerToggle = dataPanel(page).getByRole('checkbox', { name: '首行是表头' });
  await expect(headerToggle).not.toBeChecked();
  await expect(dataPanel(page).getByRole('alert', { name: '数据问题' })).toContainText(
    '第 1 行第 4 列：“预算”',
  );
  await headerToggle.check();

  const editor = page.locator(EDITOR);
  await expect(editor).toHaveAttribute('data-chart-type', 'column');
  await expect(page.getByRole('treeitem', { name: /订阅/ })).toBeVisible();
  await expect(page.getByRole('treeitem', { name: /硬件/ })).toBeVisible();
  await expect(dataPanel(page).getByRole('textbox', { name: '表头，第 5 列' })).toHaveValue('预测');
  await expect(dataPanel(page).getByRole('status', { name: '数据更新摘要' })).toContainText(
    '已生成图表',
  );
});

test('invalid cells keep the previous chart and are highlighted with Chinese reasons', async ({
  page,
}) => {
  await openWorkbench(page);
  await paste(page, WATERFALL);
  await expect(page.getByRole('treeitem', { name: /运输费用/ })).toBeVisible();
  const before = await treeLabels(page);

  await paste(
    page,
    tsv([
      ['项目', '金额'],
      ['期初利润', '1000'],
      ['新项目', '1.2E+05'],
      ['期末利润', '#N/A'],
    ]),
  );
  const issues = dataPanel(page).getByRole('alert', { name: '数据问题' });
  await expect(issues).toContainText('无法生成图表');
  await expect(issues).toContainText('第 3 行第 2 列（金额）：“1.2E+05”，不支持科学计数法');
  await expect(issues).toContainText('第 4 行第 2 列（金额）：“#N/A”');
  await expect(dataPanel(page).getByRole('textbox', { name: '第 3 行，金额' })).toHaveAttribute(
    'aria-invalid',
    'true',
  );
  expect(await treeLabels(page)).toEqual(before);

  // Fixing the cells in the panel re-validates and then updates the chart.
  await dataPanel(page).getByRole('textbox', { name: '第 3 行，金额' }).fill('200');
  await dataPanel(page).getByRole('textbox', { name: '第 3 行，金额' }).press('Enter');
  await expect(issues).toContainText('第 4 行');
  await dataPanel(page).getByRole('textbox', { name: '第 4 行，金额' }).fill('1200');
  await dataPanel(page).getByRole('textbox', { name: '第 4 行，金额' }).press('Enter');
  await expect(issues).toBeHidden();
  // Items of the old chart disappear, so the update is confirmed before it is applied.
  const report = dataPanel(page).getByRole('alert', { name: '数据更新报告' });
  await expect(report).toContainText('删除 4 项');
  expect(await treeLabels(page)).toEqual(before);
  await report.getByRole('button', { name: '应用更新' }).click();
  await expect(page.getByRole('treeitem', { name: /新项目/ })).toBeVisible();
});

test('re-paste keeps groups and annotations, lists removed items and can be undone', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openWorkbench(page);
  await paste(page, WATERFALL);
  await expect(page.getByRole('treeitem', { name: /运输费用/ })).toBeVisible();

  await page.getByRole('treeitem', { name: /销量增长/ }).click();
  await page
    .getByRole('treeitem', { name: /价格提升/ })
    .click({ modifiers: [MULTI_SELECT_MODIFIER] });
  const inspector = await activateInspectorPanel(page);
  await inspector.getByRole('textbox', { name: '分组名称' }).fill('增长驱动');
  await inspector.getByRole('button', { name: '创建分组' }).click();
  await activateOutlinePanel(page);
  await expect(page.getByRole('treeitem', { name: /增长驱动/ })).toBeVisible();
  await page.getByRole('treeitem', { name: /原材料成本/ }).click();
  const annotationInspector = await activateInspectorPanel(page);
  await annotationInspector.getByRole('textbox', { name: '注释' }).fill('成本承压');
  await annotationInspector.getByRole('button', { name: '保存注释' }).click();
  await expect(page.locator(EDITOR)).toHaveAttribute('data-view-revision', '2');

  await paste(
    page,
    tsv([
      ['项目', '金额'],
      ['期初利润', '1000'],
      ['销量增长', '320'],
      ['价格提升', '200'],
      ['原材料成本', '-150'],
      ['期末利润', '1370'],
    ]),
  );
  const report = dataPanel(page).getByRole('alert', { name: '数据更新报告' });
  await expect(report).toContainText('删除 1 项：“运输费用”');
  // Needs confirmation: nothing is applied yet.
  await activateOutlinePanel(page);
  await expect(page.getByRole('treeitem', { name: /运输费用/ })).toBeVisible();
  await report.getByRole('button', { name: '应用更新' }).click();

  await expect(page.getByRole('treeitem', { name: /运输费用/ })).toHaveCount(0);
  await activateOutlinePanel(page);
  await expect(page.getByRole('treeitem', { name: /增长驱动/ })).toBeVisible();
  await page.getByRole('treeitem', { name: /原材料成本/ }).click();
  const after = await activateInspectorPanel(page);
  await expect(after.getByRole('textbox', { name: '注释' })).toHaveValue('成本承压');
  // A data update starts a new editing session; chart undo history does not cross it.
  await expect(page.getByRole('button', { name: '撤销', exact: true })).toBeDisabled();

  const summary = dataPanel(page).getByRole('status', { name: '数据更新摘要' });
  await expect(summary).toContainText('删除 1 项：“运输费用”');
  await summary.getByRole('button', { name: '撤销本次数据更新' }).click();
  await activateOutlinePanel(page);
  await expect(page.getByRole('treeitem', { name: /运输费用/ })).toBeVisible();
  await expect(page.getByRole('treeitem', { name: /增长驱动/ })).toBeVisible();
  await expect(dataPanel(page).getByRole('textbox', { name: '第 6 行，项目名称' })).toHaveValue(
    '运输费用',
  );
});

test('chart edits change the view only and never the data panel', async ({ page }) => {
  await openWorkbench(page);
  await paste(page, WATERFALL);
  await expect(page.getByRole('treeitem', { name: /运输费用/ })).toBeVisible();
  const before = await panelValues(page);

  const sales = page.getByRole('treeitem', { name: /销量增长/ });
  await sales.focus();
  await page.keyboard.press('Alt+ArrowDown');
  await expect(page.locator(EDITOR)).toHaveAttribute('data-view-revision', '1');
  await page.getByRole('treeitem', { name: /原材料成本/ }).click();
  const inspector = await activateInspectorPanel(page);
  await inspector.getByRole('textbox', { name: '注释' }).fill('只改视图');
  await inspector.getByRole('button', { name: '保存注释' }).click();
  await expect(page.locator(EDITOR)).toHaveAttribute('data-view-revision', '2');

  expect(await panelValues(page)).toEqual(before);
});

test('dash zero, shared unit and converted cells are explained in the panel', async ({ page }) => {
  await openWorkbench(page);
  await chooseType(page, '柱状图');

  await paste(
    page,
    tsv([
      ['项目', '收入'],
      ['华东', '12.5万'],
      ['华南', '-'],
      ['华北', '3万'],
    ]),
  );
  const notices = dataPanel(page).getByRole('list', { name: '数据提示' });
  await expect(notices).toContainText('数值单位：万（表面数字，未换算）');
  await expect(notices).toContainText('1 个显示为横线的单元格已按 0 处理');
  await expect(dataPanel(page).getByText('按 0 处理', { exact: true })).toBeVisible();

  const title = dataPanel(page).getByRole('textbox', { name: '图表标题' });
  await expect(title).toHaveValue('');
  await title.fill('区域收入');
  await title.press('Enter');
  await expect(title).toHaveValue('区域收入');
  await notices.getByRole('button', { name: '在标题中注明单位' }).click();
  await expect(title).toHaveValue('区域收入（单位：万）');
  await expect(notices.getByRole('button', { name: '在标题中注明单位' })).toHaveCount(0);

  await paste(
    page,
    tsv([
      ['项目', '收入'],
      ['华东', '12.5万'],
      ['华南', '8000'],
      ['华北', '3万'],
    ]),
  );
  await expect(notices).toContainText('已换算');
  await expect(notices).not.toContainText('数值单位：万');
  await expect(dataPanel(page).getByText('已换算 12.5万 → 125000')).toBeVisible();
  // The title only changes when the user asks for it.
  await expect(title).toHaveValue('区域收入（单位：万）');
});

test('unit hint never edits the title unless clicked', async ({ page }) => {
  await openWorkbench(page);
  await chooseType(page, '柱状图');
  await paste(
    page,
    tsv([
      ['项目', '收入'],
      ['华东', '12.5万'],
      ['华北', '3万'],
    ]),
  );
  await expect(dataPanel(page).getByRole('list', { name: '数据提示' })).toContainText('数值单位');
  await expect(dataPanel(page).getByRole('textbox', { name: '图表标题' })).toHaveValue('');
  await page.getByRole('button', { name: '导出' }).click();
  await expect(page.getByText('提醒：数值单位为“万”')).toBeVisible();
});

test('mixed percent signs in one column keep the chart and highlight the minority cell', async ({
  page,
}) => {
  await openWorkbench(page);
  await chooseType(page, '柱状图');
  await paste(
    page,
    tsv([
      ['项目', '毛利率'],
      ['A', '12%'],
      ['B', '15%'],
      ['C', '9'],
    ]),
  );
  await expect(dataPanel(page).getByRole('alert', { name: '数据问题' })).toContainText(
    '同一列中有的数值带百分号',
  );
  await expect(dataPanel(page).getByRole('textbox', { name: '第 4 行，毛利率' })).toHaveAttribute(
    'aria-invalid',
    'true',
  );
  await expect(page.locator(EDITOR)).toHaveAttribute('data-chart-type', 'waterfall');
  await expect(page.getByRole('treeitem', { name: /销量增长/ })).toBeVisible();
});
