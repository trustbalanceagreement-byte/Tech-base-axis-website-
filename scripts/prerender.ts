import fs from 'fs';
import path from 'path';
import { SECTION_SEO_MAP, SECTION_PATHS } from '../src/hooks/useSectionSEO';
import { PROJECTS_DATA, SERVICE_PACKAGES } from '../src/data/mockData';
import { generateSitemapXml, SitemapImageEntry } from '../server/sitemapService';

const dist = path.join(process.cwd(), 'dist');
const base = 'https://www.tbaonline.online';
let tpl = fs.readFileSync(path.join(dist, 'index.html'), 'utf-8');

const esc = (v: string) => v.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const setMeta = (html: string, attr: 'name' | 'property', key: string, value: string) =>
  html.replace(new RegExp(`(<meta ${attr}="${key}" content=")[^"]*(")`), `$1${esc(value)}$2`);

const ld = (o: unknown) => `<script type="application/ld+json">${JSON.stringify(o)}</script>`;

// Enrich #founder Person entity with the compiled About-section founder photo URL
// so BOTH existing founder photographs are linked to https://www.tbaonline.online/#founder
const assetsDirForGraph = path.join(dist, 'assets');
if (fs.existsSync(assetsDirForGraph)) {
  const aboutFounderAsset = fs
    .readdirSync(assetsDirForGraph)
    .find((f) => f.startsWith('bikram-ghosh-lead-architect-kolkata') && /\.(jpg|jpeg|png|webp)$/i.test(f));
  if (aboutFounderAsset) {
    const aboutFounderUrl = `${base}/assets/${aboutFounderAsset}`;
    tpl = tpl.replace(
      /<script type="application\/ld\+json">([\s\S]*?)<\/script>/,
      (fullMatch, jsonRaw) => {
        try {
          const graphDoc = JSON.parse(jsonRaw);
          if (Array.isArray(graphDoc?.['@graph'])) {
            const aboutImageId = `${base}/#founder-about-image`;
            const founderNode = graphDoc['@graph'].find((n: any) => n?.['@id'] === `${base}/#founder`);
            if (founderNode) {
              founderNode.image = [
                { '@id': `${base}/#founder-image` },
                { '@id': aboutImageId },
              ];
            }
            const exists = graphDoc['@graph'].some((n: any) => n?.['@id'] === aboutImageId);
            if (!exists) {
              graphDoc['@graph'].push({
                '@type': 'ImageObject',
                '@id': aboutImageId,
                url: aboutFounderUrl,
                contentUrl: aboutFounderUrl,
                width: 1086,
                height: 1448,
                encodingFormat: 'image/webp',
                name: 'Bikram Ghosh, founder of TECH BASE AXIS, featured in the About section',
                caption: 'Bikram Ghosh, founder of TECH BASE AXIS, featured in the About section',
                about: { '@id': `${base}/#founder` },
                copyrightHolder: { '@id': `${base}/#agency` },
              });
            }
            return `<script type="application/ld+json">${JSON.stringify(graphDoc)}</script>`;
          }
        } catch {
          // Leave original JSON-LD untouched on parse edge case
        }
        return fullMatch;
      }
    );
  }
}

// Visible FAQs rendered on PackagesSection.tsx (eligible for FAQPage rich results)
const PACKAGES_VISIBLE_FAQS = [
  {
    q: 'Do I get 100% full ownership of the source code and IP?',
    a: 'Yes, absolutely. Upon final milestone handoff, 100% of all intellectual property, Git repositories, deployment configurations, and documentation belong exclusively to your business. We do not retain any proprietary licenses or vendor lock-in.',
  },
  {
    q: 'How does the 14-Day Rapid MVP sprint work?',
    a: 'Day 1-2 covers architecture blueprinting and database schema locking. Days 3-10 involve rapid core full-stack development with daily Git commits and staging deployments. Days 11-14 focus on QA, end-to-end testing, domain configuration, and final production rollout.',
  },
  {
    q: 'Can we customize or combine service packages?',
    a: 'Certainly. While these packages reflect our most requested scopes, Tech Base Axis regularly tailors bespoke engineering scopes based on your specific requirements, existing legacy stacks, or unique infrastructure constraints.',
  },
  {
    q: 'What post-launch support is provided?',
    a: 'All project packages include an included bug-warranty window (from 14 to 60 days depending on tier) covering zero-downtime hotfixes, runtime error monitoring, and developer handoff training.',
  },
];

