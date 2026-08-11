import type { ReactNode } from 'react';
import './styles.css';

export const metadata = {
  title: 'Task App',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>{children}</body>
    </html>
  );
}
