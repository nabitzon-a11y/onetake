import { CLIP_RULES } from './constants';

export interface VideoQualityMetrics {
  overexposedRatio: number; // 0~1 (픽셀 밝기 > 240 비율)
  darkRatio: number; // 0~1 (픽셀 밝기 < 35 비율)
  shakeScore: number; // 0~100 (프레임 간 변화량 기반 흔들림 추정)
  sampledFrames: number;
}

export interface ExtractedVideoInfo {
  durationSec: number;
  sizeBytes: number;
  thumbnailDataUrl: string | null;
  frameSamples: string[];
  metrics: VideoQualityMetrics;
}

function seekTo(video: HTMLVideoElement, timeSec: number): Promise<void> {
  return new Promise((resolve) => {
    const onSeeked = () => {
      video.removeEventListener('seeked', onSeeked);
      resolve();
    };
    video.addEventListener('seeked', onSeeked);
    video.currentTime = Math.max(0, timeSec);
    setTimeout(() => {
      video.removeEventListener('seeked', onSeeked);
      resolve();
    }, 900);
  });
}

function analyzeCanvasFrame(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const data = ctx.getImageData(0, 0, w, h).data;
  const step = 4 * 4; // 4픽셀마다 샘플링 (고속)
  let total = 0;
  let bright = 0;
  let dark = 0;
  const lumaGrid: number[] = [];

  for (let i = 0; i < data.length; i += step) {
    const luma = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    total += 1;
    if (luma > 238) bright += 1;
    else if (luma < 32) dark += 1;
    lumaGrid.push(luma);
  }
  return {
    brightRatio: total ? bright / total : 0,
    darkRatio: total ? dark / total : 0,
    lumaGrid,
  };
}

/**
 * 15구간 촘촘한 다중 프레임 흔들림·과노출·암부 클라이언트 실측기
 * - 로컬 품질 실측은 15프레임(약 0.6초 간격)으로 정밀 측정
 * - 서버 AI(Gemini) 전송은 대표 5프레임만 인코딩해 네트워크/API 비용 최적화
 * - WebM(Infinity duration) 인앱 녹화 영상도 overrideDurationSec 으로 정확한 길이 반영
 */
export async function inspectLocalVideo(
  file: File,
  overrideDurationSec?: number,
): Promise<ExtractedVideoInfo> {
  if (file.size > CLIP_RULES.MAX_FILE_BYTES) {
    throw new Error('FILE_TOO_LARGE');
  }

  const url = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.preload = 'metadata';
  video.muted = true;
  video.playsInline = true;

  try {
    await new Promise<void>((resolve, reject) => {
      video.onloadedmetadata = () => resolve();
      video.onerror = () => reject(new Error('VIDEO_READ_ERROR'));
      video.src = url;
    });

    const rawDuration = video.duration;
    const durationSec =
      overrideDurationSec && Number.isFinite(overrideDurationSec)
        ? Math.round(overrideDurationSec * 10) / 10
        : Number.isFinite(rawDuration) && rawDuration > 0
          ? Math.round(rawDuration * 10) / 10
          : 8;

    if (durationSec < CLIP_RULES.MIN_DURATION_SEC || durationSec > CLIP_RULES.MAX_DURATION_SEC) {
      throw new Error('BAD_DURATION');
    }

    const w = 320;
    const h = Math.max(180, Math.round((video.videoHeight / Math.max(1, video.videoWidth)) * w));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });

    const totalSamples = 15;
    const aiSampleIndices = new Set([1, 4, 7, 10, 13]);
    const frameSamples: string[] = [];
    let thumbnailDataUrl: string | null = null;
    let maxBright = 0;
    let maxDark = 0;
    let prevGrid: number[] | null = null;
    const diffs: number[] = [];

    if (ctx) {
      for (let idx = 0; idx < totalSamples; idx += 1) {
        const r = 0.06 + (0.88 * idx) / (totalSamples - 1);
        await seekTo(video, Math.min(durationSec - 0.15, Math.max(0.1, durationSec * r)));
        ctx.drawImage(video, 0, 0, w, h);
        if (aiSampleIndices.has(idx)) {
          frameSamples.push(canvas.toDataURL('image/jpeg', 0.65));
        }
        // DB·피드 Egress 절감을 위해 저장용 대표 썸네일은 320px / q=0.52 경량화
        if (idx === 7) {
          thumbnailDataUrl = canvas.toDataURL('image/jpeg', 0.52);
        }
        const stats = analyzeCanvasFrame(ctx, w, h);
        if (stats.brightRatio > maxBright) maxBright = stats.brightRatio;
        if (stats.darkRatio > maxDark) maxDark = stats.darkRatio;
        if (prevGrid && prevGrid.length === stats.lumaGrid.length) {
          let sum = 0;
          for (let i = 0; i < prevGrid.length; i += 1) {
            sum += Math.abs(stats.lumaGrid[i] - prevGrid[i]);
          }
          diffs.push(sum / prevGrid.length);
        }
        prevGrid = stats.lumaGrid;
      }
    }

    // 배경이 고정되고 손만 움직이면 평균 밝기 변화가 작고(4~14), 카메라를 들고 흔들면 전체 픽셀 변화가 큼(18+)
    const avgDiff = diffs.length ? diffs.reduce((a, b) => a + b, 0) / diffs.length : 0;
    const shakeScore = Math.min(100, Math.max(0, Math.round((avgDiff - 8) * 3.5)));

    return {
      durationSec,
      sizeBytes: file.size,
      thumbnailDataUrl: thumbnailDataUrl ?? frameSamples[2] ?? frameSamples[0] ?? null,
      frameSamples,
      metrics: {
        overexposedRatio: Math.round(maxBright * 100) / 100,
        darkRatio: Math.round(maxDark * 100) / 100,
        shakeScore,
        sampledFrames: totalSamples,
      },
    };
  } finally {
    URL.revokeObjectURL(url);
  }
}
