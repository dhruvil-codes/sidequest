import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';

const DESKTOP_VIEWPORT = { width: 1440, height: 900 };
const MOBILE_VIEWPORT = { width: 390, height: 844 };
const CAPTURE_DIR = process.env.E2E_CAPTURE_DIR || '';

const EXPIRED_OR_CLOSED_TITLES = [
  'Winter 2025 Expired Seed Grant',
  'Spring Closed Hackathon (Winners Announced)',
  'Undated Ambiguous Builder Program',
];

async function waitForStableLayout(page: Page): Promise<void> {
  await page.evaluate(async () => {
    if (document.fonts && document.fonts.ready) {
      await document.fonts.ready;
    }
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  });
}

async function assertNoHorizontalOverflow(page: Page, routeLabel: string): Promise<void> {
  await waitForStableLayout(page);
  const metrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(
    metrics.scrollWidth,
    `${routeLabel} horizontal overflow: scrollWidth=${metrics.scrollWidth} > innerWidth=${metrics.innerWidth}`
  ).toBeLessThanOrEqual(metrics.innerWidth);
}

async function captureIfEnabled(
  page: Page,
  filename: string,
  options?: { fullPage?: boolean }
): Promise<void> {
  if (!CAPTURE_DIR) return;
  fs.mkdirSync(CAPTURE_DIR, { recursive: true });
  await waitForStableLayout(page);
  await page.screenshot({
    path: path.join(CAPTURE_DIR, filename),
    fullPage: options?.fullPage ?? true,
  });
}

async function checkResponsiveAndCapture(
  page: Page,
  routeLabel: string,
  capturePrefix: string,
  options?: { desktopFullPage?: boolean }
): Promise<void> {
  await page.setViewportSize(DESKTOP_VIEWPORT);
  await assertNoHorizontalOverflow(page, `${routeLabel} [desktop 1440x900]`);
  await captureIfEnabled(page, `${capturePrefix}-desktop.png`, {
    fullPage: options?.desktopFullPage ?? true,
  });

  await page.setViewportSize(MOBILE_VIEWPORT);
  await assertNoHorizontalOverflow(page, `${routeLabel} [mobile 390x844]`);
  await captureIfEnabled(page, `${capturePrefix}-mobile.png`, { fullPage: true });

  await page.setViewportSize(DESKTOP_VIEWPORT);
  await waitForStableLayout(page);
}

function parseCreditsFromPill(text: string): number {
  const match = text.replace(/,/g, '').match(/(\d+)/);
  if (!match) {
    throw new Error(`Could not parse credit count from "${text}"`);
  }
  return Number(match[1]);
}

