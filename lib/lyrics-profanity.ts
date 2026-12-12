/**
 * Máscara de palavrões nas letras.
 *
 * O texto vem do LRCLIB exatamente como o artista escreveu. Antes de exibir,
 * cada palavra ofensiva é trocada por asteriscos (mantendo a primeira letra e
 * o mesmo número de caracteres, para o karaokê continuar sincronizado).
 */

/** Palavras inteiras (comparadas sem acento e em minúsculas). */
const WHOLE_WORD_PATTERNS: RegExp[] = [
  /\bporr[aeiouãõ]+\w*/i,
  /\bcaralh\w*/i,
  /\bfod\w*/i,
  /\bfud\w*/i,
  /\bmerd\w*/i,
  /\bbost\w*/i,
  /\bput[ao]s?\b/i,
  /\bputaria\b/i,
  /\bputinh\w*/i,
  /\bput[ãa]o\b/i,
  /\bpiranh\w*/i,
  /\bviad\w*/i,
  /\bbucet\w*/i,
  /\bbocet\w*/i,
  /\bxoxot\w*/i,
  /\bperiquit\w*/i,
  /\bpic[ao]s?\b/i,
  /\bcacet\w*/i,
  /\bcorn[oa]s?\b/i,
  /\bcornos?\b/i,
  /\barrombad\w*/i,
  /\bdesgra[çc]ad\w*/i,
  /\bpunhet\w*/i,
  /\bcu\b/i,
  /\bkrl\b/i,
  /\bvtnc\b/i,
  /\bpqp\b/i,
  /\bfdp\b/i,
  /\bbct\b/i,
  /\bfds\b/i,
  /\bcrl\b/i,
];

/** Normaliza acentos para comparar "desgraçado" com "desgracado". */
function normalizeWord(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

function isOffensive(word: string) {
  const normalized = normalizeWord(word);
  return WHOLE_WORD_PATTERNS.some((pattern) => pattern.test(normalized));
}

/** Troca as letras ofensivas por asteriscos, preservando tamanho e pontuação. */
function maskWord(word: string) {
  if (word.length <= 2) return "*".repeat(word.length);
  const characters = Array.from(word);
  return characters.map((character, index) => (index === 0 ? character : "*")).join("");
}

const cache = new Map<string, string>();

/**
 * Devolve a letra com os palavrões mascarados ("porra" -> "p****").
 * O resultado é cacheado: o player redesenha as linhas a cada quadro do karaokê.
 */
export function maskProfanity(value: string): string {
  if (!value) return value;
  const cached = cache.get(value);
  if (cached !== undefined) return cached;
  const masked = value.replace(/[\p{L}\p{M}]+/gu, (word) => (isOffensive(word) ? maskWord(word) : word));
  if (cache.size > 4000) cache.clear();
  cache.set(value, masked);
  return masked;
}
