// Public identifiers only. Repository variables override the registered verification defaults.
const measurementId = (import.meta.env.PUBLIC_GA4_MEASUREMENT_ID ?? '').trim();
if (measurementId && !/^G-[A-Z0-9]+$/.test(measurementId)) {
  throw new Error('PUBLIC_GA4_MEASUREMENT_ID must be a GA4 web measurement ID (G-...).');
}
export const seo = {
  measurementId,
  googleVerification: (import.meta.env.PUBLIC_GOOGLE_SITE_VERIFICATION ?? '').trim() || 'xinF5exu4NkoStFH6RVBd1eG4PONL1LDKgIouOC5uvk',
  naverVerification: (import.meta.env.PUBLIC_NAVER_SITE_VERIFICATION ?? '').trim() || '2fec1f28811cbb5a7d42227ae10320f1cf50bd28',
};
