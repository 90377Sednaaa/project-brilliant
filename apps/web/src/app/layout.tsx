import type { Metadata, Viewport } from 'next';
import { Figtree, JetBrains_Mono } from 'next/font/google';
import './globals.css';

const figtree = Figtree({
  subsets: ['latin'],
  variable: '--font-figtree',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  variable: '--font-jetbrains-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Project Brilliant',
  description:
    'Open-source, free-for-all chess analysis workspace. Paste any Chess.com or Lichess game URL for unlimited client-side Stockfish Game Review, move classifications, Evaluation Bar, Virtual Coach, themes, and optional neural voiceovers.',
  manifest: '/manifest.webmanifest',
  icons: {
    icon: '/icon.png',
    shortcut: '/icon.png',
    apple: '/apple-icon.png',
  },
  appleWebApp: { capable: true, title: 'Project Brilliant', statusBarStyle: 'black-translucent' },
};

export const viewport: Viewport = {
  themeColor: '#22211f',
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: 'cover',
  interactiveWidget: 'resizes-content',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${figtree.variable} ${jetbrainsMono.variable} dark`}>
      <body className="bg-stage text-ink antialiased selection:bg-cyan/30 selection:text-ink">
        {children}
      </body>
    </html>
  );
}