function getRouteStructuredData(key: 'projects' | 'packages' | 'contact' | 'privacy' | 'terms', url: string, label: string) {
  const breadcrumb = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: `${base}/` },
      { '@type': 'ListItem', position: 2, name: label, item: url },
    ],
  };

  if (key === 'projects') {
    return [
      breadcrumb,
      {
        '@context': 'https://schema.org',
        '@type': 'CollectionPage',
        '@id': `${url}#webpage`,
        url,
        name: SECTION_SEO_MAP.projects.title,
        description: SECTION_SEO_MAP.projects.description,
        isPartOf: { '@id': `${base}/#website` },
        about: { '@id': `${base}/#agency` },
        mainEntity: {
          '@type': 'ItemList',
          name: 'TECH BASE AXIS Production Systems & Projects',
          itemListElement: PROJECTS_DATA.map((p, idx) => ({
            '@type': 'ListItem',
            position: idx + 1,
            item: {
              '@type': 'SoftwareSourceCode',
              name: p.title,
              description: p.description,
              programmingLanguage: p.techStack,
              creator: { '@id': `${base}/#founder` },
            },
          })),
        },
      },
    ];
  }

  if (key === 'packages') {
    return [
      breadcrumb,
      {
        '@context': 'https://schema.org',
        '@type': 'WebPage',
        '@id': `${url}#webpage`,
        url,
        name: SECTION_SEO_MAP.packages.title,
        description: SECTION_SEO_MAP.packages.description,
        isPartOf: { '@id': `${base}/#website` },
        about: { '@id': `${base}/#agency` },
        mainEntity: {
          '@type': 'OfferCatalog',
          name: 'TECH BASE AXIS Web Development & Maintenance Packages',
          itemListElement: SERVICE_PACKAGES.map((pkg) => ({
            '@type': 'Offer',
            name: pkg.name,
            description: pkg.description,
            price: String(pkg.price),
            priceCurrency: 'INR',
            offeredBy: { '@id': `${base}/#agency` },
          })),
        },
      },
      {
        '@context': 'https://schema.org',
        '@type': 'FAQPage',
        mainEntity: PACKAGES_VISIBLE_FAQS.map((f) => ({
          '@type': 'Question',
          name: f.q,
          acceptedAnswer: {
            '@type': 'Answer',
            text: f.a,
          },
        })),
      },
    ];
  }

  if (key === 'contact') {
    return [
      breadcrumb,
      {
        '@context': 'https://schema.org',
        '@type': 'ContactPage',
        '@id': `${url}#webpage`,
        url,
        name: SECTION_SEO_MAP.contact.title,
        description: SECTION_SEO_MAP.contact.description,
        isPartOf: { '@id': `${base}/#website` },
        mainEntity: { '@id': `${base}/#agency` },
      },
    ];
  }

  return [
    breadcrumb,
    {
      '@context': 'https://schema.org',
      '@type': 'WebPage',
      '@id': `${url}#webpage`,
      url,
      name: SECTION_SEO_MAP[key].title,
      description: SECTION_SEO_MAP[key].description,
      isPartOf: { '@id': `${base}/#website` },
      publisher: { '@id': `${base}/#agency` },
    },
  ];
}

