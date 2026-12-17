// Rough reading time for Korean prose mixed with technical terms and code.
// Strip markup and link destinations, retaining labels and examples.
export function readingMinutes(body = ''): number {
  const text = body.replace(/<[^>\n]+>/g, ' ').replace(/\]\([^)]+\)/g, ']');
  const syllables = text.match(/\p{Script=Hangul}/gu)?.length ?? 0;
  const words = text.match(/[a-zA-Z0-9_]+/g)?.length ?? 0;
  return Math.max(1, Math.ceil(syllables / 450 + words / 200));
}
