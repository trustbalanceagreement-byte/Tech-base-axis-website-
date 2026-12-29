import { Project } from '../types';
import imgAutomation from '../assets/images/workflow-automation-systems.webp';
import imgAiSystems from '../assets/images/ai-intelligence-neural-systems.webp';
import imgCustomApp from '../assets/images/custom-app-development-architecture.webp';
import imgDigitalSol from '../assets/images/bespoke-digital-business-solutions.webp';
import imgWebDev from '../assets/images/full-stack-web-development-kolkata.webp';
import imgSoftwareDev from '../assets/images/enterprise-software-development-systems.webp';

export const SAMPLE_PROJECT_TEMPLATES: Project[] = [
  {
    id: "omniflow-os",
    title: "OmniFlow Cloud OS",
    subtitle: "Distributed Multi-Tenant Workflow & Pipeline Orchestrator",
    category: "Cloud & Infra",
    description: "Enterprise-grade orchestration engine handling concurrent task graphs, asynchronous job queues, and dynamic node dispatch with zero-latency telemetry.",
    fullOverview: "OmniFlow Cloud OS was built to address large-scale data synchronization across heterogeneous cloud environments. Featuring an event-driven microservices architecture with Kafka-backed messaging, Redis cluster caching, and automated failover mechanics.",
    architectureHighlights: [
      "Sub-20ms distributed consensus using Raft-based state machine replication",
      "Dynamic worker pool auto-scaling based on real-time queue depth and CPU pressure",
      "Comprehensive telemetry dashboard with live WebSocket stream visualization",
      "End-to-end tenant isolation with cryptographically verified multi-tenancy"
    ],
    techStack: ["TypeScript", "Node.js", "React 19", "PostgreSQL", "Kafka", "Docker", "GCP"],
    metrics: [
      { label: "Daily Transactions", value: "4.2M+" },
      { label: "P99 Dispatch Latency", value: "<18ms" },
      { label: "Uptime SLA", value: "99.99%" }
    ],
    featured: true,
    year: "2026",
    status: "Production",
    demoUrl: "https://omniflow.techbaseaxis.io",
    githubUrl: "https://github.com/techbaseaxis/omniflow-cloud-os",
    imageUrl: imgAutomation,
    videoUrl: "https://www.instagram.com/reel/C8q8qK2J9nO/",
    mediaType: "both",
    mediaSource: "instagram_embed"
  },
  {
    id: "aether-neural-copilot",
    title: "Aether AI Neural Copilot",
    subtitle: "Server-Side Enterprise Intelligence & Document Reasoning Engine",
    category: "AI & Intelligence",
    description: "Multi-modal contextual reasoning engine utilizing state-of-the-art LLMs, hybrid vector search, and structured schema extraction for institutional clients.",
    fullOverview: "Aether AI integrates enterprise knowledge bases with advanced generative AI. It constructs high-dimensional vector embeddings with HNSW indexing, executing retrieval-augmented generation with strict role-based data boundaries.",
    architectureHighlights: [
      "Hybrid dense-sparse retrieval combining vector similarity with BM25 keyword matching",
      "Streaming SSE (Server-Sent Events) pipeline delivering token generation under 120ms first-token latency",
      "Auditable reasoning trace logs with strict hallucination-prevention validation fences",
      "Client-side zero-knowledge caching keeping sensitive corporate queries fully ephemeral"
    ],
    techStack: ["Python FastAPI", "React 19", "Gemini API", "Pinecone", "Tailwind CSS", "Redis"],
    metrics: [
      { label: "Document Ingestion", value: "250k+ Docs" },
      { label: "Reasoning Accuracy", value: "98.4%" },
      { label: "First Token Time", value: "115ms" }
    ],
    featured: true,
    year: "2026",
    status: "Production",
    demoUrl: "https://aether.techbaseaxis.io",
    githubUrl: "https://github.com/techbaseaxis/aether-neural-copilot",
    imageUrl: imgAiSystems,
    videoUrl: "",
    mediaType: "image",
    mediaSource: "uploaded_photo"
  },
  {
    id: "nexuspay-core",
    title: "NexusPay Core Engine",
    subtitle: "High-Throughput Global Financial Routing & Double-Entry Ledger",
    category: "Fintech & Web3",
    description: "Fintech ledger and payment switch with immutable transactional integrity, automated multi-currency reconciliation, and PCI-DSS compliant vaulting.",
    fullOverview: "Designed for international cross-border settlements, NexusPay Core implements an immutable double-entry bookkeeping ledger guaranteeing strict ACID compliance and idempotent payment processing.",
    architectureHighlights: [
      "Strict double-entry ledger database schema preventing phantom ledger drift",
      "Smart payment routing engine optimizing gateway fee margins by up to 14.2%",
      "Automated webhook retry backoff with dead-letter queue inspection tools",
      "Zero-trust API gateway with mutual TLS and cryptographic signature verification"
    ],
    techStack: ["Node.js", "Express", "TypeScript", "PostgreSQL", "Tailwind CSS", "Docker"],
    metrics: [
      { label: "Processed Volume", value: "₹38M+" },
      { label: "Settlement Success", value: "99.98%" },
      { label: "Reconciliation", value: "Real-time" }
    ],
    featured: true,
    year: "2025",
    status: "Enterprise Client",
    demoUrl: "https://nexuspay.techbaseaxis.io",
    githubUrl: "https://github.com/techbaseaxis/nexuspay-core",
    imageUrl: imgCustomApp,
    videoUrl: "",
    mediaType: "image",
    mediaSource: "uploaded_photo"
  },
  {
    id: "zenith-logistics-matrix",
    title: "Zenith Logistics Matrix",
    subtitle: "Real-Time Fleet Telemetry & Automated Route Optimization Hub",
    category: "Full-Stack SaaS",
    description: "Fleet tracking ecosystem processing continuous GPS beacons, dynamic geo-fencing triggers, and multi-stop algorithmic delivery route computation.",
    fullOverview: "Zenith Logistics Matrix serves courier fleets by calculating optimal TSP (Traveling Salesperson) routing in real-time, factoring in live traffic density, driver shift hours, and vehicle payload limits.",
    architectureHighlights: [
      "High-frequency WebSocket channels handling up to 15,000 concurrent GPS vehicle pings",
      "Spatial queries powered by PostGIS geo-indexes for millisecond geofence breaches",
      "Adaptive offline-first mobile companion app with bi-directional sync upon reconnect",
      "Interactive map visualizer utilizing vector tiling and heat-map clustering"
    ],
    techStack: ["React 19", "Node.js", "PostGIS", "WebSockets", "MapLibre", "Tailwind CSS"],
    metrics: [
      { label: "Active Fleets", value: "1,200+" },
      { label: "Fuel Cost Saved", value: "22%" },
      { label: "Telemetry Latency", value: "<45ms" }
    ],
    featured: false,
    year: "2025",
    status: "Active Deployment",
    demoUrl: "https://zenith.techbaseaxis.io",
    githubUrl: "https://github.com/techbaseaxis/zenith-logistics",
    imageUrl: imgDigitalSol,
    videoUrl: "",
    mediaType: "image",
    mediaSource: "uploaded_photo"
  },
  {
    id: "axis-obsidian-ds",
    title: "Axis Obsidian Design System",
    subtitle: "High-Performance Dark-Themed UI System for Data-Dense Platforms",
    category: "Full-Stack SaaS",
    description: "Accessible, zero-runtime overhead component library engineered specifically for fintech dashboards, developer tools, and operational telemetry displays.",
    fullOverview: "A meticulous component ecosystem prioritizing optical hierarchy, mathematically calibrated border radii, high-contrast dark neutrals, and keyboard-first accessibility.",
    architectureHighlights: [
      "WAI-ARIA compliance with full keyboard navigation and screen reader live regions",
      "Micro-animations powered by hardware-accelerated transforms and motion spring physics",
      "Design tokens calibrated for true deep obsidian contrast (#090a0f to #1e293b)",
      "Zero bundle-size inflation with tree-shakable modular component exports"
    ],
    techStack: ["React 19", "TypeScript", "Tailwind CSS v4", "Motion", "Radix Primitives"],
    metrics: [
      { label: "Component Count", value: "65+" },
      { label: "Lighthouse Score", value: "100/100" },
      { label: "Bundle Size", value: "8.4 kB" }
    ],
    featured: true,
    year: "2026",
    status: "Production",
    demoUrl: "https://obsidian.techbaseaxis.io",
    githubUrl: "https://github.com/techbaseaxis/axis-obsidian",
    imageUrl: imgWebDev,
    videoUrl: "",
    mediaType: "image",
    mediaSource: "uploaded_photo"
  },
  {
    id: "cryptopulse-terminal",
    title: "CryptoPulse Terminal",
    subtitle: "Low-Latency Market Analytics & Algorithmic Order Flow Visualizer",
    category: "Fintech & Web3",
    description: "Financial terminal charting multi-exchange order books, live depth charts, liquidation heatmaps, and custom algorithmic trend signals.",
    fullOverview: "CryptoPulse was designed for pro traders needing milliseconds-ahead market clarity. Built with custom WebGL canvas charts that render 60 FPS order book depth without browser thread lock.",
    architectureHighlights: [
      "Dual WebSocket multiplexer coalescing Binance, Coinbase, and Bybit order books",
      "OffscreenCanvas rendering engine capable of displaying 500,000 tick updates per minute",
      "Local browser memory buffer with instant client-side technical indicator calculations",
      "Audible audio alerts and push notifications for user-configured volatility thresholds"
    ],
    techStack: ["TypeScript", "React 19", "HTML5 Canvas", "Tailwind CSS", "WebSockets"],
    metrics: [
      { label: "Tick Processing", value: "50k/sec" },
      { label: "Feed Latency", value: "<12ms" },
      { label: "Chart Frame Rate", value: "60 FPS" }
    ],
    featured: false,
    year: "2025",
    status: "Active Deployment",
    demoUrl: "https://cryptopulse.techbaseaxis.io",
    githubUrl: "https://github.com/techbaseaxis/cryptopulse-terminal",
    imageUrl: imgSoftwareDev,
    videoUrl: "",
    mediaType: "image",
    mediaSource: "uploaded_photo"
  }
];

