import './style.css';

export const metadata = {
  title: 'Kavach · Three-Layer Solana Wallet Protection',
  description: 'Deterministic pre-sign rules with Hindi/English explanation, on-chain guard rollback, and PANIC vault recovery on Solana.'
};

export default function Layout({children}) {
  return (
    <html lang="en">
      <body>
        <header>
          <a href="/" className="brand">
            ◇ Kavach
          </a>
          <nav>
            <a href="/evil">3-Layer Demo</a>
            <a href="/safe-sign">Safe Sign</a>
            <a href="/vault">Guardian Vault</a>
            <a href="/registry">Registry</a>
          </nav>
        </header>
        <main>{children}</main>
      </body>
    </html>
  );
}
