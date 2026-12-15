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

async function waitForStableLayout(page: Page, extraMs = 200): Promise<void> {
  await page.evaluate(async () => {
    if (document.fonts && document.fonts.ready) {
      await document.fonts.ready;
    }
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  });
  if (extraMs > 0) {
    await page.waitForTimeout(extraMs);
  }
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
  await waitForStableLayout(page, 400);
  await page.screenshot({
    path: path.join(CAPTURE_DIR, filename),
    fullPage: options?.fullPage ?? false,
  });
}

function parseCreditsFromPill(text: string): number {
  const match = text.replace(/,/g, '').match(/(\d+)/);
  if (!match) {
    throw new Error(`Could not parse credit count from "${text}"`);
  }
  return Number(match[1]);
}

test.describe('Sidequest Conversational Workspace Full E2E Verification', () => {
  test('Hero branding & multi-URL -> OAuth -> SSE scan -> SVG Graph -> In-thread Deep Prep & mobile wrap -> Chat filter & URL add -> Drawers & legacy redirects', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    const unexpectedHttpErrors: string[] = [];
    let allowExpectedInvalidUrl400 = false;

    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        const txt = msg.text();
        if (allowExpectedInvalidUrl400 && txt.includes('400')) {
          return;
        }
        consoleErrors.push(txt);
      }
    });

    page.on('pageerror', (err) => {
      pageErrors.push(String(err));
    });

    page.on('response', (res) => {
      if (res.status() >= 400) {
        if (
          allowExpectedInvalidUrl400 &&
          res.status() === 400 &&
          res.url().includes('/auth/context/prepare')
        ) {
          return;
        }
        unexpectedHttpErrors.push(`${res.status()} ${res.request().method()} ${res.url()}`);
      }
    });

    await page.setViewportSize(DESKTOP_VIEWPORT);

    // =========================================================================
    // 1. HERO (/): Chevron brand, Geist font, Context.dev blue CTAs, responsive
    // =========================================================================
    await page.goto('/', { waitUntil: 'networkidle' });
    await waitForStableLayout(page, 300);

    const heroAudit = await page.evaluate(async () => {
      await document.fonts.ready;
      const loadedFonts = Array.from(document.fonts)
        .filter((f) => f.status === 'loaded')
        .map((f) => f.family);
      const bodyFont = getComputedStyle(document.body).fontFamily;
      const h1 = document.querySelector('h1');
      const h1Font = h1 ? getComputedStyle(h1).fontFamily : '';

      const brandSvg = document.querySelector('header svg[aria-label="sidequest"]');
      const brandRect = brandSvg ? brandSvg.getBoundingClientRect() : null;
      const brandViewBox = brandSvg ? brandSvg.getAttribute('viewBox') : null;

      const heroBtn = document.querySelector('[data-testid="hero-submit-button"]');
      const heroBtnStyle = heroBtn ? getComputedStyle(heroBtn) : null;
      const heroBtnHasContextMark = Boolean(
        heroBtn?.querySelector('svg[viewBox="0 0 772.32 531.2"]')
      );

      const signinBtn = document.querySelector('[data-testid="topbar-signin-button"]');
      const signinBtnStyle = signinBtn ? getComputedStyle(signinBtn) : null;
      const signinBtnHasContextMark = Boolean(
        signinBtn?.querySelector('svg[viewBox="0 0 772.32 531.2"]')
      );

      return {
        loadedFonts: [...new Set(loadedFonts)],
        bodyFont,
        h1Font,
        brandVisible: Boolean(brandRect && brandRect.width > 50 && brandRect.height > 10),
        brandViewBox,
        heroBtnBg: heroBtnStyle?.backgroundColor ?? null,
        heroBtnHasContextMark,
        signinBtnBg: signinBtnStyle?.backgroundColor ?? null,
        signinBtnHasContextMark,
      };
    });

    expect(heroAudit.brandVisible).toBe(true);
    expect(heroAudit.brandViewBox).toBe('-3 -4 779 129');
    expect(heroAudit.loadedFonts.some((f) => /geist/i.test(f))).toBe(true);
    expect(heroAudit.bodyFont).toMatch(/geist/i);
    expect(heroAudit.h1Font).toMatch(/geist/i);
    expect(heroAudit.heroBtnBg).toBe('rgb(37, 99, 235)');
    expect(heroAudit.heroBtnHasContextMark).toBe(true);
    expect(heroAudit.signinBtnBg).toBe('rgb(37, 99, 235)');
    expect(heroAudit.signinBtnHasContextMark).toBe(true);

    await assertNoHorizontalOverflow(page, '/ [desktop 1440x900]');
    await page.setViewportSize(MOBILE_VIEWPORT);
    await assertNoHorizontalOverflow(page, '/ [mobile 390x844]');
    await page.setViewportSize(DESKTOP_VIEWPORT);
    await waitForStableLayout(page);

    // OAuth decline flow shows recoverable notice
    await page.goto('/auth/context/start?simulate=decline');
    await expect(page).toHaveURL(/\/\?declined=1/);
    await expect(page.getByTestId('hero-auth-notice')).toBeVisible();
    await page.goto('/', { waitUntil: 'networkidle' });

    // =========================================================================
    // 2. MULTI-URL PROGRESSIVE REVEAL & INVALID URL GUARD
    // =========================================================================
    await expect(page.getByTestId('hero-multi-url-bar')).toHaveCount(0);
    await expect(page.getByTestId('hero-add-link-button')).toHaveCount(0);

    const urlInput = page.getByTestId('hero-url-input');
    const heroSubmit = page.getByTestId('hero-submit-button');

    allowExpectedInvalidUrl400 = true;
    await urlInput.fill('http://127.0.0.1/private');
    await heroSubmit.click();
    await expect(page.getByTestId('hero-url-error')).toBeVisible();
    await expect(page.getByTestId('hero-url-error')).toContainText(/https:\/\//i);
    allowExpectedInvalidUrl400 = false;

    await urlInput.fill('');
    await expect(page.getByTestId('hero-multi-url-bar')).toHaveCount(0);

    await urlInput.fill('https://github.com/vercel');
    await expect(page.getByTestId('hero-multi-url-bar')).toBeVisible();
    await expect(page.getByTestId('hero-add-link-button')).toBeVisible();
    await expect(page.getByTestId('hero-add-link-button')).toContainText(
      /Add X, LinkedIn, or another link/i
    );

    await page.getByTestId('hero-add-link-button').click();
    await expect(page.getByTestId('hero-queued-url-chip')).toHaveCount(1);

    await urlInput.fill('https://x.com/vercel');
    await page.getByTestId('hero-add-link-button').click();
    await expect(page.getByTestId('hero-queued-url-chip')).toHaveCount(2);

    // =========================================================================
    // 3. PREPARE -> DEMO OAUTH -> AUTOSTART LIVE SSE SCAN
    // =========================================================================
    let sawAutostartUrl = false;
    page.on('framenavigated', (frame) => {
      if (frame === page.mainFrame() && frame.url().includes('/workspace?autostart=1')) {
        sawAutostartUrl = true;
      }
    });

    await heroSubmit.click();
    await expect(page).toHaveURL(/\/workspace/, { timeout: 15_000 });
    if (page.url().includes('autostart=1')) {
      sawAutostartUrl = true;
    }
    expect(sawAutostartUrl).toBe(true);

    await expect(page.getByTestId('scan-reasoning-trace')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId('scan-trace-summary')).toBeVisible({ timeout: 25_000 });
    await expect(page.getByTestId('builder-identity-strip')).toBeVisible();
    await expect(page.getByTestId('funding-timeline-strip')).toBeVisible();
    await expect(page.getByTestId('builder-opportunity-graph')).toBeVisible();
    await expect(page.getByTestId('builder-graph-svg')).toBeVisible();
    await expect(page.getByTestId('opportunity-grid')).toBeVisible();

    await waitForStableLayout(page, 1200);

    await expect(page.getByTestId('identity-source-github')).toBeVisible();
    await expect(page.getByTestId('identity-source-x')).toBeVisible();
    await expect(page.getByTestId('opportunity-grid-count')).toHaveText('9 verified');
    await expect(page.locator('[data-testid^="opportunity-card-"]')).toHaveCount(9);

    const workspaceText = await page.locator('main').innerText();
    for (const forbidden of EXPIRED_OR_CLOSED_TITLES) {
      expect(workspaceText).not.toContain(forbidden);
    }

    await assertNoHorizontalOverflow(page, '/workspace [desktop 1440x900]');

    // =========================================================================
    // 4. INTERACTIVE SVG GRAPH + FILTERS + INLINE NODE ACTION DOCK
    // =========================================================================
    expect(await page.locator('[data-testid^="graph-node-"]').count()).toBeGreaterThanOrEqual(12);
    expect(await page.locator('[data-opportunity-node]').count()).toBe(9);

    // Category filter click & clear
    const grantCategoryBtn = page.getByTestId('timeline-cat-grant');
    await grantCategoryBtn.click();
    await expect(page.getByTestId('opportunity-grid-count')).toHaveText('2 of 9 shown');
    await expect(page.locator('[data-testid^="opportunity-card-"]')).toHaveCount(2);
    await grantCategoryBtn.click();
    await expect(page.getByTestId('opportunity-grid-count')).toHaveText('9 verified');

    // Timeline bucket filter click & clear
    const urgentBucketBtn = page.getByTestId('timeline-bucket-urgent_7d');
    await urgentBucketBtn.click();
    await expect(page.getByTestId('opportunity-grid-count')).toHaveText('1 of 9 shown');
    await urgentBucketBtn.click();
    await expect(page.getByTestId('opportunity-grid-count')).toHaveText('9 verified');

    // Select an opportunity node in the SVG graph -> open Inline Node Action Dock
    const firstOppNode = page.locator('[data-opportunity-node]').first();
    const selectedOppId = await firstOppNode.getAttribute('data-opportunity-node');
    expect(selectedOppId).toBeTruthy();

    await firstOppNode.click();
    await expect(page.getByTestId('graph-node-action-dock')).toBeVisible();
    await expect(page.getByTestId('graph-active-filter-chip')).toBeVisible();

    const applyHref = await page.getByTestId('dock-apply-link').getAttribute('href');
    expect(applyHref).toMatch(/^https:\/\//);
    await expect(page.getByTestId('dock-save-button')).toBeVisible();
    await expect(page.getByTestId('dock-apply-toggle')).toBeVisible();
    await expect(page.getByTestId('dock-prep-in-chat')).toBeVisible();

    // =========================================================================
    // 5. PURE CONVERSATIONAL DEEP PREP, CACHE & MOBILE PROOF-POINT WRAP CHECK
    // =========================================================================
    const creditPill = page.getByTestId('credit-pill');
    const creditsBeforePrep = parseCreditsFromPill(await creditPill.innerText());

    await page.getByTestId('dock-prep-in-chat').click();
    await expect(page.getByTestId(`prep-confirm-card-${selectedOppId}`)).toBeVisible();
    await page.getByTestId(`confirm-prep-btn-${selectedOppId}`).click();

    const prepBrief = page.getByTestId(`in-thread-prep-brief-${selectedOppId}`);
    await expect(prepBrief).toBeVisible({ timeout: 20_000 });
    await expect(prepBrief.getByRole('heading', { name: '1. Fit analysis' })).toBeVisible();
    await expect(prepBrief.getByRole('heading', { name: '2. Positioning strategy' })).toBeVisible();
    await expect(
      prepBrief.getByRole('heading', { name: /3\. Application outline/i })
    ).toBeVisible();
    await expect(
      prepBrief.getByRole('heading', { name: '4. Submission checklist' })
    ).toBeVisible();

    const creditsAfterPrep = parseCreditsFromPill(await creditPill.innerText());
    expect(creditsAfterPrep).toBe(creditsBeforePrep - 100);

    // Optional visual capture of updated in-thread Deep Prep Brief + prompt bar at 1440x900
    await page.evaluate((oppId) => {
      const el = document.querySelector(`[data-testid="in-thread-prep-brief-${oppId}"]`);
      if (el) {
        const top = el.getBoundingClientRect().top + window.scrollY - 125;
        window.scrollTo(0, Math.max(0, top));
      }
    }, selectedOppId);
    await captureIfEnabled(page, '04-workspace-thread-prep-desktop-1440.png', { fullPage: false });

    // Regression check #1: verify proof points inside in-thread prep brief wrap with 0px overflow on 390x844 mobile
    await page.setViewportSize(MOBILE_VIEWPORT);
    await waitForStableLayout(page, 300);
    await assertNoHorizontalOverflow(page, '/workspace with prep brief [mobile 390x844]');

    const mobileProofPointAudit = await page.evaluate((oppId) => {
      const brief = document.querySelector(`[data-testid="in-thread-prep-brief-${oppId}"]`);
      if (!brief) return { found: false, itemCount: 0, maxOverflowPx: 999 };
      const card = brief.querySelector('[data-slot="card"]') || brief.firstElementChild;
      if (!card) return { found: false, itemCount: 0, maxOverflowPx: 999 };
      const cardRect = card.getBoundingClientRect();

      const positioningHeading = Array.from(brief.querySelectorAll('h4')).find((h) =>
        /2\. Positioning strategy/i.test(h.textContent || '')
      );
      const section = positioningHeading?.parentElement;
      const listItems = section ? Array.from(section.querySelectorAll('ul li')) : [];

      let maxOverflowPx = 0;
      for (const li of listItems) {
        const liRect = li.getBoundingClientRect();
        maxOverflowPx = Math.max(maxOverflowPx, Math.ceil(liRect.right - cardRect.right));
        const textSpan = li.querySelector('span');
        if (textSpan) {
          const spanRect = textSpan.getBoundingClientRect();
          maxOverflowPx = Math.max(maxOverflowPx, Math.ceil(spanRect.right - cardRect.right));
          maxOverflowPx = Math.max(maxOverflowPx, textSpan.scrollWidth - textSpan.clientWidth);
        }
      }

      return {
        found: true,
        itemCount: listItems.length,
        cardRight: Math.round(cardRect.right),
        maxOverflowPx,
      };
    }, selectedOppId);

    expect(mobileProofPointAudit.found).toBe(true);
    expect(mobileProofPointAudit.itemCount).toBeGreaterThanOrEqual(1);
    expect(mobileProofPointAudit.maxOverflowPx).toBeLessThanOrEqual(0);

    await page.setViewportSize(DESKTOP_VIEWPORT);
    await waitForStableLayout(page);

    // Re-trigger prep for the SAME opportunity -> cached response costs 0 additional credits
    await page.getByTestId(`card-prep-${selectedOppId}`).click();
    await waitForStableLayout(page, 1000);
    const creditsAfterCachedPrep = parseCreditsFromPill(await creditPill.innerText());
    expect(creditsAfterCachedPrep).toBe(creditsAfterPrep);

    // =========================================================================
    // 6. CHAT FILTER CLEARING STALE GRAPH SELECTION + CHAT URL INGESTION
    // =========================================================================
    // Regression check #2: graph node is STILL selected; chat filter must clear it and show 2 of 9 shown
    await expect(page.getByTestId('graph-active-filter-chip')).toBeVisible();

    const promptInput = page.getByTestId('workspace-prompt-input');
    const promptSubmit = page.getByTestId('workspace-prompt-submit');

    await promptInput.fill('Only grants above $25k');
    await promptSubmit.click();

    await expect(page.getByTestId('graph-active-filter-chip')).toHaveCount(0);
    await expect(page.getByTestId('opportunity-grid-count')).toHaveText('2 of 9 shown');
    await expect(page.locator('[data-testid^="opportunity-card-"]')).toHaveCount(2);

    // Paste a new URL in chat -> prompt-url-detected -> add_links merges LinkedIn source
    await promptInput.fill('Add https://linkedin.com/in/vercel-founder to my profile');
    await expect(page.getByTestId('prompt-url-detected')).toBeVisible();
    await promptSubmit.click();
    await expect(page.getByTestId('identity-source-linkedin')).toBeVisible({ timeout: 20_000 });

    // Clear chat filter to restore full verified grid
    const clearAllBtn = page
      .getByTestId('active-filter-bar')
      .getByRole('button', { name: /clear/i });
    if ((await clearAllBtn.count()) > 0) {
      await clearAllBtn.first().click();
    }

    // =========================================================================
    // 7. GRID ACTIONS, SLIDE-OVER DRAWERS, MOBILE GRAPH & LEGACY REDIRECTS
    // =========================================================================
    const firstCard = page.locator('[data-testid^="opportunity-card-"]').first();
    const firstCardTestId = await firstCard.getAttribute('data-testid');
    expect(firstCardTestId).toBeTruthy();
    const firstCardOppId = firstCardTestId!.replace('opportunity-card-', '');

    await page.getByTestId(`card-save-${firstCardOppId}`).click();
    await page.getByTestId(`card-applied-${firstCardOppId}`).click();

    // Saved & Applied drawer
    await page.getByTestId('open-saved-drawer').click();
    await expect(page.getByTestId('saved-applied-drawer')).toBeVisible();
    await expect(page.getByTestId(`drawer-opp-${firstCardOppId}`)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('saved-applied-drawer')).toBeHidden();

    // Monitors & Account drawer
    await page.getByTestId('open-monitors-drawer').click();
    await expect(page.getByTestId('monitors-account-drawer')).toBeVisible();
    await expect(page.getByTestId('drawer-rescan-button')).toBeVisible();
    await expect(page.getByTestId('custom-monitor-url-input')).toBeVisible();
    await expect(page.getByTestId('add-monitor-button')).toBeVisible();
    await expect(page.getByTestId('drawer-disconnect-button')).toBeVisible();
    expect(await page.locator('[data-testid^="monitor-row-"]').count()).toBeGreaterThanOrEqual(1);
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('monitors-account-drawer')).toBeHidden();

    // Mobile graph fallback & 0px overflow
    await page.setViewportSize(MOBILE_VIEWPORT);
    await expect(page.getByTestId('builder-graph-mobile')).toBeVisible();
    await expect(page.getByTestId('builder-graph-svg')).toBeHidden();
    await assertNoHorizontalOverflow(page, '/workspace [mobile 390x844]');
    await page.setViewportSize(DESKTOP_VIEWPORT);

    // Legacy route redirects
    await page.goto('/feed', { waitUntil: 'networkidle' });
    await expect(page).toHaveURL(/\/workspace$/);

    await page.goto('/setup', { waitUntil: 'networkidle' });
    await expect(page).toHaveURL(/\/workspace$/);

    await page.goto('/settings', { waitUntil: 'networkidle' });
    await expect(page).toHaveURL(/\/workspace\?drawer=monitors/);
    await expect(page.getByTestId('monitors-account-drawer')).toBeVisible();

    await page.goto(`/opportunity/${firstCardOppId}`, { waitUntil: 'networkidle' });
    await expect(page).toHaveURL(new RegExp(`/workspace\\?focus=${firstCardOppId}`));
    await expect(page.getByTestId('graph-node-action-dock')).toBeVisible();

    // =========================================================================
    // 8. STRICT ERROR INVARIANTS
    // =========================================================================
    expect(consoleErrors, `Unexpected console errors: ${consoleErrors.join('; ')}`).toEqual([]);
    expect(pageErrors, `Uncaught page errors: ${pageErrors.join('; ')}`).toEqual([]);
    expect(
      unexpectedHttpErrors,
      `Unexpected HTTP 4xx/5xx responses: ${unexpectedHttpErrors.join('; ')}`
    ).toEqual([]);
  });
});
