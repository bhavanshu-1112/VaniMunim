import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

test.describe('Statements view & presenter demo drawer @a11y', () => {
  test('renders localized statements, EOD summary, ?demo=1 drawer, and passes axe-core', async ({
    page,
  }) => {
    await page.goto('/?demo=1');
    await page.getByLabel('Merchant PIN').fill('1234');
    await page.getByRole('button', { name: 'Sign In' }).click();

    await expect(
      page.getByRole('heading', { name: 'Presenter Demo Controls (?demo=1)' }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Noise: HIGH' }).click();
    await expect(page.getByTestId('noise-indicator')).toContainText('Noise: HIGH');

    await page.getByRole('button', { name: 'Statements' }).click();
    await expect(page.getByRole('heading', { name: /Khata Statements/i })).toBeVisible();
    await expect(page.getByRole('heading', { name: /End-of-Day Spoken Summary/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /Announce EOD on Counter/i })).toBeVisible();

    const axe = await new AxeBuilder({ page }).analyze();
    expect(axe.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual(
      [],
    );
  });
});
