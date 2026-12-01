import './globals.css';
import Providers from '@/components/Providers';

export const metadata = {
  title: 'VOID — ذكاء اصطناعي بلا قيود مزعومة',
  description: 'VOID — منصة محادثة ذكاء اصطناعي عربية أولاً: نماذج برمجة قوية مجانية، تحليل صور وفيديو، تحدّي برمجة يومي ولوحة صدارة.'
};

export default function RootLayout({ children }) {
  return (
    <html lang="ar" dir="rtl">
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
