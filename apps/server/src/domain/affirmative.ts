export type ConfirmationIntent = 'AFFIRMATIVE' | 'NEGATIVE' | 'UNCLEAR';

const AFFIRMATIVE_PHRASES = [
  'haan',
  'han',
  'hanji',
  'haanji',
  'ha',
  'yes',
  'yeah',
  'yep',
  'ok',
  'okay',
  'confirm',
  'confirmed',
  'theek hai',
  'thik hai',
  'sahi hai',
  'kar do',
  'kardo',
  'likh do',
  'likhdo',
  'aama',
  'ama',
  'seri',
  'sari',
  'podunga',
  'ezhuthunga',
  'pannunga',
  'हां',
  'हाँ',
  'हांजी',
  'ठीक है',
  'सही है',
  'कर दो',
  'लिख दो',
  'ஆம்',
  'சரி',
  'எழுதுங்க',
];

const NEGATIVE_PHRASES = [
  'nahi',
  'nahin',
  'na',
  'no',
  'nope',
  'cancel',
  'ruko',
  'mat',
  'badlo',
  'change',
  'galat',
  'wrong',
  'illa',
  'illai',
  'vendam',
  'venda',
  'mathunga',
  'नहीं',
  'रुको',
  'गलत',
  'बदलो',
  'இல்லை',
  'வேண்டாம்',
];

function containsPhrase(normalized: string, phrases: readonly string[]): boolean {
  const padded = ` ${normalized} `;
  return phrases.some((p) => padded.includes(` ${p} `));
}

export function classifyConfirmationIntent(transcript: string): ConfirmationIntent {
  const normalized = transcript
    .normalize('NFC')
    .toLowerCase()
    .replace(/[.,!?;:'"()-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!normalized) return 'UNCLEAR';

  const hasNeg = containsPhrase(normalized, NEGATIVE_PHRASES);
  const hasAff = containsPhrase(normalized, AFFIRMATIVE_PHRASES);

  if (hasNeg) return 'NEGATIVE';
  if (hasAff) return 'AFFIRMATIVE';
  return 'UNCLEAR';
}
