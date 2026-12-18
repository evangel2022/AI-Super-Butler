import { useEffect, useRef } from 'react';
import type { LandmarkPoint, PerceptionSnapshot } from '../vision/types';

interface VisionOverlayProps {
  perception: PerceptionSnapshot | null;
  videoWidth: number;
  videoHeight: number;
}

const SKELETON_PAIRS: Array<[number, number]> = [
  [11, 12],
  [11, 13],
  [13, 15],
  [12, 14],
  [14, 16],
  [11, 23],
  [12, 24],
  [23, 24],
  [23, 25],
  [25, 27],
  [24, 26],
  [26, 28],
  [27, 29],
  [29, 31],
  [28, 30],
  [30, 32],
  [27, 31],
  [28, 32],
];

const ROIS: Array<{ id: string; label: string; x: number; y: number; w: number; h: number; color: string }> = [
  { id: 'entry', label: 'ENTRY · 入口', x: 0.68, y: 0.05, w: 0.31, h: 0.77, color: 'rgba(251, 191, 36, 0.75)' },
  { id: 'sofa', label: 'SOFA · 沙发/座椅', x: 0.24, y: 0.42, w: 0.52, h: 0.55, color: 'rgba(134, 239, 172, 0.68)' },
  { id: 'living', label: 'LIVING · 客厅', x: 0.1, y: 0.28, w: 0.46, h: 0.66, color: 'rgba(125, 211, 252, 0.6)' },
];

const ACTIVITY_COLOR: Record<string, string> = {
  sitting: '#fbbf24',
  standing: '#7dd3fc',
  walking: '#86efac',
  standing_up: '#f9a8d4',
  unknown: '#d1d5db',
};

const ACTIVITY_CN: Record<string, string> = {
  sitting: '坐下',
  standing: '站立',
  walking: '行走',
  standing_up: '起身',
  unknown: '未知',
};

function roundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawLabel(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  color: string,
  background = 'rgba(8, 12, 13, 0.78)',
  size = 22,
): void {
  ctx.font = `700 ${size}px "Manrope Variable", "Microsoft YaHei", sans-serif`;
  const width = ctx.measureText(text).width + 18;
  const height = size + 12;
  const left = Math.min(Math.max(8, x), ctx.canvas.width - width - 8);
  const top = Math.min(Math.max(8, y), ctx.canvas.height - height - 8);
  ctx.fillStyle = background;
  roundedRect(ctx, left, top, width, height, 9);
  ctx.fill();
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = '#f6f4ec';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, left + 9, top + height / 2 + 1);
}

/**
 * Video-space overlay: model detection boxes, real pose skeleton, primary
 * track label and the reference ROI bands. Coordinates are normalized; this is
 * a visual explanation on the video, not a 3D room projection.
 */
export function VisionOverlay({ perception, videoWidth, videoHeight }: VisionOverlayProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const W = canvas.width;
    const H = canvas.height;
    ctx.clearRect(0, 0, W, H);
    if (!perception || !perception.enabled) return;

    const aspect = videoWidth > 0 && videoHeight > 0 ? videoWidth / videoHeight : 16 / 9;
    const canvasAspect = W / H;
    let drawW = W;
    let drawH = H;
    let ox = 0;
    let oy = 0;
    if (aspect > canvasAspect) {
      drawW = W;
      drawH = W / aspect;
      oy = (H - drawH) / 2;
    } else {
      drawH = H;
      drawW = H * aspect;
      ox = (W - drawW) / 2;
    }
    ctx.save();
    ctx.translate(ox, oy);
    const px = (v: number) => v * drawW;
    const py = (v: number) => v * drawH;

    // Reference ROI bands (dashed, subtle)
    for (const roi of ROIS) {
      ctx.save();
      ctx.setLineDash([12, 10]);
      ctx.lineWidth = 3;
      ctx.strokeStyle = roi.color;
      roundedRect(ctx, px(roi.x), py(roi.y), px(roi.w), py(roi.h), 16);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.font = '700 17px "Manrope Variable", sans-serif';
      ctx.fillStyle = roi.color;
      ctx.textBaseline = 'top';
      ctx.fillText(roi.label, px(roi.x) + 12, py(roi.y) + 10);
      ctx.restore();
    }

    // All real detector boxes (secondary candidates remain visible, but only
    // the primary track is mapped to G1 events).
    for (const detection of perception.rawDetections) {
      ctx.save();
      ctx.strokeStyle = 'rgba(255,255,255,0.42)';
      ctx.lineWidth = 2;
      ctx.setLineDash([8, 6]);
      roundedRect(
        ctx,
        px(detection.box.x),
        py(detection.box.y),
        px(detection.box.width),
        py(detection.box.height),
        10,
      );
      ctx.stroke();
      ctx.restore();
    }

    const current = perception.current;
    const track = current?.track ?? null;
    if (track && current) {
      const color = ACTIVITY_COLOR[current.activity] ?? ACTIVITY_COLOR.unknown;
      const box = track.bbox;
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = 5;
      ctx.shadowColor = 'rgba(0,0,0,0.65)';
      ctx.shadowBlur = 10;
      roundedRect(ctx, px(box.x), py(box.y), px(box.width), py(box.height), 16);
      ctx.stroke();
      ctx.restore();

      // Real 33-landmark MediaPipe skeleton (only visible points are drawn).
      const landmarks: LandmarkPoint[] = track.landmarks ?? [];
      if (landmarks.length >= 29) {
        ctx.save();
        ctx.strokeStyle = '#7dd3fc';
        ctx.fillStyle = '#e0f2fe';
        ctx.lineWidth = 5;
        ctx.lineCap = 'round';
        ctx.shadowColor = 'rgba(0,0,0,0.6)';
        ctx.shadowBlur = 8;
        for (const [a, b] of SKELETON_PAIRS) {
          const pa = landmarks[a];
          const pb = landmarks[b];
          if (!pa || !pb) continue;
          if ((pa.visibility ?? 0.5) < 0.35 || (pb.visibility ?? 0.5) < 0.35) continue;
          ctx.beginPath();
          ctx.moveTo(px(pa.x), py(pa.y));
          ctx.lineTo(px(pb.x), py(pb.y));
          ctx.stroke();
        }
        for (const point of landmarks) {
          if ((point.visibility ?? 0.5) < 0.35) continue;
          ctx.beginPath();
          ctx.arc(px(point.x), py(point.y), 5.5, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      const presence = current.presence;
      const label =
        presence === 'present'
          ? `Person 01 · ${ACTIVITY_CN[current.activity] ?? current.activity} ${Math.round(current.activityConfidence * 100)}% · ${track.trackId}`
          : `Person 01 · ${presence === 'missing' ? '信号暂失' : '等待确认'} · ${track.trackId}`;
      drawLabel(ctx, label, px(box.x), Math.max(8, py(box.y) - 48), color);
    }
    ctx.restore();
  }, [perception, videoWidth, videoHeight]);

  return (
    <canvas
      ref={canvasRef}
      width={960}
      height={540}
      className="vision-overlay"
      data-testid="vision-overlay"
      aria-label="真实模型检测框、姿态骨架与区域叠加层"
      data-has-person={perception?.current?.track ? 'true' : 'false'}
    />
  );
}
