import { expect, test } from '@playwright/test';

/**
 * Guards the environment first paint (`#/env`) against silently regaining a heavy chunk.
 *
 * The budget is measured, not aspirational: run this spec, read the `first paint JS` line it
 * logs, and set FIRST_PAINT_JS_BUDGET_BYTES to that number plus ~10%. Raising it is a product
 * decision — do it deliberately, with the new number in the PR, not to make a red run green.
 *
 * Measured 2026-09-07 against `vite preview` (which gzips, so these are wire bytes):
 *   before this change:        404,548 bytes across 14 files
 *   after move catalog off:    351,690 bytes across 13 files
 *   after calc-engine off:     236,378 bytes across 13 files  → budget 260,000 (+10%)
 * Re-measured 2026-12-01 on the weekly VGCPastes refresh: 262,439 bytes across 22 files. The
 * growth is data, not code: the M-C team-sample chunk alone went from 75 KB to 81 KB as the
 * regulation's library filled up, and every regulation's library grows the same way until it
 * ends → budget 290,000 (+10%).
 * The dominant entries are index (81 KB), the two VGCPastes sample chunks (67 KB),
 * regma-pokemon-catalog (44 KB), EnvironmentPage (21 KB) and environment (18 KB).
 */
const FIRST_PAINT_JS_BUDGET_BYTES = 290_000;

/**
 * `move-catalog.ts` (362 KB raw / 55 KB gzip) reached the environment home through
 * `catalog.ts`, which re-exported `moves` and therefore made the shared
 * `regma-pokemon-catalog` chunk statically depend on `regma-moves`. It now loads on demand
 * from the Pokémon detail screen. The environment home renders rankings and team cards and
 * needs no `Move` object at all, so this must stay out of the navigation.
 *
 * `calc-engine` (@smogon/calc, 479 KB raw / 115 KB gzip) reached the entry chunk the same way:
 * Rollup's synthetic `\0commonjsHelpers.js` had no manual-chunk assignment and landed in
 * `calc-engine`, so the entry — which needs that helper for React's CJS build — imported the
 * whole calculator. `vendor-helpers` now owns the helper. Only the lazy CalculatorPage may
 * pull the engine.
 */
const FORBIDDEN_FIRST_PAINT_CHUNKS = ['regma-moves', 'calc-engine'];

test('keeps the move catalog out of the environment first paint and stays inside the JS budget', async ({ page }) => {
  const requestedScripts = new Set<string>();
  page.on('request', (request) => {
    const { pathname } = new URL(request.url());
    if (pathname.endsWith('.js') && pathname !== '/sw.js') requestedScripts.add(pathname);
  });

  await page.goto('/');

  // The onboarding tour is gone with the redesign; the only first-run overlay left is the
  // 数据口径 sheet (01-06), which renders from the snapshot that is already loaded and pulls
  // no chunk of its own — so it is left standing rather than dismissed.

  // First paint is "the environment home is actually usable": the Top 5 ranking rows and the
  // 上位构筑 cards, not just the shell.
  await expect(page.getByRole('heading', { name: '今日环境' })).toBeVisible();
  await expect(page.getByRole('heading', { name: '使用排行' })).toBeVisible();
  await expect(page.getByRole('button', { name: '查看完整使用排行' })).toBeVisible();
  await expect(page.getByRole('heading', { name: '上位构筑', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: '查看全部上位构筑' })).toBeVisible();
  await page.waitForLoadState('networkidle');

  // `content-length` is absent on vite preview's compressed responses, so read what the browser
  // says it actually pulled over the wire (`transferSize`, i.e. compressed bytes + headers).
  const scripts = await page.evaluate(() =>
    performance
      .getEntriesByType('resource')
      .filter((entry): entry is PerformanceResourceTiming => 'transferSize' in entry)
      .filter((entry) => new URL(entry.name).pathname.endsWith('.js') && new URL(entry.name).pathname !== '/sw.js')
      .map((entry) => ({ path: new URL(entry.name).pathname, bytes: entry.transferSize })),
  );
  const totalBytes = scripts.reduce((sum, entry) => sum + entry.bytes, 0);
  console.log(`first paint JS = ${totalBytes} bytes across ${scripts.length} files:\n${
    [...scripts].sort((a, b) => b.bytes - a.bytes).map((entry) => `  ${entry.bytes}\t${entry.path}`).join('\n')
  }`);

  const requested = [...requestedScripts].sort();
  for (const forbidden of FORBIDDEN_FIRST_PAINT_CHUNKS) {
    expect(requested.filter((path) => path.includes(forbidden)), `${forbidden} must not load on #/env`).toEqual([]);
  }
  expect(scripts.length).toBe(requested.length);

  expect(totalBytes).toBeGreaterThan(0);
  expect(totalBytes).toBeLessThanOrEqual(FIRST_PAINT_JS_BUDGET_BYTES);
});
