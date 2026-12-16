import Link from 'next/link';

export default function TermsPage() {
  return (
    <main className="mx-auto min-h-screen max-w-md bg-[#F5F7FA] px-4 py-6 text-sm leading-relaxed text-[#0F172A]">
      <div className="mb-4">
        <Link
          href="/"
          className="inline-flex items-center gap-1 rounded-none border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 shadow-sm hover:bg-slate-50"
        >
          ← Back to OneTake / 돌아가기
        </Link>
      </div>
      <div className="space-y-3 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
        <h1 className="text-xl font-extrabold text-[#0F172A]">OneTake Terms of Service · 이용약관</h1>
        <p className="text-slate-600">
          <strong>Zero-Tolerance Safety Policy:</strong> Contributors are strictly prohibited from uploading,
          requesting, or distributing sexually explicit, non-consensual, child exploitation, hate speech, graphic
          violence, or harmful content. Violating submissions are blocked immediately with all rewards forfeited.
        </p>
        <p className="text-slate-600">
          <strong>Skill-Based Contest Rules (No Gambling / No Chance):</strong> Seasonal OneTake Contests are skill- and
          peer-vote-based competitions, never games of chance or betting. Any entry fee (1 Pi) covers submission, AI
          analysis, and hosting. Ties break by AI quality score; automated voting or copyrighted music triggers
          disqualification.
        </p>
        <p className="text-slate-600">
          <strong>Dynamic Pricing Policy:</strong> Pass fees, contest entries, and data market prices may be dynamically
          adjusted with prior notice based on Pi Network market conditions, DEX liquidity, and operational policies.
        </p>
        <div className="border-t border-slate-100 pt-3 text-xs text-slate-500">
          <strong>[국문 요약]</strong> 유해물·비동의 촬영·상업 음원 사용은 즉시 차단됩니다. 콘테스트는 추첨이 아닌 실연
          품질과 피어 투표(50% 이상 시청 후 1인 1표)로 순위가 결정되는 실력 기반 경연이며, 플러스 패스·콘테스트
          참가비·마켓 단가는 Pi 네트워크 환경 및 운영 정책에 따라 사전 공지 후 탄력 조정될 수 있습니다.
        </div>
      </div>
    </main>
  );
}
