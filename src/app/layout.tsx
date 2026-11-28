import type { Metadata } from 'next';
import { Plus_Jakarta_Sans } from 'next/font/google';
import './globals.css';
import { AlertsProvider } from '@/components/AlertsProvider';

const jakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-jakarta',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'CareBridge - Multimodal Medication & Care Plan Navigator',
  description:
    'Bridge messy real-world patient prescriptions, pill strips, and voice notes into structured, verified schedules and clinical handoffs.',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={`${jakarta.variable} font-sans`}>
      <body className="min-h-screen bg-cream text-espresso antialiased flex flex-col">
        <AlertsProvider>{children}</AlertsProvider>
      </body>
    </html>
  );
}
