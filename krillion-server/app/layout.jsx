import './globals.css'
import './code.css'

export const metadata = {
  title: 'krillion.io — server side',
  description: 'The server code for krillion.io, running on localhost.',
}

export const viewport = { themeColor: '#050d18' }

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  )
}