function getFallbackHtml(key: 'projects' | 'packages' | 'contact' | 'privacy' | 'terms', cfg: (typeof SECTION_SEO_MAP)['projects']) {
  let details = '';
  if (key === 'projects') {
    details = `<ul>${PROJECTS_DATA.map((p) => `<li><strong>${esc(p.title)}</strong>: ${esc(p.description)}</li>`).join('')}</ul>`;
  } else if (key === 'packages') {
    details = `<ul>${SERVICE_PACKAGES.map((pkg) => `<li><strong>${esc(pkg.name)}</strong> (₹${pkg.price}): ${esc(pkg.description)}</li>`).join('')}</ul>
      <section><h2>Frequently Asked Questions</h2>${PACKAGES_VISIBLE_FAQS.map((f) => `<h3>${esc(f.q)}</h3><p>${esc(f.a)}</p>`).join('')}</section>`;
  } else if (key === 'contact') {
    details = `<p>Direct Contact for TECH BASE AXIS (TBA) — Bikram Ghosh: techbaseaxis@gmail.com | +91 94772 01106 | Kolkata, West Bengal, India (serving Kalyani, Nadia, Salt Lake, Howrah, Durgapur, Asansol, Siliguri, and remote clients globally).</p>`;
  }

  return `<!--seo-fallback-start-->
      <main style="position:absolute;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0">
        <h1>${esc(cfg.ogTitle)}</h1>
        <p>${esc(cfg.description)}</p>
        ${details}
        <nav aria-label="Main"><a href="/">Home</a> · <a href="/projects">Projects</a> · <a href="/packages">Packages</a> · <a href="/contact">Contact</a> · <a href="/privacy">Privacy Policy</a> · <a href="/terms">Terms</a></nav>
      </main>
    <!--seo-fallback-end-->`;
}

const pages: Array<'home' | 'projects' | 'packages' | 'contact' | 'privacy' | 'terms'> = [
  'home', 'projects', 'packages', 'contact', 'privacy', 'terms',
];

