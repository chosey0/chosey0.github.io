const formatter = new Intl.DateTimeFormat('ko-KR', { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'Asia/Seoul' });
export function formatDate(date: Date): string {
  return formatter.format(date);
}
