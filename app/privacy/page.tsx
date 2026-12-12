import Link from 'next/link';

export default function PrivacyPage() {
  return (
    <main className="mx-auto max-w-xl px-5 py-10 text-sm leading-relaxed text-ink-soft">
      <h1 className="text-xl font-extrabold text-ink">OneTake Privacy Policy</h1>
      <p className="mt-3">
        OneTake is designed with Privacy-by-Design. Raw video files are processed locally to extract duration and a
        lightweight action preview frame, and we strictly instruct contributors to record hands and objects only without
        faces or personally identifiable information (PII).
      </p>
      <p className="mt-3">
        Pi Authentication provides only your Pioneer UID and username. Verified Action Trace JSONL datasets exported
        to SoloHost contain anonymized motion segment metadata only.
      </p>
      <Link href="/" className="mt-6 inline-block text-xs font-bold text-cyan-bright">
        ← Back to OneTake
      </Link>
    </main>
  );
}