for (const key of pages) {
  const cfg = SECTION_SEO_MAP[key];
  const route = SECTION_PATHS[key];
  const url = key === 'home' ? `${base}/` : `${base}${route}`;
  let html = tpl;
  html = html.replace(/<title>[^<]*<\/title>/, `<title>${esc(cfg.title)}</title>`);
  html = setMeta(html, 'name', 'description', cfg.description);
  html = setMeta(html, 'name', 'keywords', [cfg.primaryKeyword, ...cfg.secondaryKeywords].join(', '));
  html = setMeta(html, 'property', 'og:title', cfg.ogTitle);
  html = setMeta(html, 'property', 'og:description', cfg.ogDescription);
  html = setMeta(html, 'property', 'og:url', url);
  html = setMeta(html, 'name', 'twitter:title', cfg.ogTitle);
  html = setMeta(html, 'name', 'twitter:description', cfg.ogDescription);
  html = setMeta(html, 'name', 'twitter:url', url);
  html = html.replace(/(<link rel="canonical" href=")[^"]*(")/, `$1${url}$2`);

  if (key !== 'home') {
    const label = cfg.ogTitle.split('|')[0].trim();
    const schemas = getRouteStructuredData(key, url, label).map(ld);
    html = html.replace('</head>', `    ${schemas.join('\n    ')}\n  </head>`);
    html = html.replace(/<!--seo-fallback-start-->[\s\S]*<!--seo-fallback-end-->/, getFallbackHtml(key, cfg));
  }

  const out = key === 'home' ? path.join(dist, 'index.html') : path.join(dist, route.slice(1), 'index.html');
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, html, 'utf-8');
  console.log(`[prerender] ${route} -> ${path.relative(process.cwd(), out)}`);
}

// Build comprehensive Image Sitemap from compiled dist/assets + public/ images
const assetImageDescriptions: Array<{ prefix: string; title: string; caption: string }> = [
  {
    prefix: 'bikram-ghosh-lead-architect-kolkata',
    title: 'Bikram Ghosh, founder of TECH BASE AXIS, featured in the About section',
    caption: 'Bikram Ghosh, founder of TECH BASE AXIS, featured in the About section',
  },
  {
    prefix: 'tech-base-axis-engineering-hq-kolkata',
    title: 'TECH BASE AXIS (TBA) Software & Web Development Studio',
    caption: 'TECH BASE AXIS engineering modern websites, mobile apps, and AI digital systems in West Bengal',
  },
  {
    prefix: 'tech-base-axis-automation-solutions',
    title: 'Business Automation & Workflow Systems — TECH BASE AXIS',
    caption: 'Autonomous business workflow automation and API pipelines built by TECH BASE AXIS',
  },
  {
    prefix: 'tech-base-axis-custom-app-development',
    title: 'Custom Android & Web Application Development — TECH BASE AXIS',
    caption: 'Cross-platform mobile app and custom web application development by TECH BASE AXIS',
  },
  {
    prefix: 'tech-base-axis-software-development',
    title: 'Enterprise Software Architecture — TECH BASE AXIS',
    caption: 'Scalable backend software development and high-concurrency API systems by Bikram Ghosh',
  },
  {
    prefix: 'tech-base-axis-web-development-west-bengal',
    title: 'Custom Website & E-Commerce Development in West Bengal — TECH BASE AXIS',
    caption: 'Responsive website design and e-commerce website development across Kolkata, Kalyani, Nadia, and West Bengal',
  },
  {
    prefix: 'tech-base-axis-ai-intelligent-systems',
    title: 'AI Automation & Intelligent Systems — TECH BASE AXIS',
    caption: 'AI automation, LLM agents, and intelligent workflow integration at TECH BASE AXIS',
  },
  {
    prefix: 'bespoke-digital-business-solutions',
    title: 'Complete Digital Business Solutions & Website Maintenance — TECH BASE AXIS',
    caption: 'Turnkey digital solutions, payment integration, SEO, and 24/7 website maintenance in West Bengal',
  },
  {
    prefix: 'tech-base-axis-logo',
    title: 'TECH BASE AXIS Official Monogram Logo',
    caption: 'TECH BASE AXIS (TBA) official brand mark',
  },
];

const assetsDir = path.join(dist, 'assets');
const discoveredAssetImages: SitemapImageEntry[] = [];
if (fs.existsSync(assetsDir)) {
  const assetFiles = fs.readdirSync(assetsDir);
  for (const meta of assetImageDescriptions) {
    const match = assetFiles.find((f) => f.startsWith(meta.prefix) && /\.(jpg|jpeg|png|webp)$/i.test(f));
    if (match) {
      discoveredAssetImages.push({
        loc: `${base}/assets/${match}`,
        title: meta.title,
        caption: meta.caption,
      });
    }
  }
}

const fullSitemap = generateSitemapXml(base, discoveredAssetImages);
fs.writeFileSync(path.join(dist, 'sitemap.xml'), fullSitemap, 'utf-8');
console.log(`[prerender] dist/sitemap.xml updated with ${discoveredAssetImages.length + 3} image entries`);

// Real 404 for unknown URLs (noindex), so crawlers don't index soft-404 duplicates of the home page.
{
  let html = tpl;
  html = html.replace(/<title>[^<]*<\/title>/, '<title>Page not found | TECH BASE AXIS</title>');
  html = html.replace(/<meta name="robots" content="[^"]*" \/>/, '<meta name="robots" content="noindex, follow" />');
  html = html.replace(/<meta name="googlebot" content="[^"]*" \/>/, '<meta name="googlebot" content="noindex, follow" />');
  html = html.replace(/<link rel="canonical" href="[^"]*"\s*\/?>/, '');
  html = html.replace(
    /<!--seo-fallback-start-->[\s\S]*<!--seo-fallback-end-->/,
    '<main style="padding:3rem 1rem;font-family:system-ui,sans-serif;color:#e5e5e5;text-align:center"><h1>Page not found</h1><p><a href="/" style="color:#ff3b30">Go to the TECH BASE AXIS home page</a></p></main>'
  );
  fs.writeFileSync(path.join(dist, '404.html'), html, 'utf-8');
  console.log('[prerender] 404.html');
}
