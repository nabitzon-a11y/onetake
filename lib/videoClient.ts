import { CLIP_RULES } from './constants';

export interface ExtractedVideoInfo {
  durationSec: number;
  sizeBytes: number;
  thumbnailDataUrl: string | null;
}

/**
 * Pi Browser 호환 클라이언트 비디오 메타 추출기
 * - 원본 동영상은 서버에 저장하지 않고 길이/용량 검증 + 1프레임 썸네일만 추출
 */
export function inspectLocalVideo(file: File): Promise<ExtractedVideoInfo> {
  return new Promise((resolve, reject) => {
    if (file.size > CLIP_RULES.MAX_FILE_BYTES) {
      reject(new Error('FILE_TOO_LARGE'));
      return;
    }

    const url = URL.createObjectURL(file);
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.muted = true;
    video.playsInline = true;

    const cleanup = () => {
      URL.revokeObjectURL(url);
    };

    video.onloadedmetadata = () => {
      const durationSec = Number.isFinite(video.duration) ? Math.round(video.duration * 10) / 10 : 8;
      if (durationSec < CLIP_RULES.MIN_DURATION_SEC || durationSec > CLIP_RULES.MAX_DURATION_SEC) {
        cleanup();
        reject(new Error('BAD_DURATION'));
        return;
      }

      const seekTarget = Math.min(durationSec * 0.4, Math.max(0.5, durationSec - 0.5));
      video.currentTime = seekTarget;
    };

    video.onseeked = () => {
      try {
        const w = 360;
        const h = Math.max(200, Math.round((video.videoHeight / Math.max(1, video.videoWidth)) * w));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        let thumbnailDataUrl: string | null = null;
        if (ctx) {
          ctx.drawImage(video, 0, 0, w, h);
          thumbnailDataUrl = canvas.toDataURL('image/jpeg', 0.72);
        }
        const durationSec = Number.isFinite(video.duration) ? Math.round(video.duration * 10) / 10 : 8;
        cleanup();
        resolve({ durationSec, sizeBytes: file.size, thumbnailDataUrl });
      } catch {
        const durationSec = Number.isFinite(video.duration) ? Math.round(video.duration * 10) / 10 : 8;
        cleanup();
        resolve({ durationSec, sizeBytes: file.size, thumbnailDataUrl: null });
      }
    };

    video.onerror = () => {
      cleanup();
      reject(new Error('VIDEO_READ_ERROR'));
    };

    video.src = url;
  });
}
