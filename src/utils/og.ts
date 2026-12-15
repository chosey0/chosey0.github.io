export const OG_WIDTH = 1200;
export const OG_HEIGHT = 630;
export const defaultOgPath = '/og/default.png';

export function postOgPath(id: string): string {
  return '/og/posts/' + id.split('/').map(encodeURIComponent).join('/') + '.png';
}