import { db, collection, getDocs, getDoc, setDoc, doc, deleteDoc, onSnapshot } from '../lib/firebase';
import { supabaseAdmin, SUPABASE_STORAGE_BUCKET, HAS_SUPABASE_ADMIN_KEY } from '../lib/supabaseClient';
import { isLiveSessionBlobUrl } from '../services/backgroundVideoUploads';

export const PROJECTS_STORAGE_KEY = 'tech_base_axis_projects_v5';
export const PROJECTS_ENV_KEY = 'tech_base_axis_projects_env_v2';
export const PROJECTS_DELETED_IDS_KEY = 'tech_base_axis_projects_deleted_ids_v1';
export const PROJECTS_INITIALIZED_KEY = 'tech_base_axis_projects_initialized';

// Uses the deployed public-read/write Firestore collection (same proven pattern as projectCategories.ts)
// so real-time creates, edits, media swaps, and deletions sync across every device, phone, incognito tab, and Vercel deployment.
const FIRESTORE_STATE_COLLECTION = 'packages_v2';
const FIRESTORE_STATE_DOC = 'projects_state';

interface ProjectsEnvelope {
  v: 2;
  rev: number;
  projects: Project[];
  deletedIds: string[];
  explicitlyCleared?: boolean;
  updatedAt?: string;
}

