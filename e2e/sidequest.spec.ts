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

function ensureCaptureDir(): string | null {
  if (!CAPTURE_DIR) return null;
  fs.mkdirSync(CAPTURE_DIR, { recursive: true });
  return CAPTURE_DIR;
}

function parseCreditsFromPill(text: string): number {
  const match = text.replace(/,/g, '').match(/(\d+)/);
  if (!match) {
    throw new Error(`Could not parse credit count from "${text}"`);
  }
  return Number(match[1]);
}

test.describe('Sidequest Full E2E Verification (Restored Hero + Multi-Section Landing + Conversational Workspace)', () => {
  test('Hero, Devin 01/02/03 flow, 6-card Animated-SVG Bento, Credits -> OAuth -> SSE scan -> SVG Graph -> In-thread Deep Prep -> Chat filter & URL add -> Drawers & legacy redirects', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    const unexpectedHttpErrors: string[] = [];

    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
      }
    });

    page.on('pageerror', (err) => {
      pageErrors.push(String(err));
    });

    page.on('response', (res) => {
      if (res.status() >= 400) {
        unexpectedHttpErrors.push(`${res.status()} ${res.request().method()} ${res.url()}`);
      }
    });

    await page.setViewportSize(DESKTOP_VIEWPORT);

    // =========================================================================
    // 1. LANDING PAGE (/): Confirmed Hero, Brand, Fonts, Blue CTAs & Sections
    // =========================================================================
    await page.goto('/', { waitUntil: 'networkidle' });
    await waitForStableLayout(page, 400);

    await expect(
      page.getByText('Free forever using your own Context.dev credits.')
    ).toBeVisible();
    await expect(
      page.getByRole('heading', {
        level: 1,
        name: /Grants, credits, and hackathons\s+matched to what you build/i,
      })
    ).toBeVisible();

    const landingAudit = await page.evaluate(async () => {
      await document.fonts.ready;
      const loadedFonts = Array.from(document.fonts)
        .filter((f) => f.status === 'loaded')
        .map((f) => f.family);

      const h1 = document.querySelector('h1');
      const h1Style = h1 ? getComputedStyle(h1) : null;
      const bodyStyle = getComputedStyle(document.body);

      const brandSvg = document.querySelector('header svg[aria-label="Sidequest"]');
      const brandRect = brandSvg ? brandSvg.getBoundingClientRect() : null;
      const brandViewBox = brandSvg ? brandSvg.getAttribute('viewBox') : null;

      const heroCta = document.querySelector('[data-testid="hero-primary-cta"]');
      const heroCtaStyle = heroCta ? getComputedStyle(heroCta) : null;
      const heroCtaHasMark = Boolean(
        heroCta?.querySelector('svg[viewBox="0 0 772.32 531.2"]')
      );

      const navSignin = document.querySelector('[data-testid="nav-signin-cta"]');
      const navSigninStyle = navSignin ? getComputedStyle(navSignin) : null;
      const navSigninHasMark = Boolean(
        navSignin?.querySelector('svg[viewBox="0 0 772.32 531.2"]')
      );

      const closingCta = document.querySelector('[data-testid="closing-primary-cta"]');
      const closingCtaStyle = closingCta ? getComputedStyle(closingCta) : null;
      const closingCtaHasMark = Boolean(
        closingCta?.querySelector('svg[viewBox="0 0 772.32 531.2"]')
      );

      const devinSection = document.querySelector('#how-it-works');
      const devinSvgCount = devinSection ? devinSection.querySelectorAll('svg').length : 0;

      const bentoSection = document.querySelector('#sources');
      const bentoCards = bentoSection
        ? Array.from(bentoSection.querySelectorAll('[data-testid^="bento-card-"]'))
        : [];
      const bentoCardsWithInlineSvg = bentoCards.filter(
        (card) => card.querySelectorAll('svg').length > 0
      ).length;

      const creditsSection = document.querySelector('#credits');
      const creditsHasMark = Boolean(
        creditsSection?.querySelector('svg[viewBox="0 0 772.32 531.2"]')
      );

      return {
        loadedFonts: [...new Set(loadedFonts)],
        bodyFont: bodyStyle.fontFamily,
        h1Font: h1Style?.fontFamily ?? '',
        h1FontSize: h1Style?.fontSize ?? '',
        h1FontWeight: h1Style?.fontWeight ?? '',
        brandVisible: Boolean(brandRect && brandRect.width > 50 && brandRect.height > 10),
        brandViewBox,
        heroCtaBg: heroCtaStyle?.backgroundColor ?? null,
        heroCtaHasMark,
        navSigninBg: navSigninStyle?.backgroundColor ?? null,
        navSigninHasMark,
        closingCtaBg: closingCtaStyle?.backgroundColor ?? null,
        closingCtaHasMark,
        devinSvgCount,
        bentoCardCount: bentoCards.length,
        bentoCardsWithInlineSvg,
        creditsHasMark,
      };
    });

    expect(landingAudit.brandVisible).toBe(true);
    expect(landingAudit.brandViewBox).toBe('40 46 880 254');
    const home = page.getByRole('banner').getByRole('link', { name: 'Sidequest', exact: true });
    await expect(home).toHaveAttribute('href', '/');
    const logo = home.locator('svg.sq-holiday');
    await expect(logo.locator('path.sq-glyph')).toHaveCount(9);
    await expect(logo.locator('.sq-hat')).toHaveCSS('opacity', '1');
    await expect(logo.locator('.sq-stage > rect')).toHaveAttribute('pointer-events', 'all');
    expect(landingAudit.loadedFonts.some((f) => /geist/i.test(f))).toBe(true);
    expect(landingAudit.bodyFont).toMatch(/geist/i);
    expect(landingAudit.h1Font).toMatch(/geist/i);
    expect(landingAudit.h1FontSize).toBe('56px');
    expect(landingAudit.h1FontWeight).toBe('600');
    expect(landingAudit.heroCtaBg).toBe('rgb(37, 99, 235)');
    expect(landingAudit.heroCtaHasMark).toBe(true);
    expect(landingAudit.navSigninBg).toBe('rgb(37, 99, 235)');
    expect(landingAudit.navSigninHasMark).toBe(true);
    expect(landingAudit.closingCtaBg).toBe('rgb(37, 99, 235)');
    expect(landingAudit.closingCtaHasMark).toBe(true);
    expect(landingAudit.devinSvgCount).toBeGreaterThanOrEqual(3);
    expect(landingAudit.bentoCardCount).toBe(6);
    expect(landingAudit.bentoCardsWithInlineSvg).toBe(6);
    expect(landingAudit.creditsHasMark).toBe(true);

    // Verify key landing sections are visible
    await expect(page.getByTestId('landing-devin-flow')).toBeVisible();
    await expect(page.getByTestId('landing-bento-grid')).toBeVisible();
    await expect(page.getByTestId('landing-credits')).toBeVisible();

    await assertNoHorizontalOverflow(page, '/ [desktop 1440x900]');

    // Capture desktop visual review screenshots when E2E_CAPTURE_DIR is set
    const captureDir = ensureCaptureDir();
    if (captureDir) {
      await page.evaluate(() => window.scrollTo(0, 0));
      await waitForStableLayout(page, 400);
      await page.screenshot({
        path: path.join(captureDir, '01-hero-desktop-1440.png'),
        fullPage: false,
      });

      const captureClippedBand = async (
        startSelector: string,
        endSelector: string,
        filename: string,
        viewportWidth: number
      ) => {
        await page.evaluate(() => window.scrollTo(0, 0));
        await waitForStableLayout(page, 150);
        const box = await page.evaluate(
          ({ startSel, endSel }) => {
            const startEl = document.querySelector(startSel);
            const endEl = document.querySelector(endSel);
            if (!startEl || !endEl) return null;
            const sRect = startEl.getBoundingClientRect();
            const eRect = endEl.getBoundingClientRect();
            return {
              y: Math.max(0, Math.floor(sRect.top + window.scrollY)),
              height: Math.ceil(eRect.bottom - sRect.top),
            };
          },
          { startSel: startSelector, endSel: endSelector }
        );
        if (box && box.height > 0) {
          await page.screenshot({
            path: path.join(captureDir, filename),
            fullPage: true,
            clip: { x: 0, y: box.y, width: viewportWidth, height: box.height },
          });
        }
      };

      await captureClippedBand('#how-it-works', '#how-it-works', '02-devin-flow-desktop-1440.png', 1440);
      await captureClippedBand('#sources', '#sources', '03-bento-grid-desktop-1440.png', 1440);
      await captureClippedBand('#credits', 'footer', '04-credits-cta-desktop-1440.png', 1440);

      await page.evaluate(() => window.scrollTo(0, 0));
      await waitForStableLayout(page, 200);
      await page.screenshot({
        path: path.join(captureDir, '05-landing-full-desktop-1440.png'),
        fullPage: true,
      });
    }

    // Mobile responsive check + mobile screenshots
    await page.setViewportSize(MOBILE_VIEWPORT);
    await page.evaluate(() => window.scrollTo(0, 0));
    await assertNoHorizontalOverflow(page, '/ [mobile 390x844]');
    if (captureDir) {
      await page.screenshot({
        path: path.join(captureDir, '06-landing-mobile-390.png'),
        fullPage: false,
      });
      const mobileBentoBox = await page.evaluate(() => {
        const el = document.querySelector('#sources');
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return { y: Math.max(0, Math.floor(r.top + window.scrollY)), height: Math.ceil(r.height) };
      });
      if (mobileBentoBox && mobileBentoBox.height > 0) {
        await page.screenshot({
          path: path.join(captureDir, '07-bento-mobile-390.png'),
          fullPage: true,
          clip: { x: 0, y: mobileBentoBox.y, width: 390, height: mobileBentoBox.height },
        });
      }
    }

    await page.setViewportSize(DESKTOP_VIEWPORT);
    await page.evaluate(() => window.scrollTo(0, 0));
    await waitForStableLayout(page);

    // Interactive HeroShowcase tabs: Daily Feed -> Deep Prep -> Live Monitors -> Daily Feed
    const showcase = page.getByTestId('hero-showcase');
    await expect(showcase.getByRole('tab', { name: 'Daily Feed' })).toHaveAttribute(
      'aria-selected',
      'true'
    );
    await expect(showcase.getByText('Cloudflare Startup Credits')).toBeVisible();

    await showcase.getByRole('tab', { name: 'Deep Prep' }).click();
    await expect(showcase.getByRole('tab', { name: 'Deep Prep' })).toHaveAttribute(
      'aria-selected',
      'true'
    );
    await expect(showcase.getByText('Deep Prep Brief')).toBeVisible();
    await expect(showcase.getByText('Mozilla Builders', { exact: true })).toBeVisible();

    await showcase.getByRole('tab', { name: 'Live Monitors' }).click();
    await expect(showcase.getByRole('tab', { name: 'Live Monitors' })).toHaveAttribute(
      'aria-selected',
      'true'
    );
    await expect(showcase.getByText('Daily 07:00 UTC')).toBeVisible();

    await showcase.getByRole('tab', { name: 'Daily Feed' }).click();
    await expect(showcase.getByRole('tab', { name: 'Daily Feed' })).toHaveAttribute(
      'aria-selected',
      'true'
    );

    // OAuth decline flow shows dismissible auth notice
    await page.goto('/auth/context/start?simulate=decline');
    await expect(page).toHaveURL(/\/\?declined=1/);
    const authNotice = page.getByTestId('auth-notice');
    await expect(authNotice).toBeVisible();
    await authNotice.getByRole('button', { name: /Dismiss/i }).click();
    await expect(authNotice).toBeHidden();

    // =========================================================================
    // 2. HERO SHOWCASE URL INPUT -> PREPARE -> DEMO OAUTH -> AUTOSTART SSE SCAN
    // =========================================================================
    let sawAutostartUrl = false;
    page.on('framenavigated', (frame) => {
      if (frame === page.mainFrame() && frame.url().includes('/workspace?autostart=1')) {
        sawAutostartUrl = true;
      }
    });

    const heroUrlInput = page.getByTestId('hero-url-input');
    await heroUrlInput.fill('https://github.com/vercel');
    await heroUrlInput.press('Enter');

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
    await expect(page.getByTestId('opportunity-grid-count')).toHaveText('9 verified');
    await expect(page.locator('[data-testid^="opportunity-card-"]')).toHaveCount(9);

    const workspaceText = await page.locator('main').innerText();
    for (const forbidden of EXPIRED_OR_CLOSED_TITLES) {
      expect(workspaceText).not.toContain(forbidden);
    }

    await assertNoHorizontalOverflow(page, '/workspace [desktop 1440x900]');

    // =========================================================================
    // 3. INTERACTIVE SVG GRAPH + FILTERS + INLINE NODE ACTION DOCK
    // =========================================================================
    expect(await page.locator('[data-testid^="graph-node-"]').count()).toBeGreaterThanOrEqual(12);
    expect(await page.locator('[data-opportunity-node]').count()).toBe(9);

    const grantCategoryBtn = page.getByTestId('timeline-cat-grant');
    await grantCategoryBtn.click();
    await expect(page.getByTestId('opportunity-grid-count')).toHaveText('2 of 9 shown');
    await expect(page.locator('[data-testid^="opportunity-card-"]')).toHaveCount(2);
    await grantCategoryBtn.click();
    await expect(page.getByTestId('opportunity-grid-count')).toHaveText('9 verified');

    const urgentBucketBtn = page.getByTestId('timeline-bucket-urgent_7d');
    await urgentBucketBtn.click();
    await expect(page.getByTestId('opportunity-grid-count')).toHaveText('1 of 9 shown');
    await urgentBucketBtn.click();
    await expect(page.getByTestId('opportunity-grid-count')).toHaveText('9 verified');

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
    // 4. IN-THREAD DEEP PREP BRIEF, CACHE & 390px WRAPPED PROOF-POINTS CHECK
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
        maxOverflowPx,
      };
    }, selectedOppId);

    expect(mobileProofPointAudit.found).toBe(true);
    expect(mobileProofPointAudit.itemCount).toBeGreaterThanOrEqual(1);
    expect(mobileProofPointAudit.maxOverflowPx).toBeLessThanOrEqual(0);

    await page.setViewportSize(DESKTOP_VIEWPORT);
    await waitForStableLayout(page);

    // Re-trigger prep for same opportunity -> 0 additional credits (cached)
    await page.getByTestId(`card-prep-${selectedOppId}`).click();
    await waitForStableLayout(page, 1000);
    expect(parseCreditsFromPill(await creditPill.innerText())).toBe(creditsAfterPrep);

    // =========================================================================
    // 5. CHAT FILTER CLEARING STALE GRAPH SELECTION + CHAT URL ADD_LINKS
    // =========================================================================
    await expect(page.getByTestId('graph-active-filter-chip')).toBeVisible();

    const promptInput = page.getByTestId('workspace-prompt-input');
    const promptSubmit = page.getByTestId('workspace-prompt-submit');

    await promptInput.fill('Only grants above $25k');
    await promptSubmit.click();

    await expect(page.getByTestId('graph-active-filter-chip')).toHaveCount(0);
    await expect(page.getByTestId('opportunity-grid-count')).toHaveText('2 of 9 shown');
    await expect(page.locator('[data-testid^="opportunity-card-"]')).toHaveCount(2);

    await promptInput.fill('Add https://linkedin.com/in/vercel-founder to my profile');
    await expect(page.getByTestId('prompt-url-detected')).toBeVisible();
    await promptSubmit.click();
    await expect(page.getByTestId('identity-source-linkedin')).toBeVisible({ timeout: 20_000 });

    const clearAllBtn = page
      .getByTestId('active-filter-bar')
      .getByRole('button', { name: /clear/i });
    if ((await clearAllBtn.count()) > 0) {
      await clearAllBtn.first().click();
    }

    // =========================================================================
    // 6. GRID ACTIONS, DRAWERS, MOBILE WORKSPACE & LEGACY REDIRECTS
    // =========================================================================
    const firstCard = page.locator('[data-testid^="opportunity-card-"]').first();
    const firstCardTestId = await firstCard.getAttribute('data-testid');
    expect(firstCardTestId).toBeTruthy();
    const firstCardOppId = firstCardTestId!.replace('opportunity-card-', '');

    await page.getByTestId(`card-save-${firstCardOppId}`).click();
    await page.getByTestId(`card-applied-${firstCardOppId}`).click();

    await page.getByTestId('open-saved-drawer').click();
    await expect(page.getByTestId('saved-applied-drawer')).toBeVisible();
    await expect(page.getByTestId(`drawer-opp-${firstCardOppId}`)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('saved-applied-drawer')).toBeHidden();

    await page.getByTestId('open-monitors-drawer').click();
    await expect(page.getByTestId('monitors-account-drawer')).toBeVisible();
    await expect(page.getByTestId('drawer-rescan-button')).toBeVisible();
    await expect(page.getByTestId('custom-monitor-url-input')).toBeVisible();
    await expect(page.getByTestId('add-monitor-button')).toBeVisible();
    await expect(page.getByTestId('drawer-disconnect-button')).toBeVisible();
    expect(await page.locator('[data-testid^="monitor-row-"]').count()).toBeGreaterThanOrEqual(1);
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('monitors-account-drawer')).toBeHidden();

    await page.setViewportSize(MOBILE_VIEWPORT);
    await expect(page.getByTestId('builder-graph-mobile')).toBeVisible();
    await expect(page.getByTestId('builder-graph-svg')).toBeHidden();
    await assertNoHorizontalOverflow(page, '/workspace [mobile 390x844]');
    await page.setViewportSize(DESKTOP_VIEWPORT);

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
    // 7. STRICT ERROR INVARIANTS
    // =========================================================================
    expect(consoleErrors, `Unexpected console errors: ${consoleErrors.join('; ')}`).toEqual([]);
    expect(pageErrors, `Uncaught page errors: ${pageErrors.join('; ')}`).toEqual([]);
    expect(
      unexpectedHttpErrors,
      `Unexpected HTTP 4xx/5xx responses: ${unexpectedHttpErrors.join('; ')}`
    ).toEqual([]);
  });
});
