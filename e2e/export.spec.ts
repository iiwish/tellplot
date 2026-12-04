import { readFile } from 'node:fs/promises';

import { expect, test, type Download, type Page } from '@playwright/test';

import { activateInspectorPanel, activateOutlinePanel } from './editorPanels';

const EDITOR = '[data-tellplot="editor"]';
const MULTI_SELECT_MODIFIER: 'Meta' | 'Control' =
  process.platform === 'darwin' ? 'Meta' : 'Control';

async function openEditor(page: Page, mobile = false): Promise<void> {
  await page.setViewportSize(mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 });
  await page.goto('/playground');
  await expect(page.locator(`${EDITOR}[data-editor-state="ready"]`)).toBeVisible();
  await expect(page.getByTestId('tellplot-chart').locator('canvas').first()).toBeVisible();
}

async function chooseExport(
  page: Page,
  name: 'SVG 图像' | 'PNG 图像' | 'ViewSpec JSON',
  openMenu = true,
) {
  if (openMenu) {
    await page.getByRole('button', { name: '导出' }).click();
  }
  const item = page.getByRole('menuitem', { name });
  await expect(item).toBeVisible();
  const downloadPromise = page.waitForEvent('download');
  await item.click();
  return downloadPromise;
}

async function readDownload(download: Download): Promise<Buffer> {
  const path = await download.path();
  expect(path).not.toBeNull();
  if (path === null) {
    throw new Error('Expected a local download path');
  }
  return readFile(path);
}

test('ViewSpec JSON export and import preserve the current controlled view', async ({ page }) => {
  await openEditor(page);
  const sales = page.getByRole('treeitem', { name: /销量增长/ });
  await sales.focus();
  await page.keyboard.press('Alt+ArrowDown');
  await expect(page.locator(EDITOR)).toHaveAttribute('data-view-revision', '1');
  await sales.click();
  await activateInspectorPanel(page);
  const annotationText = '董事会口径：剔除一次性项目';
  await page.getByRole('textbox', { name: '注释' }).fill(annotationText);
  await page.getByRole('button', { name: '保存注释' }).click();
  await expect(page.locator(EDITOR)).toHaveAttribute('data-view-revision', '2');
  await expect(page.getByText('注释已保存')).toBeVisible();

  const download = await chooseExport(page, 'ViewSpec JSON');
  await expect(page.getByRole('status', { name: '文件状态' })).toHaveAttribute(
    'data-status',
    'JSON_EXPORTED',
  );
  expect(download.suggestedFilename()).toBe('2026-h1-operating-profit-bridge-view.json');
  const json = (await readDownload(download)).toString('utf8');
  expect(json).toContain('"schemaVersion":"1.0.0"');
  expect(json).not.toContain('sourceRef');
  const exported = JSON.parse(json) as {
    readonly revision: number;
    readonly rootOrder: string[];
    readonly annotations: Readonly<Record<string, string>>;
  };
  expect(exported.revision).toBe(2);
  expect(exported.rootOrder.slice(0, 2)).toEqual(['price-impact', 'sales-volume']);
  expect(exported.annotations['sales-volume']).toBe(annotationText);

  await page.reload();
  await expect(page.locator(EDITOR)).toHaveAttribute('data-view-revision', '0');
  await page.getByLabel('导入 ViewSpec 文件').setInputFiles({
    name: 'saved-view.json',
    mimeType: 'application/json',
    buffer: Buffer.from(json),
  });
  await expect(page.getByRole('status', { name: '文件状态' })).toHaveAttribute(
    'data-status',
    'VIEW_IMPORTED',
  );
  await expect(page.locator(EDITOR)).toHaveAttribute('data-view-revision', '2');
  const order = await page
    .getByRole('tree', { name: '结构大纲' })
    .locator('[role="treeitem"][aria-level="1"][data-node-id]')
    .evaluateAll(rows => rows.map(row => row.getAttribute('data-node-id')));
  expect(order.slice(1, 3)).toEqual(['price-impact', 'sales-volume']);
  await page.getByRole('treeitem', { name: /销量增长/ }).click();
  await activateInspectorPanel(page);
  await expect(page.getByRole('textbox', { name: '注释' })).toHaveValue(annotationText);
});

