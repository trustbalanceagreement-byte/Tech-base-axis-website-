import { useEffect } from 'react';
import { NavSection } from '../types';

/**
 * ============================================================================
 * TECH BASE AXIS — SEMANTIC KEYWORD MAPPING & ANTI-CANNIBALIZATION FRAMEWORK
 * ============================================================================
 *
 * Strategic Purpose:
 * Prevents internal keyword cannibalization between the root homepage and
 * individual sub-pages (/projects, /packages, /contact, /privacy, /terms) while
 * strengthening brand entity clarity (TECH BASE AXIS / TBA / Bikram Ghosh / @bik.ram737),
 * West Bengal regional search visibility, and AI engine comprehension (GEO & AEO).
 * ============================================================================
 */

export interface SectionSEOConfig {
  title: string;
  description: string;
  primaryKeyword: string;
  secondaryKeywords: string[];
  searchIntent: 'Navigational' | 'Informational' | 'Commercial Investigation' | 'Transactional' | 'Administrative';
  semanticRole: string;
  ogTitle: string;
  ogDescription: string;
  ogUrl: string;
}

export const SECTION_PATHS: Record<NavSection, string> = {
  home: '/',
  projects: '/projects',
  packages: '/packages',
  contact: '/contact',
  admin: '/admin',
  privacy: '/privacy',
  terms: '/terms',
};

export function sectionFromPath(pathname: string): NavSection | null {
  let clean = pathname.replace(/\/+$/, '') || '/';
  if (clean === '/home' || clean === '/index.html') clean = '/';
  const hit = (Object.keys(SECTION_PATHS) as NavSection[]).find((k) => SECTION_PATHS[k] === clean);
  return hit ?? null;
}