function readDeletedIds(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(PROJECTS_DELETED_IDS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return Array.from(new Set(parsed.filter((id) => typeof id === 'string' && id.trim().length > 0)));
      }
    }
  } catch (_) {}
  return [];
}

function writeDeletedIds(ids: string[]): void {
  if (typeof window === 'undefined') return;
  try {
    const unique = Array.from(new Set(ids.filter((id) => typeof id === 'string' && id.trim().length > 0))).slice(-500);
    localStorage.setItem(PROJECTS_DELETED_IDS_KEY, JSON.stringify(unique));
  } catch (_) {}
}

/**
 * Normalizes a project so a video/embed project NEVER carries a stale imageUrl
 * and an image project stays clean.
 */
function normalizeSingleMedia(proj: Project): Project {
  const hasVideo = Boolean(proj.videoUrl && proj.videoUrl.trim().length > 0);
  const hasImage = Boolean(proj.imageUrl && proj.imageUrl.trim().length > 0);

  if (hasVideo) {
    return {
      ...proj,
      videoUrl: proj.videoUrl!.trim(),
      imageUrl: undefined,
      mediaType: 'video'
    };
  }
  if (hasImage) {
    return {
      ...proj,
      imageUrl: proj.imageUrl!.trim(),
      videoUrl: undefined,
      mediaType: 'image'
    };
  }
  return {
    ...proj,
    imageUrl: undefined,
    videoUrl: undefined
  };
}

function stripDeadBlobMedia(proj: Project): Project {
  let next = proj;
  if (next.videoUrl && next.videoUrl.startsWith('blob:') && !isLiveSessionBlobUrl(next.videoUrl)) {
    next = { ...next, videoUrl: undefined };
  }
  if (next.imageUrl && next.imageUrl.startsWith('blob:') && !isLiveSessionBlobUrl(next.imageUrl)) {
    next = { ...next, imageUrl: undefined };
  }
  return next;
}

/**
 * Preserves local in-flight blob:/data: media URLs ONLY when they belong to the current
 * active tab session (never resurrecting dead blob: URLs loaded from stale localStorage).
 */
function preserveLocalPendingMedia(incoming: Project[], localProjects: Project[]): Project[] {
  if (localProjects.length === 0) return incoming;
  const localById = new Map(localProjects.map((p) => [p.id, p]));
  return incoming.map((proj) => {
    const local = localById.get(proj.id);
    if (!local) return proj;
    const incomingHasMedia = Boolean(
      (proj.videoUrl && proj.videoUrl.trim().length > 0 && !proj.videoUrl.startsWith('blob:')) ||
      (proj.imageUrl && proj.imageUrl.trim().length > 0 && !proj.imageUrl.startsWith('blob:'))
    );
    if (incomingHasMedia) return proj;

    const localHasPendingVideo = Boolean(
      local.videoUrl && (isLiveSessionBlobUrl(local.videoUrl) || local.videoUrl.startsWith('data:video/'))
    );
    if (localHasPendingVideo) {
      return { ...proj, videoUrl: local.videoUrl, imageUrl: undefined, mediaType: 'video' };
    }

    const localHasPendingImage = Boolean(
      local.imageUrl && (isLiveSessionBlobUrl(local.imageUrl) || local.imageUrl.startsWith('data:image/'))
    );
    if (localHasPendingImage) {
      return { ...proj, imageUrl: local.imageUrl, videoUrl: undefined, mediaType: 'image' };
    }

    return proj;
  });
}

