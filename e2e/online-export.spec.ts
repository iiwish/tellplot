import { readFile } from 'node:fs/promises';

import { expect, test, type Download, type Page } from '@playwright/test';

const EDITOR = '[data-tellplot="editor"]';

async function openWorkbench(page: Page): Promise<void> {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/playground');
  await expect(page.locator(`${EDITOR}[data-editor-state="ready"]`)).toBeVisible();
  await expect(page.getByTestId('tellplot-chart').locator('canvas').first()).toBeVisible();
}

async function openExportMenu(page: Page): Promise<void> {
  await page.getByRole('button', { name: '导出' }).click();
  await expect(page.getByRole('menu', { name: '导出格式' })).toBeVisible();
}

async function downloadFrom(page: Page, name: 'PNG 图像' | 'SVG 图像'): Promise<Download> {
  await openExportMenu(page);
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('menuitem', { name }).click();
  return downloadPromise;
}

async function readDownload(download: Download): Promise<Buffer> {
  const path = await download.path();
  if (path === null) {
    throw new Error('Expected a local download path');
  }
  return readFile(path);
}

async function pngInfo(page: Page, png: Buffer) {
  return page.evaluate(async base64 => {
    const bytes = Uint8Array.from(atob(base64), character => character.charCodeAt(0));
    const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const context = canvas.getContext('2d');
    if (context === null) {
      throw new Error('Expected a 2D context');
    }
    context.drawImage(bitmap, 0, 0);
    const data = context.getImageData(0, 0, bitmap.width, bitmap.height).data;
    const alphaAt = (x: number, y: number): number => data[(y * bitmap.width + x) * 4 + 3] ?? -1;
    let opaque = 0;
    for (let offset = 3; offset < data.length; offset += 4) {
      if ((data[offset] ?? 0) === 255) {
        opaque += 1;
      }
    }
    return {
      width: bitmap.width,
      height: bitmap.height,
      corners: [
        alphaAt(0, 0),
        alphaAt(bitmap.width - 1, 0),
        alphaAt(0, bitmap.height - 1),
        alphaAt(bitmap.width - 1, bitmap.height - 1),
      ],
      opaque,
    };
  }, png.toString('base64'));
}

test('PNG defaults to 2x, offers 3x, and names the file after the chart', async ({ page }) => {
  await openWorkbench(page);
  const plot = await page.getByTestId('tellplot-chart').boundingBox();
  expect(plot).not.toBeNull();

  await openExportMenu(page);
  await expect(page.getByRole('menuitemradio', { name: '2x' })).toHaveAttribute(
    'aria-checked',
    'true',
  );
  await expect(page.getByRole('menuitemcheckbox', { name: '透明背景' })).toHaveAttribute(
    'aria-checked',
    'false',
  );
  await page.keyboard.press('Escape');

  const double = await downloadFrom(page, 'PNG 图像');
  expect(double.suggestedFilename()).toBe('经营变动瀑布图.png');
  const doubleInfo = await pngInfo(page, await readDownload(double));
  expect(doubleInfo.width).toBe(Math.round(plot?.width ?? 0) * 2);
  expect(doubleInfo.height).toBe(Math.round(plot?.height ?? 0) * 2);
  expect(doubleInfo.corners).toEqual([255, 255, 255, 255]);

  await openExportMenu(page);
  await page.getByRole('menuitemradio', { name: '3x' }).click();
  await expect(page.getByRole('menuitemradio', { name: '3x' })).toHaveAttribute(
    'aria-checked',
    'true',
  );
  await page.keyboard.press('Escape');
  const triple = await downloadFrom(page, 'PNG 图像');
  const tripleInfo = await pngInfo(page, await readDownload(triple));
  expect(tripleInfo.width).toBe(Math.round(plot?.width ?? 0) * 3);
  expect(tripleInfo.height).toBe(Math.round(plot?.height ?? 0) * 3);
  await expect(page.getByRole('status', { name: '文件状态' })).toHaveAttribute(
    'data-status',
    'PNG_EXPORTED',
  );
});

test('transparent background leaves corner pixels fully transparent', async ({ page }) => {
  await openWorkbench(page);
  await openExportMenu(page);
  await page.getByRole('menuitemcheckbox', { name: '透明背景' }).click();
  await page.keyboard.press('Escape');
  const info = await pngInfo(page, await readDownload(await downloadFrom(page, 'PNG 图像')));
  expect(info.corners).toEqual([0, 0, 0, 0]);
  expect(info.opaque).toBeGreaterThan(500);
});

test('SVG export stays available and uses the chart name', async ({ page }) => {
  await openWorkbench(page);
  const download = await downloadFrom(page, 'SVG 图像');
  expect(download.suggestedFilename()).toBe('经营变动瀑布图.svg');
  expect((await readDownload(download)).toString('utf8')).toContain('<svg');
});

test('copy image writes image/png to the clipboard', async ({
  page,
  context,
  baseURL,
  browserName,
}) => {
  test.skip(
    browserName !== 'chromium',
    'Only Chromium lets Playwright grant clipboard-read to read the image back; the fallback ' +
      'panel tests below run in every browser.',
  );
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: baseURL });
  await openWorkbench(page);
  await openExportMenu(page);
  await page.getByRole('menuitem', { name: '复制图片' }).click();
  await expect(page.getByRole('status', { name: '文件状态' })).toHaveAttribute(
    'data-status',
    'IMAGE_COPIED',
  );
  const copied = await page.evaluate(async () => {
    const items = await navigator.clipboard.read();
    const item = items[0];
    if (item === undefined || !item.types.includes('image/png')) {
      return { types: item?.types ?? [], width: 0 };
    }
    const bitmap = await createImageBitmap(await item.getType('image/png'));
    return { types: item.types, width: bitmap.width };
  });
  expect(copied.types).toContain('image/png');
  const plot = await page.getByTestId('tellplot-chart').boundingBox();
  expect(copied.width).toBe(Math.round(plot?.width ?? 0) * 2);
  await expect(page.getByRole('dialog', { name: '复制图片' })).toHaveCount(0);
});

test('without ClipboardItem the fallback panel shows the image and offers a download', async ({
  page,
}) => {
  await page.addInitScript(() => {
    Reflect.deleteProperty(window, 'ClipboardItem');
  });
  await openWorkbench(page);
  await openExportMenu(page);
  await page.getByRole('menuitem', { name: '复制图片' }).click();
  const dialog = page.getByRole('dialog', { name: '复制图片' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('img', { name: /图表图片/ })).toBeVisible();
  const downloadPromise = page.waitForEvent('download');
  await dialog.getByRole('button', { name: '下载 PNG' }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('经营变动瀑布图.png');
  expect((await readDownload(download)).subarray(1, 4).toString('ascii')).toBe('PNG');
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
});

test('a rejected clipboard write also opens the fallback panel', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        write: () => Promise.reject(new DOMException('denied', 'NotAllowedError')),
      },
    });
  });
  await openWorkbench(page);
  await openExportMenu(page);
  await page.getByRole('menuitem', { name: '复制图片' }).click();
  await expect(page.getByRole('dialog', { name: '复制图片' })).toBeVisible();
  await expect(page.getByRole('status', { name: '文件状态' })).toHaveAttribute(
    'data-status',
    'COPY_FALLBACK',
  );
});
