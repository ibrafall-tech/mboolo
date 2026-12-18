/** Concatène des classes CSS en ignorant les valeurs fausses. */
export function cx(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(' ');
}
