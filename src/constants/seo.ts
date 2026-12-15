// Public identifiers only. Repository variables override the registered verification defaults.
const measurementId = (import.meta.env.PUBLIC_GA4_MEASUREMENT_ID ?? '').trim() || 'G-WWH4NSHRBT';
if (measurementId && !/^G-[A-Z0-9]+$/.test(measurementId)) {
  throw new Error('PUBLIC_GA4_MEASUREMENT_ID must be a GA4 web measurement ID (G-...).');
}
const containerId = (import.meta.env.PUBLIC_GTM_CONTAINER_ID ?? '').trim() || 'GTM-PHZJ4D5X';
if (!/^GTM-[A-Z0-9]+$/.test(containerId)) {
  throw new Error('PUBLIC_GTM_CONTAINER_ID must be a Google Tag Manager container ID (GTM-...).');
}
export const seo = {
  containerId,
  measurementId,
  googleVerification: (import.meta.env.PUBLIC_GOOGLE_SITE_VERIFICATION ?? '').trim() || 'xinF5exu4NkoStFH6RVBd1eG4PONL1LDKgIouOC5uvk',
  naverVerification: (import.meta.env.PUBLIC_NAVER_SITE_VERIFICATION ?? '').trim() || '2fec1f28811cbb5a7d42227ae10320f1cf50bd28',
};
