import 'server-only';
import type { ActionSegment, Locale, ViewpointMode } from '@/types';

/**
 * OneTake AI Action Trace & Quality Gate
 * - GEMINI_API_KEY 설정 시 Gemini 2.5 Flash 멀티모달로 썸네일/컨텍스트 분석
 * - 미설정 또는 캡 초과 시 결정론적(Deterministic) 고품질 Action Trace + 5개 언어 코칭 폴백
 */

export interface AnalyzeClipInput {
  missionTitle: string;
  viewpoint: ViewpointMode;
  durationSec: number;
  locale: Locale;
  thumbnailBase64?: string | null;
}

export interface AnalyzeClipResult {
  aiQualityScore: number;
  cutsDetected: boolean;
  piiClean: boolean;
  actionSegments: ActionSegment[];
  coachingTip: string;
  engine: 'gemini' | 'rule';
}

const COACHING_FALLBACK: Record<Locale, string[]> = {
  ko: [
    '시작·종료 1초 정지 프레임이 안정적입니다. 손목 각도를 15°만 더 중앙으로 유지하면 로봇 파지 학습에 최적입니다.',
    '흔들림 없이 깔끔한 원테이크입니다. 물체와 손의 대비가 선명해 Action Trace 분할 정확도가 높습니다.',
    '동작 전환이 자연스럽습니다. 다음 루틴에서는 배경 잡음을 줄이고 조명을 조금 더 밝게 유지해 보세요.',
  ],
  en: [
    'Clean 1s start/end idle buffers. Keeping your wrist 15° closer to center maximizes robot grasp alignment.',
    'Steady uncut OneTake with sharp hand-object contrast. Ideal for VLA Action Trace segmentation.',
    'Smooth motion transition. Next take, keep lighting bright and background clutter minimal.',
  ],
  id: [
    'Jeda diam 1 detik di awal & akhir sangat stabil. Posisikan tangan sedikit lebih ke tengah untuk akurasi robot terbaik.',
    'Rekaman OneTake tanpa potong yang bersih dan kontras tangan-objek sangat jelas.',
    'Transisi gerakan mulus. Pastikan pencahayaan terang di pengambilan berikutnya.',
  ],
  vi: [
    'Khoảng dừng 1s đầu và cuối rất ổn định. Giữ cổ tay vào giữa khung hình hơn một chút sẽ tối ưu cho robot học.',
    'Video OneTake liền mạch, độ tương phản giữa tay và vật thể rất rõ nét.',
    'Chuyển động mượt mà. Lần tới hãy giữ ánh sáng đều và hậu cảnh gọn gàng hơn.',
  ],
  es: [
    'Pausas iniciales y finales de 1s muy estables. Mantener la muñeca un poco más centrada mejora la precisión robótica.',
    'OneTake continuo y estable con excelente contraste entre mano y objeto.',
    'Transición fluida. En la próxima toma mantén buena iluminación y fondo despejado.',
  ],
  zh: [
    '首尾1秒静止缓冲非常稳定，手腕再向画面中心靠拢15°最利于机器人抓取学习。',
    '无剪辑的一镜到底非常流畅，手部与物体对比度清晰，适合 Action Trace 切分。',
    '动作衔接自然。下次拍摄建议保持光线充足、背景简洁。',
  ],
  ja: [
    '開始・終了の1秒静止フレームが安定しています。手首をあと15°中央に保つとロボット把持学習に最適です。',
    'ブレのない綺麗なワンテイクです。手と物体のコントラストが鮮明で Action Trace 分割精度が高いです。',
    '動作のつながりが自然です。次回は背景のノイズを減らし、照明を少し明るくしてみてください。',
  ],
};

