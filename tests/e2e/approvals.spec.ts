import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

test.describe('Two-tab owner approval & workflow timeline @a11y', () => {
  test('S7 over-limit approval from owner tab announces back to counter & shows audit timeline', async ({
    browser,
  }) => {
    const counterCtx = await browser.newContext();
    const ownerCtx = await browser.newContext();
    const counterPage = await counterCtx.newPage();
    const ownerPage = await ownerCtx.newPage();

    // 1. Shopkeeper signs in on Tab 1
    await counterPage.goto('/');
    await counterPage.getByLabel('Merchant PIN').fill('1234');
    await counterPage.getByRole('button', { name: 'Sign In' }).click();
    await expect(counterPage.getByRole('heading', { name: 'Voice Counter' })).toBeVisible();

    // Propose over-credit-limit sale for Kailash (balance ₹4,800 / limit ₹5,000)
    await counterPage
      .getByLabel('Type instruction fallback')
      .fill('Kailash ko 5 kilo chawal udhaar likh do');
    await counterPage.getByRole('button', { name: 'Send' }).click();
    await expect(counterPage.getByTestId('proposal-state')).toHaveText('AWAITING_CONFIRMATION');
    await counterPage.getByRole('button', { name: 'Confirm' }).click();
    await expect(counterPage.getByTestId('captions-log')).toContainText(/owner approval|malik/i);

    // 2. Owner signs in on Tab 2 and opens Approvals tab
    await ownerPage.goto('/');
    await ownerPage.getByLabel('Merchant PIN').fill('9999');
    await ownerPage.getByRole('button', { name: 'Sign In' }).click();
    await ownerPage.getByRole('button', { name: 'Approvals' }).click();

    await expect(ownerPage.getByTestId('approval-card').first()).toContainText('Kailash Gupta');
    const aprAxe = await new AxeBuilder({ page: ownerPage }).analyze();
    expect(
      aprAxe.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical'),
    ).toEqual([]);

    await ownerPage.getByRole('button', { name: 'Approve' }).first().click();
    await expect(ownerPage.getByText(/Approval approved successfully/i)).toBeVisible();

    // 3. Counter tab receives live spoken/text announcement
    await expect(counterPage.getByTestId('captions-log')).toContainText(/Malik ne entry approve/i);

    // 4. Inspect Workflow Timeline on Counter tab
    await counterPage.getByRole('button', { name: 'Timeline' }).click();
    await expect(counterPage.getByTestId('timeline-steps')).toContainText('Actor: HUMAN');
    await expect(counterPage.getByTestId('timeline-steps')).toContainText('! Exception');

    const timelineAxe = await new AxeBuilder({ page: counterPage }).analyze();
    expect(
      timelineAxe.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical'),
    ).toEqual([]);

    await counterCtx.close();
    await ownerCtx.close();
  });
});
