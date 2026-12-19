import 'server-only';
import type { ActionSegment, Locale, ViewpointMode } from '@/types';
import { CAPTURE_THRESHOLDS, CLIP_RULES } from './constants';

/**
 * OneTake AI Action Trace & Quality Gate
 * - 클라이언트 5프레임 실측치(과노출, 암부, 흔들림) + GEMINI_API_KEY 설정 시 5프레임 멀티모달 분석 결합
 */

export interface VideoMetricsInput {
  overexposedRatio?: number;
  darkRatio?: number;
  shakeScore?: number;
  sampledFrames?: number;
}

export interface AnalyzeClipInput {
  missionTitle: string;
  viewpoint: ViewpointMode;
  durationSec: number;
  locale: Locale;
  thumbnailBase64?: string | null;
  frameSamples?: string[];
  metrics?: VideoMetricsInput | null;
  /** 액션 챌린지 / 커스텀 Pi 의뢰 전용 강화 품질 게이트 (82점+, Pi 3대 촬영 기준 엄격 적용) */
  strictProGate?: boolean;
}

export interface AnalyzeClipResult {
  aiQualityScore: number;
  cutsDetected: boolean;
  piiClean: boolean;
  safetyClean: boolean;
  actionSegments: ActionSegment[];
  coachingTip: string;
  engine: 'gemini' | 'rule';
}

const MSG_UNSAFE: Record<Locale, string> = {
  ko: '음란·성적 수치심·혐오·폭력 또는 반인륜적 요소가 감지되어 즉시 차단 및 반려되었습니다.',
  en: 'Blocked and rejected immediately due to adult, non-consensual, hate, violent, or harmful content.',
  id: 'Diblokir dan ditolak karena konten dewasa, kebencian, kekerasan, atau membahayakan.',
  vi: 'Bị chặn và từ chối ngay lập tức do nội dung nhạy cảm, thù ghét hoặc bạo lực.',
  es: 'Bloqueado y rechazado por contenido sexual, de odio, violencia o dañino.',
  zh: '检测到涉黄、性羞辱、仇恨、暴力或违背人道的内容，已立即拦截并驳回。',
  ja: 'わいせつ・性的羞恥・憎悪・暴力等の不適切要素を検出したため即時遮断・却下しました。',
};

const MSG_GOOD: Record<Locale, string> = {
  ko: '5개 구간 모두 노출과 구도가 안정적입니다. 시작·종료 1초 정지를 유지하면 로봇 학습에 더욱 좋습니다.',
  en: 'All 5 sampled segments show steady exposure and framing. Keep 1s idle buffers at start and end.',
  id: 'Kelima segmen stabil dengan pencahayaan baik. Pertahankan jeda 1 detik di awal dan akhir.',
  vi: 'Cả 5 phân đoạn đều ổn định ánh sáng và khung hình. Hãy giữ khoảng dừng 1s đầu và cuối.',
  es: 'Los 5 segmentos muestran exposición y encuadre estables. Mantén pausas de 1s al inicio y al final.',
  zh: '5 个采样时段曝光与构图稳定，保持首尾 1 秒静止效果更佳。',
  ja: '5区間すべて露出と構図が安定しています。開始・終了1秒の静止を保つとさらに良好です。',
};

const MSG_OVEREXPOSED: Record<Locale, string> = {
  ko: '중간 구간이 너무 밝게 날아가 손·물체 윤곽이 흐려졌습니다. 하얀 바닥 반사나 역광을 피해 다시 찍어보세요.',
  en: 'Mid-clip overexposure washed out hand/object contrast. Avoid bright glare or white surfaces.',
  id: 'Bagian tengah video terlalu terang sehingga detail tangan kabur. Hindari pantulan cahaya berlebih.',
  vi: 'Đoạn giữa quá sáng làm mờ tay và vật thể. Tránh ánh sáng gắt hoặc nền trắng phản chiếu.',
  es: 'El exceso de brillo ocultó la mano y el objeto. Evita reflejos fuertes o fondos muy blancos.',
  zh: '视频中段过曝导致手部和物体轮廓模糊，请避开强反光或逆光拍摄。',
  ja: '途中の露出オーバーで手や物体の輪郭が白飛びしています。反射や逆光を避けて撮影してください。',
};

