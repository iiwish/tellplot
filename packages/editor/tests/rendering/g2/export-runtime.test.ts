import { beforeEach, describe, expect, it, vi } from 'vitest';

import { loadG2ChartConstructor } from '../../../src/rendering/g2/chartRuntime';
import {
  offscreenCanvasDensity,
  withOffscreenG2Render,
} from '../../../src/rendering/g2/exportRuntime';

const g2Mock = vi.hoisted(() => {
  class Chart {
    static instances: Chart[] = [];
    static renderError: Error | undefined;
    static renderPromise: Promise<void> | undefined;
    static canvasMissing = false;

    readonly canvasConfig: { devicePixelRatio?: number } = {};
    readonly resize = vi.fn((width: number, height: number): void => {
      this.resizes.push({ ...this.canvasConfig, width, height });
    });
    readonly resizes: { devicePixelRatio?: number; width: number; height: number }[] = [];
    readonly getContext = vi.fn(() => ({
      canvas: Chart.canvasMissing
        ? undefined
        : { getConfig: () => this.canvasConfig, resize: this.resize },
    }));

    readonly options = vi.fn((): this => this);
    readonly render = vi.fn((): Promise<void> => {
      if (Chart.renderError !== undefined) {
        return Promise.reject(Chart.renderError);
      }
      if (Chart.renderPromise !== undefined) {
        return Chart.renderPromise;
      }
      const host = (this.config as { readonly container: HTMLElement }).container;
      host.append(document.createElement('canvas'));
      return Promise.resolve();
    });
    readonly destroy = vi.fn((): void => undefined);

    constructor(readonly config: unknown) {
      Chart.instances.push(this);
    }
  }

  return { Chart };
});

const svgMock = vi.hoisted(() => {
  class Renderer {
    readonly kind = 'svg';
  }

  return { Renderer };
});

vi.mock('@antv/g2', () => ({ Chart: g2Mock.Chart }));
vi.mock('@antv/g-svg', () => ({ Renderer: svgMock.Renderer }));

beforeEach(() => {
  g2Mock.Chart.instances = [];
  g2Mock.Chart.renderError = undefined;
  g2Mock.Chart.renderPromise = undefined;
  g2Mock.Chart.canvasMissing = false;
  document.body.replaceChildren();
});

describe('offscreen canvas density', () => {
  it.each([
    { pixelRatio: 1, screen: 1, density: 1 },
    { pixelRatio: 1.5, screen: 1, density: 2 },
    { pixelRatio: 3, screen: 1, density: 3 },
    { pixelRatio: 1, screen: 2, density: 2 },
    { pixelRatio: 2, screen: 2, density: 2 },
    { pixelRatio: 3, screen: 2, density: 3 },
    { pixelRatio: 2, screen: 2.5, density: 3 },
    { pixelRatio: 1, screen: 0.5, density: 1 },
    { pixelRatio: 2, screen: Number.NaN, density: 2 },
  ])(
    'renders $pixelRatio x on a $screen x screen at density $density',
    ({ pixelRatio, screen, density }) => {
      expect(offscreenCanvasDensity(pixelRatio, screen)).toBe(density);
    },
  );
});

