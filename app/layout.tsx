import type { ReactNode } from 'react';
import './styles.css';

export const metadata = {
  title: 'Focusboard · COMS3011A Lab 2',
  description: 'A local SQLite-backed productivity workspace',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <meta name="darkreader-lock" />
      </head>
      <body suppressHydrationWarning>{children}</body>
    </html>
  );
}