function sortProjectsList(list: Project[]): Project[] {
  return [...list].sort((a, b) => {
    if (typeof a.sortOrder === 'number' && typeof b.sortOrder === 'number') {
      return b.sortOrder - a.sortOrder;
    }
    return new Date(b.createdAt || b.updatedAt || b.year || 0).getTime() -
      new Date(a.createdAt || a.updatedAt || a.year || 0).getTime();
  });
}

function filterOutDeleted(list: Project[], deletedIds: string[]): Project[] {
  const deletedSet = new Set(deletedIds);
  return list.filter((p) => p && p.id && !deletedSet.has(p.id));
}

function readLocalEnvelope(): ProjectsEnvelope | null {
  if (typeof window === 'undefined') return null;
  const localDeleted = readDeletedIds();

  try {
    const rawEnv = localStorage.getItem(PROJECTS_ENV_KEY);
    if (rawEnv) {
      const parsed = JSON.parse(rawEnv);
      if (parsed && typeof parsed.rev === 'number' && Array.isArray(parsed.projects)) {
        const deletedIds = Array.from(new Set([
          ...localDeleted,
          ...(Array.isArray(parsed.deletedIds) ? parsed.deletedIds.filter((id: any) => typeof id === 'string') : [])
        ]));
        return {
          v: 2,
          rev: parsed.rev,
          projects: filterOutDeleted(parsed.projects, deletedIds).map(stripDeadBlobMedia).map(normalizeSingleMedia),
          deletedIds,
          explicitlyCleared: Boolean(parsed.explicitlyCleared),
          updatedAt: parsed.updatedAt
        };
      }
    }
  } catch (_) {}

  try {
    const raw = localStorage.getItem(PROJECTS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        const explicitlyCleared = localStorage.getItem('tba_projects_explicitly_cleared') === 'true';
        return {
          v: 2,
          rev: explicitlyCleared ? 1 : 0,
          projects: filterOutDeleted(parsed, localDeleted).map(stripDeadBlobMedia).map(normalizeSingleMedia),
          deletedIds: localDeleted,
          explicitlyCleared
        };
      }
    }
  } catch (_) {}

  return null;
}

function writeLocalEnvelope(env: ProjectsEnvelope): void {
  if (typeof window === 'undefined') return;
  try {
    writeDeletedIds(env.deletedIds);
    localStorage.setItem(PROJECTS_ENV_KEY, JSON.stringify(env));
    localStorage.setItem(PROJECTS_STORAGE_KEY, JSON.stringify(env.projects));
    localStorage.setItem(PROJECTS_INITIALIZED_KEY, 'true');
    if (env.explicitlyCleared || env.projects.length === 0) {
      if (env.explicitlyCleared) {
        localStorage.setItem('tba_projects_explicitly_cleared', 'true');
      }
    } else {
      localStorage.removeItem('tba_projects_explicitly_cleared');
    }
  } catch (_) {}
}

/**
 * Loads saved projects from localStorage if available, or returns empty list.
 * Permanently prevents auto-restoring sample or deleted projects.
 */
export function loadSavedProjects(): Project[] {
  const env = readLocalEnvelope();
  if (!env) return [];
  return filterOutDeleted(env.projects, env.deletedIds).map(normalizeSingleMedia);
}

/**
 * Cleans project object for Firestore storage (prevents undefined values or oversized base64).
 * Explicitly sets imageUrl/videoUrl to '' when absent so old media is cleanly wiped out.
 */
