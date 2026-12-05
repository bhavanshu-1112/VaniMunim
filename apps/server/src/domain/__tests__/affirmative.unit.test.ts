import { classifyConfirmationIntent } from '../affirmative.js';

describe('multilingual affirmative intent classifier', () => {
  it('detects Hindi, Hinglish, Tamil, Tanglish, and English affirmatives', () => {
    expect(classifyConfirmationIntent('haan likh do')).toBe('AFFIRMATIVE');
    expect(classifyConfirmationIntent('Yes, ok confirm')).toBe('AFFIRMATIVE');
    expect(classifyConfirmationIntent('Sari, podunga')).toBe('AFFIRMATIVE');
    expect(classifyConfirmationIntent('ஆம் சரி')).toBe('AFFIRMATIVE');
    expect(classifyConfirmationIntent('हाँ ठीक है')).toBe('AFFIRMATIVE');
  });

  it('gives negative/correction precedence over affirmative words', () => {
    expect(classifyConfirmationIntent('nahi, 3 kilo kar do')).toBe('NEGATIVE');
    expect(classifyConfirmationIntent('ok nahi ruko')).toBe('NEGATIVE');
    expect(classifyConfirmationIntent('illa vendam')).toBe('NEGATIVE');
    expect(classifyConfirmationIntent('नहीं बदलो')).toBe('NEGATIVE');
  });

  it('returns UNCLEAR for empty or unrelated utterances', () => {
    expect(classifyConfirmationIntent('   ')).toBe('UNCLEAR');
    expect(classifyConfirmationIntent('chawal ka bhav kya hai')).toBe('UNCLEAR');
  });
});
