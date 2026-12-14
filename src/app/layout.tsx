import './globals.css'
import GMapsScript from './components/option/GMapsScript'

export const metadata = {
  title: 'しらせーる',
  description: 'シラス漁支援システム',
}

export default function Layout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="ja">
      <head>
      <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
      <meta charSet="utf-8" />

      <link rel="manifest" href="/~shiraseru/manifest.json" />
      <meta name="theme-color" content="#0070f3" />

      <link rel="apple-touch-icon" href="/~shiraseru/icons/icon192.png" />
      <meta name="apple-mobile-web-app-capable" content="yes" />
      <meta name="mobile-web-app-capable" content="yes" />
      <meta name="apple-mobile-web-app-status-bar-style" content="default" />
      </head>
      <body className="bg-gray-50 text-gray-900">
      <GMapsScript/>
        {children}
      </body>
    </html>
  )
}