test('saving an annotation repaints the visible G2 canvas before image export', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openEditor(page);
  const canvas = page.getByTestId('tellplot-chart').locator('canvas').first();
  const canvasImage = (): Promise<string> =>
    canvas.evaluate(element => {
      if (!(element instanceof HTMLCanvasElement)) {
        throw new Error('Expected the visible G2 canvas');
      }
      return element.toDataURL('image/png');
    });
  const before = await canvasImage();

  await page.getByRole('treeitem', { name: /销量增长/ }).click();
  await activateInspectorPanel(page);
  await page.getByRole('textbox', { name: '注释' }).fill('董事会复核');
  await page.getByRole('button', { name: '保存注释' }).click();
  await expect(page.locator(EDITOR)).toHaveAttribute('data-view-revision', '1');
  await expect.poll(canvasImage).not.toBe(before);
});

test('invalid ViewSpec import reports code and path without changing the current view', async ({
  page,
}) => {
  await openEditor(page);
  const before = await page.locator(EDITOR).getAttribute('data-view-revision');
  await page.getByLabel('导入 ViewSpec 文件').setInputFiles({
    name: 'invalid.json',
    mimeType: 'application/json',
    buffer: Buffer.from('{"schemaVersion":"2.0.0"}'),
  });

  const status = page.getByRole('status', { name: '文件状态' });
  await expect(status).toContainText('SOURCE_CONFLICT');
  await expect(status).toContainText('/schemaVersion');
  await expect(status).not.toContainText('销量增长');
  await expect(page.locator(EDITOR)).toHaveAttribute('data-view-revision', before ?? '0');
});

test('SVG export renders imported highlight and muted emphasis through the shared chart spec', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openEditor(page);
  const jsonDownload = await chooseExport(page, 'ViewSpec JSON');
  const exported = JSON.parse((await readDownload(jsonDownload)).toString('utf8')) as Record<
    string,
    unknown
  >;
  const emphasized = JSON.stringify({
    ...exported,
    emphasis: {
      'sales-volume': 'highlight',
      'price-impact': 'muted',
    },
  });
  await page.getByLabel('导入 ViewSpec 文件').setInputFiles({
    name: 'emphasized-view.json',
    mimeType: 'application/json',
    buffer: Buffer.from(emphasized),
  });
  await expect(page.getByRole('status', { name: '文件状态' })).toHaveAttribute(
    'data-status',
    'VIEW_IMPORTED',
  );
  await page.evaluate(
    () =>
      new Promise<void>(resolve =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  );

  const svgDownload = await chooseExport(page, 'SVG 图像');
  const svg = (await readDownload(svgDownload)).toString('utf8');
  const elementStyles = await page.evaluate(text => {
    const parsed = new DOMParser().parseFromString(text, 'image/svg+xml');
    return [...parsed.querySelectorAll('path.element')].map(element => ({
      fillOpacity: element.getAttribute('fill-opacity'),
      stroke: element.getAttribute('stroke'),
      strokeWidth: element.getAttribute('stroke-width'),
    }));
  }, svg);
  expect(elementStyles).toContainEqual({
    fillOpacity: null,
    stroke: 'rgba(24,33,29,1)',
    strokeWidth: '3',
  });
  expect(elementStyles).toContainEqual({
    fillOpacity: '0.28',
    stroke: 'rgba(255,255,255,1)',
    strokeWidth: '1',
  });
});

