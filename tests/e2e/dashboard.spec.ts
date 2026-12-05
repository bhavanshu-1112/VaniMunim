import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

test.describe('Dashboard metrics view and accessibility @a11y', () => {
  test('renders automation, errors avoided, unit economics and passes axe-core', async ({
    page,
  }) => {
    await page.goto('/');
    await page.getByLabel('Merchant PIN').fill('1234');
    await page.getByRole('button', { name: 'Sign In' }).click();
    await expect(page.getByRole('heading', { name: 'Voice Counter' })).toBeVisible();

    const textInput = page.getByLabel('Type instruction fallback');
    await textInput.fill('Verma ji ko teen kilo cheeni udhaar likh do');
    await textInput.press('Enter');
    await expect(page.getByTestId('proposal-state')).toHaveText('AWAITING_CONFIRMATION');
    await page.getByRole('button', { name: 'Confirm' }).click();
    await expect(page.getByTestId('captions-log')).toContainText('Entry pakki ho gayi');

    await page.getByRole('button', { name: 'Dashboard' }).click();
    await expect(page.getByRole('heading', { name: 'Operations & ROI Dashboard' })).toBeVisible();
    await expect(page.getByText(/Completed Transactions/i)).toBeVisible();
    await expect(page.getByText(/Cost per Transaction/i)).toBeVisible();

    const axe = await new AxeBuilder({ page }).analyze();
    expect(axe.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual(
      [],
    );
  });
});
