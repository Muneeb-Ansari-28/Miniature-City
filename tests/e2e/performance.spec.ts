import { expect, test } from '@playwright/test';

test('TC-E05: Live scene meets true unmasked draw-call, triangle, agent count, and zero-leak budgets', async ({
  page,
}) => {
  await page.goto('/');
  await expect(page.getByTestId('loading-screen')).toBeHidden({ timeout: 10000 });

  await page.waitForTimeout(2000);
  const earlyStats = await page.evaluate(() => window.__CITY_STATS__);
  expect(earlyStats).toBeDefined();

  // Toggle Rain -> Clear and Quality -> Low -> High to exercise dynamic meshes & PostFX lifecycle
  await page.keyboard.press('r');
  await page.waitForTimeout(600);
  await page.keyboard.press('r');
  await page.waitForTimeout(600);

  const qualityBtn = page.getByRole('button', { name: 'Toggle graphics quality' });
  await qualityBtn.click();
  await page.waitForTimeout(600);
  await qualityBtn.click();

  await page.waitForTimeout(3000);
  const lateStats = await page.evaluate(() => window.__CITY_STATS__);
  expect(lateStats).toBeDefined();

  // Telemetry must report real main-scene draw calls (not EffectComposer's 1-quad reset)
  expect(lateStats!.drawCalls).toBeGreaterThan(10);
  expect(lateStats!.drawCalls).toBeLessThan(100);
  expect(lateStats!.triangles).toBeGreaterThan(5_000);
  expect(lateStats!.triangles).toBeLessThan(150_000);
  expect(lateStats!.activeVehicles).toBeGreaterThanOrEqual(10);
  expect(lateStats!.activePedestrians).toBeGreaterThanOrEqual(20);

  // Zero geometry/texture leak across weather & quality cycles
  expect(lateStats!.geometries).toBe(earlyStats!.geometries);
  expect(lateStats!.textures).toBe(earlyStats!.textures);
});
