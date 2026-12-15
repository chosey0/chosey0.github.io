export const categories = [
  { slug: '01-infrastructure', title: '01. Infrastructure' },
  { slug: '02-log-siem', title: '02. Log & SIEM' },
  { slug: '03-splunk-fundamentals', title: '03. Splunk Fundamentals & Architecture' },
  { slug: '04-spl', title: '04. SPL' },
  { slug: '05-splunk-administration', title: '05. Splunk Deployment & Administration' },
  { slug: '06-splunk-troubleshooting', title: '06. Splunk Troubleshooting' },
  { slug: '07-splunk-certification', title: '07. Splunk Certification' },
  { slug: '08-work-log', title: '08. Work Log & Retrospective' },
] as const;

export type Category = (typeof categories)[number];
export type CategorySlug = Category['slug'];
export const categorySlugs = categories.map(category => category.slug) as [CategorySlug, ...CategorySlug[]];
export const categoryFor = (slug: CategorySlug): Category => {
  const category = categories.find(item => item.slug === slug);
  if (!category) throw new Error('Unknown category: ' + slug);
  return category;
};
