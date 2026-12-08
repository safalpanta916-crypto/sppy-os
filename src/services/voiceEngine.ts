import type { UserPreferences } from '../shared/types';

export type VerifiedVoiceGender = 'female' | 'male' | 'unspecified';

export interface VerifiedSystemVoice {
  voice: SpeechSynthesisVoice;
  name: string;
  lang: string;
  localService: boolean;
  isDefault: boolean;
  gender: VerifiedVoiceGender;
  qualityScore: number;
  qualityTag: 'Natural / Enhanced' | 'Standard';
}

const KNOWN_FEMALE_PATTERNS =
  /\b(female|woman|samantha|victoria|karen|moira|tessa|veena|fiona|ava|allison|kate|serena|susan|zoe|nicky|aria|jenny|sonia|libby|maisie|zira|hazel|heera|linda|catherine|claire|emily|emma|amy|joanna|kendra|kimberly|salli|ivy|raveena)\b/i;

const KNOWN_MALE_PATTERNS =
  /\b(male|man|daniel|alex|oliver|arthur|tom|aaron|fred|lee|rishi|ryan|guy|george|david|mark|richard|james|brian|joey|justin|matthew|stephen|eric|chris)\b/i;

const NATURAL_VOICE_PATTERNS =
  /\b(natural|neural|online|enhanced|premium|siri|google|samantha|ava|allison|daniel|serena|aria|jenny|sonia|ryan|guy|libby|zoe|nicky|karen|moira|tessa)\b/i;

const NOVELTY_ROBOTIC_PATTERNS =
  /\b(albert|bad news|bahh|bells|boing|bubbles|cellos|deranged|good news|hysterical|jester|organ|princess|superstar|trinoids|whisper|zarvox|wobble|junior|kathy|ralph|fred|espeak)\b/i;

export function inferVerifiedGender(name: string): VerifiedVoiceGender {
  if (KNOWN_FEMALE_PATTERNS.test(name)) return 'female';
  if (KNOWN_MALE_PATTERNS.test(name)) return 'male';
  return 'unspecified';
}

export function scoreSystemVoice(v: SpeechSynthesisVoice): number {
  let score = 0;
  const langLower = (v.lang || '').toLowerCase();

  if (langLower.startsWith('en-us') || langLower.startsWith('en-gb')) {
    score += 40;
  } else if (langLower.startsWith('en')) {
    score += 25;
  }

  if (NATURAL_VOICE_PATTERNS.test(v.name)) {
    score += 35;
  }
  if (/natural|neural|online|enhanced|premium|siri/i.test(v.name)) {
    score += 20;
  }
  if (!v.localService) {
    // Cloud/neural voices in Chrome/Edge are typically much smoother than legacy local voices
    score += 15;
  }
  if (NOVELTY_ROBOTIC_PATTERNS.test(v.name)) {
    score -= 60;
  }
  if (v.default) {
    score += 5;
  }

  return score;
}

export function getVerifiedSystemVoices(): VerifiedSystemVoice[] {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return [];
  }
  const raw = window.speechSynthesis.getVoices();
  const seen = new Set<string>();
  const list: VerifiedSystemVoice[] = [];

  for (const voice of raw) {
    const key = `${voice.name}__${voice.lang}`;
    if (seen.has(key)) continue;
    seen.add(key);

    const score = scoreSystemVoice(voice);
    list.push({
      voice,
      name: voice.name,
      lang: voice.lang,
      localService: voice.localService,
      isDefault: voice.default,
      gender: inferVerifiedGender(voice.name),
      qualityScore: score,
      qualityTag:
        NATURAL_VOICE_PATTERNS.test(voice.name) || !voice.localService
          ? 'Natural / Enhanced'
          : 'Standard',
    });
  }

  return list.sort((a, b) => b.qualityScore - a.qualityScore || a.name.localeCompare(b.name));
}

export function resolvePreferredVoice(
  prefs: Pick<UserPreferences, 'voiceName' | 'voiceGenderPreference'>,
): VerifiedSystemVoice | null {
  const available = getVerifiedSystemVoices();
  if (available.length === 0) return null;

  if (prefs.voiceName) {
    const exact = available.find((item) => item.name === prefs.voiceName);
    if (exact) return exact;
  }

  if (prefs.voiceGenderPreference !== 'all') {
    const genderFiltered = available.filter(
      (item) =>
        item.gender === prefs.voiceGenderPreference &&
        item.lang.toLowerCase().startsWith('en'),
    );
    if (genderFiltered.length > 0) return genderFiltered[0];
  }

  const englishVoices = available.filter((item) =>
    item.lang.toLowerCase().startsWith('en'),
  );
  return englishVoices[0] || available[0];
}

export function sanitizeTextForSpeech(text: string): string {
  return text
    .replace(/https?:\/\/\S+/g, 'link')
    .replace(/[`*_#>~|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function speakText(
  text: string,
  prefs: Pick<
    UserPreferences,
    'voiceEnabled' | 'voiceName' | 'voiceRate' | 'voicePitch' | 'voiceGenderPreference'
  >,
  callbacks?: {
    onStart?: () => void;
    onBoundary?: () => void;
    onEnd?: () => void;
    onError?: () => void;
  },
  overrideVoiceName?: string,
): { started: boolean; usedVoiceName?: string } {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return { started: false };
  }

  const clean = sanitizeTextForSpeech(text);
  if (!clean) return { started: false };

  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(clean);

  const selected = resolvePreferredVoice({
    voiceName: overrideVoiceName !== undefined ? overrideVoiceName : prefs.voiceName,
    voiceGenderPreference: prefs.voiceGenderPreference,
  });

  if (selected) {
    utterance.voice = selected.voice;
    utterance.lang = selected.lang;
  }

  utterance.rate = Math.min(1.5, Math.max(0.65, prefs.voiceRate || 1.0));
  utterance.pitch = Math.min(1.4, Math.max(0.7, prefs.voicePitch || 1.0));

  utterance.onstart = () => callbacks?.onStart?.();
  utterance.onboundary = () => callbacks?.onBoundary?.();
  utterance.onend = () => callbacks?.onEnd?.();
  utterance.onerror = () => callbacks?.onError?.();

  window.speechSynthesis.speak(utterance);
  return { started: true, usedVoiceName: selected?.name };
}