export function sanitizeProjectForFirestore(proj: Project): Record<string, any> {
  const normalized = normalizeSingleMedia(proj);
  const clean: Record<string, any> = {
    id: normalized.id,
    title: normalized.title || 'Untitled Project',
    subtitle: normalized.subtitle || '',
    category: normalized.category || 'Full-Stack SaaS',
    description: normalized.description || '',
    fullOverview: normalized.fullOverview || normalized.description || '',
    architectureHighlights: Array.isArray(normalized.architectureHighlights) ? normalized.architectureHighlights : [],
    techStack: Array.isArray(normalized.techStack) ? normalized.techStack : [],
    metrics: Array.isArray(normalized.metrics) ? normalized.metrics : [],
    featured: Boolean(normalized.featured),
    year: normalized.year || new Date().getFullYear().toString(),
    status: normalized.status || 'Production',
    mediaType: normalized.videoUrl ? 'video' : 'image',
    mediaSource: normalized.mediaSource || (normalized.videoUrl ? 'external_video' : 'uploaded_photo'),
    updatedAt: normalized.updatedAt || new Date().toISOString(),
    demoUrl: normalized.demoUrl || '',
    githubUrl: normalized.githubUrl || '',
    storagePath: normalized.storagePath || '',
    mimeType: normalized.mimeType || '',
    fileName: normalized.fileName || '',
    imageUrl: '',
    videoUrl: ''
  };

  if (normalized.fileSizeBytes) clean.fileSizeBytes = normalized.fileSizeBytes;
  if (normalized.createdAt) clean.createdAt = normalized.createdAt;
  if (typeof normalized.sortOrder === 'number') clean.sortOrder = normalized.sortOrder;

  if (normalized.videoUrl && !normalized.videoUrl.startsWith('data:video/') && !normalized.videoUrl.startsWith('blob:')) {
    clean.videoUrl = normalized.videoUrl;
  } else if (normalized.imageUrl && !normalized.imageUrl.startsWith('blob:')) {
    if (!normalized.imageUrl.startsWith('data:image/') || normalized.imageUrl.length < 250000) {
      clean.imageUrl = normalized.imageUrl;
    }
  }

  return clean;
}

function parseRemoteEnvelope(data: any): ProjectsEnvelope | null {
  if (!data || typeof data !== 'object') return null;
  let projects: Project[] = [];
  if (Array.isArray(data.projects)) {
    projects = data.projects;
  } else if (typeof data.json === 'string') {
    try {
      const parsed = JSON.parse(data.json);
      if (Array.isArray(parsed)) projects = parsed;
    } catch (_) {}
  } else {
    return null;
  }

  const deletedIds: string[] = Array.isArray(data.deletedIds)
    ? Array.from(new Set(data.deletedIds.filter((id: unknown): id is string => typeof id === 'string' && id.trim().length > 0)))
    : [];

  const rev = typeof data.rev === 'number' ? data.rev : 0;
  return {
    v: 2,
    rev,
    projects: sortProjectsList(filterOutDeleted(projects, deletedIds).map(normalizeSingleMedia)),
    deletedIds,
    explicitlyCleared: Boolean(data.explicitlyCleared),
    updatedAt: typeof data.updatedAt === 'string' ? data.updatedAt : undefined
  };
}

export const SUPABASE_PROJECTS_URL = 'https://httjpsskqtgjtmjgrjgs.supabase.co/storage/v1/object/public/Tech%20Base%20Axis%20Storege/projects/projects.json';

/**
 * Fetches public projects using Cloud Firestore revision envelope as the authoritative source of truth.
 * Older Supabase CDN copies are ONLY used as an initial read-only fallback when no revision envelope exists yet,
 * and are ALWAYS filtered against deletedIds so deleted projects can NEVER reappear.
 */
