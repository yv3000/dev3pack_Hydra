export function fallbackExplanation(result) {
  const hits = Array.isArray(result?.hits) ? result.hits : [];
  const level = result?.level || 'NO_MATCH';
  if (level === 'SIMULATION_FAILED') {
    return {
      en: 'Transaction simulation failed on devnet. Check the simulation logs before trying again.',
      hi: 'Devnet par transaction simulation fail ho gaya. Dobara try karne se pehle logs dekhein.',
      source: 'fallback'
    };
  }
  if (hits.length === 0) {
    return {
      en: 'No Kavach risk rules matched this transaction. Still verify the recipient and amount before signing.',
      hi: 'Is transaction mein koi Kavach risk rule match nahi hua. Sign karne se pehle address aur rakam zaroor check karein.',
      source: 'fallback'
    };
  }
  const enList = hits.map((h) => `${h.id} (${h.message_en})`).join('; ');
  const hiList = hits.map((h) => `${h.id} (${h.message_hi})`).join('; ');
  return {
    en: `Risk level ${level}: ${enList}. Do not sign unless you explicitly trust this action.`,
    hi: `Khatra ${level}: ${hiList}. Jab tak aapko poora bharosa na ho, sign mat karein.`,
    source: 'fallback'
  };
}

export async function explainVerdict(result, deps = {}) {
  const fallback = fallbackExplanation(result);
  const apiKey = deps.apiKey ?? process.env.GEMINI_API_KEY;
  if (!apiKey) return fallback;

  const fetchImpl = deps.fetch || fetch;
  const payload = {
    level: result?.level || 'NO_MATCH',
    hits: (result?.hits || []).map((h) => ({id: h.id, severity: h.severity, rule: h.message_en})),
    outflowLamports: result?.outflowLamports ?? '0',
    reportedAddresses: result?.reportedAddresses ?? [],
    blocklistMatch: Boolean(result?.blocklistMatch)
  };

  try {
    const res = await fetchImpl(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: {'content-type': 'application/json'},
        body: JSON.stringify({
          contents: [
            {
              parts: [
                {
                  text:
                    'You explain an already-decided Solana transaction security verdict to a wallet user. ' +
                    'NEVER override, soften, or change the verdict level or rule hits. ' +
                    'Return strictly valid JSON with keys "en" (2 short plain-English sentences) and "hi" (2 short plain-Hindi/Hinglish sentences in Latin or Devanagari that everyday Indian users understand). ' +
                    `Verdict payload: ${JSON.stringify(payload)}`
                }
              ]
            }
          ],
          generationConfig: {responseMimeType: 'application/json', temperature: 0.2}
        }),
        signal: AbortSignal.timeout(8000)
      }
    );
    if (!res.ok) return fallback;
    const data = await res.json();
    const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
    const cleaned = rawText.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
    const parsed = JSON.parse(cleaned);
    if (typeof parsed?.en === 'string' && parsed.en.trim() && typeof parsed?.hi === 'string' && parsed.hi.trim()) {
      return {en: parsed.en.trim(), hi: parsed.hi.trim(), source: 'gemini'};
    }
    return fallback;
  } catch {
    return fallback;
  }
}