describe('offscreen G2 export runtime', () => {
  it('aborts a pending render and synchronously releases its chart and host', async () => {
    g2Mock.Chart.renderPromise = new Promise(() => undefined);
    const controller = new AbortController();
    const reason = new Error('stable abort reason');
    const pending = withOffscreenG2Render(
      {
        ownerDocument: document,
        parent: document.body,
        renderer: 'canvas',
        width: 640,
        height: 360,
        spec: { type: 'interval' },
        signal: controller.signal,
      },
      () => undefined,
    );

    await vi.waitFor(() => expect(g2Mock.Chart.instances).toHaveLength(1));
    const chart = g2Mock.Chart.instances[0];
    controller.abort(reason);

    expect(chart?.destroy).toHaveBeenCalledOnce();
    expect(document.body.querySelector('[data-tellplot-offscreen-chart]')).toBeNull();
    await expect(pending).rejects.toBe(reason);
    expect(chart?.destroy).toHaveBeenCalledOnce();
  });

  it('does not leak a chart when abort wins an already-loaded constructor microtask', async () => {
    await loadG2ChartConstructor();
    const controller = new AbortController();
    const reason = new Error('stable constructor abort');
    const pending = withOffscreenG2Render(
      {
        ownerDocument: document,
        parent: document.body,
        renderer: 'canvas',
        width: 640,
        height: 360,
        spec: { type: 'interval' },
        signal: controller.signal,
      },
      () => undefined,
    );
    const rejected = expect(pending).rejects.toBe(reason);

    queueMicrotask(() => controller.abort(reason));

    await rejected;
    expect(document.body.querySelector('[data-tellplot-offscreen-chart]')).toBeNull();
    expect(g2Mock.Chart.instances.every(chart => chart.destroy.mock.calls.length === 1)).toBe(true);
  });

  it('awaits the format reader, then destroys the chart and removes the host', async () => {
    let releaseReader: () => void = () => undefined;
    const readerGate = new Promise<void>(resolve => {
      releaseReader = resolve;
    });
    const pending = withOffscreenG2Render(
      {
        ownerDocument: document,
        parent: document.body,
        renderer: 'canvas',
        width: 640,
        height: 360,
        spec: { type: 'interval' },
      },
      async host => {
        expect(host.isConnected).toBe(true);
        await readerGate;
        return host.querySelector('canvas');
      },
    );

    await vi.waitFor(() => expect(g2Mock.Chart.instances).toHaveLength(1));
    const chart = g2Mock.Chart.instances[0];
    expect(chart?.destroy).not.toHaveBeenCalled();
    expect(document.body.querySelector('[data-tellplot-offscreen-chart]')).not.toBeNull();
    releaseReader();

    const surface = await pending;
    expect(surface).toBeInstanceOf(HTMLCanvasElement);
    expect(chart?.destroy).toHaveBeenCalledOnce();
    expect(document.body.querySelector('[data-tellplot-offscreen-chart]')).toBeNull();
  });

  it.each(['render', 'reader'] as const)(
    'cleans chart and host after a %s failure',
    async phase => {
      if (phase === 'render') {
        g2Mock.Chart.renderError = new Error('private renderer failure');
      }
      const reader = vi.fn(() => {
        if (phase === 'reader') {
          throw new Error('private reader failure');
        }
        return undefined;
      });

      await expect(
        withOffscreenG2Render(
          {
            ownerDocument: document,
            parent: document.body,
            renderer: 'canvas',
            width: 320,
            height: 180,
            spec: { type: 'interval' },
          },
          reader,
        ),
      ).rejects.toThrow();

      expect(g2Mock.Chart.instances[0]?.destroy).toHaveBeenCalledOnce();
      expect(document.body.querySelector('[data-tellplot-offscreen-chart]')).toBeNull();
    },
  );

  it('loads the SVG renderer only for SVG requests', async () => {
    await withOffscreenG2Render(
      {
        ownerDocument: document,
        parent: document.body,
        renderer: 'svg',
        width: 400,
        height: 240,
        spec: { type: 'interval' },
      },
      () => undefined,
    );

    expect(g2Mock.Chart.instances[0]?.config).toEqual(
      expect.objectContaining({ renderer: expect.any(svgMock.Renderer) }),
    );
  });

  it('sets the requested canvas density before the first frame is painted', async () => {
    let releaseRender: () => void = () => undefined;
    g2Mock.Chart.renderPromise = new Promise(resolve => {
      releaseRender = resolve;
    });
    const pending = withOffscreenG2Render(
      {
        ownerDocument: document,
        parent: document.body,
        renderer: 'canvas',
        width: 640,
        height: 360,
        spec: { type: 'interval' },
        pixelRatio: 3,
      },
      () => undefined,
    );

    await vi.waitFor(() => expect(g2Mock.Chart.instances[0]?.resize).toHaveBeenCalledOnce());
    const chart = g2Mock.Chart.instances[0];
    expect(chart?.resizes).toEqual([{ devicePixelRatio: 3, width: 640, height: 360 }]);
    expect(chart?.resize.mock.invocationCallOrder[0]).toBeGreaterThan(
      chart?.render.mock.invocationCallOrder[0] ?? Number.POSITIVE_INFINITY,
    );
    releaseRender();
    await pending;
    expect(chart?.destroy).toHaveBeenCalledOnce();
  });

  it('normalizes a fractional density like G and leaves other surfaces untouched', async () => {
    const request = {
      ownerDocument: document,
      parent: document.body,
      width: 400,
      height: 240,
      spec: { type: 'interval' },
    } as const;
    await withOffscreenG2Render(
      { ...request, renderer: 'canvas', pixelRatio: 1.5 },
      () => undefined,
    );
    await withOffscreenG2Render({ ...request, renderer: 'canvas' }, () => undefined);
    await withOffscreenG2Render({ ...request, renderer: 'svg', pixelRatio: 3 }, () => undefined);

    const [fractional, screenDensity, svg] = g2Mock.Chart.instances;
    expect(fractional?.resizes).toEqual([{ devicePixelRatio: 2, width: 400, height: 240 }]);
    expect(screenDensity?.getContext).not.toHaveBeenCalled();
    expect(svg?.getContext).not.toHaveBeenCalled();
  });

  it('fails closed and cleans up when G2 has not created a canvas to configure', async () => {
    g2Mock.Chart.canvasMissing = true;
    const reader = vi.fn(() => undefined);

    await expect(
      withOffscreenG2Render(
        {
          ownerDocument: document,
          parent: document.body,
          renderer: 'canvas',
          width: 320,
          height: 180,
          spec: { type: 'interval' },
          pixelRatio: 2,
        },
        reader,
      ),
    ).rejects.toThrow('Offscreen canvas is unavailable.');

    expect(reader).not.toHaveBeenCalled();
    expect(g2Mock.Chart.instances[0]?.destroy).toHaveBeenCalledOnce();
    expect(document.body.querySelector('[data-tellplot-offscreen-chart]')).toBeNull();
  });

  it('keeps the supersampled screen density when the request is below the screen ratio', async () => {
    const screen = document.implementation.createHTMLDocument('screen');
    Object.defineProperty(screen, 'defaultView', {
      value: { devicePixelRatio: 2 },
    });
    await withOffscreenG2Render(
      {
        ownerDocument: screen,
        parent: document.body,
        renderer: 'canvas',
        width: 400,
        height: 240,
        spec: { type: 'interval' },
        pixelRatio: 1,
      },
      () => undefined,
    );

    expect(g2Mock.Chart.instances[0]?.resizes).toEqual([
      { devicePixelRatio: 2, width: 400, height: 240 },
    ]);
  });

  it('releases the chart and host once when abort follows the density resize', async () => {
    g2Mock.Chart.renderPromise = new Promise(() => undefined);
    const controller = new AbortController();
    const reason = new Error('abort after resize');
    const reader = vi.fn(() => undefined);
    const pending = withOffscreenG2Render(
      {
        ownerDocument: document,
        parent: document.body,
        renderer: 'canvas',
        width: 640,
        height: 360,
        spec: { type: 'interval' },
        pixelRatio: 3,
        signal: controller.signal,
      },
      reader,
    );
    const rejected = expect(pending).rejects.toBe(reason);

    await vi.waitFor(() => expect(g2Mock.Chart.instances[0]?.resize).toHaveBeenCalledOnce());
    const chart = g2Mock.Chart.instances[0];
    controller.abort(reason);

    await rejected;
    expect(reader).not.toHaveBeenCalled();
    expect(chart?.destroy).toHaveBeenCalledOnce();
    expect(document.body.querySelector('[data-tellplot-offscreen-chart]')).toBeNull();
  });
});
