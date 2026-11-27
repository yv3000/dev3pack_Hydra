import './style.css';
export const metadata={title:'Kavach · Wallet protection'};
export default function Layout({children}){return <html lang="en"><body><header><a href="/">◇ Kavach</a><nav><a href="/safe-sign">Safe Sign</a><a href="/evil">Airdrop demo</a></nav></header><main>{children}</main></body></html>}