test.describe('Sidequest (88+ Edition) Full E2E Verification', () => {
  test('all 6 journeys, strict deadline gate, persisted Deep Prep Brief, low-credit guard, settings, disconnect, and responsive checks', async ({
    page,
    context,
  }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);

    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    const serverErrors: string[] = [];
    let allowExpectedSsrf400Console = false;

    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        const txt = msg.text();
        if (allowExpectedSsrf400Console && txt.includes('status of 400')) {
          return;
        }
        consoleErrors.push(txt);
      }
    });

    page.on('pageerror', (err) => {
      pageErrors.push(String(err));
    });

    page.on('response', (res) => {
      if (res.status() >= 500) {
        serverErrors.push(`${res.status()} ${res.request().method()} ${res.url()}`);
      }
    });

    await page.setViewportSize(DESKTOP_VIEWPORT);

    // =========================================================================
    // 1. LANDING (/)
    // =========================================================================
    await page.goto('/');
    await expect(
      page.getByText('Free forever using your own Context.dev credits.')
    ).toBeVisible();
    await expect(page.getByRole('link', { name: 'Sign in' })).toBeVisible();
    await expect(
      page.getByRole('heading', { level: 1, name: /Grants, credits, and hackathons/i })
    ).toBeVisible();
    await expect(page.getByText('matched to what you build')).toBeVisible();
    await expect(page.getByTestId('hero-primary-cta')).toContainText('Connect with Context.dev');

    // Capture Landing desktop + mobile & check 0px overflow
    await checkResponsiveAndCapture(page, '/', 'sidequest-landing');

    // Interactive Hero Showcase tabs: For You -> Saved -> Applied
    const showcase = page.getByTestId('hero-showcase');
    await expect(showcase.getByRole('tab', { name: 'For You' })).toHaveAttribute(
      'aria-selected',
      'true'
    );
    await expect(showcase.getByText('Startup Cloud & Workers Credits')).toBeVisible();

    await showcase.getByRole('tab', { name: 'Saved' }).click();
    await expect(showcase.getByRole('tab', { name: 'Saved' })).toHaveAttribute(
      'aria-selected',
      'true'
    );
    await expect(showcase.getByText('Closing soon')).toBeVisible();
    await expect(showcase.getByText('6d left')).toBeVisible();

    await showcase.getByRole('tab', { name: 'Applied' }).click();
    await expect(showcase.getByRole('tab', { name: 'Applied' })).toHaveAttribute(
      'aria-selected',
      'true'
    );
    await expect(showcase.getByText('Active tracker')).toBeVisible();
    await expect(showcase.getByText('Submitted', { exact: true })).toBeVisible();

    // Return to For You tab for clean state
    await showcase.getByRole('tab', { name: 'For You' }).click();

    // Daily Feed | Deep Prep feature bento toggle
    await expect(page.getByRole('heading', { name: 'Verified daily matches' })).toBeVisible();
    await page.getByRole('radio', { name: 'Deep Prep' }).click();
    await expect(page.getByRole('heading', { name: '1-click Deep Prep Brief' })).toBeVisible();
    await page.getByRole('radio', { name: 'Daily Feed' }).click();
    await expect(page.getByRole('heading', { name: 'Verified daily matches' })).toBeVisible();

    // OAuth decline flow -> ?declined=1 notice + dismiss
    await page.goto('/auth/context/start?simulate=decline');
    await expect(page).toHaveURL(/\/\?declined=1/);
    const authNotice = page.getByTestId('auth-notice');
    await expect(authNotice).toBeVisible();
    await expect(authNotice).toContainText('Sign-in was canceled');
    await authNotice.getByRole('button', { name: 'Dismiss' }).click();
    await expect(authNotice).toBeHidden();

    // =========================================================================
    // 2. OAUTH -> SETUP (/setup)
    // =========================================================================
    await page.getByTestId('hero-primary-cta').click();
    await expect(page).toHaveURL(/\/setup$/);
    const profileInput = page.locator('#profile-url');
    await expect(profileInput).toBeVisible();

    // Check responsive overflow & capture /setup
    await checkResponsiveAndCapture(page, '/setup', 'sidequest-setup');

    // Submit bare shorthand github.com/octocat
    await profileInput.fill('github.com/octocat');
    await expect(page.getByText('https://github.com/octocat')).toBeVisible();
    await page.getByTestId('setup-submit-cta').click();

    // Verify live 4-step progress view renders and navigates to /feed on completion
    await expect(page.getByTestId('setup-progress')).toBeVisible();
    await expect(page.getByTestId('setup-progress').locator('li')).toHaveCount(4);
    await expect(page).toHaveURL(/\/feed/, { timeout: 20_000 });

    // =========================================================================
    // 3. DAILY FEED (/feed)
    // =========================================================================
    const cards = page.getByTestId('opportunity-card');
    await expect(cards).toHaveCount(9);

    // Strictly assert ZERO expired/closed/undated fixtures appear
    const feedBodyText = await page.locator('main').innerText();
    for (const forbidden of EXPIRED_OR_CLOSED_TITLES) {
      expect(feedBodyText).not.toContain(forbidden);
    }

    // Check responsive overflow & capture /feed desktop + mobile
    await checkResponsiveAndCapture(page, '/feed', 'sidequest-feed');

    // Filter by category: Startup Credits -> Grants -> All
    const filterGroup = page.getByRole('group', { name: 'Filter by category' });
    await filterGroup.getByRole('button', { name: 'Startup Credits' }).click();
    await expect(cards).toHaveCount(1);
    await expect(cards.first()).toContainText('Cloudflare for Startups');

    await filterGroup.getByRole('button', { name: 'Grants' }).click();
    await expect(cards).toHaveCount(2);

    await filterGroup.getByRole('button', { name: 'All' }).click();
    await expect(cards).toHaveCount(9);

    // Sort by Closing Soon -> soonest deadline (Agentic Web Builders Sprint, 6d) comes first
    await page.getByRole('radio', { name: 'Closing Soon' }).click();
    await expect(cards.first()).toContainText('Agentic Web Builders Sprint 2026');

    // Save two cards (24d deadline first, then 6d deadline) and verify Saved tab sorts soonest first
    const protocolCard = cards.filter({
      hasText: 'Protocol Labs Open Dev Infrastructure Grant',
    });
    await protocolCard.getByRole('button', { name: 'Save' }).click();
    await expect(protocolCard.getByRole('button', { name: 'Saved' })).toBeVisible();

    const sprintCard = cards.filter({ hasText: 'Agentic Web Builders Sprint 2026' });
    await sprintCard.getByRole('button', { name: 'Save' }).click();
    await expect(sprintCard.getByRole('button', { name: 'Saved' })).toBeVisible();

    // Hide a card and verify Undo toast restores it
    const gitcoinCard = cards.filter({ hasText: 'Open Agent Eval Harness SDK Bounty' });
    await gitcoinCard.getByRole('button', { name: /Hide/i }).click();
    await expect(cards).toHaveCount(8);
    const toast = page.locator('[data-slot="toast"]').filter({ hasText: 'Hidden' });
    await expect(toast).toBeVisible();
    await toast.getByRole('button', { name: 'Undo' }).click();
    await expect(cards).toHaveCount(9);
    await expect(
      cards.filter({ hasText: 'Open Agent Eval Harness SDK Bounty' })
    ).toHaveCount(1);

    // Switch to Saved tab and verify sorting by soonest deadline (6d before 24d)
    const desktopNav = page.getByRole('navigation', { name: 'Feed views', exact: true });
    await desktopNav.getByRole('button', { name: /Saved/i }).click();
    await expect(page).toHaveURL(/\/feed\?tab=saved/);
    await expect(cards).toHaveCount(2);
    await expect(cards.nth(0)).toContainText('Agentic Web Builders Sprint 2026');
    await expect(cards.nth(1)).toContainText('Protocol Labs Open Dev Infrastructure Grant');

    // Switch back to For You and click Refresh feed -> verify live update (+2 new matches = 11)
    await desktopNav.getByRole('button', { name: /For You/i }).click();
    await expect(cards).toHaveCount(9);
    await page.getByTestId('refresh-feed-btn').click();
    await expect(cards).toHaveCount(11, { timeout: 15_000 });
    await expect(page.getByText('NLnet NGI0 Commons Open Web Grant')).toBeVisible();
    await expect(page.getByText('Structured Tool-Use & Eval Open Bounty')).toBeVisible();

    // Confirm still ZERO expired/closed fixtures after refresh
    const refreshedFeedText = await page.locator('main').innerText();
    for (const forbidden of EXPIRED_OR_CLOSED_TITLES) {
      expect(refreshedFeedText).not.toContain(forbidden);
    }

    // =========================================================================
    // 4. OPPORTUNITY DETAIL & DEEP PREP BRIEF (/opportunity/:id)
    // =========================================================================
    const mozillaCard = cards.filter({ hasText: 'Mozilla Builders Open AI Tooling Grant' });
    await mozillaCard.getByRole('link', { name: 'Open brief' }).click();
    await expect(page).toHaveURL(/\/opportunity\//);

    // Verify snapshot + eligibility checklist indicators
    await expect(
      page.getByRole('heading', { level: 1, name: 'Mozilla Builders Open AI Tooling Grant' })
    ).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Eligibility checklist' })).toBeVisible();
    const eligibilityIndicators = page.locator('ul li span[aria-label="Met"], ul li span[aria-label="Check"]');
    expect(await eligibilityIndicators.count()).toBeGreaterThanOrEqual(3);

    // Record credits before generating Deep Prep Brief
    const creditPill = page.getByTestId('credit-pill');
    await expect(creditPill).toBeVisible();
    const creditsBefore = parseCreditsFromPill(await creditPill.innerText());

    // Generate Deep Prep Brief
    await page.getByTestId('generate-prep-btn').click();
    const prepContent = page.getByTestId('prep-brief-content');
    await expect(prepContent).toBeVisible({ timeout: 15_000 });
    await expect(prepContent.getByRole('heading', { name: '1. What they actually pick' })).toBeVisible();
    await expect(prepContent.getByRole('heading', { name: '2. Your strongest angle' })).toBeVisible();
    await expect(
      prepContent.getByRole('heading', { name: /3\. Tailored pitch/i })
    ).toBeVisible();
    await expect(
      prepContent.getByRole('heading', { name: '4. Checklist & watchouts' })
    ).toBeVisible();

    // Confirm credit pill dropped by exactly 100
    const creditsAfterGen = parseCreditsFromPill(await creditPill.innerText());
    expect(creditsAfterGen).toBe(creditsBefore - 100);

    // Dismiss transient toast so evidence screenshot has zero overlay obstruction
    const briefToast = page.locator('[data-slot="toast"]').filter({ hasText: 'Deep Prep Brief' });
    if (await briefToast.isVisible()) {
      await briefToast.getByRole('button', { name: 'Dismiss' }).click();
      await expect(briefToast).toBeHidden();
    }

    // Check responsive overflow & capture /opportunity/:id with generated Deep Prep Brief
    await checkResponsiveAndCapture(page, '/opportunity/:id', 'sidequest-prep');

    // Reload page -> brief persists with 0 extra credits spent
    await page.reload();
    await expect(page.getByTestId('prep-brief-content')).toBeVisible();
    const creditsAfterReload = parseCreditsFromPill(await creditPill.innerText());
    expect(creditsAfterReload).toBe(creditsAfterGen);

    // Copy full brief
    await page.getByTestId('copy-brief-btn').click();
    await expect(page.getByTestId('copy-brief-btn')).toContainText('Copied');
    const clipboardText = await page.evaluate(() => navigator.clipboard.readText());
    expect(clipboardText).toContain('Mozilla Builders Open AI Tooling Grant');

    // Mark as Applied -> switch status to Submitted -> verify under Applied tab
    await page.getByTestId('mark-applied-btn').click();
    const detailStatus = page.getByTestId('detail-status-select');
    await expect(detailStatus).toBeVisible();
    await detailStatus.selectOption('submitted');
    await expect(detailStatus).toHaveValue('submitted');

    await page.goto('/feed?tab=applied');
    const appliedRows = page.getByTestId('applied-row');
    await expect(appliedRows).toHaveCount(1);
    await expect(appliedRows.first()).toContainText('Mozilla Builders Open AI Tooling Grant');
    await expect(appliedRows.first().locator('select')).toHaveValue('submitted');

    // Low-credit guard on another un-prepped opportunity (set credits to 50 via POST /api/demo/credits)
    await page.goto('/feed?tab=for_you');
    await cards
      .filter({ hasText: 'Agentic Web Builders Sprint 2026' })
      .getByRole('link', { name: 'Open brief' })
      .click();
    await expect(page).toHaveURL(/\/opportunity\//);
    await expect(page.getByTestId('generate-prep-btn')).toBeEnabled();

    const demoCreditRes = await page.evaluate(async () => {
      const res = await fetch('/api/demo/credits', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ creditsRemaining: 50 }),
      });
      return { status: res.status, body: await res.json() };
    });
    expect(demoCreditRes.status).toBe(200);

    await page.reload();
    await expect(creditPill).toContainText('50 credits left');
    await expect(creditPill).toHaveAttribute('data-low-credits', 'true');
    const lowGuard = page.getByTestId('low-credit-guard');
    await expect(lowGuard).toBeVisible();
    await expect(
      lowGuard.locator('a[href="https://www.context.dev/settings/billing"]')
    ).toBeVisible();
    await expect(page.getByTestId('generate-prep-btn')).toBeDisabled();

    // =========================================================================
    // 5. SETTINGS (/settings)
    // =========================================================================
    await page.goto('/settings');
    await expect(
      page.getByRole('heading', { level: 1, name: /Workspace settings/i })
    ).toBeVisible();

    // Check responsive overflow & capture /settings
    await checkResponsiveAndCapture(page, '/settings', 'sidequest-settings');

    // Add & remove a skill tag + save preferences
    await page.getByTestId('skills-input').fill('Zig');
    await page.getByTestId('skills-add-btn').click();
    await expect(page.getByTestId('skills-tag').filter({ hasText: 'Zig' })).toHaveCount(1);
    await page.getByRole('button', { name: 'Remove Zig' }).click();
    await expect(page.getByTestId('skills-tag').filter({ hasText: 'Zig' })).toHaveCount(0);

    await page.getByTestId('save-preferences-btn').click();
    await expect(
      page.locator('[data-slot="toast"]').filter({ hasText: 'Preferences saved' })
    ).toContainText('Preferences saved');

    // Toggle a daily monitor Off -> On
    const firstMonitor = page.getByTestId('monitor-item').first();
    const firstSwitch = firstMonitor.getByRole('switch');
    await expect(firstSwitch).toHaveAttribute('aria-checked', 'true');
    await firstSwitch.click();
    await expect(firstSwitch).toHaveAttribute('aria-checked', 'false');
    await expect(firstMonitor).toContainText('Paused');
    await firstSwitch.click();
    await expect(firstSwitch).toHaveAttribute('aria-checked', 'true');
    await expect(firstMonitor).toContainText('Active');

    // Test invalid SSRF watchlist URL (http://127.0.0.1) inline error
    allowExpectedSsrf400Console = true;
    await page.getByTestId('watchlist-url-input').fill('http://127.0.0.1');
    await page.getByTestId('add-monitor-btn').click();
    await expect(page.getByTestId('monitor-error')).toBeVisible();
    await expect(page.getByTestId('monitor-error')).toContainText(/https:\/\//i);
    allowExpectedSsrf400Console = false;

    // Add & delete a valid HTTPS custom watchlist URL
    const initialMonitorCount = await page.getByTestId('monitor-item').count();
    await page.getByTestId('watchlist-url-input').fill('https://grants.example.org/open-calls');
    await page.getByLabel('Custom watchlist label').fill('Example Open Grants');
    await page.getByTestId('add-monitor-btn').click();
    await expect(page.getByTestId('monitor-item')).toHaveCount(initialMonitorCount + 1);
    await expect(page.getByTestId('monitors-list')).toContainText('Example Open Grants');

    await page.getByRole('button', { name: 'Delete Example Open Grants' }).click();
    await expect(page.getByTestId('monitor-item')).toHaveCount(initialMonitorCount);
    await expect(page.getByTestId('monitors-list')).not.toContainText('Example Open Grants');

    // Verify live credit usage bar
    await expect(page.getByText('50 credits remaining')).toBeVisible();
    await expect(page.getByText('950 of 1,000 credits used this billing cycle')).toBeVisible();

    // Disconnect Context.dev (2-step confirmation) -> redirects to / and /api/me is unauthenticated
    await page.getByTestId('disconnect-btn').click();
    await expect(page.getByTestId('confirm-disconnect-btn')).toBeVisible();
    await page.getByTestId('confirm-disconnect-btn').click();
    await expect(page).toHaveURL(/\/$/);

    const meAfterDisconnect = await page.evaluate(async () => {
      const res = await fetch('/api/me');
      return { status: res.status, body: await res.json() };
    });
    expect(meAfterDisconnect.status).toBe(200);
    expect(meAfterDisconnect.body.authenticated).toBe(false);

    // =========================================================================
    // 6. FINAL ERROR INVARIANTS
    // =========================================================================
    expect(consoleErrors, `Unexpected console errors: ${consoleErrors.join('; ')}`).toEqual([]);
    expect(pageErrors, `Uncaught page errors: ${pageErrors.join('; ')}`).toEqual([]);
    expect(serverErrors, `5xx server responses: ${serverErrors.join('; ')}`).toEqual([]);
  });
});
