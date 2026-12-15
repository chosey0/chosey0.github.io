/** Match complete tag labels, ignoring case and equivalent Unicode forms. */
export function tagKey(tag: string): string {
  return tag.normalize('NFKC').trim().toLowerCase();
}

/** Keep ASCII tag URLs readable; encode other labels into collision-free ASCII. */
export function tagSlug(tag: string): string {
  const key = tagKey(tag);
  if (/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(key) && !key.startsWith('u-')) return key;
  return 'u-' + Array.from(key, ch => ch.codePointAt(0)!.toString(16)).join('-');
}

export function tagUrl(tag: string): string {
  return '/tags/' + tagSlug(tag) + '/';
}

// Technology-specific colors; related tools intentionally share a color family.
const hues = new Map<string, number>([
  ['splunk', 155], ['splunkarchitecture', 155], ['spl', 165],
  ['forwarder', 185], ['indexer', 200], ['btool', 175], ['conf', 210],
  ['configuration', 210], ['stats', 205],
  ['linux', 42], ['vi', 105], ['find', 220], ['chmod', 30], ['cron', 48],
  ['인프라기초', 215], ['network', 195], ['syslog', 188], ['siem', 155],
  ['regex', 278], ['정규표현식', 278], ['pcre', 260], ['regex101', 288],
  ['로그분석', 200], ['필드추출', 265], ['hands-on', 155],
  ['astro', 18], ['markdown', 215], ['github pages', 235],
  ['python', 205], ['ojt', 45], ['project', 215], ['technical support', 185],
  ['troubleshooting', 10], ['certification', 42], ['retrospective', 320],
]);
const fallbackHues = [18, 42, 105, 155, 185, 215, 260, 290, 320];

export function tagHue(tag: string): number {
  const key = tagKey(tag);
  const known = hues.get(key);
  if (known !== undefined) return known;
  let hash = 0;
  for (const char of key) hash = (Math.imul(hash, 31) + char.codePointAt(0)!) >>> 0;
  return fallbackHues[hash % fallbackHues.length] ?? 155;
}

export function uniqueTags(tags: string[]): string[] {
  const seen = new Set<string>();
  return tags.filter(tag => {
    const key = tagKey(tag);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
