import Link from 'next/link';

export default function TermsPage() {
  return (
    <main className="mx-auto max-w-xl px-5 py-10 text-sm leading-relaxed text-ink-soft">
      <h1 className="text-xl font-extrabold text-ink">OneTake Terms of Service</h1>
      <p className="mt-3">
        <strong>Zero-Tolerance Safety Policy:</strong> Contributors are strictly prohibited from uploading,
        requesting, or distributing sexually explicit or pornographic videos, non-consensual or voyeuristic footage,
        content causing sexual humiliation, child exploitation, hate speech, graphic violence, self-harm, or any
        material violating human dignity and applicable laws.
      </p>
      <p className="mt-3">
        Violating submissions are blocked immediately by automated safety gates or quarantined upon community report,
        with all rewards forfeited and the offending account permanently suspended.
      </p>
      <p className="mt-3">
        By opting in upon submission, contributors grant a non-exclusive license for AI motion coaching and SoloHost /
        OM1-compatible robotics research datasets. Action Points (TK) and Pi missions represent contribution rewards
        and utility passes, not financial investments or guaranteed dividends.
      </p>
      <p className="mt-3">
        <strong>Skill-Based Contest Rules (No Gambling / No Chance):</strong> Seasonal OneTake Contests are
        skill- and peer-vote-based competitions, never games of chance, lotteries, or betting. Any entry fee (e.g., 1 Pi)
        covers contest submission, AI motion quality analysis, and leaderboard hosting. Rankings are determined solely by
        verified human peer votes (after watching at least 50% of the clip) and AI quality scores in the event of a tie.
        Automated voting, multi-account manipulation, or commercial copyrighted music triggers immediate disqualification
        and forfeiture of prizes.
      </p>
      <p className="mt-3 text-xs text-slate-500">
        <strong>[콘테스트 운영 규정 요약]</strong> 원테이크 콘테스트는 우연·추첨이 아닌 실연 영상의 AI 품질 게이트 및
        피어 투표(50% 이상 시청 후 1인 1표)로 순위가 결정되는 실력 기반 경연입니다. 참가비(1 Pi)는 출품·AI 분석·피드
        등록 이용료이며, 동점 시 AI 적합도 점수 우선, 부정 투표·상업 음원 사용 시 즉시 실격 처리됩니다.
      </p>
      <Link href="/" className="mt-6 inline-block text-xs font-bold text-cyan-bright">
        ← Back to OneTake
      </Link>
    </main>
  );
}
