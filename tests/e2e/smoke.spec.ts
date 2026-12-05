import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

test.describe('Counter journey and accessibility @a11y', () => {
  test('keyboard-only login, credit sale proposal, tap confirm, and axe checks', async ({
    page,
  }) => {
    await page.goto('/');

    // Login view passes axe-core
    const loginHeading = page.getByRole('heading', { name: /VaniMunim Sign In/i });
    await expect(loginHeading).toBeVisible();
    const loginAxe = await new AxeBuilder({ page }).analyze();
    expect(
      loginAxe.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical'),
    ).toEqual([]);

    // Keyboard-only login using PIN 1234
    const pinInput = page.getByLabel('Merchant PIN');
    await pinInput.focus();
    await page.keyboard.type('1234');
    await page.keyboard.press('Enter');

    await expect(page.getByRole('heading', { name: 'Voice Counter' })).toBeVisible();
    await expect(page.getByTestId('agent-status-badge')).toContainText(/Listening/i);

    // Counter view passes axe-core
    const counterAxe = await new AxeBuilder({ page }).analyze();
    expect(
      counterAxe.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical'),
    ).toEqual([]);

    // Keyboard fallback: submit Hinglish credit sale S1
    const textInput = page.getByLabel('Type instruction fallback');
    await textInput.focus();
    await page.keyboard.type('Sharma ji ko do kilo chawal aur ek litre tel udhaar likh do');
    await page.keyboard.press('Enter');

    await expect(page.getByTestId('proposal-state')).toHaveText('AWAITING_CONFIRMATION');
    await expect(page.getByTestId('proposal-card')).toContainText('₹325');
    await expect(page.getByTestId('captions-log')).toContainText('Ramesh Sharma');

    // Proposal active state passes axe-core
    const proposalAxe = await new AxeBuilder({ page }).analyze();
    expect(
      proposalAxe.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical'),
    ).toEqual([]);

    // Keyboard confirm button
    const confirmBtn = page.getByRole('button', { name: 'Confirm' });
    await confirmBtn.focus();
    await page.keyboard.press('Enter');

    await expect(page.getByTestId('captions-log')).toContainText('Entry pakki ho gayi');
    await expect(page.getByTestId('latency-badge')).toContainText(/ms/);
  });
});