export const SECTION_SEO_MAP: Record<NavSection, SectionSEOConfig> = {
  /**
   * HOMEPAGE (/)
   * Role: Master Topical Authority, Entity Root & West Bengal Service Hub
   */
  home: {
    primaryKeyword: 'Web Development Company in West Bengal',
    secondaryKeywords: [
      'TECH BASE AXIS',
      'Tech Base Axis',
      'TBA',
      'Bikram Ghosh',
      'Bikram Ghosh Tech Base Axis',
      '@bik.ram737',
      'Web Development Company in Kolkata',
      'Website Development Company in Kalyani',
      'Website Developer in Nadia',
      'Custom Website Development',
      'E-commerce Website Development',
      'Android App Development',
      'AI Automation Services',
      'Website Maintenance Services',
    ],
    searchIntent: 'Commercial Investigation',
    semanticRole: 'Topical Hub: Establishes TECH BASE AXIS (TBA) founded by Bikram Ghosh as a full-stack web, app, automation, and digital solutions company in West Bengal.',
    title: 'TECH BASE AXIS | Web Development Company in West Bengal & Kolkata',
    description: 'TECH BASE AXIS (TBA), founded by Bikram Ghosh in Kolkata, West Bengal, builds custom websites, apps, AI automation, e-commerce, and maintenance across India.',
    ogTitle: 'TECH BASE AXIS (TBA) | Web Development Company in West Bengal & Kolkata',
    ogDescription: 'Custom websites, web & mobile apps, e-commerce platforms, AI automation, and website maintenance by Bikram Ghosh across West Bengal & India.',
    ogUrl: 'https://www.tbaonline.online/',
  },

  /**
   * PROJECTS (/projects)
   * Role: Proof of Work, Portfolio & Software Engineering Case Studies
   */
  projects: {
    primaryKeyword: 'Full-Stack Web & Software Development Portfolio West Bengal',
    secondaryKeywords: [
      'Tech Base Axis Projects',
      'Bikram Ghosh Portfolio',
      'Web Application Development',
      'E-commerce Website Development',
      'AI Automation Case Studies',
      'Custom Software Development Kolkata',
      'Android App Development Portfolio',
    ],
    searchIntent: 'Commercial Investigation',
    semanticRole: 'Evidence Node: Showcases delivered software architectures, web platforms, e-commerce builds, and AI automation pipelines.',
    title: 'Projects & Portfolio | TECH BASE AXIS by Bikram Ghosh',
    description: 'Explore custom web applications, e-commerce sites, software architecture, and AI automation projects engineered by TECH BASE AXIS and Bikram Ghosh in West Bengal.',
    ogTitle: 'Projects & Engineering Showcase | TECH BASE AXIS (TBA)',
    ogDescription: 'Explore custom web applications, e-commerce sites, software architecture, and AI automation projects engineered by TECH BASE AXIS and Bikram Ghosh.',
    ogUrl: 'https://www.tbaonline.online/projects',
  },

  /**
   * PACKAGES (/packages)
   * Role: Commercial Offer, Packages, Maintenance Plans & FAQ Node
   */
  packages: {
    primaryKeyword: 'Web Development Packages & Maintenance Plans West Bengal',
    secondaryKeywords: [
      'Website Maintenance Services',
      'Business Website Development Cost',
      'TECH BASE AXIS Pricing',
      'Custom Website Packages Kolkata',
      'Web Design Packages Kalyani Nadia',
      'E-commerce & SaaS Development Plans',
    ],
    searchIntent: 'Transactional',
    semanticRole: 'Commercial Offer Node: Answers pricing, deliverables, timelines, code ownership, and website maintenance plan queries.',
    title: 'Web Development Packages & Maintenance | TECH BASE AXIS',
    description: 'Explore transparent website development, full-stack SaaS, e-commerce, and monthly website maintenance packages from TECH BASE AXIS across Kolkata & West Bengal.',
    ogTitle: 'Web Development Packages & Maintenance Plans | TECH BASE AXIS',
    ogDescription: 'Compare custom website builds and monthly maintenance packages with 100% source code ownership from TECH BASE AXIS and Bikram Ghosh.',
    ogUrl: 'https://www.tbaonline.online/packages',
  },

  /**
   * CONTACT (/contact)
   * Role: Local Citation, Quote, Appointment & Enquiry Conversion Node
   */
  contact: {
    primaryKeyword: 'Contact Web Development Company in Kolkata & West Bengal',
    secondaryKeywords: [
      'Contact TECH BASE AXIS',
      'Hire Bikram Ghosh',
      'Website Developer Kalyani Nadia Contact',
      'Custom Website Quote West Bengal',
      'Book Web Development Consultation',
      'Bikram Ghosh TBA Contact',
    ],
    searchIntent: 'Transactional',
    semanticRole: 'Local Action & Conversion Node: Direct appointment booking, quote estimation, and project enquiries with Bikram Ghosh in West Bengal.',
    title: 'Contact TECH BASE AXIS | Hire Bikram Ghosh in West Bengal',
    description: 'Book an appointment, request a custom website quote, or send a project enquiry to TECH BASE AXIS and founder Bikram Ghosh serving Kolkata, Kalyani, Nadia & West Bengal.',
    ogTitle: 'Contact TECH BASE AXIS (TBA) | Bikram Ghosh — West Bengal',
    ogDescription: 'Schedule a consultation, request a custom project quote, or connect directly with Bikram Ghosh at TECH BASE AXIS in Kolkata, West Bengal.',
    ogUrl: 'https://www.tbaonline.online/contact',
  },

  /**
   * ADMIN (/admin)
   * Role: Internal Operations Console (Excluded from Search Indexing)
   */
  admin: {
    primaryKeyword: 'TECH BASE AXIS',
    secondaryKeywords: ['TECH BASE AXIS Portal', 'Administrative Control'],
    searchIntent: 'Administrative',
    semanticRole: 'Private System Node: Excluded from public search indexing.',
    title: 'TECH BASE AXIS',
    description: 'Restricted administrative control center for TECH BASE AXIS.',
    ogTitle: 'TECH BASE AXIS',
    ogDescription: 'Restricted administrative control center for TECH BASE AXIS.',
    ogUrl: 'https://www.tbaonline.online/admin',
  },

  /**
   * PRIVACY POLICY (/privacy)
   */
  privacy: {
    primaryKeyword: 'TECH BASE AXIS Privacy Policy',
    secondaryKeywords: ['Client Data Security', 'Confidentiality Agreement West Bengal', 'TBA Privacy Policy'],
    searchIntent: 'Informational',
    semanticRole: 'Legal Transparency Node: Details data protection, encryption, and client privacy rights.',
    title: 'Privacy Policy | TECH BASE AXIS (TBA) & Bikram Ghosh',
    description: 'Read how TECH BASE AXIS protects client inquiries, payment records, and project data with TLS encryption, strict access control, and zero third-party resale.',
    ogTitle: 'Privacy Policy | TECH BASE AXIS & Bikram Ghosh',
    ogDescription: 'Learn how TECH BASE AXIS safeguards your technical specifications, billing records, and personal data.',
    ogUrl: 'https://www.tbaonline.online/privacy',
  },

  /**
   * TERMS & CONDITIONS (/terms)
   */
  terms: {
    primaryKeyword: 'TECH BASE AXIS Terms & Refund Policy',
    secondaryKeywords: ['No-Refund Policy', 'Software Development Agreement India', 'Code Ownership Terms'],
    searchIntent: 'Informational',
    semanticRole: 'Legal & Policy Node: Details project agreements, 100% code ownership, bug warranty, and refund policy.',
    title: 'Terms & Refund Policy | TECH BASE AXIS by Bikram Ghosh',
    description: 'Review TECH BASE AXIS terms of service, 100% client source code ownership, 30-day bug warranty, milestone billing, and strict no-refund policy.',
    ogTitle: 'Terms, Code Ownership & Refund Policy | TECH BASE AXIS',
    ogDescription: 'Service scope, 100% client IP ownership, 30-day bug warranty, and payment terms at TECH BASE AXIS.',
    ogUrl: 'https://www.tbaonline.online/terms',
  },
};

