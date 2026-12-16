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

const SYNTHETIC_PDF_BUFFER = Buffer.from(
  '%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [] /Count 0 >>\nendobj\n%%EOF\n',
  'utf8'
);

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

function parseReadinessScore(text: string): number {
  const match = text.match(/(\d+)\s*\/\s*100/);
  if (!match) {
    throw new Error(`Could not parse readiness score from "${text}"`);
  }
  return Number(match[1]);
}

function parseMonitorMeter(text: string): { used: number; max: number } {
  const match = text.match(/(\d+)\s*\/\s*(\d+)/);
  if (!match) {
    throw new Error(`Could not parse monitor meter from "${text}"`);
  }
  return { used: Number(match[1]), max: Number(match[2]) };
}

test.describe('Sidequest v2A Full E2E Verification', () => {
  test('PR #4 Landing preservation -> OAuth & SSE scan (dev_perks & travel_grant) -> PDF Resume & 0-cr Readiness Audit -> 11-cr Fast Prep -> 0-cr Cache -> 100-cr Ultra Upgrade -> Batch Prep -> Watch Portal & 8/8 Upgrade Card -> 0-cr Share Card -> Regressions & Mobile', async ({
    page,
    context,
  }) => {
    test.setTimeout(90_000);
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);

    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    const unexpectedHttpErrors: string[] = [];
    let allowExpectedInvalidResume400 = false;

    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        const text = msg.text();
        // Browser logs a network error line for the intentional invalid-PDF 400 negative test
        if (allowExpectedInvalidResume400 && /status of 400/.test(text)) {
          return;
        }
        consoleErrors.push(text);
      }
    });

    page.on('pageerror', (err) => {
      pageErrors.push(String(err));
    });

    page.on('response', (res) => {
      if (res.status() >= 400) {
        if (
          allowExpectedInvalidResume400 &&
          res.status() === 400 &&
          res.url().includes('/api/workspace/resume')
        ) {
          return;
        }
        unexpectedHttpErrors.push(`${res.status()} ${res.request().method()} ${res.url()}`);
      }
    });

    await page.setViewportSize(DESKTOP_VIEWPORT);

    // =========================================================================
    // 1. PR #4 LANDING PAGE PRESERVATION (/)
    // =========================================================================
    await page.goto('/', { waitUntil: 'networkidle' });
    await waitForStableLayout(page, 450);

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

      const heroActions = Array.from(document.querySelectorAll('.sq-hero-action'));
      const heroCta = document.querySelector('[data-testid="hero-primary-cta"]');
      const heroCtaStyle = heroCta ? getComputedStyle(heroCta) : null;
      const heroCtaHasMark = Boolean(
        heroCta?.querySelector('svg[viewBox="0 0 772.32 531.2"]')
      );

      const backdropImg = document.querySelector(
        '[data-testid="hero-showcase"] img.sq-backdrop'
      ) as HTMLImageElement | null;
      const backdropLoaded = Boolean(
        backdropImg && backdropImg.complete && backdropImg.naturalWidth > 0
      );

      const navSignin = document.querySelector('[data-testid="nav-signin-cta"]');
      const navSigninHasMark = Boolean(
        navSignin?.querySelector('svg[viewBox="0 0 772.32 531.2"]')
      );

      const closingCta = document.querySelector('[data-testid="closing-primary-cta"]');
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
      const creditFigures = creditsSection
        ? Array.from(creditsSection.querySelectorAll('.sq-credit-cell > div:first-child')).map(
            (el) => (el.textContent || '').trim()
          )
        : [];

      const bodyText = document.body.innerText;

      return {
        loadedFonts: [...new Set(loadedFonts)],
        bodyFont: bodyStyle.fontFamily,
        h1Font: h1Style?.fontFamily ?? '',
        h1FontSize: h1Style?.fontSize ?? '',
        h1FontWeight: h1Style?.fontWeight ?? '',
        brandVisible: Boolean(brandRect && brandRect.width > 50 && brandRect.height > 10),
        brandViewBox,
        heroActionCount: heroActions.length,
        heroCtaBg: heroCtaStyle?.backgroundColor ?? null,
        heroCtaHasMark,
        backdropLoaded,
        navSigninHasMark,
        closingCtaHasMark,
        devinSvgCount,
        bentoCardCount: bentoCards.length,
        bentoCardsWithInlineSvg,
        creditsHasMark,
        creditFigures,
        bodyText,
      };
    });

    // Animated BrandMark & PR #4 Hero preservation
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
    expect(landingAudit.heroActionCount).toBe(2);
    expect(landingAudit.heroCtaBg).toBe('rgb(37, 99, 235)');
    expect(landingAudit.heroCtaHasMark).toBe(true);
    expect(landingAudit.backdropLoaded).toBe(true);
    expect(landingAudit.navSigninHasMark).toBe(true);
    expect(landingAudit.closingCtaHasMark).toBe(true);
    expect(landingAudit.devinSvgCount).toBeGreaterThanOrEqual(3);
    expect(landingAudit.bentoCardCount).toBe(6);
    expect(landingAudit.bentoCardsWithInlineSvg).toBe(6);
    expect(landingAudit.creditsHasMark).toBe(true);

    // v2A Landing additions: 30s Context.dev helper, updated credits strip, affiliate disclosure, inclusive copy
    await expect(page.getByTestId('hero-signup-helper')).toBeVisible();
    await expect(page.getByTestId('hero-signup-helper')).toContainText('1,000 monthly credits');
    expect(landingAudit.creditFigures).toEqual(['1,000', '~37', '11', '0']);
    await expect(page.getByTestId('affiliate-disclosure')).toBeVisible();
    await expect(page.getByTestId('affiliate-disclosure')).toContainText('Context.dev');

    // ZERO .edu or explicit Student mode / Builder mode toggle copy anywhere on landing page
    expect(landingAudit.bodyText).not.toMatch(/\.edu\b/i);
    expect(landingAudit.bodyText).not.toMatch(/\bstudent mode\b/i);
    expect(landingAudit.bodyText).not.toMatch(/\bbuilder mode\b/i);

    await expect(page.getByTestId('landing-devin-flow')).toBeVisible();
    await expect(page.getByTestId('landing-bento-grid')).toBeVisible();
    await expect(page.getByTestId('landing-credits')).toBeVisible();

    await assertNoHorizontalOverflow(page, '/ [desktop 1440x900]');

    // Capture Landing Visual Review Screenshots 01 & 02 when E2E_CAPTURE_DIR is set
    const captureDir = ensureCaptureDir();
    if (captureDir) {
      await page.evaluate(() => window.scrollTo(0, 0));
      await waitForStableLayout(page, 400);
      await page.screenshot({
        path: path.join(captureDir, '01-landing-pr4-preserved-1440.png'),
        fullPage: false,
      });

      const creditsToFooterBox = await page.evaluate(() => {
        const startEl = document.querySelector('#credits');
        const endEl = document.querySelector('footer');
        if (!startEl || !endEl) return null;
        const sRect = startEl.getBoundingClientRect();
        const eRect = endEl.getBoundingClientRect();
        return {
          y: Math.max(0, Math.floor(sRect.top + window.scrollY)),
          height: Math.ceil(eRect.bottom - sRect.top),
        };
      });
      if (creditsToFooterBox && creditsToFooterBox.height > 0) {
        await page.screenshot({
          path: path.join(captureDir, '02-landing-credits-footer-1440.png'),
          fullPage: true,
          clip: {
            x: 0,
            y: creditsToFooterBox.y,
            width: DESKTOP_VIEWPORT.width,
            height: creditsToFooterBox.height,
          },
        });
      }
      await page.evaluate(() => window.scrollTo(0, 0));
    }

    // Mobile responsive check on /
    await page.setViewportSize(MOBILE_VIEWPORT);
    await page.evaluate(() => window.scrollTo(0, 0));
    await assertNoHorizontalOverflow(page, '/ [mobile 390x844]');

    await page.setViewportSize(DESKTOP_VIEWPORT);
    await page.evaluate(() => window.scrollTo(0, 0));
    await waitForStableLayout(page);

    // Interactive HeroShowcase tabs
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

    await showcase.getByRole('tab', { name: 'Live Monitors' }).click();
    await expect(showcase.getByRole('tab', { name: 'Live Monitors' })).toHaveAttribute(
      'aria-selected',
      'true'
    );
    await expect(showcase.getByText('Daily 07:00 UTC')).toBeVisible();

    await showcase.getByRole('tab', { name: 'Daily Feed' }).click();

    // OAuth decline flow shows dismissible auth notice
    await page.goto('/auth/context/start?simulate=decline');
    await expect(page).toHaveURL(/\/\?declined=1/);
    const authNotice = page.getByTestId('auth-notice');
    await expect(authNotice).toBeVisible();
    await authNotice.getByRole('button', { name: /Dismiss/i }).click();
    await expect(authNotice).toBeHidden();

    // =========================================================================
    // 2. HERO -> DEMO OAUTH -> LIVE SSE SCAN + NEW CATEGORIES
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
    await expect(page.getByTestId('readiness-audit-card')).toBeVisible();
    await expect(page.getByTestId('funding-timeline-strip')).toBeVisible();
    await expect(page.getByTestId('builder-opportunity-graph')).toBeVisible();
    await expect(page.getByTestId('builder-graph-svg')).toBeVisible();
    await expect(page.getByTestId('opportunity-grid')).toBeVisible();

    await waitForStableLayout(page, 1200);

    await expect(page.getByTestId('identity-source-github')).toBeVisible();
    // 2-stage v2A discovery caps Stage-2 deep scrapes to Top 6 (<= 45 credits total)
    await expect(page.getByTestId('opportunity-grid-count')).toHaveText('6 verified');
    await expect(page.locator('[data-testid^="opportunity-card-"]')).toHaveCount(6);

    const workspaceText = await page.locator('main').innerText();
    for (const forbidden of EXPIRED_OR_CLOSED_TITLES) {
      expect(workspaceText).not.toContain(forbidden);
    }

    // New v2A categories: dev_perks ("Compute & Dev Perks") & travel_grant ("Travel Grants")
    const devPerksCatBtn = page.getByTestId('timeline-cat-dev_perks');
    await expect(devPerksCatBtn).toBeVisible();
    await expect(devPerksCatBtn).toContainText('Compute & Dev Perks');
    await devPerksCatBtn.click();
    await expect(page.getByTestId('opportunity-grid-count')).toHaveText('1 of 6 shown');
    await expect(page.locator('[data-testid^="opportunity-card-"]')).toHaveCount(1);
    await devPerksCatBtn.click();
    await expect(page.getByTestId('opportunity-grid-count')).toHaveText('6 verified');

    const travelGrantCatBtn = page.getByTestId('timeline-cat-travel_grant');
    await expect(travelGrantCatBtn).toBeVisible();
    await expect(travelGrantCatBtn).toContainText('Travel Grants');
    await travelGrantCatBtn.click();
    await expect(page.getByTestId('opportunity-grid-count')).toHaveText('1 of 6 shown');
    await expect(page.locator('[data-testid^="opportunity-card-"]')).toHaveCount(1);
    await travelGrantCatBtn.click();
    await expect(page.getByTestId('opportunity-grid-count')).toHaveText('6 verified');

    // Grant & urgent bucket filters
    const grantCategoryBtn = page.getByTestId('timeline-cat-grant');
    await grantCategoryBtn.click();
    await expect(page.getByTestId('opportunity-grid-count')).toHaveText('2 of 6 shown');
    await grantCategoryBtn.click();
    await expect(page.getByTestId('opportunity-grid-count')).toHaveText('6 verified');

    const urgentBucketBtn = page.getByTestId('timeline-bucket-urgent_7d');
    await urgentBucketBtn.click();
    await expect(page.getByTestId('opportunity-grid-count')).toHaveText('1 of 6 shown');
    await urgentBucketBtn.click();
    await expect(page.getByTestId('opportunity-grid-count')).toHaveText('6 verified');

    await assertNoHorizontalOverflow(page, '/workspace [desktop 1440x900]');

    // =========================================================================
    // 3. 1-CREDIT PDF RESUME UPLOAD + 0-CREDIT READINESS AUDIT
    // =========================================================================
    const creditPill = page.getByTestId('credit-pill');
    const readinessScoreEl = page.getByTestId('readiness-score-value');
    await expect(readinessScoreEl).toBeVisible();
    const initialReadinessScore = parseReadinessScore(await readinessScoreEl.innerText());
    const creditsBeforeResume = parseCreditsFromPill(await creditPill.innerText());

    const resumeFileInput = page.getByTestId('resume-file-input');

    // 3a. Invalid .txt file rejected client-side -> resume-upload-error
    await resumeFileInput.setInputFiles({
      name: 'notes.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('Not a resume file', 'utf8'),
    });
    await expect(page.getByTestId('resume-upload-error')).toBeVisible();
    expect(parseCreditsFromPill(await creditPill.innerText())).toBe(creditsBeforeResume);

    // 3b. Bad magic bytes disguised as .pdf rejected server-side -> resume-upload-error
    allowExpectedInvalidResume400 = true;
    await resumeFileInput.setInputFiles({
      name: 'corrupt.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from('INVALID_HEADER_NOT_A_REAL_PDF_FILE', 'utf8'),
    });
    await expect(page.getByTestId('resume-upload-error')).toBeVisible();
    await expect(page.getByTestId('resume-upload-error')).toContainText(/PDF|DOCX/i);
    allowExpectedInvalidResume400 = false;
    expect(parseCreditsFromPill(await creditPill.innerText())).toBe(creditsBeforeResume);

    // 3c. Valid synthetic minimal PDF upload -> 1 credit spent, score increases, resume node in SVG
    await resumeFileInput.setInputFiles({
      name: 'maya-chen-resume.pdf',
      mimeType: 'application/pdf',
      buffer: SYNTHETIC_PDF_BUFFER,
    });

    await expect(page.getByTestId('identity-source-resume')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId('resume-parsed-badge')).toBeVisible();
    await expect(page.getByTestId('resume-parsed-badge')).toContainText('maya-chen-resume.pdf');
    await expect(page.getByTestId('resume-upload-error')).toHaveCount(0);

    const creditsAfterResume = parseCreditsFromPill(await creditPill.innerText());
    // Spec v2 §5.4 sets demo parseFile to 0 cr (1 cr live); accept 0 or 1 cr decrement in DEMO_MODE
    expect([creditsBeforeResume, creditsBeforeResume - 1]).toContain(creditsAfterResume);

    const scoreAfterResume = parseReadinessScore(await readinessScoreEl.innerText());
    expect(scoreAfterResume).toBeGreaterThan(initialReadinessScore);

    // Verify 'resume' node appears in SVG graph
    const resumeGraphNode = page.locator('[data-testid^="graph-node-src_resume_"]');
    await expect(resumeGraphNode).toHaveCount(1);
    await expect(resumeGraphNode.first()).toBeVisible();

    // Verify copy-proof-point-* works
    const firstCopyProofBtn = page.locator('[data-testid^="copy-proof-point-"]').first();
    await expect(firstCopyProofBtn).toBeVisible();
    await firstCopyProofBtn.click();
    await expect(firstCopyProofBtn).toContainText('Copied');

    // Capture Screenshot 03: Workspace with PDF Resume chip, expanded Readiness Audit + Proof-Point Bank & Funding Timeline
    if (captureDir) {
      await page.evaluate(() => {
        const strip = document.querySelector('[data-testid="builder-identity-strip"]');
        if (strip) {
          const top = Math.max(0, strip.getBoundingClientRect().top + window.scrollY - 72);
          window.scrollTo(0, top);
        }
      });
      await waitForStableLayout(page, 400);
      await page.screenshot({
        path: path.join(captureDir, '03-workspace-audit-resume-1440.png'),
        fullPage: false,
      });
    }

    // =========================================================================
    // 4. 11-CR FAST PREP -> 0-CR CACHE -> 100-CR ULTRA UPGRADE + BATCH PREP TOP 3
    // =========================================================================
    expect(await page.locator('[data-testid^="graph-node-"]').count()).toBeGreaterThanOrEqual(10);
    expect(await page.locator('[data-opportunity-node]').count()).toBe(6);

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
    await expect(page.getByTestId('dock-watch-button')).toBeVisible();
    await expect(page.getByTestId('dock-prep-in-chat')).toBeVisible();

    const creditsBeforeFastPrep = parseCreditsFromPill(await creditPill.innerText());

    await page.getByTestId('dock-prep-in-chat').click();
    await expect(page.getByTestId(`prep-confirm-card-${selectedOppId}`)).toBeVisible();
    await expect(page.getByTestId(`confirm-prep-btn-${selectedOppId}`)).toBeVisible();
    await expect(page.getByTestId(`confirm-prep-btn-${selectedOppId}`)).toContainText('11');
    await expect(page.getByTestId(`confirm-ultra-prep-btn-${selectedOppId}`)).toBeVisible();
    await expect(page.getByTestId(`confirm-ultra-prep-btn-${selectedOppId}`)).toContainText('100');

    // Trigger 11-cr Fast Prep
    await page.getByTestId(`confirm-prep-btn-${selectedOppId}`).click();

    const prepBrief = page.getByTestId(`in-thread-prep-brief-${selectedOppId}`);
    await expect(prepBrief).toBeVisible({ timeout: 20_000 });
    await expect(prepBrief).toHaveAttribute('data-prep-mode', 'fast');
    await expect(prepBrief.getByRole('heading', { name: '1. Fit analysis' })).toBeVisible();
    await expect(prepBrief.getByRole('heading', { name: '2. Positioning strategy' })).toBeVisible();
    await expect(
      prepBrief.getByRole('heading', { name: /3\. Application outline/i })
    ).toBeVisible();
    await expect(
      prepBrief.getByRole('heading', { name: '4. Submission checklist' })
    ).toBeVisible();

    const upgradeUltraBtn = page.getByTestId(`upgrade-prep-ultra-${selectedOppId}`);
    await expect(upgradeUltraBtn).toBeVisible();

    const creditsAfterFastPrep = parseCreditsFromPill(await creditPill.innerText());
    expect(creditsAfterFastPrep).toBe(creditsBeforeFastPrep - 11);

    // Capture Screenshot 04: In-thread 11-cr Fast Prep Brief with Upgrade to Ultra button + Watch/Batch Prep visible
    if (captureDir) {
      await page.evaluate((oppId) => {
        const briefEl = document.querySelector(`[data-testid="in-thread-prep-brief-${oppId}"]`);
        if (briefEl) {
          const rect = briefEl.getBoundingClientRect();
          const targetY = Math.max(0, rect.top + window.scrollY - 72);
          window.scrollTo(0, targetY);
        }
      }, selectedOppId);
      await waitForStableLayout(page, 400);
      await page.screenshot({
        path: path.join(captureDir, '04-workspace-fast-ultra-prep-1440.png'),
        fullPage: false,
      });
    }

    // Check mobile 390px wrapped proof-points on Fast Prep Brief
    await page.setViewportSize(MOBILE_VIEWPORT);
    await waitForStableLayout(page, 300);
    await assertNoHorizontalOverflow(page, '/workspace with Fast Prep brief [mobile 390x844]');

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

    // Re-trigger Fast Prep for same opportunity -> 0 additional credits (cached)
    await page.getByTestId(`card-prep-${selectedOppId}`).click();
    await waitForStableLayout(page, 900);
    expect(parseCreditsFromPill(await creditPill.innerText())).toBe(creditsAfterFastPrep);

    // Upgrade Fast Prep in place to 100-cr Ultra Deep Research
    await upgradeUltraBtn.last().click();
    await expect(prepBrief.last()).toHaveAttribute('data-prep-mode', 'ultra', { timeout: 20_000 });
    await expect(prepBrief.first()).toHaveAttribute('data-prep-mode', 'ultra');
    await expect(upgradeUltraBtn).toHaveCount(0);
    const creditsAfterUltra = parseCreditsFromPill(await creditPill.innerText());
    expect(creditsAfterUltra).toBe(creditsAfterFastPrep - 100);

    // =========================================================================
    // 5. CHAT FILTER CLEARING STALE GRAPH SELECTION + CHAT URL ADD_LINKS
    // =========================================================================
    await expect(page.getByTestId('graph-active-filter-chip')).toBeVisible();

    const promptInput = page.getByTestId('workspace-prompt-input');
    const promptSubmit = page.getByTestId('workspace-prompt-submit');

    await promptInput.fill('Only grants above $25k');
    await promptSubmit.click();

    await expect(page.getByTestId('graph-active-filter-chip')).toHaveCount(0);
    await expect(page.getByTestId('opportunity-grid-count')).toHaveText('2 of 6 shown');
    await expect(page.locator('[data-testid^="opportunity-card-"]')).toHaveCount(2);

    await promptInput.fill('Add https://linkedin.com/in/vercel-founder to my profile');
    await expect(page.getByTestId('prompt-url-detected')).toBeVisible();
    await promptSubmit.click();
    await expect(page.getByTestId('identity-source-linkedin')).toBeVisible({ timeout: 20_000 });

    // Clear active filters so all verified opportunities are visible
    const clearAllBtn = page
      .getByTestId('active-filter-bar')
      .getByRole('button', { name: /clear/i });
    if ((await clearAllBtn.count()) > 0) {
      await clearAllBtn.first().click();
    }
    await expect(page.getByTestId('opportunity-grid-count')).toHaveText(/\d+ verified/);

    // Batch Prep Top 3
    await page.getByTestId('batch-prep-top3-btn').click();
    await expect(page.getByTestId('batch-prep-confirm-panel')).toBeVisible();
    await page.getByTestId('confirm-batch-prep-btn').click();
    await expect(page.getByTestId('batch-prep-result-banner')).toBeVisible({ timeout: 25_000 });
    await expect(page.getByTestId('batch-prep-result-banner')).toContainText(
      /Batch Fast Prep complete/i
    );

    // =========================================================================
    // 6. 1-CLICK WATCH PORTAL + MONITORS DRAWER + 8/8 UPGRADE CONTEXT CARD
    // =========================================================================
    const firstCard = page.locator('[data-testid^="opportunity-card-"]').first();
    const firstCardTestId = await firstCard.getAttribute('data-testid');
    expect(firstCardTestId).toBeTruthy();
    const firstCardOppId = firstCardTestId!.replace('opportunity-card-', '');

    const watchBtn = page.getByTestId(`card-watch-${firstCardOppId}`);
    await expect(watchBtn).toBeVisible();
    await watchBtn.click();
    await expect(watchBtn).toContainText('Watching', { timeout: 10_000 });
    await expect(watchBtn).toHaveAttribute('aria-pressed', 'true');

    await page.getByTestId('open-monitors-drawer').click();
    const monitorsDrawer = page.getByTestId('monitors-account-drawer');
    await expect(monitorsDrawer).toBeVisible();
    await expect(page.getByTestId('drawer-rescan-button')).toBeVisible();
    await expect(page.getByTestId('drawer-disconnect-button')).toBeVisible();
    expect(await page.locator('[data-testid^="monitor-row-"]').count()).toBeGreaterThanOrEqual(1);

    const meterEl = page.getByTestId('monitors-meter-count');
    await expect(meterEl).toBeVisible();
    const initialMeter = parseMonitorMeter(await meterEl.innerText());
    expect(initialMeter.max).toBe(8);
    expect(initialMeter.used).toBeGreaterThanOrEqual(1);

    // Verify monitor cadence select exposes every_3_days, weekly, daily
    const cadenceSelect = page.getByTestId('monitor-cadence-select');
    if (initialMeter.used < initialMeter.max) {
      await expect(cadenceSelect).toBeVisible();
      const cadenceValues = await cadenceSelect
        .locator('option')
        .evaluateAll((opts) => opts.map((o) => (o as HTMLOptionElement).value));
      expect(cadenceValues).toEqual(['every_3_days', 'weekly', 'daily']);

      // Fill remaining monitor slots up to 8 / 8 to trigger UpgradeContextCard
      const customUrlInput = page.getByTestId('custom-monitor-url-input');
      const addMonitorBtn = page.getByTestId('add-monitor-button');
      for (let slot = initialMeter.used; slot < initialMeter.max; slot += 1) {
        await customUrlInput.fill(`https://grants-portal-${slot + 1}.example.org/open-calls`);
        await addMonitorBtn.click();
        await expect(meterEl).toHaveText(`${slot + 1} / 8 monitors`, { timeout: 10_000 });
      }
    }

    await expect(meterEl).toHaveText('8 / 8 monitors');
    const drawerUpgradeCard = monitorsDrawer.getByTestId('upgrade-context-card');
    await expect(drawerUpgradeCard).toBeVisible();
    await expect(drawerUpgradeCard.getByTestId('upgrade-context-link')).toHaveAttribute(
      'href',
      'https://context.dev/dashboard/subscription'
    );

    await page.keyboard.press('Escape');
    await expect(monitorsDrawer).toBeHidden();

    // =========================================================================
    // 7. 0-CREDIT SHAREABLE SIDEQUEST CARD MODAL
    // =========================================================================
    const creditsBeforeShare = parseCreditsFromPill(await creditPill.innerText());

    await page.getByTestId('open-share-card').click();
    const shareModal = page.getByTestId('share-card-modal');
    await expect(shareModal).toBeVisible();

    const shareSvg = page.getByTestId('share-card-svg');
    await expect(shareSvg).toBeVisible();
    // Must contain 0 external <image> or <img> elements (100% CORS-taint-safe vector)
    await expect(
      page.locator('[data-testid="share-card-svg"] image, [data-testid="share-card-svg"] img')
    ).toHaveCount(0);

    // Capture Screenshot 05: 0-credit Shareable Sidequest Card modal open
    if (captureDir) {
      await waitForStableLayout(page, 350);
      await page.screenshot({
        path: path.join(captureDir, '05-share-card-modal-1440.png'),
        fullPage: false,
      });
    }

    // Download PNG, Download SVG, Copy Post -> 0 console errors, 0 credits spent
    const [pngDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.getByTestId('share-card-download-png').click(),
    ]);
    expect(pngDownload.suggestedFilename()).toMatch(/\.png$/i);

    const [svgDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.getByTestId('share-card-download-svg').click(),
    ]);
    expect(svgDownload.suggestedFilename()).toMatch(/\.svg$/i);

    const copyPostBtn = page.getByTestId('share-card-copy-post');
    await copyPostBtn.click();
    await expect(copyPostBtn).toContainText('Post copied');

    expect(parseCreditsFromPill(await creditPill.innerText())).toBe(creditsBeforeShare);

    await page.keyboard.press('Escape');
    await expect(shareModal).toBeHidden();

    // =========================================================================
    // 8. SAVED/APPLIED DRAWER, LOW-CREDIT UPGRADE CARD, MOBILE 390px & REDIRECTS
    // =========================================================================
    await page.getByTestId(`card-save-${firstCardOppId}`).click();
    await page.getByTestId(`card-applied-${firstCardOppId}`).click();

    await page.getByTestId('open-saved-drawer').click();
    await expect(page.getByTestId('saved-applied-drawer')).toBeVisible();
    await expect(page.getByTestId(`drawer-opp-${firstCardOppId}`)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('saved-applied-drawer')).toBeHidden();

    // Trigger low-credit state via demo helper endpoint -> workspace UpgradeContextCard appears
    const origin = new URL(page.url()).origin;
    const lowCreditRes = await page.request.post('/api/demo/credits', {
      headers: { Origin: origin },
      data: { creditsRemaining: 120 },
    });
    expect(lowCreditRes.ok()).toBe(true);
    await page.goto('/workspace', { waitUntil: 'load' });
    await expect(page.getByTestId('upgrade-context-card')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId('upgrade-context-link')).toHaveAttribute(
      'href',
      'https://context.dev/dashboard/subscription'
    );

    // Mobile 390x844 workspace verification + Screenshot 06
    await page.setViewportSize(MOBILE_VIEWPORT);
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect(page.getByTestId('upgrade-context-card')).toBeVisible();
    await expect(page.getByTestId('readiness-audit-card')).toBeVisible();
    await expect(page.getByTestId('builder-graph-mobile')).toBeVisible();
    await expect(page.getByTestId('builder-graph-svg')).toBeHidden();
    await assertNoHorizontalOverflow(page, '/workspace [mobile 390x844]');

    if (captureDir) {
      await waitForStableLayout(page, 400);
      await page.screenshot({
        path: path.join(captureDir, '06-workspace-mobile-390.png'),
        fullPage: false,
      });
    }

    await page.setViewportSize(DESKTOP_VIEWPORT);

    // Legacy route redirects
    await page.goto('/feed', { waitUntil: 'load' });
    await expect(page).toHaveURL(/\/workspace$/);
    await expect(page.getByTestId('opportunity-grid')).toBeVisible();

    await page.goto('/setup', { waitUntil: 'load' });
    await expect(page).toHaveURL(/\/workspace$/);
    await expect(page.getByTestId('opportunity-grid')).toBeVisible();

    await page.goto('/settings', { waitUntil: 'load' });
    await expect(page).toHaveURL(/\/workspace\?drawer=monitors/);
    await expect(page.getByTestId('monitors-account-drawer')).toBeVisible();

    await page.goto(`/opportunity/${firstCardOppId}`, { waitUntil: 'load' });
    await expect(page).toHaveURL(new RegExp(`/workspace\\?focus=${firstCardOppId}`));
    await expect(page.getByTestId('graph-node-action-dock')).toBeVisible();

    // =========================================================================
    // 9. STRICT ERROR INVARIANTS
    // =========================================================================
    expect(consoleErrors, `Unexpected console errors: ${consoleErrors.join('; ')}`).toEqual([]);
    expect(pageErrors, `Uncaught page errors: ${pageErrors.join('; ')}`).toEqual([]);
    expect(
      unexpectedHttpErrors,
      `Unexpected HTTP 4xx/5xx responses: ${unexpectedHttpErrors.join('; ')}`
    ).toEqual([]);
  });
});