export async function fetchPublicProjects(): Promise<Project[]> {
  const localEnv = readLocalEnvelope();

  // 1. PRIMARY (when configured & writable): Authoritative revision envelope in Cloud Firestore
  try {
    const snap = await getDoc(doc(db, FIRESTORE_STATE_COLLECTION, FIRESTORE_STATE_DOC));
    if (snap.exists()) {
      const remote = parseRemoteEnvelope(snap.data());
      if (remote) {
        if (!localEnv || remote.rev >= localEnv.rev) {
          const mergedDeleted = Array.from(new Set([...(localEnv?.deletedIds || []), ...remote.deletedIds]));
          const baseList =
            localEnv && remote.rev === localEnv.rev
              ? preserveLocalPendingMedia(remote.projects, localEnv.projects)
              : remote.projects;
          const cleaned = sortProjectsList(filterOutDeleted(baseList, mergedDeleted).map(normalizeSingleMedia));
          const finalEnv: ProjectsEnvelope = {
            ...remote,
            projects: cleaned,
            deletedIds: mergedDeleted
          };
          writeLocalEnvelope(finalEnv);
          return cleaned.filter((p) => p.status !== 'Draft');
        }
        return filterOutDeleted(localEnv.projects, localEnv.deletedIds)
          .map(normalizeSingleMedia)
          .filter((p) => p.status !== 'Draft');
      }
    }
  } catch (_) {}

  // 2. AUTHORITATIVE SERVER BRIDGE: Uncached /api/projects (reads real Supabase Storage bucket directly)
  // Checked BEFORE the public CDN URL so stale cached CDN copies NEVER resurrect deleted projects
  // or hide newly uploaded photos/videos on other devices.
  try {
    const res = await fetch(`/api/projects?t=${Date.now()}`, { cache: 'no-store' });
    if (res.ok) {
      const serverProjects = await res.json();
      if (Array.isArray(serverProjects)) {
        // Guard against any server/dev cache mistakenly returning [] while live Supabase still has published videos.
        let authoritativeList = serverProjects;
        if (authoritativeList.length === 0) {
          try {
            const supaVerify = await fetch(`${SUPABASE_PROJECTS_URL}?t=${Date.now()}`, { cache: 'no-store' });
            if (supaVerify.ok) {
              const supaData = await supaVerify.json();
              if (Array.isArray(supaData) && supaData.length > 0) {
                authoritativeList = supaData;
              }
            }
          } catch (_) {}
        }

        // Use the verified list directly as the live source of truth (so deletions and edits propagate everywhere).
        // Only preserve in-flight local blob: previews if this tab is actively uploading right now.
        const withPending = localEnv
          ? preserveLocalPendingMedia(authoritativeList, localEnv.projects)
          : authoritativeList;
        const cleaned = sortProjectsList(withPending.map(normalizeSingleMedia));
        const published = cleaned.filter((p: Project) => p.status !== 'Draft');
        const nextRev = Math.max(Date.now(), localEnv?.rev ?? 0);
        writeLocalEnvelope({
          v: 2,
          rev: nextRev,
          projects: cleaned,
          deletedIds: [],
          explicitlyCleared: cleaned.length === 0,
          updatedAt: new Date(nextRev).toISOString()
        });
        return published;
      }
    }
  } catch (_) {}

  const deletedIds = localEnv?.deletedIds || readDeletedIds();

  // 3. Fallback: Supabase Cloud CDN (only when /api/projects is unreachable, e.g., offline or static host)
  try {
    const supaRes = await fetch(`${SUPABASE_PROJECTS_URL}?t=${Date.now()}`, { cache: 'no-store' });
    if (supaRes.ok) {
      const supaProjects = await supaRes.json();
      if (Array.isArray(supaProjects)) {
        const cleaned = sortProjectsList(filterOutDeleted(supaProjects, deletedIds).map(normalizeSingleMedia));
        const published = cleaned.filter((p: Project) => p.status !== 'Draft');
        writeLocalEnvelope({ v: 2, rev: localEnv?.rev ?? 0, projects: cleaned, deletedIds });
        return published;
      }
    }
  } catch (_) {}

  // If local already has saved projects and both server & CDN are unreachable, keep showing local cache
  if (localEnv && localEnv.rev > 0) {
    return filterOutDeleted(localEnv.projects, localEnv.deletedIds)
      .map(normalizeSingleMedia)
      .filter((p) => p.status !== 'Draft');
  }

  // 4. Last-resort fallback: legacy Cloud Firestore 'projects' collection
  try {
    const querySnapshot = await getDocs(collection(db, 'projects'));
    if (!querySnapshot.empty) {
      const firestoreProjects: Project[] = [];
      querySnapshot.forEach((d) => {
        const item = d.data() as Project;
        firestoreProjects.push({ ...item, id: d.id });
      });
      const cleaned = sortProjectsList(filterOutDeleted(firestoreProjects, deletedIds).map(normalizeSingleMedia));
      const published = cleaned.filter((p) => p.status !== 'Draft');
      writeLocalEnvelope({ v: 2, rev: 0, projects: cleaned, deletedIds });
      return published;
    }
  } catch (firestoreErr) {
    console.warn('[Cloud Firestore Sync] Firestore read notice:', firestoreErr);
  }

  return loadSavedProjects().filter((p) => p.status !== 'Draft');
}

/**
 * Real-time subscription to public projects across all devices.
 * Strictly honors revision numbers and deletedIds tombstones:
 * - Deleted projects NEVER bounce back.
 * - Cleared imageUrl/videoUrl NEVER bounce back.
 * - Older server/CDN snapshots NEVER overwrite newer edits.
 */
