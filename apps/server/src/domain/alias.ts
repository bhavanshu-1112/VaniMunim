const HONORIFIC_TOKENS = new Set(['ji', 'bhai', 'annan', 'akka', 'amma', 'sir', 'madam']);

export function normalizeAlias(raw: string): string {
  const nfc = raw.normalize('NFC').replace(/[\u200B-\u200D\uFEFF]/g, '');
  const cleaned = nfc
    .toLowerCase()
    .replace(/['"`.,!?;:()[\]{}-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return '';
  const tokens = cleaned.split(' ').filter((t) => t.length > 0 && !HONORIFIC_TOKENS.has(t));
  return tokens.length > 0 ? tokens.join(' ') : cleaned;
}

function buildTrigrams(text: string): Set<string> {
  const padded = `  ${text} `;
  const grams = new Set<string>();
  for (let i = 0; i <= padded.length - 3; i += 1) {
    grams.add(padded.slice(i, i + 3));
  }
  return grams;
}

export function trigramSimilarity(a: string, b: string): number {
  const normA = normalizeAlias(a);
  const normB = normalizeAlias(b);
  if (!normA || !normB) return 0;
  if (normA === normB) return 1;
  const gramsA = buildTrigrams(normA);
  const gramsB = buildTrigrams(normB);
  let overlap = 0;
  for (const g of gramsA) {
    if (gramsB.has(g)) overlap += 1;
  }
  const union = gramsA.size + gramsB.size - overlap;
  return union === 0 ? 0 : overlap / union;
}

export interface AliasCandidate<T> {
  entity: T;
  alias: string;
  score?: number;
}

export type MatchResolution<T> =
  | { status: 'MATCHED'; match: AliasCandidate<T> & { score: number } }
  | { status: 'AMBIGUOUS'; options: Array<AliasCandidate<T> & { score: number }> }
  | { status: 'LOW_CONFIDENCE'; options: Array<AliasCandidate<T> & { score: number }> }
  | { status: 'NOT_FOUND'; options: [] };

export interface MatchThresholds {
  confidentMin: number;
  lowMin: number;
  ambiguityDelta: number;
  maxOptions: number;
}

export const DEFAULT_MATCH_THRESHOLDS: MatchThresholds = {
  confidentMin: 0.45,
  lowMin: 0.25,
  ambiguityDelta: 0.08,
  maxOptions: 3,
};

function dedupeAndSortCandidates<T extends { id: string }>(
  query: string,
  candidates: ReadonlyArray<AliasCandidate<T>>,
): Array<AliasCandidate<T> & { score: number }> {
  const scoredByEntity = new Map<string, AliasCandidate<T> & { score: number }>();
  for (const c of candidates) {
    const score = c.score ?? trigramSimilarity(query, c.alias);
    const existing = scoredByEntity.get(c.entity.id);
    if (!existing || score > existing.score) {
      scoredByEntity.set(c.entity.id, { ...c, score });
    }
  }
  return [...scoredByEntity.values()].sort((x, y) => y.score - x.score);
}

export function rankAliasMatches<T extends { id: string }>(
  query: string,
  candidates: ReadonlyArray<AliasCandidate<T>>,
  thresholds: MatchThresholds = DEFAULT_MATCH_THRESHOLDS,
): MatchResolution<T> {
  const sorted = dedupeAndSortCandidates(query, candidates);
  const top = sorted[0];
  if (!top || top.score < thresholds.lowMin) {
    return { status: 'NOT_FOUND', options: [] };
  }
  const second = sorted[1];
  if (top.score < thresholds.confidentMin) {
    return { status: 'LOW_CONFIDENCE', options: sorted.slice(0, thresholds.maxOptions) };
  }
  if (second && top.score - second.score <= thresholds.ambiguityDelta) {
    return { status: 'AMBIGUOUS', options: sorted.slice(0, thresholds.maxOptions) };
  }
  return { status: 'MATCHED', match: top };
}
