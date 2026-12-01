import { expect, type Locator, type Page } from '@playwright/test';

export async function activateInspectorPanel(page: Page): Promise<Locator> {
  const container = page
    .locator(
      [
        '[role="complementary"][aria-label="检查器"]:visible',
        '[role="complementary"][aria-label="Inspector"]:visible',
        '[role="tabpanel"][aria-label="检查器"]:visible',
        '[role="tabpanel"][aria-label="Inspector"]:visible',
        '[role="dialog"][aria-label="检查器"]:visible',
        '[role="dialog"][aria-label="Inspector"]:visible',
      ].join(', '),
    )
    .first();
  if ((await container.count()) > 0) {
    return container;
  }

  const tab = page
    .locator('[role="tab"]:visible')
    .filter({ hasText: /^(检查器|Inspector)$/u })
    .first();
  if ((await tab.count()) > 0) {
    await tab.click();
    await expect(tab).toHaveAttribute('aria-selected', 'true');
  } else {
    const trigger = page
      .locator(
        'button[aria-label="打开检查器"]:visible, button[aria-label="Open inspector"]:visible',
      )
      .first();
    await expect(trigger).toBeVisible();
    await trigger.click();
  }
  await expect(container).toBeVisible();
  return container;
}

export async function activateOutlinePanel(page: Page): Promise<void> {
  const tab = page.getByRole('tab', { name: '结构大纲' });
  if ((await tab.count()) === 0) {
    return;
  }
  await tab.click();
  await expect(tab).toHaveAttribute('aria-selected', 'true');
}

/** The developer usage code panel is secondary in the online tool and closed by default. */
export async function showUsageGuide(page: Page): Promise<void> {
  // The workbench is lazy-loaded; wait for its usage toggle in either state first.
  await expect(page.getByRole('button', { name: /^(显示|隐藏)使用代码$/u })).toBeVisible();
  const show = page.getByRole('button', { name: '显示使用代码' });
  if (await show.isVisible()) {
    await show.click();
  }
  await expect(page.getByRole('textbox', { name: 'TellPlot 图表配置' })).toBeVisible();
}

/**
 * Closes the workbench side column (usage code or data panel) so the chart uses the full width,
 * the layout that responsive measurements were written for.
 */
export async function closeWorkbenchSidePanels(page: Page): Promise<void> {
  for (const name of ['关闭使用说明', '隐藏使用代码', '隐藏数据面板']) {
    const button = page.getByRole('button', { name, exact: true });
    if (await button.isVisible()) {
      await button.click();
    }
  }
  await expect(page.getByRole('region', { name: '数据' })).toHaveCount(0);
  await expect(page.getByRole('textbox', { name: 'TellPlot 图表配置' })).toHaveCount(0);
}
