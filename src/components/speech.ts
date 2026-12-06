/**
 * Офлайн-озвучка списка покупок и памятки через встроенный Web Speech API браузера.
 * Кнопка озвучки показывается только если устройство реально предоставляет русский голос (ru).
 */

function findRussianVoice(): SpeechSynthesisVoice | null {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return null;
  try {
    const voices = window.speechSynthesis.getVoices();
    if (!voices || !voices.length) return null;
    return (
      voices.find((v) => /^ru\b/i.test(v.lang)) ||
      voices.find((v) => /russian|русск/i.test(v.name)) ||
      null
    );
  } catch {
    return null;
  }
}

export function hasRussianSpeechVoice(): boolean {
  return findRussianVoice() !== null;
}

export function onVoicesReady(callback: (available: boolean) => void): void {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    callback(false);
    return;
  }
  const check = () => callback(hasRussianSpeechVoice());
  check();
  try {
    window.speechSynthesis.addEventListener?.("voiceschanged", check);
  } catch {
    // ignore unsupported event listener
  }
}

export function stopRussianSpeech(): void {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    // ignore
  }
}

export function speakRussianText(
  text: string,
  onStateChange?: (speaking: boolean) => void,
): boolean {
  const voice = findRussianVoice();
  if (!voice || typeof SpeechSynthesisUtterance === "undefined") {
    onStateChange?.(false);
    return false;
  }
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.voice = voice;
    utter.lang = voice.lang || "ru-RU";
    utter.rate = 0.95;
    utter.onstart = () => onStateChange?.(true);
    utter.onend = () => onStateChange?.(false);
    utter.onerror = () => onStateChange?.(false);
    window.speechSynthesis.speak(utter);
    return true;
  } catch {
    onStateChange?.(false);
    return false;
  }
}
