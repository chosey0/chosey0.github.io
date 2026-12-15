import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';

const directory = new URL('../.og-fonts/', import.meta.url);
const revision = '523d033d6cb47f4a80c58a35753646f5c3608a78';
const files = [
  ['NotoSansCJKkr-Regular.otf', 'dc4a7c65e6f450bf17c10a2405250b620eb78703'],
  ['NotoSansCJKkr-Bold.otf', '1157b8c79cd9e7e9f3def511eb9fb517b5fec90f'],
];
const blobHash = data => createHash('sha1').update('blob ' + data.length + '\0').update(data).digest('hex');
await mkdir(directory, { recursive: true });
for (const [name, expected] of files) {
  const target = new URL(name, directory);
  const existing = await readFile(target).catch(() => null);
  if (existing && blobHash(existing) === expected) continue;
  const url = 'https://raw.githubusercontent.com/notofonts/noto-cjk/' + revision + '/Sans/OTF/Korean/' + name;
  const response = await fetch(url, { signal: AbortSignal.timeout(120000) });
  if (!response.ok) throw new Error('Unable to download OG font: ' + name + ' HTTP ' + response.status);
  const data = Buffer.from(await response.arrayBuffer());
  if (blobHash(data) !== expected) throw new Error('OG font checksum mismatch: ' + name);
  await writeFile(target, data);
  console.log('Prepared OG font: ' + name);
}
