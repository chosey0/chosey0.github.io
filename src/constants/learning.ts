export const learningCategory = '00-splunk-learning' as const;
export const learningChapters = [
  { number: 1, title: 'Splunk Summary' },
  { number: 2, title: 'Server Configuration & Instance Architecture' },
  { number: 3, title: 'Data Collection & Parsing' },
  { number: 4, title: 'Splunk Storage' },
  { number: 5, title: 'Splunk Configuration' },
  { number: 6, title: 'SPL' },
  { number: 7, title: 'Dashboard' },
] as const;

export const chapterId = (chapter: number) => 'chapter-' + String(chapter).padStart(2, '0');
export const chapterUrl = (chapter: number) => '/category/' + learningCategory + '/#' + chapterId(chapter);
