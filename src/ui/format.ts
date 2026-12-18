import type { ButlerRecord, DecisionSource } from '../domain/types';

export function formatClock(at: number): string {
  const d = new Date(at);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

export function sourceChip(record: ButlerRecord): string {
  if (record.kind === 'ignored') return '幂等保护 · 未执行';
  if (record.inputMode === 'video') {
    if (record.kind === 'perception') return '本地视频感知 · AUTO 未启用';
    if (record.source === 'auto') return 'AUTO · 本地视频规则';
    if (record.source === 'manual') return '手动控制 · 视频模式';
    if (record.source === 'scene') return '场景模式 · 视频模式';
    return '本地视频 · 系统';
  }
  if (record.kind === 'perception') return '模拟感知 · AUTO 未启用';
  if (record.source === 'auto') return 'AUTO · 本地规则';
  if (record.source === 'manual') return '手动控制';
  if (record.source === 'scene') return '场景模式';
  return '系统';
}

export function sourceAccent(record: ButlerRecord): string {
  if (record.kind === 'ignored') return 'ignored';
  if (record.inputMode === 'video') return 'video';
  if (record.kind === 'perception') return 'perception';
  return record.source;
}

export const SOURCE_LABEL: Record<DecisionSource, string> = {
  auto: 'AUTO · 本地规则',
  manual: '手动控制',
  scene: '场景模式',
  system: '系统',
};
