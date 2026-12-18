/**
 * Generates original synthetic MP4 fixtures for P1.1 video input tests.
 * No external assets or personal footage; all frames are drawn locally.
 * Run: node scripts/generate-p1-fixtures.mjs
 */
import { chromium } from '@playwright/test';
import fs from 'node:fs/promises';
import path from 'node:path';

const OUT = path.resolve('tests/fixtures/p1');

const FIXTURES = [
  {
    name: 'video-a.mp4',
    label: 'P1.1 FIXTURE A',
    durationMs: 5000,
    bg: ['#102a43', '#0b1f33'],
    accent: '#7dd3fc',
    accent2: '#fbbf24',
  },
  {
    name: 'video-b.mp4',
    label: 'P1.1 FIXTURE B',
    durationMs: 3000,
    bg: ['#3b1d2a', '#1c0f18'],
    accent: '#f9a8d4',
    accent2: '#86efac',
  },
];

async function recordFixture(browser, fixture) {
  const page = await browser.newPage({ viewport: { width: 640, height: 400 } });
  await page.setContent('<canvas id="c" width="640" height="360"></canvas>');
  const base64 = await page.evaluate(async (f) => {
    const canvas = document.getElementById('c');
    const ctx = canvas.getContext('2d');
    const stream = canvas.captureStream(30);
    const mime = 'video/mp4;codecs=avc1.42E01E';
    if (!MediaRecorder.isTypeSupported(mime)) throw new Error(`MP4 recording unsupported: ${mime}`);
    const chunks = [];
    const recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 700_000 });
    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) chunks.push(e.data);
    };
    const done = new Promise((resolve, reject) => {
      recorder.onerror = () => reject(new Error('MediaRecorder error'));
      recorder.onstop = () => resolve();
    });
    const start = performance.now();
    function draw(now) {
      const t = Math.min(1, (now - start) / f.durationMs);
      const elapsed = Math.min(f.durationMs, now - start);
      const grad = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
      grad.addColorStop(0, f.bg[0]);
      grad.addColorStop(1, f.bg[1]);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      // grid so playback/seek changes are visible
      ctx.strokeStyle = 'rgba(255,255,255,0.08)';
      ctx.lineWidth = 1;
      for (let x = 0; x <= canvas.width; x += 40) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, canvas.height);
        ctx.stroke();
      }
      for (let y = 0; y <= canvas.height; y += 40) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(canvas.width, y);
        ctx.stroke();
      }
      // large moving circle
      const cx = 100 + t * 440;
      const cy = 170 + Math.sin(t * Math.PI * 3) * 70;
      ctx.fillStyle = f.accent;
      ctx.globalAlpha = 0.9;
      ctx.beginPath();
      ctx.arc(cx, cy, 46, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
      // moving bar
      ctx.fillStyle = f.accent2;
      ctx.fillRect(64, 300, Math.max(8, t * (canvas.width - 128)), 14);
      // labels / time
      ctx.fillStyle = '#ffffff';
      ctx.font = '700 34px sans-serif';
      ctx.fillText(f.label, 48, 66);
      ctx.font = '600 22px sans-serif';
      ctx.fillText(`${(elapsed / 1000).toFixed(2)}s`, 48, 100);
      ctx.font = '500 15px sans-serif';
      ctx.fillStyle = 'rgba(255,255,255,0.72)';
      ctx.fillText('ORIGINAL SYNTHETIC TEST VIDEO · P1.1 · NO EXTERNAL FOOTAGE', 48, 342);
      if (elapsed < f.durationMs) requestAnimationFrame(draw);
    }
    recorder.start(100);
    requestAnimationFrame(draw);
    await new Promise((resolve) => setTimeout(resolve, f.durationMs + 250));
    if (recorder.state !== 'inactive') recorder.stop();
    await done;
    const blob = new Blob(chunks, { type: 'video/mp4' });
    const buf = new Uint8Array(await blob.arrayBuffer());
    let binary = '';
    const step = 0x8000;
    for (let i = 0; i < buf.length; i += step) {
      binary += String.fromCharCode(...buf.subarray(i, i + step));
    }
    return btoa(binary);
  }, fixture);
  await page.close();
  const bytes = Buffer.from(base64, 'base64');
  await fs.writeFile(path.join(OUT, fixture.name), bytes);
  console.log(`wrote ${fixture.name}: ${bytes.length} bytes`);
}

async function main() {
  await fs.mkdir(OUT, { recursive: true });
  const browser = await chromium.launch({
    channel: 'chrome',
    headless: true,
    args: ['--autoplay-policy=no-user-gesture-required', '--use-angle=d3d11', '--enable-gpu'],
  });
  try {
    for (const fixture of FIXTURES) {
      await recordFixture(browser, fixture);
    }
  } finally {
    await browser.close();
  }
}

await main();
