#!/usr/bin/env node
/**
 * ASB-RELEASE-GATE-001 R3 automated accessibility evidence (local Chrome, not a
 * third-party WCAG audit). Writes raw/a11y-audit.json + focused screenshots.
 */
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from '@playwright/test';

const BASE = 'http://127.0.0.1:4173';
const RAW = 'docs/release-gate/raw/a11y-audit.json';
const SHOTS = 'docs/release-gate/screenshots';
fs.mkdirSync(SHOTS, { recursive: true });
const results = { generatedAt: new Date().toISOString(), task: 'ASB-RELEASE-GATE-001', baseURL: BASE, checks: {}, findings: [], limitations: ['Automated DOM/keyboard checks only; not a WCAG conformance audit or independent review. Contrast verified on key tokens against light glass base; glass over changing 3D scene can vary.', 'No screen-reader (NVDA/VoiceOver) manual session was performed; ARIA semantics inspected programmatically.'] };

function luminance(rgb) {
  const [r, g, b] = rgb.map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function parseRgb(s) { const m = String(s).match(/\d+(\.\d+)?/g); return m ? m.slice(0, 3).map(Number) : null; }
function hexToRgb(h) { const n = h.replace('#', ''); return [0, 2, 4].map((i) => parseInt(n.slice(i, i + 2), 16)); }
function contrast(a, b) { const l1 = luminance(a), l2 = luminance(b); return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05); }

