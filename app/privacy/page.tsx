import Link from 'next/link';

export default function PrivacyPage() {
  return (
    <main className="mx-auto max-w-xl px-5 py-10 text-sm leading-relaxed text-ink-soft">
      <h1 className="text-xl font-extrabold text-ink">OneTake Privacy Policy</h1>
      <p className="mt-3">
        OneTake is designed with Privacy-by-Design. Contributors are instructed to record hands and objects only without
        faces or personally identifiable information (PII). Submitted 4–20 second clips and a lightweight preview frame
        are stored in a private, access-controlled storage bucket solely for AI quality gating, peer review, and
        authorized dataset exports.
      </p>
      <p className="mt-3">
        Pi Authentication provides only your Pioneer UID and username. Verified Action Trace JSONL datasets exported
        in SoloHost / OM1-compatible format exclude personal profile identifiers.
      </p>
      <Link href="/" className="mt-6 inline-block text-xs font-bold text-cyan-bright">
        ← Back to OneTake
      </Link>
    </main>
  );
}
