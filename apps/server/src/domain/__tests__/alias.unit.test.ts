import { normalizeAlias, rankAliasMatches, trigramSimilarity } from '../alias.js';

describe('alias normalization and matching', () => {
  it('strips honorifics, punctuation, and normalizes Unicode', () => {
    expect(normalizeAlias('Sharma ji')).toBe('sharma');
    expect(normalizeAlias('Murugan annan!')).toBe('murugan');
    expect(normalizeAlias('  ')).toBe('');
    expect(normalizeAlias('शर्मा\u200B जी')).toBe('शर्मा जी');
  });

  it('computes trigram similarity and resolves matched/ambiguous/low/not-found', () => {
    expect(trigramSimilarity('chawal', 'chawal')).toBe(1);
    expect(trigramSimilarity('', 'chawal')).toBe(0);

    const customers = [
      { entity: { id: 'c1', name: 'Ramesh Sharma' }, alias: 'Sharma ji' },
      { entity: { id: 'c1', name: 'Ramesh Sharma' }, alias: 'Ramesh Sharma' },
      { entity: { id: 'c2', name: 'Sharmila Devi' }, alias: 'Sharmila' },
      { entity: { id: 'c3', name: 'Murugan Annan' }, alias: 'முருகன்' },
    ];

    const exact = rankAliasMatches('Ramesh Sharma', customers);
    expect(exact.status).toBe('MATCHED');

    const ambig = rankAliasMatches('Sharm', [
      { entity: { id: 'c1' }, alias: 'Sharma', score: 0.7 },
      { entity: { id: 'c2' }, alias: 'Sharmila', score: 0.66 },
    ]);
    expect(ambig.status).toBe('AMBIGUOUS');
    if (ambig.status === 'AMBIGUOUS') {
      expect(ambig.options).toHaveLength(2);
    }

    const low = rankAliasMatches('Shr', [{ entity: { id: 'c1' }, alias: 'Sharma', score: 0.3 }]);
    expect(low.status).toBe('LOW_CONFIDENCE');

    const miss = rankAliasMatches('zzzzz', customers);
    expect(miss.status).toBe('NOT_FOUND');
  });
});