export function subscribeToPublicProjects(callback: (projects: Project[]) => void): () => void {
  let isMounted = true;

  const applyEnvelope = (incomingEnv: ProjectsEnvelope, persistLocal = true, ignoreSameRev = false) => {
    if (!isMounted) return;
    const localEnv = readLocalEnvelope();

    // Never allow an older revision to overwrite a newer local revision.
    // For remote onSnapshot echoes, also ignore same-revision payloads so stripped blob: URLs
    // echoed back from our own setDoc NEVER wipe out the local media preview right after Publish.
    if (localEnv && (ignoreSameRev ? incomingEnv.rev <= localEnv.rev : incomingEnv.rev < localEnv.rev)) {
      return;
    }

    const mergedDeleted = Array.from(new Set([...(localEnv?.deletedIds || []), ...incomingEnv.deletedIds]));
    const baseList =
      localEnv && incomingEnv.rev === localEnv.rev
        ? preserveLocalPendingMedia(incomingEnv.projects, localEnv.projects)
        : incomingEnv.projects;
    const cleanedAll = sortProjectsList(filterOutDeleted(baseList, mergedDeleted).map(normalizeSingleMedia));
    const published = cleanedAll.filter((p) => p.status !== 'Draft');

    if (persistLocal) {
      writeLocalEnvelope({
        v: 2,
        rev: incomingEnv.rev,
        projects: cleanedAll,
        deletedIds: mergedDeleted,
        explicitlyCleared: Boolean(incomingEnv.explicitlyCleared),
        updatedAt: incomingEnv.updatedAt
      });
    }

    callback(published);
  };

  // 1. Initial load
  fetchPublicProjects()
    .then((projs) => {
      if (!isMounted) return;
      callback(projs);
    })
    .catch(() => {});

  // 2. PRIMARY: Real-time Cloud Firestore listener on authoritative revision envelope
  let unsubscribeState: (() => void) | null = null;
  try {
    unsubscribeState = onSnapshot(
      doc(db, FIRESTORE_STATE_COLLECTION, FIRESTORE_STATE_DOC),
      (snap) => {
        if (!isMounted || !snap.exists()) return;
        const remote = parseRemoteEnvelope(snap.data());
        if (remote) {
          applyEnvelope(remote, true, true);
        }
      },
      (err) => {
        if (err?.code !== 'unavailable' && err?.code !== 'permission-denied') {
          console.warn('[Cloud Firestore Sync] Live projects state listener notice:', err?.message || err);
        }
      }
    );
  } catch (_) {}

  // 3. Same-tab instant reactive update
  const handleLocalUpdate = (e: Event) => {
    if (!isMounted) return;
    const detail = (e as CustomEvent<ProjectsEnvelope | Project[]>).detail;
    if (detail && !Array.isArray(detail) && typeof (detail as ProjectsEnvelope).rev === 'number') {
      applyEnvelope(detail as ProjectsEnvelope, false);
    } else if (Array.isArray(detail)) {
      const localEnv = readLocalEnvelope();
      const deletedIds = localEnv?.deletedIds || readDeletedIds();
      callback(sortProjectsList(filterOutDeleted(detail, deletedIds).map(normalizeSingleMedia)).filter((p) => p.status !== 'Draft'));
    }
  };
  window.addEventListener('tba_projects_updated', handleLocalUpdate);

  // 4. Cross-tab instant reactivity via BroadcastChannel
  let channel: BroadcastChannel | null = null;
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      channel = new BroadcastChannel('tba_projects_channel');
      channel.onmessage = (event) => {
        if (!isMounted) return;
        const data = event.data;
        if (data && !Array.isArray(data) && typeof data.rev === 'number') {
          applyEnvelope(data as ProjectsEnvelope, true);
        } else if (Array.isArray(data)) {
          const localEnv = readLocalEnvelope();
          const deletedIds = localEnv?.deletedIds || readDeletedIds();
          callback(sortProjectsList(filterOutDeleted(data, deletedIds).map(normalizeSingleMedia)).filter((p) => p.status !== 'Draft'));
        }
      };
    }
  } catch (_) {}

  return () => {
    isMounted = false;
    if (unsubscribeState) unsubscribeState();
    window.removeEventListener('tba_projects_updated', handleLocalUpdate);
    if (channel) channel.close();
  };
}

/**
 * Saves projects permanently to localStorage, Cloud Firestore revision envelope,
 * individual Firestore project docs (non-merging), and server API.
 */
