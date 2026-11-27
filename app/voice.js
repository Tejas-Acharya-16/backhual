// Speech in and out using the phone browser's built-in speech services.
// No language model and no paid API. Recognition availability depends on the browser
// (Chrome on Android supports it; some browsers do not). Read-aloud needs an installed voice.

export const LANGS = {
  en: { label: 'English', bcp47: 'en-IN' },
  hi: { label: 'हिन्दी', bcp47: 'hi-IN' },
  kn: { label: 'ಕನ್ನಡ', bcp47: 'kn-IN' },
};

const Rec = typeof window !== 'undefined' ? (window.SpeechRecognition || window.webkitSpeechRecognition) : null;
export const canListen = !!Rec;
export const canSpeak = typeof window !== 'undefined' && 'speechSynthesis' in window;

/** Convert Devanagari and Kannada digits to ASCII and return the first number found, or null. */
export function parseNumber(text) {
  if (!text) return null;
  const ascii = text
    .replace(/[०-९]/g, (c) => String(c.charCodeAt(0) - 0x0966))
    .replace(/[೦-೯]/g, (c) => String(c.charCodeAt(0) - 0x0CE6))
    .replace(/(\d),(\d)/g, '$1$2');
  const m = ascii.match(/\d+(\.\d+)?/);
  return m ? Number(m[0]) : null;
}

/** Listen once and hand back the heard text and the first number in it. The caller must show it for confirmation. */
export function listenForNumber(lang, onDone, onError) {
  if (!Rec) { onError?.('Speech input is not supported in this browser. Type the number instead.'); return; }
  const r = new Rec();
  r.lang = LANGS[lang]?.bcp47 || 'en-IN';
  r.interimResults = false;
  r.maxAlternatives = 3;
  r.onresult = (e) => {
    const alts = Array.from(e.results[0]).map((a) => a.transcript);
    const hit = alts.map(parseNumber).find((n) => n !== null) ?? null;
    onDone(hit, alts[0] || '');
  };
  r.onerror = (e) => onError?.(`Could not hear a number (${e.error}). Type it instead.`);
  r.start();
}

export function speak(text, lang) {
  if (!canSpeak) return 'Read-aloud is not supported in this browser.';
  const want = LANGS[lang]?.bcp47 || 'en-IN';
  const u = new SpeechSynthesisUtterance(text);
  u.lang = want;
  const voices = window.speechSynthesis.getVoices();
  const v = voices.find((x) => x.lang === want) || voices.find((x) => x.lang?.startsWith(want.slice(0, 2)));
  if (v) u.voice = v;
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(u);
  return v || voices.length === 0 ? null : `No ${LANGS[lang].label} voice is installed on this device, so the phone may read it with another voice.`;
}
