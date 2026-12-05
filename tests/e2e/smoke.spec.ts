import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

test('loads skeleton app and passes axe checks @a11y', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'VaniMunim' })).toBeVisible();

  const accessibilityScanResults = await new AxeBuilder({ page }).analyze();
  const seriousOrCritical = accessibilityScanResults.violations.filter(
    (v) => v.impact === 'serious' || v.impact === 'critical',
  );
  expect(seriousOrCritical).toEqual([]);
});
