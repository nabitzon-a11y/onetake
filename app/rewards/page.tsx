import Link from 'next/link';

export default function RewardsGuidePage() {
  return (
    <main className="mx-auto min-h-screen max-w-md bg-[#F5F7FA] px-4 py-6 text-[#0F172A]">
      <div className="mb-4">
        <Link
          href="/"
          className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-bold text-slate-700 shadow-sm hover:bg-slate-50"
        >
          ← OneTake로 돌아가기
        </Link>
      </div>

      <section className="space-y-4">
        <div className="rounded-3xl border border-emerald-200 bg-white p-5 shadow-sm">
          <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-extrabold text-emerald-700">
            OneTake 보상 기준 안내
          </span>
          <h1 className="mt-3 text-xl font-extrabold tracking-tight text-[#0F172A]">
            활동점수(TK)와 Pi 정산 기준
          </h1>
          <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
            OneTake는 <strong>100 TK ≈ 1 Pi</strong>를 기준 목표로 삼으며, 실제 정산은 전체 상금 풀(Pi)을
            참여자들의 TK 비율대로 나누어 지급합니다.
          </p>
        </div>

        <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-base font-extrabold text-[#0F172A]">1. 활동점수(TK) 적립 기준</h2>
          <ul className="mt-3 space-y-2.5 text-sm text-slate-700">
            <li className="flex items-start justify-between gap-2 rounded-2xl bg-slate-50 px-3.5 py-2.5">
              <span>🎯 <strong>자유·일상 챌린지 촬영</strong> (AI 70점+ & 이웃 5명 합의)</span>
              <span className="shrink-0 font-extrabold text-emerald-700">+100 TK</span>
            </li>
            <li className="flex items-start justify-between gap-2 rounded-2xl bg-sky-50 px-3.5 py-2.5">
              <span>⭐ <strong>액션 챌린지 · Pi 의뢰</strong> (AI 82점+ 고품질 & 5명 합의)</span>
              <span className="shrink-0 font-extrabold text-sky-700">+130 TK</span>
            </li>
            <li className="flex items-start justify-between gap-2 rounded-2xl bg-slate-50 px-3.5 py-2.5">
              <span>👍 <strong>이웃 영상 검수</strong> (절반 시청 후 다수 합의 일치 시)</span>
              <span className="shrink-0 font-extrabold text-sky-700">+5 TK</span>
            </li>
            <li className="flex items-start justify-between gap-2 rounded-2xl bg-amber-50 px-3.5 py-2.5">
              <span>👑 <strong>OneTake 플러스 혜택</strong> (30일 / 3 Pi)</span>
              <span className="shrink-0 font-extrabold text-amber-800">+20 TK 추가 (총 120 TK)</span>
            </li>
          </ul>
        </div>

        <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-base font-extrabold text-[#0F172A]">2. Pi 정산 기준 및 계산 예시</h2>
          <div className="mt-3 space-y-2 rounded-2xl border border-emerald-100 bg-emerald-50/60 p-4 text-xs leading-relaxed text-slate-700">
            <p>
              • <strong className="text-emerald-700">100 TK ≈ 1 Pi</strong>로 환산하여 보상 정산을 위한 기준으로
              삼습니다. 실제 보상은 <strong>전체 상금 풀(Pi)</strong>을 참여자들의 <strong>TK 비율</strong>대로
              나누어 정산됩니다.
            </p>
            <div className="mt-2 rounded-xl border border-emerald-200/70 bg-white p-3 space-y-1">
              <p>
                <strong>예시)</strong> 전체 상금 풀 <strong>60 Pi</strong> · 전체 유저 총 활동점수{' '}
                <strong>6,000 TK</strong>
              </p>
              <p>
                • 내 활동점수 <strong>600 TK</strong> (내 지분 <strong>10%</strong>)
              </p>
              <p>
                • 계산: 60 Pi × 10% (600 TK ÷ 6,000 TK) ={' '}
                <strong className="text-emerald-700">6.0 Pi 정산!</strong>
              </p>
              <p className="pt-1 text-[11px] text-slate-500">
                ※ 참여자가 2배로 늘어 전체가 12,000 TK가 되면 내 지분은 5%가 되어 3.0 Pi로 조정됩니다.
              </p>
            </div>
          </div>
        </div>

        <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-base font-extrabold text-[#0F172A]">3. 언제, 어떻게 받나요?</h2>
          <ul className="mt-2.5 space-y-2 text-xs leading-relaxed text-slate-600">
            <li>• <strong>TK 적립 시점</strong>: 이웃 5명 합의가 완료되는 즉시 내 활동점수에 반영됩니다.</li>
            <li>
              • <strong>테스트넷 → 메인넷 전환</strong>: 테스트넷 기간에 모은 TK는 메인넷 오픈 시 실제 수익 풀
              기준에 따라 Pi로 환산 정산됩니다.
            </li>
            <li>
              • <strong>메인넷 정산 주기</strong>: 메인넷 이후에는 부정 참여를 거른 뒤 <strong>주간 일괄 정산
              (매주 월요일)</strong>으로 Pi 지갑에 지급됩니다. *(0.1 Pi 미만은 다음 주로 자동 이월)*
            </li>
          </ul>
        </div>
      </section>
    </main>
  );
}
