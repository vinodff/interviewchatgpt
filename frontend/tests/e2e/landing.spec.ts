import { test, expect, type Page } from '@playwright/test';

test('landing adapts to screen sizes and opens the workspace', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Crack every interview.');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.getByText('Can I use it on my phone?', { exact: true }).click();
    await expect(page.getByText('Yes. The interview screen adapts', { exact: false })).toBeVisible();
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    await page.screenshot({ path: `../artifacts/ui/landing-${width}.png`, fullPage: true, animations: 'disabled' });
  }
  await expect(page.locator('.hhi-actions .hhi-secondary')).toHaveAttribute('href', /^\/download(\/(windows|mac))?$/);
  await page.locator('.landing-actions').getByRole('link', { name: 'Start live interview', exact: true }).click();
  await expect(page).toHaveURL(/\/interview\?view=live$/);
  await expect(page.locator('.workspace, .auth-page')).toBeVisible();
  expect(errors).toEqual([]);
});

test('existing password recovery links reach workspace', async ({ page }) => {
  await page.route('**/api/auth/me', route => route.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ detail: 'Sign in required' }) }));
  await page.goto('/?reset=example-token');
  await expect(page.getByRole('heading', { name: 'Choose a new password.' })).toBeVisible();
  await expect(page.getByLabel('New password', { exact: true })).toBeVisible();
  // Auth consumes the recovery token and removes it from the address bar.
  await expect(page).toHaveURL(/\/interview$/);
});


/**
 * Hand the preview to the visitor (any press inside it does), then scroll to it. The press is
 * dispatched rather than clicked: a click waits for the scroll parallax to settle, by which time
 * the preview may already have started on its own.
 */
async function takeOverPreview(page: Page) {
  const demo = page.locator('#product-preview');
  await expect(demo.locator('.dw-canvas')).toBeAttached(); // Rendered once hydrated and measured.
  await demo.locator('.dw-stage').dispatchEvent('pointerdown');
  await demo.scrollIntoViewIfNeeded();
  return demo;
}

test('homepage desktop preview starts on its own: transcript, then a streamed answer', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/');
  const demo = page.locator('#product-preview');
  await demo.scrollIntoViewIfNeeded();
  await expect(demo.getByText('Sample session: no microphone, nothing recorded.', { exact: false })).toBeVisible();
  // No clicks: the window opens, the session starts, and the interviewer's first question is answered.
  const transcript = demo.getByRole('region', { name: 'Conversation transcript' });
  await expect(transcript.getByText('Hi! Thanks for joining us today.')).toBeVisible();
  const answers = demo.getByRole('region', { name: 'Suggested answers' });
  await expect(answers.getByRole('heading', { name: 'Tell me about yourself.' })).toBeVisible();
  await expect(answers.getByText("I'm looking for a team where I can own features end to end.", { exact: false })).toBeVisible();
  await demo.getByRole('button', { name: 'End session' }).click();
  await demo.getByRole('button', { name: 'Click again to end the session' }).click();
  await expect(demo.getByText(/Preview ended · \d+ answers?\./)).toBeVisible();
  // Ending is taking over: the preview waits for the visitor instead of starting again.
  await page.waitForTimeout(4000);
  await expect(demo.getByRole('button', { name: /Start session/ })).toBeVisible();
  expect(errors).toEqual([]);
});

test('homepage desktop preview restarts with fresh controls and leaves page keys alone', async ({ page }) => {
  await page.goto('/');
  const demo = await takeOverPreview(page);
  await demo.getByRole('button', { name: /Start session/ }).click();
  await demo.getByRole('button', { name: 'Hold this answer' }).click();
  await expect(demo.getByRole('button', { name: 'Resume new answers' })).toHaveAttribute('aria-pressed', 'true');
  await demo.getByRole('button', { name: 'Restart' }).click();
  await expect(demo.getByRole('button', { name: 'Hold this answer' })).toHaveAttribute('aria-pressed', 'false');
  // Ctrl+G pressed elsewhere on the page is the browser's, not the preview's Glance shortcut.
  await page.getByRole('heading', { level: 1 }).click();
  await page.keyboard.press('Control+g');
  await demo.getByRole('button', { name: 'Session options' }).click();
  await expect(demo.getByRole('menuitemcheckbox', { name: /^Glance: Off/ })).toBeVisible();
});

test('homepage desktop preview answers a typed question with reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  const demo = await takeOverPreview(page);
  await demo.getByRole('button', { name: /Start session/ }).click();
  await demo.getByRole('button', { name: 'Chat', exact: true }).click();
  await demo.getByRole('textbox', { name: 'Type a question' }).fill('What is your biggest weakness?');
  await demo.getByRole('button', { name: 'Send question' }).click();
  const answers = demo.getByRole('region', { name: 'Suggested answers' });
  await expect(answers.getByRole('heading', { name: "What's your biggest weakness?" })).toBeVisible();
  await expect(answers.getByText('Honestly, I used to say yes to too many things at once.', { exact: false })).toBeVisible();
});
