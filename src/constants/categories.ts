export const categories = [
  { slug: '01-linux', title: '01. Linux' },
  { slug: '02-network', title: '02. Network' },
  { slug: '03-log-siem', title: '03. Log & SIEM' },
  { slug: '04-splunk-fundamentals', title: '04. Splunk Fundamentals' },
  { slug: '05-spl', title: '05. SPL' },
  { slug: '06-splunk-architecture', title: '06. Splunk Architecture' },
  { slug: '07-splunk-deployment', title: '07. Splunk Deployment' },
  { slug: '08-splunk-administration', title: '08. Splunk Administration' },
  { slug: '09-splunk-troubleshooting', title: '09. Splunk Troubleshooting' },
  { slug: '10-splunk-certification', title: '10. Splunk Certification' },
  { slug: '11-work-log', title: '11. Work Log' },
  { slug: '12-project-retrospective', title: '12. Project Retrospective' },
] as const;

export type Category = (typeof categories)[number];
export type CategorySlug = Category['slug'];
export const categorySlugs = categories.map(category => category.slug) as [CategorySlug, ...CategorySlug[]];
export const categoryFor = (slug: CategorySlug): Category => {
  const category = categories.find(item => item.slug === slug);
  if (!category) throw new Error('Unknown category: ' + slug);
  return category;
};
