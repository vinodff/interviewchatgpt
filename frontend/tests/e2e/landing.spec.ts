import { test, expect, type Locator, type Page } from '@playwright/test';

test('landing adapts to screen sizes and opens the workspace', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/');
    await expect(page.locator('.hhi-eyebrow')).toContainText('Live AI Interview Assistant');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Crack every interview.');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.getByText('Can I use it on my phone?', { exact: true }).click();
    await expect(page.getByText('choose Interview, Meeting or Group Discussion', { exact: false })).toBeVisible();
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    await page.screenshot({ path: `../artifacts/ui/landing-${width}.png`, fullPage: true, animations: 'disabled' });
  }
  await expect(page.locator('.hhi-actions a.hhi-secondary')).toHaveAttribute('href', /^\/download(\/(windows|mac))?$/);
  await page.locator('.landing-actions').getByRole('link', { name: 'Try it free', exact: true }).click();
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
  // As in the app, the transcript panel stays closed: the caption shows the line being said.
  await expect(demo.locator('.iwd-caption')).toContainText("Let's start simple.");
  await expect(demo.getByRole('region', { name: 'Conversation transcript' })).toHaveCount(0);
  const answers = demo.getByRole('region', { name: 'Suggested answers' });
  await expect(answers.getByRole('heading', { name: 'Tell me about yourself.' })).toBeVisible();
  await expect(answers.getByText("I'm looking for a team where I can own features end to end.", { exact: false })).toBeVisible();
  // The feature notes on the call's frame slide out on their own once the answer is in.
  await expect(demo.locator('.dw-badge-answers')).toHaveClass(/is-open/);
  await expect(demo.locator('.dw-badge-private')).toHaveClass(/is-open/);
  await expect(demo.locator('.dw-badge-private')).toContainText('Only you can see it');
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