test('PNG export is a nonempty double-density image and revokes its object URL', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const original = URL.revokeObjectURL.bind(URL);
    Object.defineProperty(window, '__tellplotRevokedUrls', { value: [], writable: false });
    URL.revokeObjectURL = url => {
      (window as Window & { readonly __tellplotRevokedUrls: string[] }).__tellplotRevokedUrls.push(
        url,
      );
      original(url);
    };
  });
  await openEditor(page);
  const plotBox = await page.getByTestId('tellplot-chart').boundingBox();
  expect(plotBox).not.toBeNull();
  const download = await chooseExport(page, 'PNG 图像');
  await expect(page.getByRole('status', { name: '文件状态' })).toHaveAttribute(
    'data-status',
    'PNG_EXPORTED',
  );
  expect(download.suggestedFilename()).toBe('经营变动瀑布图.png');
  const png = await readDownload(download);
  expect(png.subarray(1, 4).toString('ascii')).toBe('PNG');

  const pixels = await page.evaluate(async base64 => {
    const bytes = Uint8Array.from(atob(base64), character => character.charCodeAt(0));
    const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const context = canvas.getContext('2d');
    if (context === null) {
      return { width: 0, height: 0, painted: 0, titlePixels: 0 };
    }
    context.drawImage(bitmap, 0, 0);
    const data = context.getImageData(0, 0, bitmap.width, bitmap.height).data;
    let painted = 0;
    let titlePixels = 0;
    const titleBandEnd = Math.floor(bitmap.height * 0.12);
    for (let offset = 0; offset < data.length; offset += 4) {
      if ((data[offset + 3] ?? 0) > 20) {
        painted += 1;
      }
      const pixelIndex = offset / 4;
      const y = Math.floor(pixelIndex / bitmap.width);
      if (
        y < titleBandEnd &&
        (data[offset] ?? 255) < 90 &&
        (data[offset + 1] ?? 255) < 90 &&
        (data[offset + 2] ?? 255) < 90 &&
        (data[offset + 3] ?? 0) > 80
      ) {
        titlePixels += 1;
      }
    }
    return { width: bitmap.width, height: bitmap.height, painted, titlePixels };
  }, png.toString('base64'));
  expect(pixels.width).toBeGreaterThanOrEqual(Math.floor((plotBox?.width ?? 1) * 1.9));
  expect(pixels.height).toBeGreaterThanOrEqual(Math.floor((plotBox?.height ?? 1) * 1.9));
  expect(pixels.painted).toBeGreaterThan(500);
  expect(pixels.titlePixels).toBeGreaterThan(25);
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (window as Window & { readonly __tellplotRevokedUrls: string[] }).__tellplotRevokedUrls
            .length,
      ),
    )
    .toBeGreaterThan(0);
});

interface OffscreenDrawRecord {
  readonly sourceWidth: number;
  readonly sourceHeight: number;
  readonly destinationWidth: number;
  readonly destinationHeight: number;
}

/** Records every drawImage whose source is the offscreen G2 PNG canvas. */
async function recordOffscreenDraws(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const records: OffscreenDrawRecord[] = [];
    Object.defineProperty(window, '__tellplotOffscreenDraws', { value: records, writable: false });
    const original: unknown = CanvasRenderingContext2D.prototype.drawImage;
    Object.defineProperty(CanvasRenderingContext2D.prototype, 'drawImage', {
      configurable: true,
      writable: true,
      value: function drawImage(this: CanvasRenderingContext2D, ...args: unknown[]): unknown {
        const [source, , , destinationWidth, destinationHeight] = args;
        if (
          source instanceof HTMLCanvasElement &&
          source.closest('[data-tellplot-offscreen-chart="canvas"]') !== null &&
          typeof destinationWidth === 'number' &&
          typeof destinationHeight === 'number'
        ) {
          records.push({
            sourceWidth: source.width,
            sourceHeight: source.height,
            destinationWidth,
            destinationHeight,
          });
        }
        if (typeof original !== 'function') {
          throw new Error('Expected the native drawImage');
        }
        return Reflect.apply(original, this, args);
      },
    });
  });
}

async function lastOffscreenDraw(page: Page): Promise<OffscreenDrawRecord> {
  const draws = await page.evaluate(() => [
    ...(Reflect.get(window, '__tellplotOffscreenDraws') as OffscreenDrawRecord[]),
  ]);
  expect(
    draws.length,
    'PNG export drew nothing from an offscreen [data-tellplot-offscreen-chart="canvas"] source',
  ).toBeGreaterThan(0);
  const last = draws.at(-1);
  if (last === undefined) {
    throw new Error('Expected an offscreen PNG draw');
  }
  return last;
}

/** Backing-store density the engine must use: the request, never below the screen ratio. */
function offscreenDensity(pixelRatio: number, screenPixelRatio: number): number {
  return Math.max(1, Math.ceil(pixelRatio), Math.ceil(screenPixelRatio));
}

async function plotSize(page: Page): Promise<{ readonly width: number; readonly height: number }> {
  const box = await page.getByTestId('tellplot-chart').boundingBox();
  expect(box).not.toBeNull();
  return { width: Math.round(box?.width ?? 0), height: Math.round(box?.height ?? 0) };
}

/** Downloads a PNG through the workbench menu's scale and transparency options. */
async function exportPngWithOptions(
  page: Page,
  options: { readonly scale: 1 | 2 | 3; readonly transparent?: boolean },
): Promise<Buffer> {
  await page.getByRole('button', { name: '导出' }).click();
  const scale = page.getByRole('menuitemradio', { name: `${options.scale}x` });
  await scale.click();
  await expect(scale).toHaveAttribute('aria-checked', 'true');
  if (options.transparent === true) {
    const transparent = page.getByRole('menuitemcheckbox', { name: '透明背景' });
    await transparent.click();
    await expect(transparent).toHaveAttribute('aria-checked', 'true');
  }
  return readDownload(await chooseExport(page, 'PNG 图像', false));
}

