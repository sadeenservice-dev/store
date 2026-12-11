import { expect, test } from '@playwright/test';

test.describe('ORBIA Storefront -> Cart -> Test Checkout -> Admin E2E Flow', () => {
  test('visitor launches demo sandbox, shops storefront, completes Stripe test checkout, and verifies order appears in admin', async ({
    page,
  }) => {
    // 1. Start from /admin to provision an isolated demo tenant, then return to store
    await page.goto('/admin');
    await expect(page.getByTestId('demo-admin-banner')).toBeVisible();
    await page.getByTestId('demo-back-to-store-btn').click();

    // 2. Select Sage finish on ORBIA One card
    const oneCard = page.getByTestId('product-card-orbia-one');
    await oneCard.getByRole('button', { name: 'ORBIA One in Sage' }).click();
    await expect(page.getByTestId('color-label-orbia-one')).toHaveText('Sage');

    // 3. Add to cart -> opens drawer with free shipping unlocked ($349 >= $250)
    await oneCard.getByRole('button', { name: 'Add to cart' }).click();
    await expect(page.getByTestId('cart-drawer')).toBeVisible();
    await expect(page.getByTestId('shipping-progress-text')).toContainText(
      'unlocked free 2-day shipping'
    );

    // 4. Proceed to Stripe Test Mode checkout
    await page.getByTestId('drawer-checkout-btn').click();
    await expect(page.getByTestId('checkout-form-view')).toContainText(
      'Test mode, no real payments'
    );

    await page.getByLabel('Full name').fill('Casey Sterling');
    await page.getByLabel('Receipt email').fill('casey@orbia.concept');
    await page.getByLabel('Shipping address').fill('500 Burnside St, Portland, OR 97209');
    await page.getByTestId('submit-test-checkout-btn').click();

    await expect(page.getByTestId('checkout-confirmation-view')).toBeVisible();
    await expect(page.getByTestId('order-status-badge')).toHaveText('PENDING');

    // 5. Trigger Stripe webhook handler to flip order to PAID
    await page.getByTestId('simulate-webhook-btn').click();
    await expect(page.getByTestId('order-status-badge')).toHaveText('PAID');

    await page.getByRole('button', { name: 'Close cart' }).click();

    // 6. Open Admin Dashboard and verify Casey Sterling's new order appears in the admin orders list
    await page.getByTestId('footer-admin-demo-btn').click();
    await expect(page.getByTestId('demo-admin-console')).toBeVisible();
    await page.getByTestId('demo-tab-orders').click();
    await expect(page.getByTestId('demo-admin-console')).toContainText('Casey Sterling');
  });
});
