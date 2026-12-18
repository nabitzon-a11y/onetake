import type { Metadata, Viewport } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'OneTake — Your Signature Action | 5–15s Uncut Challenge on Pi',
  description:
    'Show your Signature Action in one uncut 5–15s take on Pi Network. No tripod or head-strap needed — pass AI quality check (70+) & 5-peer consensus, join global contests, and earn TK toward weekly Pi rewards.',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  themeColor: '#F5F7FA',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-[#F5F7FA] text-[#0F172A] antialiased selection:bg-emerald-200">
        {children}
      </body>
    </html>
  );
}