async function inspectExportedPng(page: Page, png: Buffer) {
  return page.evaluate(async base64 => {
    const bytes = Uint8Array.from(atob(base64), character => character.charCodeAt(0));
    const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const context = canvas.getContext('2d');
    if (context === null) {
      throw new Error('Expected an export analysis context');
    }
    context.drawImage(bitmap, 0, 0);
    const data = context.getImageData(0, 0, bitmap.width, bitmap.height).data;
    const alphaAt = (x: number, y: number): number => data[(y * bitmap.width + x) * 4 + 3] ?? -1;
    let opaque = 0;
    for (let offset = 3; offset < data.length; offset += 4) {
      if (data[offset] === 255) {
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

for (const deviceScaleFactor of [1, 2] as const) {
  test.describe(`offscreen PNG density on a ${deviceScaleFactor}x screen`, () => {
    test.use({ deviceScaleFactor });

    for (const scale of [1, 2, 3] as const) {
      test(`${scale}x PNG renders at max(requested, screen) density and keeps its size`, async ({
        page,
      }) => {
        await recordOffscreenDraws(page);
        await openEditor(page);
        expect(await page.evaluate(() => window.devicePixelRatio)).toBe(deviceScaleFactor);
        const plot = await plotSize(page);

        const png = await inspectExportedPng(page, await exportPngWithOptions(page, { scale }));
        const draw = await lastOffscreenDraw(page);
        const density = offscreenDensity(scale, deviceScaleFactor);

        // Above the screen ratio the backing store is native; at or below it G supersamples.
        expect(draw).toEqual({
          sourceWidth: plot.width * density,
          sourceHeight: plot.height * density,
          destinationWidth: plot.width * scale,
          destinationHeight: plot.height * scale,
        });
        expect({ width: png.width, height: png.height }).toEqual({
          width: plot.width * scale,
          height: plot.height * scale,
        });
        expect(png.corners).toEqual([255, 255, 255, 255]);
      });
    }
  });
}

test.describe('native 3x PNG detail on a 1x screen', () => {
  test.use({ deviceScaleFactor: 1 });

  test('3x PNG adds detail over a stretched 1x export without moving the layout', async ({
    page,
    browserName,
  }) => {
    // The pixel-difference thresholds are calibrated on Chromium only; other engines rely on the
    // font-independent backing-store assertions above.
    test.skip(browserName !== 'chromium', 'detail thresholds are calibrated on Chromium');
    await recordOffscreenDraws(page);
    await openEditor(page);
    const plot = await plotSize(page);
    const singleBase64 = (await exportPngWithOptions(page, { scale: 1 })).toString('base64');
    const tripleBase64 = (await exportPngWithOptions(page, { scale: 3 })).toString('base64');
    const draw = await lastOffscreenDraw(page);
    expect(draw.sourceWidth).toBe(plot.width * 3);

    const measured = await page.evaluate(
      async ({ singlePng, triplePng }) => {
        const decode = async (base64: string) => {
          const bytes = Uint8Array.from(atob(base64), character => character.charCodeAt(0));
          return createImageBitmap(new Blob([bytes], { type: 'image/png' }));
        };
        const pixels = (bitmap: ImageBitmap, width: number, height: number): Uint8ClampedArray => {
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const context = canvas.getContext('2d');
          if (context === null) {
            throw new Error('Expected an export analysis context');
          }
          context.imageSmoothingQuality = 'high';
          context.drawImage(bitmap, 0, 0, width, height);
          return context.getImageData(0, 0, width, height).data;
        };
        const meanChannelDifference = (
          left: Uint8ClampedArray,
          right: Uint8ClampedArray,
        ): number => {
          let total = 0;
          for (let offset = 0; offset < left.length; offset += 1) {
            total += Math.abs((left[offset] ?? 0) - (right[offset] ?? 0));
          }
          return total / left.length;
        };
        const single = await decode(singlePng);
        const triple = await decode(triplePng);
        return {
          // Same layout: the 3x image reduced to 1x stays close to the 1x export.
          layoutDifference: meanChannelDifference(
            pixels(triple, single.width, single.height),
            pixels(single, single.width, single.height),
          ),
          // More detail: the 3x image differs from the 1x export stretched to 3x.
          detailDifference: meanChannelDifference(
            pixels(triple, triple.width, triple.height),
            pixels(single, triple.width, triple.height),
          ),
        };
      },
      { singlePng: singleBase64, triplePng: tripleBase64 },
    );

    // Mean channel differences on a 0-255 scale. Chromium at 1x screen: layout about 0.4-0.5
    // before and after the fix; detail 0.14 when upscaled and about 0.9 when native.
    expect(measured.layoutDifference).toBeLessThan(2);
    expect(measured.detailDifference).toBeGreaterThan(0.4);
  });
});

test('transparent 3x PNG keeps transparent corners and opaque chart pixels', async ({ page }) => {
  await recordOffscreenDraws(page);
  await openEditor(page);
  const screen = await page.evaluate(() => window.devicePixelRatio);
  const plot = await plotSize(page);

  const png = await inspectExportedPng(
    page,
    await exportPngWithOptions(page, { scale: 3, transparent: true }),
  );
  const draw = await lastOffscreenDraw(page);
  const density = offscreenDensity(3, screen);

  expect(draw).toEqual({
    sourceWidth: plot.width * density,
    sourceHeight: plot.height * density,
    destinationWidth: plot.width * 3,
    destinationHeight: plot.height * 3,
  });
  expect({ width: png.width, height: png.height }).toEqual({
    width: plot.width * 3,
    height: plot.height * 3,
  });
  expect(png.corners).toEqual([0, 0, 0, 0]);
  expect(png.opaque).toBeGreaterThan(4500);
});

test('fractional 1.5x PNG renders denser and reduces to the requested size', async ({ page }) => {
  await recordOffscreenDraws(page);
  await openEditor(page);
  const screen = await page.evaluate(() => window.devicePixelRatio);
  const plot = await plotSize(page);

  // The workbench only offers 1x, 2x and 3x; 1.5 is a valid public ExportOptions value, so this
  // case reaches the mounted ChartEditor handle through its React ref.
  const exported = await page.evaluate(async () => {
    const isRecord = (value: unknown): value is Record<string, unknown> =>
      typeof value === 'object' && value !== null;
    let node: Element | null = document.querySelector('[data-tellplot="editor"]');
    let exportImage: ((options: unknown) => Promise<unknown>) | undefined;
    while (node !== null && exportImage === undefined) {
      const fiberKey = Object.keys(node).find(key => key.startsWith('__reactFiber$'));
      let fiber: unknown = fiberKey === undefined ? undefined : Reflect.get(node, fiberKey);
      while (isRecord(fiber) && exportImage === undefined) {
        const ref = fiber['ref'];
        const handle = isRecord(ref) ? ref['current'] : undefined;
        const candidate = isRecord(handle) ? handle['exportImage'] : undefined;
        if (typeof candidate === 'function') {
          exportImage = options => Promise.resolve(Reflect.apply(candidate, handle, [options]));
        }
        fiber = fiber['return'];
      }
      node = node.parentElement;
    }
    if (exportImage === undefined) {
      throw new Error('Expected the mounted ChartEditor handle');
    }
    const result = await exportImage({ format: 'png', pixelRatio: 1.5, background: '#ffffff' });
    if (!isRecord(result) || !(result['blob'] instanceof Blob)) {
      throw new Error('Expected a PNG export result');
    }
    const bitmap = await createImageBitmap(result['blob']);
    return {
      width: result['width'],
      height: result['height'],
      bitmapWidth: bitmap.width,
      bitmapHeight: bitmap.height,
    };
  });
  const draw = await lastOffscreenDraw(page);
  const density = offscreenDensity(1.5, screen);
  const width = Math.round(plot.width * 1.5);
  const height = Math.round(plot.height * 1.5);

  expect(draw).toEqual({
    sourceWidth: plot.width * density,
    sourceHeight: plot.height * density,
    destinationWidth: width,
    destinationHeight: height,
  });
  expect(exported).toEqual({ width, height, bitmapWidth: width, bitmapHeight: height });
});

test('PNG export snapshots the latest revision without reading a stale visible canvas', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openEditor(page);
  const baseline = await readDownload(await chooseExport(page, 'PNG 图像'));

  const sales = page.getByRole('treeitem', { name: /销量增长/ });
  await sales.focus();
  await page.keyboard.press('Alt+ArrowDown');
  await expect(page.locator(EDITOR)).toHaveAttribute('data-view-revision', '1');
  await sales.click();
  await activateInspectorPanel(page);
  await page.getByRole('textbox', { name: '注释' }).fill('立即导出的最新口径');
  await page.getByRole('button', { name: '保存注释' }).click();
  await expect(page.locator(EDITOR)).toHaveAttribute('data-view-revision', '2');

  await page.getByRole('button', { name: '导出' }).click();
  const pngItem = page.getByRole('menuitem', { name: 'PNG 图像' });
  await expect(pngItem).toBeVisible();
  await page
    .getByTestId('tellplot-chart')
    .locator('canvas')
    .first()
    .evaluate(element => {
      if (!(element instanceof HTMLCanvasElement)) {
        throw new Error('Expected the visible G2 canvas');
      }
      const context = element.getContext('2d');
      if (context === null) {
        throw new Error('Expected a visible canvas context');
      }
      context.fillStyle = '#ff00ff';
      context.fillRect(0, 0, element.width, element.height);
    });
  const downloadPromise = page.waitForEvent('download');
  await pngItem.click();
  const latest = await readDownload(await downloadPromise);

  const evidence = await page.evaluate(
    async ({ baselineBase64, latestBase64 }) => {
      const pixels = async (base64: string): Promise<ImageData> => {
        const bytes = Uint8Array.from(atob(base64), character => character.charCodeAt(0));
        const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
        const canvas = document.createElement('canvas');
        canvas.width = bitmap.width;
        canvas.height = bitmap.height;
        const context = canvas.getContext('2d');
        if (context === null) {
          throw new Error('Expected an export analysis context');
        }
        context.drawImage(bitmap, 0, 0);
        return context.getImageData(0, 0, bitmap.width, bitmap.height);
      };
      const before = await pixels(baselineBase64);
      const after = await pixels(latestBase64);
      let changed = 0;
      let magenta = 0;
      let chartColor = 0;
      for (let offset = 0; offset < after.data.length; offset += 4) {
        if (
          Math.abs((before.data[offset] ?? 0) - (after.data[offset] ?? 0)) > 8 ||
          Math.abs((before.data[offset + 1] ?? 0) - (after.data[offset + 1] ?? 0)) > 8 ||
          Math.abs((before.data[offset + 2] ?? 0) - (after.data[offset + 2] ?? 0)) > 8 ||
          Math.abs((before.data[offset + 3] ?? 0) - (after.data[offset + 3] ?? 0)) > 8
        ) {
          changed += 1;
        }
        const red = after.data[offset] ?? 0;
        const green = after.data[offset + 1] ?? 0;
        const blue = after.data[offset + 2] ?? 0;
        const alpha = after.data[offset + 3] ?? 0;
        if (red > 240 && green < 20 && blue > 240 && alpha > 240) {
          magenta += 1;
        }
        if (
          alpha > 200 &&
          ((green > red * 1.5 && green > blue * 1.15) ||
            (red > green * 1.35 && red > blue * 1.2) ||
            (blue > red * 1.25 && blue > green * 1.05))
        ) {
          chartColor += 1;
        }
      }
      return { changed, magenta, chartColor };
    },
    {
      baselineBase64: baseline.toString('base64'),
      latestBase64: latest.toString('base64'),
    },
  );

  expect(evidence.changed).toBeGreaterThan(500);
  expect(evidence.magenta).toBeLessThan(10);
  expect(evidence.chartColor).toBeGreaterThan(500);
});

test('SVG export reflects collapsed state and contains no executable or source metadata', async ({
  page,
}) => {
  await openEditor(page);
  await page.getByRole('treeitem', { name: /销量增长/ }).click();
  await page
    .getByRole('treeitem', { name: /价格提升/ })
    .click({ modifiers: [MULTI_SELECT_MODIFIER] });
  await activateInspectorPanel(page);
  await page.getByRole('textbox', { name: '分组名称' }).fill('增长驱动');
  await page.getByRole('button', { name: '创建分组' }).click();
  await activateOutlinePanel(page);
  await page.getByRole('button', { name: '折叠 增长驱动' }).click();

  const download = await chooseExport(page, 'SVG 图像');
  await expect(page.getByRole('status', { name: '文件状态' })).toHaveAttribute(
    'data-status',
    'SVG_EXPORTED',
  );
  expect(download.suggestedFilename()).toBe('经营变动瀑布图.svg');
  const svg = (await readDownload(download)).toString('utf8');
  expect(svg).toContain('<svg');
  expect(svg).toContain('经营变动瀑布图');
  expect(svg).toContain('增长驱动');
  expect(svg).not.toContain('销量增长');
  expect(svg).not.toContain('价格提升');
  expect(svg).not.toMatch(
    /<script|foreignObject|javascript:|(?:href|xlink:href)=["']https?:|url\(["']?https?:|sourceRef|ledger:/iu,
  );
  expect(svg.indexOf('期初营业利润')).toBeLessThan(svg.indexOf('增长驱动'));
  expect(svg.indexOf('增长驱动')).toBeLessThan(svg.indexOf('期末净利润'));
  await expect(page.locator('body > div[aria-hidden="true"][style*="-10000px"]')).toHaveCount(0);
});

test('nested JSON preserves the recursive view and SVG exports only its visible projection', async ({
  page,
}) => {
  await openEditor(page);
  await page.getByRole('treeitem', { name: /销量增长/ }).click();
  await page
    .getByRole('treeitem', { name: /价格提升/ })
    .click({ modifiers: [MULTI_SELECT_MODIFIER] });
  await activateInspectorPanel(page);
  await page.getByRole('textbox', { name: '分组名称' }).fill('增长驱动');
  await page.getByRole('button', { name: '创建分组' }).click();
  await activateOutlinePanel(page);
  await page.getByRole('checkbox', { name: '选择 产品结构' }).click();
  await activateInspectorPanel(page);
  await page.getByRole('textbox', { name: '分组名称' }).fill('经营桥');
  await page.getByRole('button', { name: '创建分组' }).click();
  await activateOutlinePanel(page);
  await page.getByRole('button', { name: '折叠 经营桥' }).click();
  await expect(page.locator(EDITOR)).toHaveAttribute('data-view-revision', '3');

  const jsonDownload = await chooseExport(page, 'ViewSpec JSON');
  await expect(page.getByRole('status', { name: '文件状态' })).toHaveAttribute(
    'data-status',
    'JSON_EXPORTED',
  );
  const json = (await readDownload(jsonDownload)).toString('utf8');
  const exported = JSON.parse(json) as {
    readonly revision: number;
    readonly rootOrder: readonly string[];
    readonly groups: Readonly<
      Record<string, { readonly id: string; readonly label: string; readonly childIds: string[] }>
    >;
    readonly collapsedGroupIds: readonly string[];
  };
  const inner = Object.values(exported.groups).find(group => group.label === '增长驱动');
  const outer = Object.values(exported.groups).find(group => group.label === '经营桥');
  expect(inner).toBeDefined();
  expect(outer).toBeDefined();
  expect(inner?.childIds).toEqual(['sales-volume', 'price-impact']);
  expect(outer?.childIds).toEqual([inner?.id, 'product-mix']);
  expect(exported.rootOrder).toContain(outer?.id);
  expect(exported.rootOrder).not.toContain(inner?.id);
  expect(exported.collapsedGroupIds).toEqual([outer?.id]);
  expect(exported.revision).toBe(3);
  expect(json).not.toMatch(/"(?:amount|sourceRef|metadata)"|ledger:/u);
  expect(json).not.toContain('销量增长');
  expect(json).not.toContain('价格提升');

  const svgDownload = await chooseExport(page, 'SVG 图像');
  await expect(page.getByRole('status', { name: '文件状态' })).toHaveAttribute(
    'data-status',
    'SVG_EXPORTED',
  );
  const svg = (await readDownload(svgDownload)).toString('utf8');
  expect(svg).toContain('经营桥');
  expect(svg).not.toContain('增长驱动');
  expect(svg).not.toContain('销量增长');
  expect(svg).not.toContain('价格提升');
  expect(svg).not.toContain('产品结构');
  expect(svg).not.toMatch(
    /sales-volume|price-impact|product-mix|<script|foreignObject|javascript:|sourceRef|metadata|ledger:/iu,
  );
  expect(svg.indexOf('期初营业利润')).toBeLessThan(svg.indexOf('经营桥'));
  expect(svg.indexOf('经营桥')).toBeLessThan(svg.indexOf('经营利润小计'));
  await expect(page.locator('body > div[aria-hidden="true"][style*="-10000px"]')).toHaveCount(0);
});
