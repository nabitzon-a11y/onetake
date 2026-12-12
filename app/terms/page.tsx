import Link from 'next/link';

export default function TermsPage() {
  return (
    <main className="mx-auto max-w-xl px-5 py-10 text-sm leading-relaxed text-ink-soft">
      <h1 className="text-xl font-extrabold text-ink">OneTake Terms of Service</h1>
      <p className="mt-3">
        Contributors retain responsibility for ensuring submitted OneTake clips contain no third-party faces,
        restricted content, or copyrighted audio. By opting in upon submission, contributors grant a non-exclusive
        license for AI motion coaching and Physical AI / SoloHost robotics research datasets.
      </p>
      <p className="mt-3">
        Action Points (AP) and Pi ecosystem missions represent contribution rewards and utility passes, not financial
        investments or guaranteed dividends.
      </p>
      <Link href="/" className="mt-6 inline-block text-xs font-bold text-cyan-bright">
        ← Back to OneTake
      </Link>
    </main>
  );
}
