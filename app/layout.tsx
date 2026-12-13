import type { Metadata, Viewport } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'OneTake — 10s Uncut Action Studio & SoloHost Data Pipeline on Pi',
  description:
    '10s uncut daily OneTake action studio. AI extracts Action Trace JSON & coaching instantly, verified by KYC Pioneers and packaged for Pi SoloHost & OpenMind OM1.',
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
