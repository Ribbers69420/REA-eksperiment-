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

const THEME_INIT_SCRIPT = `(function(){try{var k='rea_workbench_theme_v1';var m=localStorage.getItem(k);var d=m==='dark'||(m!=='light'&&window.matchMedia&&window.matchMedia('(prefers-color-scheme: dark)').matches);var r=document.documentElement;r.classList.toggle('dark',d);r.style.colorScheme=d?'dark':'light';r.dataset.theme=d?'dark':'light';}catch(e){}})();`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${plusJakarta.variable} ${jetbrainsMono.variable}`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body
        suppressHydrationWarning
        className="font-sans bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 antialiased selection:bg-blue-100 selection:text-blue-900 dark:selection:bg-blue-900/60 dark:selection:text-blue-100 transition-colors duration-150"
      >
        <AppErrorBoundary>
          <FirebaseProvider>{children}</FirebaseProvider>
        </AppErrorBoundary>
      </body>
    </html>
  );
}