test('homepage desktop preview compares the interviewer view with yours', async ({ page }) => {
  await page.goto('/');
  const demo = await takeOverPreview(page);
  const start = demo.getByRole('button', { name: /Start session/ });
  await expect(start).toBeVisible();
  const line = demo.getByRole('slider', { name: 'Compare what the interviewer sees with what you see' });
  await expect(line).toHaveAttribute('aria-valuenow', '33');

  // Keys move the line; at the far right the whole preview is the interviewer's view, without the app.
  const box = await start.boundingBox();
  if (!box) throw new Error('Start session has no box');
  await line.focus();
  await page.keyboard.press('End');
  await expect(line).toHaveAttribute('aria-valuenow', '100');
  const hitsApp = (x: number, y: number) => page.evaluate(([px, py]) => Boolean(document.elementFromPoint(px, py)?.closest('.dw-yours')), [x, y]);
  expect(await hitsApp(box.x + box.width / 2, box.y + box.height / 2)).toBe(false);
  await expect(start).toBeHidden(); // Out of sight is also out of the tab order.
  await page.keyboard.press('ArrowLeft');
  await expect(line).toHaveAttribute('aria-valuenow', '95');
  await expect(start).toBeVisible();

  // Dragging the line back reveals the window again.
  const stage = await demo.locator('.dw-stage').boundingBox();
  const knob = await line.boundingBox();
  if (!stage || !knob) throw new Error('Preview not laid out');
  await page.mouse.move(knob.x + knob.width / 2, knob.y + knob.height / 2);
  await page.mouse.down();
  await page.mouse.move(stage.x + stage.width * 0.2, knob.y + knob.height / 2, { steps: 8 });
  await page.mouse.up();
  await expect(line).toHaveAttribute('aria-valuenow', '20');
  expect(await hitsApp(box.x + box.width / 2, box.y + box.height / 2)).toBe(true);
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

test('homepage preview switches to the phone: a spoken answer, then code, beside the call', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/');
  const preview = page.locator('#product-preview');
  await preview.scrollIntoViewIfNeeded();
  const desktop = preview.getByRole('tab', { name: 'Desktop' });
  const mobile = preview.getByRole('tab', { name: 'Mobile' });
  await expect(desktop).toHaveAttribute('aria-selected', 'true');

  // Arrow keys move between the two tabs, as in any tab list.
  await desktop.focus();
  await page.keyboard.press('ArrowRight');
  await expect(mobile).toHaveAttribute('aria-selected', 'true');
  await expect(mobile).toBeFocused();
  await expect(preview.locator('.dw-split')).toHaveCount(0);

  // The phone starts its session on its own and answers the interviewer as on a real phone.
  const answer = preview.getByRole('region', { name: 'Suggested answer' });
  await expect(preview.getByRole('region', { name: 'The question in focus' })).toContainText('What is Python?', { timeout: 30000 });
  await expect(answer).toContainText('Python is a high-level, general-purpose programming language', { timeout: 15000 });
  await expect(preview.getByText(/ms \(Instant\)/)).toBeVisible();
  await expect(preview.getByRole('log', { name: 'Live conversation transcript' })).toContainText('What is Python, and why use it?');
  // The next question is a coding one: the answer arrives as a Python code block, and the answer area opens up for it.
  await expect(answer.locator('.answer-code[data-language="python"]')).toContainText('def reverse_string(text):', { timeout: 30000 });
  await expect(preview.getByRole('separator', { name: 'Resize answer area' })).toHaveAttribute('aria-valuenow', '60');

  // Keep answer holds the answer while the conversation moves on; End stops the session.
  await answer.getByRole('button', { name: /Keep answer/ }).click();
  await expect(answer.getByRole('button', { name: /Locked \(Reading\)/ })).toHaveAttribute('aria-pressed', 'true');
  await preview.getByRole('button', { name: 'End interview' }).click();
  await expect(preview.getByRole('button', { name: 'Start interview' })).toBeVisible();

  await desktop.click();
  await expect(preview.locator('.dw-split')).toHaveCount(1);
  expect(errors).toEqual([]);
});

const playingClips = (section: Locator) => section.evaluate(element => [...element.querySelectorAll('video')].filter(video => !video.paused).length);

test('homepage clip gallery turns as the page scrolls, one clip playing at a time', async ({ page }) => {
  await page.goto('/');
  const section = page.locator('section.dr');
  await expect(section).toHaveClass(/is-pinned/);
  const box = await section.evaluate(element => { const rect = element.getBoundingClientRect(); return { top: rect.top + window.scrollY, travel: rect.height - window.innerHeight }; });
  const scrollThrough = (share: number) => page.evaluate(y => window.scrollTo(0, y), Math.round(box.top + share * box.travel));
  const focused = section.locator('.dr-card.is-active');

  await scrollThrough(0);
  await expect(focused.locator('video')).toHaveAttribute('aria-label', 'Clip: What is Python?');
  // Centre the fourth clip. At 50% a fractional section offset can round to either adjacent clip.
  await scrollThrough(3 / 5);
  await expect(focused.locator('video')).toHaveAttribute('aria-label', 'Clip: What is polymorphism?');
  await expect.poll(() => playingClips(section)).toBe(1);
  // The questions are not printed on the cards (the clips carry their own captions), and the loop repeats
  // each clip, but only once in the tab order and for assistive tech.
  await expect(section.locator('.dr-card h3')).toHaveCount(0);
  await expect(section.locator('.dr-card[inert]')).toHaveCount(6);

  // A dot turns the gallery to its clip; the start button is always under the gallery.
  await section.getByRole('button', { name: '6: the Java clip' }).click();
  await expect(focused.locator('video')).toHaveAttribute('aria-label', /JDK, JRE and JVM/);
  await scrollThrough(1);
  await expect(focused.locator('video')).toHaveAttribute('aria-label', /JDK, JRE and JVM/);
  await expect(section.getByRole('link', { name: /Try it free/ })).toBeVisible();
  await expect.poll(() => playingClips(section)).toBe(1);
});

test('homepage clip gallery waits to be played with reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  const section = page.locator('section.dr');
  await expect(section).toHaveClass(/is-static/);
  await section.scrollIntoViewIfNeeded();
  await expect.poll(() => playingClips(section)).toBe(0);
  await section.getByRole('button', { name: 'Show the JavaScript clip' }).click();
  await expect(section.locator('.dr-card.is-active video')).toHaveAttribute('aria-label', 'Clip: What is JavaScript?');
  await expect.poll(() => playingClips(section)).toBe(1);
  await section.getByRole('button', { name: 'Pause clip' }).click();
  await expect.poll(() => playingClips(section)).toBe(0);
});
