/**
 * Clean German text-to-speech helper using the browser Web Speech API.
 * Prioritizes native de-DE voices and gracefully handles unsupported browsers.
 */
export function isSpeechSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined';
}

function cleanGermanForSpeech(text: string): string {
  // Remove parenthetical plural notations like "(Pl. die Geräte)" so spoken German flows naturally
  return text
    .replace(/\(Pl\.[^)]*\)/gi, '')
    .replace(/\s*\/\s*/g, ', ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function speakGerman(
  text: string,
  rate: number = 0.9,
  onEnd?: () => void
): boolean {
  if (!isSpeechSupported()) {
    onEnd?.();
    return false;
  }

  try {
    const synth = window.speechSynthesis;
    synth.cancel();

    const utterance = new SpeechSynthesisUtterance(cleanGermanForSpeech(text));
    utterance.lang = 'de-DE';
    utterance.rate = Math.max(0.6, Math.min(1.8, rate));

    const voices = synth.getVoices();
    const preferredVoice =
      voices.find((v) => v.lang.toLowerCase() === 'de-de' && v.localService) ||
      voices.find((v) => v.lang.toLowerCase() === 'de-de') ||
      voices.find((v) => v.lang.toLowerCase().startsWith('de'));

    if (preferredVoice) {
      utterance.voice = preferredVoice;
    }

    if (onEnd) {
      utterance.onend = onEnd;
      utterance.onerror = onEnd;
    }

    synth.speak(utterance);
    return true;
  } catch {
    onEnd?.();
    return false;
  }
}

export function stopSpeech(): void {
  if (isSpeechSupported()) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore
    }
  }
}