const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=d3d11', '--hide-scrollbars'] });
try {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.app[data-scene-ready="true"][data-person-ready="true"]', { timeout: 120000 });
  await page.waitForTimeout(900);
  await page.bringToFront();

  results.checks.document = await page.evaluate(() => ({
    lang: document.documentElement.lang,
    title: document.title,
    h1Count: document.querySelectorAll('h1').length,
    mainCount: document.querySelectorAll('main').length,
    bannerCount: document.querySelectorAll('header, [role="banner"]').length,
    navCount: document.querySelectorAll('nav').length,
    buttons: document.querySelectorAll('button').length,
    unlabeledButtons: [...document.querySelectorAll('button')].filter((b) => !((b.getAttribute('aria-label') || b.textContent || '').trim())).map((b) => b.getAttribute('data-testid') || b.className),
    linksWithoutName: [...document.querySelectorAll('a')].filter((a) => !((a.getAttribute('aria-label') || a.textContent || '').trim())).length,
    inputsWithoutLabel: [...document.querySelectorAll('input:not([type="file"]), select, textarea')].filter((el) => !(el.getAttribute('aria-label') || el.labels?.length || el.getAttribute('aria-labelledby'))).map((el) => el.getAttribute('data-testid') || el.type),
    ariaPressedCount: document.querySelectorAll('[aria-pressed]').length,
    ariaLiveCount: document.querySelectorAll('[aria-live]').length,
    roleStatusCount: document.querySelectorAll('[role="status"]').length,
    roleAlertCount: document.querySelectorAll('[role="alert"]').length,
    imagesWithoutAlt: [...document.querySelectorAll('img')].filter((i) => !i.alt && i.getAttribute('aria-hidden') !== 'true').length,
    externalScriptLinks: [...document.querySelectorAll('script[src], link[href]')].map((e) => e.src || e.href).filter((u) => /^https?:/.test(u) && !u.startsWith(location.origin)),
    videoElements: document.querySelectorAll('video').length,
  }));

  // Keyboard tab order (forward from body).
  await page.evaluate(() => { document.activeElement?.blur?.(); });
  await page.locator('body').click({ position: { x: 960, y: 600 } }).catch(() => {});
  const tabOrder = [];
  for (let i = 0; i < 22; i += 1) {
    await page.keyboard.press('Tab');
    tabOrder.push(await page.evaluate(() => {
      const el = document.activeElement;
      if (!el || el === document.body) return null;
      const cs = getComputedStyle(el);
      return { tag: el.tagName, testId: el.getAttribute('data-testid'), name: (el.getAttribute('aria-label') || el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 48), focusVisible: el.matches(':focus-visible'), outline: `${cs.outlineStyle} ${cs.outlineWidth} ${cs.outlineColor}` };
    }));
  }
  results.checks.tabOrder = tabOrder;
  results.checks.tabOrderDistinct = new Set(tabOrder.filter(Boolean).map((x) => `${x.tag}:${x.testId}:${x.name}`)).size;
  results.checks.focusVisibleObserved = tabOrder.filter(Boolean).filter((x) => x.focusVisible && x.outline && !x.outline.startsWith('none')).length;

  // Help modal keyboard/focus trap + diagnostics.
  await page.getByTestId('help-open').focus();
  await page.keyboard.press('Enter');
  await page.waitForSelector('[data-testid="help-panel"]', { timeout: 5000 });
  await page.waitForTimeout(160);
  await page.screenshot({ path: path.join(SHOTS, 'a11y-help-focus.png') });
  const modalFocus = await page.evaluate(() => ({ active: document.activeElement?.getAttribute('data-testid'), role: document.querySelector('[data-testid="help-panel"]')?.getAttribute('role'), modal: document.querySelector('[data-testid="help-panel"]')?.getAttribute('aria-modal'), labelledby: document.querySelector('[data-testid="help-panel"]')?.getAttribute('aria-labelledby') }));
  let escaped = 0;
  for (let i = 0; i < 20; i += 1) {
    await page.keyboard.press('Tab');
    if (!(await page.evaluate(() => Boolean(document.activeElement?.closest('[data-testid="help-panel"]'))))) escaped += 1;
  }
  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);
  const restored = await page.evaluate(() => ({ helpPresent: Boolean(document.querySelector('[data-testid="help-panel"]')), active: document.activeElement?.getAttribute('data-testid') }));
  results.checks.helpDialog = { ...modalFocus, tabEscapes: escaped, afterEscape: restored };

  // Contrast tokens + key text styles.
  results.checks.contrast = await page.evaluate(() => {
    const s = getComputedStyle(document.querySelector('.app'));
    return { ink: s.getPropertyValue('--ink').trim(), inkSoft: s.getPropertyValue('--ink-soft').trim(), inkFaint: s.getPropertyValue('--ink-faint').trim(), focus: s.getPropertyValue('--focus-ring').trim() };
  });
  results.checks.contrastRatios = { inkOnGlass: +contrast(hexToRgb(results.checks.contrast.ink), [249, 246, 239]).toFixed(2), softOnGlass: +contrast(hexToRgb(results.checks.contrast.inkSoft), [249, 246, 239]).toFixed(2), faintOnGlass: +contrast(hexToRgb(results.checks.contrast.inkFaint), [249, 246, 239]).toFixed(2) };
  results.checks.smallText = await page.evaluate(() => {
    const els = [...document.querySelectorAll('.vision-dock *, .help-panel *, .assistant-panel *')].filter((e) => e.children.length === 0 && (e.textContent || '').trim());
    const sizes = {};
    for (const el of els) { const fs = parseFloat(getComputedStyle(el).fontSize); if (fs < 10) sizes[fs] = (sizes[fs] ?? 0) + 1; }
    return { visibleTextElementsInPanels: els.length, fontSizeBelow10Counts: sizes };
  });
  await page.keyboard.press('Escape');

  // Error state semantics.
  await page.goto(BASE + '/?p1ModelFail=init', { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.app[data-scene-ready="true"][data-person-ready="true"]', { timeout: 120000 });
  await page.getByTestId('input-source-video').click();
  const clip = path.resolve('tests/fixtures/p1/real/person-sit-stand-720p.mp4');
  if (fs.existsSync(clip)) {
    await page.setInputFiles('[data-testid="video-file-input"]', clip);
    await page.waitForSelector('[data-testid="video-file-input"]', { state: 'attached' });
    await page.getByTestId('perception-enable').click();
    await page.waitForSelector('[data-testid="perception-error"]', { timeout: 30000 });
    results.checks.errorState = await page.evaluate(() => {
      const banner = document.querySelector('[data-testid="perception-error"]');
      const retry = document.querySelector('[data-testid="perception-retry"]');
      return { role: banner?.getAttribute('role'), text: (banner?.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 220), retryText: (retry?.textContent || '').trim(), retryTag: retry?.tagName, videoErrorCount: document.querySelectorAll('[data-testid="video-error"]').length, liveRegions: document.querySelectorAll('[aria-live]').length };
    });
    await page.screenshot({ path: path.join(SHOTS, 'a11y-error-state.png') });
  } else {
    results.checks.errorState = { skipped: 'local-only clip absent' };
  }

  // Derive findings (non-pass items worth disclosing).
  const d = results.checks.document;
  if (d.lang !== 'zh-CN') results.findings.push({ severity: 'minor', area: 'document', detail: `html lang is "${d.lang}" (may not match Chinese UI)` });
  if (d.unlabeledButtons.length) results.findings.push({ severity: 'serious', area: 'buttons', detail: `buttons without accessible name: ${d.unlabeledButtons.join(', ')}` });
  if (d.inputsWithoutLabel.length) results.findings.push({ severity: 'serious', area: 'forms', detail: `inputs without label/aria-label: ${d.inputsWithoutLabel.join(', ')}` });
  if (d.h1Count !== 1) results.findings.push({ severity: 'minor', area: 'headings', detail: `h1 count = ${d.h1Count}` });
  if (d.imagesWithoutAlt) results.findings.push({ severity: 'minor', area: 'images', detail: `${d.imagesWithoutAlt} img without alt` });
  if (d.externalScriptLinks.length) results.findings.push({ severity: 'serious', area: 'external', detail: `external script/link: ${d.externalScriptLinks.join(', ')}` });
  if (results.checks.helpDialog.tabEscapes) results.findings.push({ severity: 'serious', area: 'help-dialog', detail: `Tab escaped ${results.checks.helpDialog.tabEscapes} times` });
  if (results.checks.contrastRatios.faintOnGlass < 4.5) results.findings.push({ severity: 'serious', area: 'contrast', detail: `--ink-faint contrast ${results.checks.contrastRatios.faintOnGlass} < 4.5` });
  if (Object.keys(results.checks.smallText.fontSizeBelow10Counts).length) results.findings.push({ severity: 'minor', area: 'readability', detail: `text elements below 10px in panels: ${JSON.stringify(results.checks.smallText.fontSizeBelow10Counts)}; readability limitation, not a WCAG font-size failure` });
  results.checks.ok = results.findings.filter((f) => f.severity === 'serious').length === 0 && d.unlabeledButtons.length === 0 && d.inputsWithoutLabel.length === 0 && results.checks.helpDialog.tabEscapes === 0 && results.checks.contrastRatios.faintOnGlass >= 4.5;
  fs.writeFileSync(RAW, JSON.stringify(results, null, 2));
  console.log(JSON.stringify({ ok: results.checks.ok, document: d, helpDialog: results.checks.helpDialog, contrastRatios: results.checks.contrastRatios, smallText: results.checks.smallText, errorState: results.checks.errorState, tabDistinct: results.checks.tabOrderDistinct, findings: results.findings }, null, 2));
} finally {
  await browser.close();
}
