import 'server-only';
import { HttpError } from './http';

/**
 * OneTake Trust & Safety — 음란·성적 수치심·혐오·폭력·반인륜 콘텐츠 사전 차단 모듈
 * (법률고문 & 기술팀 합동 기준)
 */

const UNSAFE_PATTERNS: RegExp[] = [
  // 성적 / 음란 / 성적 수치심 (KO, EN, ID, VI, ES, ZH, JA)
  /\b(porn|xxx|nsfw|nude|naked|hentai|erotic|sex|sexual|fetish|upskirt|voyeur|strip|genital|breast|nipple|masturbat|escort|onlyfans)\b/i,
  /(음란|야동|성인물|노출|나체|알몸|성기|성적|성희롱|성추행|몰카|도촬|수치심|자위|유흥|성매매|변태|포르노)/,
  /(bokep|telanjang|bugil|mesum|pornografi)/i,
  /(khiêu dâm|khỏa thân|đồi trụy|quay lén)/i,
  /(desnudo|porno|pornografía|acoso sexual)/i,
  /(色情|裸体|偷拍|性骚扰|淫秽)/,
  /(ポルノ|裸|盗撮|わいせつ|セクハラ|エロ)/,
  // 혐오 · 폭력 · 아동착취 · 자해 · 반인륜
  /\b(hate\s*speech|nazi|racist|slur|gore|behead|torture|murder|kill|suicide|self[- ]?harm|csam|pedophil|terroris|bomb)\b/i,
  /(혐오|인종차별|학대|고문|살해|자살|자해|폭행|테러|아동성|불법촬영)/,
];

export function isTextSafe(text: string): boolean {
  const normalized = text.trim();
  if (!normalized) return true;
  return !UNSAFE_PATTERNS.some((re) => re.test(normalized));
}

export function assertSafeMissionText(title: string, instruction: string): void {
  if (!isTextSafe(title) || !isTextSafe(instruction)) {
    throw new HttpError(
      400,
      'Mission violates OneTake Zero-Tolerance Safety Policy (adult, non-consensual, hate, or harmful content).',
      'UNSAFE_CONTENT',
    );
  }
}
