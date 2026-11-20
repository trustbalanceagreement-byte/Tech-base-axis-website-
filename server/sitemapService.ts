export interface SitemapImageEntry {
  loc: string;
  title?: string;
  caption?: string;
}

export interface SitemapUrlEntry {
  loc: string;
  lastmod?: string;
  changefreq?: 'always' | 'hourly' | 'daily' | 'weekly' | 'monthly' | 'yearly' | 'never';
  priority?: number;
  images?: SitemapImageEntry[];
}

function escapeXml(val: string): string {
  return val
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Dynamically generates a valid sitemaps.org XML string + Google Image Sitemap entries
 * covering all public routes, founder portraits, official brand logo, and showcase images.
 */
export function generateSitemapXml(
  baseUrl = 'https://www.tbaonline.online',
  extraHomeImages: SitemapImageEntry[] = []
): string {
  const cleanBase = baseUrl.replace(/\/+$/, '');
  const currentDate = new Date().toISOString().split('T')[0];

  const defaultHomeImages: SitemapImageEntry[] = [
    {
      loc: `${cleanBase}/bikram-ghosh.jpg`,
      title: 'Bikram Ghosh — Founder of TECH BASE AXIS (TBA), Web Developer in West Bengal',
      caption: 'Bikram Ghosh, Founder and Principal Full-Stack Web Developer at TECH BASE AXIS in Kolkata, West Bengal'
    },
    {
      loc: `${cleanBase}/tab_logo.png`,
      title: 'TECH BASE AXIS (TBA) Official Brand Logo',
      caption: 'TECH BASE AXIS — Web Development, App Engineering & Digital Solutions Logo'
    },
    {
      loc: `${cleanBase}/og-image.jpg`,
      title: 'TECH BASE AXIS (TBA) — Web Development Company in West Bengal & Kolkata',
      caption: 'TECH BASE AXIS by Bikram Ghosh — Custom Websites, Apps, E-Commerce & AI Automation'
    }
  ];

  // Merge without duplicate URLs
  const seenLocs = new Set<string>();
  const homeImages: SitemapImageEntry[] = [];
  for (const img of [...defaultHomeImages, ...extraHomeImages]) {
    if (!seenLocs.has(img.loc)) {
      seenLocs.add(img.loc);
      homeImages.push(img);
    }
  }

  const allEntries: SitemapUrlEntry[] = [
    {
      loc: `${cleanBase}/`,
      priority: 1.0,
      changefreq: 'weekly',
      lastmod: currentDate,
      images: homeImages,
    },
    { loc: `${cleanBase}/projects`, priority: 0.9, changefreq: 'weekly', lastmod: currentDate },
    { loc: `${cleanBase}/packages`, priority: 0.9, changefreq: 'weekly', lastmod: currentDate },
    { loc: `${cleanBase}/contact`, priority: 0.8, changefreq: 'monthly', lastmod: currentDate },
    { loc: `${cleanBase}/privacy`, priority: 0.3, changefreq: 'yearly', lastmod: currentDate },
    { loc: `${cleanBase}/terms`, priority: 0.3, changefreq: 'yearly', lastmod: currentDate },
  ];

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
        xmlns:image="http://www.google.com/schemas/sitemap-image/1.1"
        xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
        xsi:schemaLocation="http://www.sitemaps.org/schemas/sitemap/0.9 http://www.sitemaps.org/schemas/sitemap/0.9/sitemap.xsd">
${allEntries
  .map(
    (e) => `  <url>
    <loc>${escapeXml(e.loc)}</loc>
    <lastmod>${e.lastmod || currentDate}</lastmod>
    <changefreq>${e.changefreq || 'weekly'}</changefreq>
    <priority>${e.priority !== undefined ? e.priority.toFixed(1) : '0.5'}</priority>${(e.images || [])
      .map(
        (im) => `\n    <image:image>\n      <image:loc>${escapeXml(im.loc)}</image:loc>${
          im.title ? `\n      <image:title>${escapeXml(im.title)}</image:title>` : ''
        }${im.caption ? `\n      <image:caption>${escapeXml(im.caption)}</image:caption>` : ''}\n    </image:image>`
      )
      .join('')}
  </url>`
  )
  .join('\n')}
</urlset>
`;
}