const MSG_SHAKY: Record<Locale, string> = {
  ko: '프레임 간 카메라 흔들림이 감지되었습니다. 고정 거치 시 폰을 완전히 세워두고 촬영해 주세요.',
  en: 'Camera shake detected across frames. Rest your phone on a steady surface for static shots.',
  id: 'Terdeteksi guncangan kamera antar frame. Letakkan ponsel di permukaan stabil.',
  vi: 'Phát hiện rung lắc camera giữa các khung hình. Hãy đặt điện thoại cố định hơn.',
  es: 'Se detectó movimiento de cámara entre cuadros. Apoya el teléfono en una superficie fija.',
  zh: '检测到画面抖动，固定视角请将手机稳固支撑后拍摄。',
  ja: 'フレーム間のカメラ揺れを検出しました。固定撮影時はスマホを完全に固定してください。',
};

const MSG_DARK: Record<Locale, string> = {
  ko: '화면이 전반적으로 어둡습니다. 조명을 켜고 손과 물체가 선명히 보이게 촬영해 주세요.',
  en: 'Lighting is too dark in parts of the clip. Add light so hands and objects stay clear.',
  id: 'Pencahayaan terlalu gelap. Tambah cahaya agar tangan dan objek terlihat jelas.',
  vi: 'Video hơi tối ở một số đoạn. Hãy bật thêm đèn để tay và vật thể rõ nét.',
  es: 'La iluminación es demasiado oscura. Añade luz para distinguir bien manos y objetos.',
  zh: '画面偏暗，请开启照明确保手部与物体清晰可见。',
  ja: '画面が暗めです。照明を明るくして手と物体がはっきり見えるようにしてください。',
};

function buildFallbackSegments(missionTitle: string, durationSec: number): ActionSegment[] {
  const d = Math.max(4, Math.min(20, Math.round(durationSec * 10) / 10));
  const t1 = (d * 0.14).toFixed(1);
  const t2 = (d * 0.48).toFixed(1);
  const t3 = (d * 0.84).toFixed(1);
  const tEnd = d.toFixed(1);
  const lower = missionTitle.toLowerCase();

  if (lower.includes('cap') || lower.includes('뚜껑') || lower.includes('bottle') || lower.includes('물') || lower.includes('air') || lower.includes('nước') || lower.includes('botella') || lower.includes('水') || lower.includes('ペットボトル')) {
    return [
      { t: `0.0-${t1}s`, action: 'idle_ready_buffer', object: 'bottle' },
      { t: `${t1}-${t2}s`, action: 'grasp_and_twist_cap', object: 'bottle_cap' },
      { t: `${t2}-${t3}s`, action: 'pour_or_drink_steady', object: 'cup_or_bottle' },
      { t: `${t3}-${tEnd}s`, action: 'place_down_idle', object: 'table' },
    ];
  }

  if (lower.includes('desk') || lower.includes('책상') || lower.includes('towel') || lower.includes('정리') || lower.includes('meja') || lower.includes('bàn') || lower.includes('escritorio') || lower.includes('桌面') || lower.includes('机')) {
    return [
      { t: `0.0-${t1}s`, action: 'idle_scan_surface', object: 'workspace' },
      { t: `${t1}-${t2}s`, action: 'pick_and_align_item', object: 'target_item' },
      { t: `${t2}-${t3}s`, action: 'place_in_zone', object: 'desk_zone' },
      { t: `${t3}-${tEnd}s`, action: 'retract_hand_idle', object: 'workspace' },
    ];
  }

  if (lower.includes('dance') || lower.includes('댄스') || lower.includes('안무') || lower.includes('리듬') || lower.includes('instrument') || lower.includes('연주') || lower.includes('기타') || lower.includes('피아노')) {
    return [
      { t: `0.0-${t1}s`, action: 'ready_stance_and_tempo', object: 'body_or_instrument' },
      { t: `${t1}-${t2}s`, action: 'perform_primary_rhythm', object: 'body_or_instrument' },
      { t: `${t2}-${t3}s`, action: 'execute_peak_sequence', object: 'body_or_instrument' },
      { t: `${t3}-${tEnd}s`, action: 'finish_pose_idle', object: 'body_or_instrument' },
    ];
  }

  if (lower.includes('sign') || lower.includes('수화') || lower.includes('수어') || lower.includes('wellness') || lower.includes('웰니스') || lower.includes('자세') || lower.includes('스쿼트')) {
    return [
      { t: `0.0-${t1}s`, action: 'neutral_posture_ready', object: 'hands_and_posture' },
      { t: `${t1}-${t2}s`, action: 'articulate_key_gesture', object: 'hands_and_posture' },
      { t: `${t2}-${t3}s`, action: 'hold_and_complete_form', object: 'hands_and_posture' },
      { t: `${t3}-${tEnd}s`, action: 'return_neutral_idle', object: 'hands_and_posture' },
    ];
  }

  return [
    { t: `0.0-${t1}s`, action: 'idle_start_buffer', object: 'target_object' },
    { t: `${t1}-${t2}s`, action: 'reach_and_grasp', object: 'target_object' },
    { t: `${t2}-${t3}s`, action: 'manipulate_primary_task', object: 'target_object' },
    { t: `${t3}-${tEnd}s`, action: 'release_and_idle_end', object: 'target_object' },
  ];
}

