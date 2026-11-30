import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { SITE_METADATA } from '../src/siteMetadata';

const repositoryRoot = fileURLToPath(new URL('../../..', import.meta.url));

async function readJson(path: string): Promise<Record<string, unknown>> {
  const source = await readFile(
    new URL(path, `${new URL(repositoryRoot, import.meta.url).href}/`),
    'utf8',
  );
  return JSON.parse(source) as Record<string, unknown>;
}

describe('production website deployment contract', () => {
  it('uses the exact workspace toolchain and a stable site build command', async () => {
    const packageJson = await readJson('package.json');
    const scripts = packageJson['scripts'] as Record<string, unknown>;

    expect(packageJson['packageManager']).toBe('pnpm@11.1.3');
    expect((packageJson['engines'] as Record<string, unknown>)['node']).toBe('22.x');
    expect(scripts['build:site']).toBe('pnpm --filter @tellplot/playground build');
  });

  it('builds the Vite app from the repository root with explicit routes and hardening', async () => {
    const config = await readJson('vercel.json');
    const rewrites = config['rewrites'] as readonly Record<string, unknown>[];
    const headers = config['headers'] as readonly Record<string, unknown>[];

    expect(config['framework']).toBe('vite');
    expect(config['installCommand']).toBe('npx --yes pnpm@11.1.3 install --frozen-lockfile');
    expect(config['buildCommand']).toBe('npx --yes pnpm@11.1.3 build:site');
    expect(config['outputDirectory']).toBe('apps/playground/dist');
    expect(rewrites).toEqual([
      { source: '/examples', destination: '/examples/index.html' },
      { source: '/docs', destination: '/docs/index.html' },
      { source: '/playground', destination: '/playground/index.html' },
      { source: '/privacy', destination: '/privacy/index.html' },
    ]);
    expect(JSON.stringify(headers)).toContain('Content-Security-Policy');
    expect(JSON.stringify(headers)).toContain('max-age=0, must-revalidate');
    expect(JSON.stringify(headers)).toContain('max-age=31536000, immutable');
  });

  it('revalidates every HTML route shell, including the privacy page', async () => {
    const config = await readJson('vercel.json');
    const headers = config['headers'] as readonly { source: string; headers: unknown }[];
    const revalidated = headers
      .filter(entry => JSON.stringify(entry.headers).includes('max-age=0, must-revalidate'))
      .map(entry => entry.source);

    expect(revalidated).toEqual(['/', '/examples', '/docs', '/playground', '/privacy']);
  });

  it('allows connections only to the site itself and the anonymous telemetry collector', async () => {
    const config = await readJson('vercel.json');
    const headers = config['headers'] as readonly {
      source: string;
      headers: readonly { key: string; value: string }[];
    }[];
    const csp = headers
      .flatMap(entry => entry.headers)
      .find(header => header.key === 'Content-Security-Policy')?.value;
    const directives = new Map(
      (csp ?? '').split(';').map(directive => {
        const [name = '', ...values] = directive.trim().split(/\s+/u);
        return [name, values] as const;
      }),
    );

    expect(directives.get('connect-src')).toEqual(["'self'", 'https://api.tellplot.com']);
    expect(directives.get('default-src')).toEqual(["'self'"]);
    expect(directives.get('script-src')).toEqual(["'self'"]);
  });

  it('lists every indexable route in the sitemap', async () => {
    const sitemap = await readFile(
      new URL(
        'apps/playground/public/sitemap.xml',
        `${new URL(repositoryRoot, import.meta.url).href}/`,
      ),
      'utf8',
    );
    const locations = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/gu)].map(match => match[1]);

    expect(locations).toEqual(Object.values(SITE_METADATA).map(metadata => metadata.canonicalUrl));
  });
});
