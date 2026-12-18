import { MAX_VIDEO_FILE_BYTES } from '../config';
import type { VideoErrorInfo } from '../types';

export interface VideoFileLike {
  name: string;
  type: string;
  size: number;
}

export type ValidationResult = { ok: true } | { ok: false; error: VideoErrorInfo };

export function isMp4File(file: VideoFileLike): boolean {
  const name = file.name.toLowerCase();
  const type = file.type.toLowerCase();
  return (
    name.endsWith('.mp4') ||
    name.endsWith('.m4v') ||
    type === 'video/mp4' ||
    type === 'video/x-m4v'
  );
}

export function validateVideoFile(file: VideoFileLike): ValidationResult {
  if (!isMp4File(file)) {
    return {
      ok: false,
      error: {
        code: 'unsupported_type',
        message: '仅支持本地 MP4 视频（H.264/AAC 优先）。',
        detail: `${file.name || '未命名文件'} · ${file.type || '未知类型'}`,
      },
    };
  }
  if (file.size <= 0) {
    return {
      ok: false,
      error: { code: 'empty_file', message: '所选文件为空，请选择有效的 MP4 视频。' },
    };
  }
  if (file.size > MAX_VIDEO_FILE_BYTES) {
    return {
      ok: false,
      error: {
        code: 'too_large',
        message: `视频文件过大（上限 ${Math.round(MAX_VIDEO_FILE_BYTES / 1024 / 1024)} MB）。`,
        detail: `${(file.size / 1024 / 1024).toFixed(1)} MB`,
      },
    };
  }
  return { ok: true };
}

export function mapMediaError(
  error: Pick<MediaError, 'code' | 'message'> | null | undefined,
): VideoErrorInfo {
  if (!error) {
    return {
      code: 'decode_error',
      message: '视频无法解码，请确认文件为浏览器支持的 H.264/AAC MP4。',
    };
  }
  if (error.code === 4 /* MEDIA_ERR_SRC_NOT_SUPPORTED */) {
    return {
      code: 'unsupported_codec',
      message: '浏览器不支持该视频编码，或文件已损坏。请使用 H.264/AAC MP4。',
      detail: error.message || undefined,
    };
  }
  if (error.code === 3 /* MEDIA_ERR_DECODE */) {
    return {
      code: 'decode_error',
      message: '视频解码失败，文件可能损坏或编码不受支持。',
      detail: error.message || undefined,
    };
  }
  return {
    code: 'decode_error',
    message: '视频加载失败，请重新选择文件。',
    detail: error.message || undefined,
  };
}

export function mapPlayRejection(error: unknown): VideoErrorInfo {
  const detail = error instanceof Error ? error.message : String(error);
  return {
    code: 'play_rejected',
    message: '浏览器未允许播放该视频；请再次点击播放。',
    detail,
  };
}

export function formatTimeMs(ms: number): string {
  const safe = Number.isFinite(ms) && ms > 0 ? ms : 0;
  const totalSeconds = safe / 1000;
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = Math.floor(totalSeconds % 60);
  const tenths = Math.floor((safe % 1000) / 100);
  return `${minutes}:${String(seconds).padStart(2, '0')}.${tenths}`;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
