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
        OM1-compatible robotics research datasets. Action Points (AP) and Pi missions represent contribution rewards
        and utility passes, not financial investments or guaranteed dividends.
      </p>
      <Link href="/" className="mt-6 inline-block text-xs font-bold text-cyan-bright">
        ← Back to OneTake
      </Link>
    </main>
  );
}