function setOrUpdateMeta(attribute: 'name' | 'property', key: string, content: string) {
  let element = document.querySelector(`meta[${attribute}="${key}"]`);
  if (!element) {
    element = document.createElement('meta');
    element.setAttribute(attribute, key);
    document.head.appendChild(element);
  }
  element.setAttribute('content', content);
}

export function useSectionSEO(activeSection: NavSection) {
  useEffect(() => {
    const config = SECTION_SEO_MAP[activeSection] || SECTION_SEO_MAP.home;

    // Keep a consistent app/browser title across all sections (avoids per-section headers in installed webapp mode)
    document.title = 'TECH BASE AXIS';

    // Update standard meta tags with primary keyword leading the list
    const combinedKeywords = [config.primaryKeyword, ...config.secondaryKeywords].join(', ');
    setOrUpdateMeta('name', 'description', config.description);
    setOrUpdateMeta('name', 'keywords', combinedKeywords);

    // Update OpenGraph metadata
    setOrUpdateMeta('property', 'og:title', config.ogTitle);
    setOrUpdateMeta('property', 'og:description', config.ogDescription);
    setOrUpdateMeta('property', 'og:url', config.ogUrl);
    setOrUpdateMeta('property', 'og:site_name', 'TECH BASE AXIS');
    const previewImageUrl = 'https://www.tbaonline.online/assets/aistudio/preview_c70d50bf.webp';
    const previewImageAlt = 'TECH BASE AXIS (TBA) — Web Development Company in Kolkata';
    setOrUpdateMeta('property', 'og:image', previewImageUrl);
    setOrUpdateMeta('property', 'og:image:secure_url', previewImageUrl);
    setOrUpdateMeta('property', 'og:image:type', 'image/webp');
    setOrUpdateMeta('property', 'og:image:width', '1200');
    setOrUpdateMeta('property', 'og:image:height', '630');
    setOrUpdateMeta('property', 'og:image:alt', previewImageAlt);

    // Update Twitter card & thumbnail metadata
    setOrUpdateMeta('name', 'thumbnail', previewImageUrl);
    setOrUpdateMeta('name', 'twitter:title', config.ogTitle);
    setOrUpdateMeta('name', 'twitter:description', config.ogDescription);
    setOrUpdateMeta('name', 'twitter:url', config.ogUrl);
    setOrUpdateMeta('name', 'twitter:image', previewImageUrl);
    setOrUpdateMeta('name', 'twitter:image:alt', previewImageAlt);

    // Update canonical link
    let canonical = document.querySelector('link[rel="canonical"]');
    if (!canonical) {
      canonical = document.createElement('link');
      canonical.setAttribute('rel', 'canonical');
      document.head.appendChild(canonical);
    }
    canonical.setAttribute('href', config.ogUrl);

    // Preserve rich snippet & large image preview directives on all public pages; noindex admin
    const robotsContent =
      activeSection === 'admin'
        ? 'noindex, nofollow'
        : 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1';

    setOrUpdateMeta('name', 'robots', robotsContent);
    setOrUpdateMeta('name', 'googlebot', robotsContent);
  }, [activeSection]);
}
