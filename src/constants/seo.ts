// Public identifiers only. Leave variables empty until the site owner configures each service.
const measurementId = (import.meta.env.PUBLIC_GA4_MEASUREMENT_ID ?? '').trim();
if (measurementId && !/^G-[A-Z0-9]+$/.test(measurementId)) {
  throw new Error('PUBLIC_GA4_MEASUREMENT_ID must be a GA4 web measurement ID (G-...).');
}
export const seo = {
  measurementId,
  googleVerification: (import.meta.env.PUBLIC_GOOGLE_SITE_VERIFICATION ?? '').trim(),
  naverVerification: (import.meta.env.PUBLIC_NAVER_SITE_VERIFICATION ?? '').trim(),
};
