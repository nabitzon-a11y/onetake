import Link from 'next/link';

export default function PrivacyPage() {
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
        <h1 className="text-xl font-extrabold text-[#0F172A]">OneTake Privacy Policy · 개인정보 처리방침</h1>
        <p className="text-slate-600">
          OneTake is designed with Privacy-by-Design. Contributors record hands, motions, or solo contest entries
          without exposing unauthorized bystanders or sensitive PII. Uploaded clips are stored in a private,
          access-controlled bucket solely for AI quality gating, peer review, and authorized dataset exports.
        </p>
        <p className="text-slate-600">
          Pi Authentication provides only your Pioneer UID and username. Verified Action Trace JSONL datasets exclude
          personal profile identifiers.
        </p>
        <div className="border-t border-slate-100 pt-3 text-xs text-slate-500">
          <strong>[국문 요약]</strong> Pi 로그인 시 UID와 사용자명만 연동되며, 업로드 영상은 비공개 버킷에 안전하게
          보관됩니다. 데이터 마켓 JSONL 내보내기에는 개인 식별 정보가 포함되지 않습니다.
        </div>
      </div>
    </main>
  );
}