export async function saveProjects(
  projects: Project[],
  deletedId?: string,
  explicitlyCleared = false
): Promise<void> {
  if (!Array.isArray(projects)) return;

  const prevEnv = readLocalEnvelope();
  const prevProjects = prevEnv?.projects || [];
  const nextIds = new Set(projects.map((p) => p.id));

  // Track explicitly deleted IDs AND any IDs removed relative to the previous snapshot
  const deletedSet = new Set<string>(prevEnv?.deletedIds || readDeletedIds());
  // If an ID is actively present in the new save list (e.g. re-created), un-delete it
  for (const id of nextIds) {
    deletedSet.delete(id);
  }
  if (deletedId) {
    deletedSet.add(deletedId);
  }
  for (const prevProj of prevProjects) {
    if (prevProj.id && !nextIds.has(prevProj.id)) {
      deletedSet.add(prevProj.id);
    }
  }

  const normalizedProjects = sortProjectsList(projects.map(normalizeSingleMedia));
  const rev = Math.max(Date.now(), (prevEnv?.rev ?? 0) + 1);
  const env: ProjectsEnvelope = {
    v: 2,
    rev,
    projects: normalizedProjects,
    deletedIds: Array.from(deletedSet).slice(-500),
    explicitlyCleared: explicitlyCleared || normalizedProjects.length === 0,
    updatedAt: new Date(rev).toISOString()
  };

  // 0. IMMEDIATE LOCAL PERSISTENCE (0ms)
  writeLocalEnvelope(env);

  // 1. INSTANT SAME-TAB & CROSS-TAB BROADCAST
  try {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('tba_projects_updated', { detail: env }));
    }
    if (typeof BroadcastChannel !== 'undefined') {
      const channel = new BroadcastChannel('tba_projects_channel');
      channel.postMessage(env);
      setTimeout(() => channel.close(), 100);
    }
  } catch (_) {}

  // 2. PRIMARY CLOUD SYNC: Authoritative Firestore revision envelope (strict, atomic list + tombstones)
  try {
    const sanitizedForState = normalizedProjects.map((proj) => sanitizeProjectForFirestore(proj));
    await setDoc(doc(db, FIRESTORE_STATE_COLLECTION, FIRESTORE_STATE_DOC), {
      v: 2,
      rev: env.rev,
      projects: sanitizedForState,
      deletedIds: env.deletedIds,
      explicitlyCleared: Boolean(env.explicitlyCleared),
      updatedAt: env.updatedAt
    });
  } catch (stateErr) {
    console.warn('[Cloud Firestore Sync] State envelope sync notice:', stateErr);
  }

  // 3. OPTIONAL DIRECT SUPABASE CLOUD SYNC (only when admin key is explicitly configured in client env)
  if (HAS_SUPABASE_ADMIN_KEY) {
    try {
      const jsonBlob = new Blob([JSON.stringify(normalizedProjects, null, 2)], { type: 'application/json' });
      supabaseAdmin.storage
        .from(SUPABASE_STORAGE_BUCKET)
        .upload('projects/projects.json', jsonBlob, {
          contentType: 'application/json',
          cacheControl: '0',
          upsert: true
        })
        .catch((supaErr) => {
          console.warn('[Direct Supabase Project Sync] Notice:', supaErr?.message || supaErr);
        });
    } catch (err) {
      console.warn('[Direct Supabase Project Sync] Init notice:', err);
    }
  }

  // 4. SERVER API SYNC (updates local server projects.json + real Supabase Storage bucket)
  // NEVER persist transient browser-only blob: URLs or data:video/ blobs to the shared server/cloud JSON!
  try {
    const serverSafeProjects = normalizedProjects.map((proj) => {
      const safe = { ...proj };
      if (safe.videoUrl && (safe.videoUrl.startsWith('blob:') || safe.videoUrl.startsWith('data:video/'))) {
        delete safe.videoUrl;
      }
      if (safe.imageUrl && safe.imageUrl.startsWith('blob:')) {
        delete safe.imageUrl;
      }
      return safe;
    });
    const apiRes = await fetch('/api/projects', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(serverSafeProjects)
    });
    if (apiRes.ok) {
      const json = await apiRes.json().catch(() => null);
      if (json && json.cloudSynced === false) {
        const msg = json.error || 'Supabase Storage sync failed — saved only temporarily.';
        console.warn('[Projects Sync] Warning: server saved locally, but Supabase Storage sync failed:', msg);
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('tba_projects_sync_warning', { detail: msg }));
        }
      } else if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('tba_projects_sync_warning', { detail: null }));
      }
    } else {
      const msg = `Server returned HTTP ${apiRes.status} — changes may not persist permanently.`;
      console.warn('[Projects Sync] Warning:', msg);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('tba_projects_sync_warning', { detail: msg }));
      }
    }
  } catch (apiErr: any) {
    const msg = apiErr?.message || 'Unable to reach server API — saved only on this device.';
    console.warn('[Projects Sync] POST /api/projects notice:', apiErr);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('tba_projects_sync_warning', { detail: msg }));
    }
  }

  // 5. BACKGROUND SYNC for legacy Firestore 'projects' collection (no merge: true so cleared fields actually clear!)
  (async () => {
    try {
      for (const delId of env.deletedIds) {
        await deleteDoc(doc(db, 'projects', delId)).catch(() => {});
      }

      if (normalizedProjects.length === 0) {
        const snap = await getDocs(collection(db, 'projects')).catch(() => null);
        if (snap) {
          for (const d of snap.docs) {
            await deleteDoc(doc(db, 'projects', d.id)).catch(() => {});
          }
        }
      } else {
        for (const proj of normalizedProjects) {
          const sanitized = sanitizeProjectForFirestore(proj);
          await setDoc(doc(db, 'projects', proj.id), sanitized).catch(() => {});
        }
      }
    } catch (firestoreErr) {
      console.warn('[Cloud Firestore Sync] Background sync notice:', firestoreErr);
    }
  })();
}

/**
 * Saves a single project directly to Cloud Firestore (full overwrite so removed media clears cleanly).
 */
export async function saveSingleProjectToFirestore(project: Project): Promise<void> {
  const sanitized = sanitizeProjectForFirestore(project);
  await setDoc(doc(db, 'projects', project.id), sanitized);
}

/**
 * Deletes a single project directly from Cloud Firestore.
 */
export async function deleteSingleProjectFromFirestore(projectId: string): Promise<void> {
  await deleteDoc(doc(db, 'projects', projectId));
}

