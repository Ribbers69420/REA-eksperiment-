import type { Metadata } from 'next';
import { Plus_Jakarta_Sans, JetBrains_Mono } from 'next/font/google';
import './globals.css';
import { FirebaseProvider, AppErrorBoundary } from '@/components/FirebaseProvider';

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-sans',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'REA Offline & Cross-Platform Workbench',
  description:
    'Standalone Windows 11 offline REA system builder, cross-platform dependency & setup installer generator, Ghidra/Hopper configurator, and AI readiness doctor.',
  openGraph: {
    title: 'REA Offline & Cross-Platform Workbench',
    description:
      'Standalone Windows 11 offline REA system builder, cross-platform installer generator, Ghidra/Hopper configurator, and AI readiness doctor.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'REA Offline & Cross-Platform Workbench',
    description:
      'Standalone Windows 11 offline REA system builder, cross-platform installer generator, Ghidra/Hopper configurator, and AI readiness doctor.',
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${plusJakarta.variable} ${jetbrainsMono.variable}`}>
      <body
        suppressHydrationWarning
        className="font-sans bg-slate-50 text-slate-900 antialiased selection:bg-blue-100 selection:text-blue-900"
      >
        <AppErrorBoundary>
          <FirebaseProvider>{children}</FirebaseProvider>
        </AppErrorBoundary>
      </body>
    </html>
  );
}