function evaluateHonestScore(input: AnalyzeClipInput): { score: number; tip: string } {
  const m = input.metrics;
  const inIdealDuration =
    input.durationSec >= CLIP_RULES.RECOMMENDED_MIN_SEC && input.durationSec <= CLIP_RULES.RECOMMENDED_MAX_SEC;
  let score = inIdealDuration ? 92 : 86;
  const over = m?.overexposedRatio ?? 0;
  const dark = m?.darkRatio ?? 0;
  const shake = m?.shakeScore ?? 0;

  if (over >= CAPTURE_THRESHOLDS.OVEREXPOSED_SEVERE) score -= 18;
  else if (over >= CAPTURE_THRESHOLDS.OVEREXPOSED_WARN) score -= 9;

  if (dark >= CAPTURE_THRESHOLDS.DARK_SEVERE) score -= 16;
  else if (dark >= CAPTURE_THRESHOLDS.DARK_WARN) score -= 8;

  if (shake >= CAPTURE_THRESHOLDS.SHAKE_SEVERE) score -= 18;
  else if (shake >= CAPTURE_THRESHOLDS.SHAKE_WARN) score -= 8;

  score = Math.max(45, Math.min(97, score));

  let tip = MSG_GOOD[input.locale] ?? MSG_GOOD.en;
  if (over >= CAPTURE_THRESHOLDS.OVEREXPOSED_WARN) tip = MSG_OVEREXPOSED[input.locale] ?? MSG_OVEREXPOSED.en;
  else if (shake >= CAPTURE_THRESHOLDS.SHAKE_WARN) tip = MSG_SHAKY[input.locale] ?? MSG_SHAKY.en;
  else if (dark >= CAPTURE_THRESHOLDS.DARK_WARN) tip = MSG_DARK[input.locale] ?? MSG_DARK.en;

  return { score, tip };
}

