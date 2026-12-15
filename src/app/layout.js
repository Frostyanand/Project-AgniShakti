import './globals.css';
import { AuthProvider } from '@/context/AuthContext';
import { Toaster } from 'react-hot-toast';

export const metadata = {
  title: 'AgniShakti — Industrial Fire & Smoke Vision Command',
  description: 'Dual-stage CCTV fire & smoke detection, local crop verification, and automated emergency responder dispatch.',
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>
        <AuthProvider>
          {children}
          <Toaster
            position="bottom-right"
            toastOptions={{
              duration: 3500,
              style: {
                background: '#111114',
                color: '#FAFAFA',
                border: '1px solid #27272A',
                borderRadius: '2px',
                fontSize: '13px',
                fontFamily: 'var(--font-sans)',
              },
              success: {
                iconTheme: { primary: '#16A34A', secondary: '#FAFAFA' },
              },
              error: {
                iconTheme: { primary: '#DC2626', secondary: '#FAFAFA' },
              },
            }}
          />
        </AuthProvider>
      </body>
    </html>
  );
}
