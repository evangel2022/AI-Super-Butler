#!/usr/bin/env node
/**
 * Generates product-readiness real-footage fixtures from Mixkit clip 27591.
 *
 * These are DERIVED real-footage fixtures (real frames re-recorded through a
 * canvas/MediaRecorder, with real empty-scene gaps inserted) used only to
 * exercise real-model lost/reacquire and grace-expiry behavior. They are not
 * single continuous takes and must be described as derived in SOURCES.md.
 *
 * Also copies Mixkit 5559 (real two-person clip) into the fixture folder.
 * Source working files live in .tools/p1-media (excluded from deliverables).
 *
 * Run: node scripts/generate-product-fixtures.mjs
 */
import { chromium } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const SOURCE = path.resolve('.tools/p1-media/mixkit-27591-720.mp4');
const TWO_PERSON = path.resolve('.tools/p1-media/mixkit-5559-720.mp4');
const OUT_DIR = path.resolve('tests/fixtures/p1/real');

const DERIVED = [
  {
    name: 'person-lost-reacquire-720p.mp4',
    description: 'real lost then reacquire within G1 6s grace',
    segments: [
      { source: '27591', start: 6.6, end: 9.6 },
      { source: '27591', start: 0.2, end: 2.4 },
      { source: '27591', start: 8.0, end: 12.0 },
    ],
  },
  {
    name: 'person-lost-away-720p.mp4',
    description: 'real lost → 6s grace expires → away → re-enter',
    segments: [
      { source: '27591', start: 6.6, end: 9.6 },
      { source: '27591', start: 0.2, end: 2.55 },
      { source: '27591', start: 0.2, end: 2.55 },
      { source: '27591', start: 0.2, end: 2.5 },
      { source: '27591', start: 8.0, end: 11.5 },
    ],
  },
];

async function recordDerived(browser, spec) {
  const sourceBytes = fs.readFileSync(SOURCE);
  const b64 = sourceBytes.toString('base64');
  const page = await browser.newPage({ viewport: { width: 1280, height: 760 } });
  const result = await page.evaluate(
    async ({ b64, segments }) => {
      const binary = atob(b64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
      const blob = new Blob([bytes], { type: 'video/mp4' });
      const url = URL.createObjectURL(blob);
      const video = document.createElement('video');
      video.muted = true;
      video.playsInline = true;
      video.preload = 'auto';
      video.src = url;
      document.body.appendChild(video);
      await new Promise((resolve, reject) => {
        video.onloadedmetadata = resolve;
        video.onerror = () => reject(new Error('source video load failed'));
      });
      if (video.videoWidth !== 1280 || video.videoHeight !== 720) {
        throw new Error(`unexpected source size ${video.videoWidth}x${video.videoHeight}`);
      }
      const canvas = document.createElement('canvas');
      canvas.width = 1280;
      canvas.height = 720;
      document.body.appendChild(canvas);
      const ctx = canvas.getContext('2d');
      const stream = canvas.captureStream(30);
      const mime = 'video/mp4;codecs=avc1.42E01E';
      if (!MediaRecorder.isTypeSupported(mime)) throw new Error(`MP4 MediaRecorder unsupported: ${mime}`);
      const chunks = [];
      const recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 2_600_000 });
      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) chunks.push(event.data);
      };
      const stopped = new Promise((resolve, reject) => {
        recorder.onerror = () => reject(new Error('MediaRecorder error'));
        recorder.onstop = () => resolve();
      });

      const seek = async (time) => {
        await new Promise((resolve, reject) => {
          const onSeeked = () => {
            video.removeEventListener('seeked', onSeeked);
            resolve();
          };
          video.addEventListener('seeked', onSeeked);
          video.onerror = () => reject(new Error('seek failed'));
          video.currentTime = time;
        });
      };

      let stopDrawing = false;
      const drawLoop = () => {
        if (stopDrawing) return;
        if (video.readyState >= 2) ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        requestAnimationFrame(drawLoop);
      };
      recorder.start(100);
      requestAnimationFrame(drawLoop);
      const recorded = [];
      for (const segment of segments) {
        await seek(segment.start);
        await video.play();
        const t0 = performance.now();
        await new Promise((resolve) => {
          const check = () => {
            if (video.currentTime >= segment.end - 0.015 || video.ended) {
              video.pause();
              resolve();
              return;
            }
            requestAnimationFrame(check);
          };
          check();
        });
        recorded.push({ requested: [segment.start, segment.end], wallMs: Math.round(performance.now() - t0), endedAt: video.currentTime });
        // brief hold so the last requested frame is captured by the 30fps stream
        await new Promise((resolve) => setTimeout(resolve, 70));
      }
      stopDrawing = true;
      await new Promise((resolve) => setTimeout(resolve, 120));
      if (recorder.state !== 'inactive') recorder.stop();
      await stopped;
      URL.revokeObjectURL(url);
      const out = new Blob(chunks, { type: 'video/mp4' });
      const buf = new Uint8Array(await out.arrayBuffer());
      let binaryOut = '';
      const step = 0x8000;
      for (let i = 0; i < buf.length; i += step) {
        binaryOut += String.fromCharCode(...buf.subarray(i, i + step));
      }
      return { base64: btoa(binaryOut), bytes: buf.length, recorded };
    },
    { b64, segments: spec.segments },
  );
  await page.close();
  const outPath = path.join(OUT_DIR, spec.name);
  fs.writeFileSync(outPath, Buffer.from(result.base64, 'base64'));
  console.log(`wrote ${spec.name}: ${result.bytes} bytes`, JSON.stringify(result.recorded));
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  if (!fs.existsSync(SOURCE)) throw new Error(`Missing source ${SOURCE}`);
  if (!fs.existsSync(TWO_PERSON)) throw new Error(`Missing source ${TWO_PERSON}`);
  // Real two-person clip: copy unchanged (byte-identical).
  if (!fs.existsSync(path.join(OUT_DIR, 'person-two-720p.mp4'))) {
    fs.copyFileSync(TWO_PERSON, path.join(OUT_DIR, 'person-two-720p.mp4'));
  }
  console.log('copied person-two-720p.mp4', fs.statSync(path.join(OUT_DIR, 'person-two-720p.mp4')).size);

  const browser = await chromium.launch({
    channel: 'chrome',
    headless: true,
    args: ['--autoplay-policy=no-user-gesture-required', '--enable-gpu', '--use-angle=d3d11'],
  });
  try {
    for (const spec of DERIVED) await recordDerived(browser, spec);
  } finally {
    await browser.close();
  }
}

await main();
