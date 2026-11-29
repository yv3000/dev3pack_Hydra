import {Space_Grotesk, Inter, JetBrains_Mono} from 'next/font/google';
import './style.css';

const display = Space_Grotesk({subsets: ['latin'], variable: '--font-display', weight: ['600', '700']});
const sans = Inter({subsets: ['latin'], variable: '--font-sans', weight: ['400', '500', '600', '700']});
const mono = JetBrains_Mono({subsets: ['latin'], variable: '--font-mono', weight: ['400', '500']});

export const metadata = {
  title: 'Hydra · Three-Layer Solana Wallet Protection',
  description:
    'Deterministic pre-sign rules with Hindi/English explanation, on-chain guard rollback, and PANIC vault recovery on Solana.'
};

export default function Layout({children}) {
  return (
    <html lang="en" className={`${display.variable} ${sans.variable} ${mono.variable}`}>
      <body>
        <header>
          <div className="nav-inner">
            <a href="/" className="brand">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path
                  d="M12 2L4 5.5V11.5C4 16.8 7.4 21.5 12 23C16.6 21.5 20 16.8 20 11.5V5.5L12 2Z"
                  stroke="#caf5ab"
                  strokeWidth="2"
                  fill="rgba(202,245,171,0.12)"
                />
                <path d="M9 12.2L11 14.2L15.2 9.8" stroke="#caf5ab" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              <span>Hydra</span>
            </a>
            <nav>
              <a href="/evil">3-Layer Demo</a>
              <a href="/wallet">Demo Wallet</a>
              <a href="/sus">Sus Site</a>
              <a href="/safe-sign">Safe Sign</a>
              <a href="/vault">Guardian Vault</a>
              <a href="/registry">Registry</a>
              <span className="pill-net">Devnet</span>
            </nav>
          </div>
        </header>
        <main>{children}</main>
        <footer>
          <small>HYDRA · TEAM MINUS ZERO · SOLANA DEVNET PROTECTION</small>
        </footer>
      </body>
    </html>
  );
}
