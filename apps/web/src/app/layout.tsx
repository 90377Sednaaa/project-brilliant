import type { Metadata, Viewport } from 'next';
import { JetBrains_Mono, Montserrat } from 'next/font/google';
import './globals.css';

const montserrat = Montserrat({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700', '800', '900'],
  variable: '--font-montserrat',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-jetbrains-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Project Brilliant',
  description:
    'Open-source, free-for-all chess analysis workspace. Paste any Chess.com or Lichess game URL for unlimited client-side Stockfish Game Review, move classifications, Evaluation Bar, Virtual Coach, themes, and optional neural voiceovers.',
  manifest: '/manifest.webmanifest',
  appleWebApp: { capable: true, title: 'Project Brilliant', statusBarStyle: 'black-translucent' },
};

export const viewport: Viewport = {
  themeColor: '#22211f',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${montserrat.variable} ${jetbrainsMono.variable} dark`}>
      <body className="bg-stage text-ink antialiased selection:bg-cyan/30 selection:text-ink">
        {children}
      </body>
    </html>
  );
}