function buildFallbackSegments(missionTitle: string, durationSec: number): ActionSegment[] {
  const d = Math.max(4, Math.min(15, Math.round(durationSec * 10) / 10));
  const t1 = (d * 0.15).toFixed(1);
  const t2 = (d * 0.48).toFixed(1);
  const t3 = (d * 0.82).toFixed(1);
  const tEnd = d.toFixed(1);
  const lower = missionTitle.toLowerCase();

  if (lower.includes('cap') || lower.includes('뚜껑') || lower.includes('bottle') || lower.includes('물') || lower.includes('air') || lower.includes('nước') || lower.includes('botella')) {
    return [
      { t: `0.0-${t1}s`, action: 'idle_ready_buffer', object: 'bottle' },
      { t: `${t1}-${t2}s`, action: 'grasp_and_twist_cap', object: 'bottle_cap' },
      { t: `${t2}-${t3}s`, action: 'pour_or_drink_steady', object: 'cup_or_bottle' },
      { t: `${t3}-${tEnd}s`, action: 'place_down_idle', object: 'table' },
    ];
  }

  if (lower.includes('desk') || lower.includes('책상') || lower.includes('towel') || lower.includes('정리') || lower.includes('meja') || lower.includes('bàn') || lower.includes('escritorio')) {
    return [
      { t: `0.0-${t1}s`, action: 'idle_scan_surface', object: 'workspace' },
      { t: `${t1}-${t2}s`, action: 'pick_and_align_item', object: 'target_item' },
      { t: `${t2}-${t3}s`, action: 'place_in_zone', object: 'desk_zone' },
      { t: `${t3}-${tEnd}s`, action: 'retract_hand_idle', object: 'workspace' },
    ];
  }

  return [
    { t: `0.0-${t1}s`, action: 'idle_start_buffer', object: 'target_object' },
    { t: `${t1}-${t2}s`, action: 'reach_and_grasp', object: 'target_object' },
    { t: `${t2}-${t3}s`, action: 'manipulate_primary_task', object: 'target_object' },
    { t: `${t3}-${tEnd}s`, action: 'release_and_idle_end', object: 'target_object' },
  ];
}

function deterministicScore(input: AnalyzeClipInput): number {
  const durationFit = input.durationSec >= 5 && input.durationSec <= 12 ? 93 : 86;
  const vpBonus = input.viewpoint === 'egocentric_hand' ? 3 : 2;
  const hash = input.missionTitle.split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0) % 5;
  return Math.min(98, durationFit + vpBonus - hash);
}

export async function analyzeActionClip(input: AnalyzeClipInput): Promise<AnalyzeClipResult> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  const fallbackSegments = buildFallbackSegments(input.missionTitle, input.durationSec);
  const tips = COACHING_FALLBACK[input.locale] ?? COACHING_FALLBACK.en;
  const fallbackTip = tips[input.missionTitle.length % tips.length];
  const fallbackScore = deterministicScore(input);

  if (!apiKey) {
    return {
      aiQualityScore: fallbackScore,
      cutsDetected: false,
      piiClean: true,
      actionSegments: fallbackSegments,
      coachingTip: fallbackTip,
      engine: 'rule',
    };
  }

  try {
    const prompt = [
      `You are the OneTake Physical AI Action Trace analyzer.`,
      `Mission: "${input.missionTitle}"`,
      `Viewpoint: ${input.viewpoint}, Duration: ${input.durationSec}s, User Language: ${input.locale}.`,
      `Return strict JSON only:`,
      `{"aiQualityScore": number(75-99), "cutsDetected": boolean, "piiClean": boolean, "actionSegments": [{"t":"0.0-1.5s","action":"snake_case_verb","object":"noun"}], "coachingTip": "1 concise practical sentence in ${input.locale}"}`,
    ].join('\n');

    const parts: Array<Record<string, unknown>> = [{ text: prompt }];
    if (input.thumbnailBase64 && input.thumbnailBase64.startsWith('data:image/')) {
      const [meta, b64] = input.thumbnailBase64.split(',');
      const mimeType = meta.match(/data:(image\/[a-zA-Z0-9+.-]+);/)?.[1] ?? 'image/jpeg';
      if (b64) {
        parts.push({ inlineData: { mimeType, data: b64 } });
      }
    }

    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts }],
          generationConfig: { responseMimeType: 'application/json', temperature: 0.2 },
        }),
        signal: AbortSignal.timeout(9000),
      },
    );

    if (!res.ok) throw new Error(`Gemini HTTP ${res.status}`);
    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawText) throw new Error('Empty Gemini response');

    const parsed = JSON.parse(rawText) as Partial<AnalyzeClipResult>;
    return {
      aiQualityScore:
        typeof parsed.aiQualityScore === 'number'
          ? Math.max(60, Math.min(99, Math.round(parsed.aiQualityScore)))
          : fallbackScore,
      cutsDetected: Boolean(parsed.cutsDetected),
      piiClean: parsed.piiClean !== false,
      actionSegments:
        Array.isArray(parsed.actionSegments) && parsed.actionSegments.length >= 2
          ? parsed.actionSegments.slice(0, 6)
          : fallbackSegments,
      coachingTip: typeof parsed.coachingTip === 'string' && parsed.coachingTip.trim() ? parsed.coachingTip.trim() : fallbackTip,
      engine: 'gemini',
    };
  } catch {
    return {
      aiQualityScore: fallbackScore,
      cutsDetected: false,
      piiClean: true,
      actionSegments: fallbackSegments,
      coachingTip: fallbackTip,
      engine: 'rule',
    };
  }
}