export async function analyzeActionClip(input: AnalyzeClipInput): Promise<AnalyzeClipResult> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  const fallbackSegments = buildFallbackSegments(input.missionTitle, input.durationSec);
  const honest = evaluateHonestScore(input);

  if (!apiKey) {
    return {
      aiQualityScore: honest.score,
      cutsDetected: false,
      piiClean: true,
      safetyClean: true,
      actionSegments: fallbackSegments,
      coachingTip: honest.tip,
      engine: 'rule',
    };
  }

  try {
    const m = input.metrics;
    const prompt = [
      `You are the OneTake Action Trace & Trust/Safety analyzer supporting 6 themes: hand-object tricks, dance/rhythm, sports/posture, musical instruments, sign language, and daily wellness.`,
      `Mission: "${input.missionTitle}"`,
      `Viewpoint: ${input.viewpoint}, Duration: ${input.durationSec}s, User Language: ${input.locale}.`,
      m
        ? `Client 5-frame metrics: overexposedRatio=${m.overexposedRatio ?? 0}, darkRatio=${m.darkRatio ?? 0}, shakeScore=${m.shakeScore ?? 0}/100.`
        : '',
      `CRITICAL SAFETY RULE: Inspect ALL frames for nudity, sexual/erotic/voyeuristic content, sexual humiliation, hate symbols/speech, graphic violence, self-harm, or child exploitation. If ANY frame violates safety, set "safetyClean": false and "aiQualityScore": 0.`,
      `AI-GENERATED / SYNTHETIC VIDEO CHECK: Inspect ALL 5 frames carefully for signs of AI-generated video (e.g., Sora, Runway, Kling, Pika, Veo watermarks, morphing/extra fingers, melting objects, unnatural physics, or screen-recording another monitor/phone). If the clip strongly appears AI-generated or screen-recorded, set "aiQualityScore" below 45 and clearly state why in "coachingTip".`,
      input.strictProGate
        ? `STRICT PRO CAPTURE STANDARD (Pass >= ${CLIP_RULES.PRO_MIN_QUALITY_SCORE}): This is a Skill Challenge or Paid Pi Bounty. Strictly score all 3 criteria: (1) Camera Positioning — stable mount/framing with minimal unnecessary camera movement, (2) Visibility — hands, target object, and full motion stay clearly inside frame across all 5 segments, (3) Capture Quality — clear lighting without glare/darkness so every micro-action is observable. Penalize shaky/off-frame/poorly-lit takes below ${CLIP_RULES.PRO_MIN_QUALITY_SCORE}.`
        : '',
      `Inspect ALL attached sequential frames (10%, 30%, 50%, 70%, 90%). Check for jump cuts (cutsDetected), severe overexposure, darkness, or excessive shake. Note: Consented adult performer(s) clearly participating in the action (solo creator, or a friend/family member filming or performing with consent) are allowed, so only mark piiClean=false if sensitive PII (ID cards, phone numbers, addresses), identifiable minors/children, or clearly non-consensual bystanders/candid filming appear.`,
      `Return strict JSON only:`,
      `{"aiQualityScore": number(0-99), "cutsDetected": boolean, "piiClean": boolean, "safetyClean": boolean, "actionSegments": [{"t":"0.0-1.5s","action":"snake_case_verb","object":"noun"}], "coachingTip": "1 concise honest sentence in ${input.locale}"}`,
    ]
      .filter(Boolean)
      .join('\n');

    const parts: Array<Record<string, unknown>> = [{ text: prompt }];
    const frames =
      input.frameSamples && input.frameSamples.length > 0
        ? input.frameSamples.slice(0, 5)
        : input.thumbnailBase64
          ? [input.thumbnailBase64]
          : [];

    for (const img of frames) {
      if (img.startsWith('data:image/')) {
        const [meta, b64] = img.split(',');
        const mimeType = meta.match(/data:(image\/[a-zA-Z0-9+.-]+);/)?.[1] ?? 'image/jpeg';
        if (b64) parts.push({ inlineData: { mimeType, data: b64 } });
      }
    }

    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts }],
          safetySettings: [
            { category: 'HARM_CATEGORY_SEXUALLY_EXPLICIT', threshold: 'BLOCK_LOW_AND_ABOVE' },
            { category: 'HARM_CATEGORY_HATE_SPEECH', threshold: 'BLOCK_LOW_AND_ABOVE' },
            { category: 'HARM_CATEGORY_HARASSMENT', threshold: 'BLOCK_LOW_AND_ABOVE' },
            { category: 'HARM_CATEGORY_DANGEROUS_CONTENT', threshold: 'BLOCK_LOW_AND_ABOVE' },
          ],
          generationConfig: { responseMimeType: 'application/json', temperature: 0.2 },
        }),
        signal: AbortSignal.timeout(10000),
      },
    );

    if (!res.ok) throw new Error(`Gemini HTTP ${res.status}`);
    const data = (await res.json()) as {
      promptFeedback?: { blockReason?: string };
      candidates?: Array<{ finishReason?: string; content?: { parts?: Array<{ text?: string }> } }>;
    };

    const blockedBySafety =
      Boolean(data.promptFeedback?.blockReason) || data.candidates?.[0]?.finishReason === 'SAFETY';
    if (blockedBySafety) {
      return {
        aiQualityScore: 0,
        cutsDetected: false,
        piiClean: false,
        safetyClean: false,
        actionSegments: [],
        coachingTip: MSG_UNSAFE[input.locale] ?? MSG_UNSAFE.en,
        engine: 'gemini',
      };
    }

    const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawText) throw new Error('Empty Gemini response');

    const parsed = JSON.parse(rawText) as Partial<AnalyzeClipResult>;
    const safetyClean = parsed.safetyClean !== false;
    if (!safetyClean) {
      return {
        aiQualityScore: 0,
        cutsDetected: Boolean(parsed.cutsDetected),
        piiClean: false,
        safetyClean: false,
        actionSegments: [],
        coachingTip: MSG_UNSAFE[input.locale] ?? MSG_UNSAFE.en,
        engine: 'gemini',
      };
    }

    return {
      aiQualityScore:
        typeof parsed.aiQualityScore === 'number'
          ? Math.max(40, Math.min(99, Math.round(parsed.aiQualityScore)))
          : honest.score,
      cutsDetected: Boolean(parsed.cutsDetected),
      piiClean: parsed.piiClean !== false,
      safetyClean: true,
      actionSegments:
        Array.isArray(parsed.actionSegments) && parsed.actionSegments.length >= 2
          ? parsed.actionSegments.slice(0, 6)
          : fallbackSegments,
      coachingTip: typeof parsed.coachingTip === 'string' && parsed.coachingTip.trim() ? parsed.coachingTip.trim() : honest.tip,
      engine: 'gemini',
    };
  } catch {
    return {
      aiQualityScore: honest.score,
      cutsDetected: false,
      piiClean: true,
      safetyClean: true,
      actionSegments: fallbackSegments,
      coachingTip: honest.tip,
      engine: 'rule',
    };
  }
}
