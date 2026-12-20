import fs from 'fs';
import path from 'path';

export interface ActivityUser {
  id: string;
  email: string;
  name: string;
  photoURL?: string | null;
  role: 'admin' | 'client';
  createdAt: string;
  lastLoginAt: string;
  lastLogoutAt?: string | null;
  lastActiveAt: string;
  device?: string;
}

export interface ActivityEvent {
  id: string;
  userId: string;
  name: string;
  email: string;
  photoURL?: string | null;
  type: 'signup' | 'login' | 'logout' | 'heartbeat';
  timestamp: string;
  device?: string;
  details?: string;
}

export interface ActivityStore {
  users: Record<string, ActivityUser>;
  events: ActivityEvent[];
}

const dataDir = process.env.VERCEL
  ? path.join('/tmp', 'tba_data')
  : path.join(process.cwd(), 'data');
if (!fs.existsSync(dataDir)) {
  try {
    fs.mkdirSync(dataDir, { recursive: true });
  } catch (_) {}
}

const activityFilePath = path.join(dataDir, 'user_activity.json');
const projectsFilePath = path.join(dataDir, 'projects.json');
const packagesFilePath = path.join(dataDir, 'packages.json');
const packagesEnvelopePath = path.join(dataDir, 'packages-v2.json');
const uploadsDir = process.env.VERCEL
  ? path.join('/tmp', 'tba_uploads')
  : path.join(process.cwd(), 'uploads');
if (!fs.existsSync(uploadsDir)) {
  try {
    fs.mkdirSync(uploadsDir, { recursive: true });
  } catch (_) {}
}

export const ADMIN_EMAILS = [
  'techbaseaxis@gmail.com',
  'techbaseaixe@gmail.com',
  'bgho40185@gmail.com'
];

export function loadActivityStore(): ActivityStore {
  const now = new Date().toISOString();
  let store: ActivityStore | null = null;
  let fileExisted = false;

  try {
    if (fs.existsSync(activityFilePath)) {
      const raw = fs.readFileSync(activityFilePath, 'utf8');
      store = JSON.parse(raw);
      fileExisted = true;
    }
  } catch (err) {
    console.error('Error reading activity store from disk:', err);
  }

  if (!store || typeof store !== 'object') {
    store = {
      users: {},
      events: []
    };
  }

  if (!store.users || typeof store.users !== 'object') {
    store.users = {};
  }
  if (!Array.isArray(store.events)) {
    store.events = [];
  }

  // Only seed default users if file did not exist or was empty
  if (!fileExisted || Object.keys(store.users).length === 0) {
    store.users = {
      'techbaseaxis@gmail.com': {
        id: 'tba-founder-verified',
        email: 'techbaseaxis@gmail.com',
        name: 'Bikram Ghosh (Founder)',
        photoURL: '/src/assets/images/bikram-ghosh-developer-avatar.webp',
        role: 'admin',
        createdAt: '2026-01-10T08:30:00.000Z',
        lastLoginAt: now,
        lastLogoutAt: null,
        lastActiveAt: now,
        device: 'Cloud Workstation'
      },
      'bgho40185@gmail.com': {
        id: 'usr_bikram_ghosh',
        email: 'bgho40185@gmail.com',
        name: 'Bikram Ghosh',
        photoURL: '/src/assets/images/bikram-ghosh-lead-architect-kolkata.webp',
        role: 'admin',
        createdAt: '2026-01-15T10:00:00.000Z',
        lastLoginAt: '2026-10-07T03:30:00.000Z',
        lastLogoutAt: null,
        lastActiveAt: '2026-10-07T03:30:00.000Z',
        device: 'Android Chrome / Mobile'
      },
      'agnikx4@gmail.com': {
        id: 'k2kv6msCjrfiO5FQJGxTSXprZPQ2',
        email: 'agnikx4@gmail.com',
        name: 'Agnik Das',
        photoURL: 'https://lh3.googleusercontent.com/a/ACg8ocLPJ1k2cuxcWkkSMlg3dQssRmk-77R-MvoI2X-l9p9PmrLY7IF2=s96-c',
        role: 'client',
        createdAt: '2026-10-16T19:34:37.880Z',
        lastLoginAt: '2026-10-16T19:34:37.880Z',
        lastLogoutAt: null,
        lastActiveAt: '2026-10-16T19:34:37.880Z',
        device: 'Mobile / Linux armv81'
      },
      'rohankundu454@gmail.com': {
        id: '3tPaiYcf1CdGE9p0IXLD0hDCtLp1',
        email: 'rohankundu454@gmail.com',
        name: 'Rohan Kundu',
        photoURL: 'https://lh3.googleusercontent.com/a/ACg8ocJva7fRVe5QCiTFH3QgcTTaZZQuAaqby1jL335BRCxy4A_1PA=s96-c',
        role: 'client',
        createdAt: '2026-10-16T17:42:23.000Z',
        lastLoginAt: '2026-10-16T17:42:23.000Z',
        lastLogoutAt: '2026-10-16T17:43:30.295Z',
        lastActiveAt: '2026-10-16T17:44:39.088Z',
        device: 'Mobile / Linux armv81'
      }
    };
  }

  // Deduplicate users in memory so same email or ID is never counted twice
  const cleanUsers: Record<string, ActivityUser> = {};
  for (const [k, u] of Object.entries(store.users)) {
    if (!u) continue;
    const email = (u.email || '').toLowerCase().trim();
    const id = (u.id || '').trim();
    if (!email && !id) continue;
    if (email === 'undefined' || id === 'undefined' || email === 'null' || id === 'null') continue;

    // Find if cleanUsers already has a matching user by email or id
    let matchedKey: string | null = null;
    for (const [cleanK, existing] of Object.entries(cleanUsers)) {
      const exEmail = (existing.email || '').toLowerCase().trim();
      const exId = (existing.id || '').toLowerCase().trim();
      if (email && exEmail && email === exEmail) { matchedKey = cleanK; break; }
      if (id && exId && id.toLowerCase() === exId) { matchedKey = cleanK; break; }
      if (email && cleanK === email) { matchedKey = cleanK; break; }
      if (id && cleanK === id.toLowerCase()) { matchedKey = cleanK; break; }
    }

    const preferredKey = (email && email.includes('@')) ? email : (id || k).toLowerCase().trim();
    if (matchedKey) {
      // Merge into matched record
      const cur = cleanUsers[matchedKey];
      const isMoreRecent = new Date(u.lastActiveAt || 0).getTime() > new Date(cur.lastActiveAt || 0).getTime();
      const merged: ActivityUser = {
        ...cur,
        ...(isMoreRecent ? u : {}),
        id: u.id || cur.id,
        email: (u.email && u.email.includes('@')) ? u.email : cur.email,
        name: isMoreRecent ? (u.name || cur.name) : (cur.name || u.name),
        photoURL: u.photoURL || cur.photoURL || null,
        device: isMoreRecent ? (u.device || cur.device) : (cur.device || u.device),
        lastActiveAt: isMoreRecent ? (u.lastActiveAt || cur.lastActiveAt) : cur.lastActiveAt,
        lastLoginAt: new Date(u.lastLoginAt || 0) > new Date(cur.lastLoginAt || 0) ? u.lastLoginAt : cur.lastLoginAt,
        createdAt: new Date(cur.createdAt || 0) < new Date(u.createdAt || 0) ? cur.createdAt : (u.createdAt || cur.createdAt),
        role: cur.role === 'admin' || u.role === 'admin' ? 'admin' : 'client'
      };
      if (preferredKey !== matchedKey && preferredKey.includes('@')) {
        delete cleanUsers[matchedKey];
        cleanUsers[preferredKey] = merged;
      } else {
        cleanUsers[matchedKey] = merged;
      }
    } else {
      cleanUsers[preferredKey] = {
        ...u,
        id: u.id || preferredKey,
        email: u.email || (preferredKey.includes('@') ? preferredKey : ''),
        name: u.name || (preferredKey.includes('@') ? preferredKey.split('@')[0] : 'User')
      };
    }
  }
  store.users = cleanUsers;

  return store;
}

export function resolveUniqueUserKey(
  users: Record<string, ActivityUser>,
  identifier: { email?: string; userId?: string }
): string | null {
  const normEmail = (identifier.email || '').toLowerCase().trim();
  const rawId = (identifier.userId || '').trim();

  for (const [key, user] of Object.entries(users)) {
    if (!user) continue;
    const userEmail = (user.email || '').toLowerCase().trim();
    const userId = (user.id || '').trim();

    if (normEmail && userEmail && userEmail === normEmail) {
      return key;
    }
    if (rawId && userId && userId === rawId) {
      return key;
    }
    if (normEmail && key.toLowerCase().trim() === normEmail) {
      return key;
    }
    if (rawId && key.toLowerCase().trim() === rawId.toLowerCase()) {
      return key;
    }
  }

  return null;
}

export function saveActivityStore(store: ActivityStore): void {
  try {
    fs.writeFileSync(activityFilePath, JSON.stringify(store, null, 2), 'utf8');
  } catch (err) {
    console.error('Error saving activity store to disk:', err);
  }
}

export function getActivityDashboard(): any {
  const store = loadActivityStore();
  const now = Date.now();

  const isToday = (isoDate: string) => {
    try {
      const d = new Date(isoDate);
      const today = new Date();
      return (
        d.getDate() === today.getDate() &&
        d.getMonth() === today.getMonth() &&
        d.getFullYear() === today.getFullYear()
      );
    } catch {
      return false;
    }
  };

  // Canonical unique user map: Keyed strictly by normalized email or unique userId
  const uniqueUsersMap = new Map<string, ActivityUser & { isOnline: boolean }>();

  for (const [k, u] of Object.entries(store.users)) {
    if (!u) continue;
    const email = (u.email || '').toLowerCase().trim();
    const id = (u.id || '').trim();

    // Filter out invalid, empty, or corrupt user records
    if (!email && !id) continue;
    if (email === 'undefined' || id === 'undefined' || email === 'null' || id === 'null') continue;

    // Find if an existing user matches by email OR id
    let existingKey: string | null = null;
    for (const [existingK, existingU] of uniqueUsersMap.entries()) {
      const exEmail = (existingU.email || '').toLowerCase().trim();
      const exId = (existingU.id || '').toLowerCase().trim();
      if (email && exEmail && email === exEmail) {
        existingKey = existingK;
        break;
      }
      if (id && exId && id.toLowerCase() === exId) {
        existingKey = existingK;
        break;
      }
      if (email && existingK === email) {
        existingKey = existingK;
        break;
      }
      if (id && existingK === id.toLowerCase()) {
        existingKey = existingK;
        break;
      }
      if (k && (existingK === k.toLowerCase().trim() || exId === k.toLowerCase().trim())) {
        existingKey = existingK;
        break;
      }
    }

    const preferredCanonicalKey = (email && email.includes('@')) ? email : (id || k).toLowerCase().trim();

    const activeAgeMs = now - new Date(u.lastActiveAt || 0).getTime();
    const logoutTime = u.lastLogoutAt ? new Date(u.lastLogoutAt).getTime() : 0;
    const activeTime = new Date(u.lastActiveAt || 0).getTime();
    const isOnline = activeAgeMs < 150000 && activeTime >= logoutTime;

    if (!existingKey) {
      uniqueUsersMap.set(preferredCanonicalKey, {
        ...u,
        id: u.id || preferredCanonicalKey,
        email: u.email || (preferredCanonicalKey.includes('@') ? preferredCanonicalKey : ''),
        name: u.name || (email ? email.split('@')[0] : 'User'),
        photoURL: u.photoURL || null,
        device: u.device || 'Web Browser',
        role: u.role || (preferredCanonicalKey.includes('techbaseaxis') || preferredCanonicalKey.includes('bgho40185') ? 'admin' : 'client'),
        isOnline
      });
    } else {
      const existing = uniqueUsersMap.get(existingKey)!;
      // Merge: keep most recent activity & active status
      const existingActiveTime = new Date(existing.lastActiveAt || 0).getTime();
      const isMoreRecent = activeTime > existingActiveTime;
      const merged: ActivityUser & { isOnline: boolean } = {
        ...existing,
        ...(isMoreRecent ? u : {}),
        id: u.id || existing.id,
        email: (u.email && u.email.includes('@')) ? u.email : existing.email,
        name: isMoreRecent ? (u.name || existing.name) : (existing.name || u.name),
        photoURL: u.photoURL || existing.photoURL || null,
        device: isMoreRecent ? (u.device || existing.device) : (existing.device || u.device),
        isOnline: existing.isOnline || isOnline,
        lastActiveAt: isMoreRecent ? (u.lastActiveAt || existing.lastActiveAt) : existing.lastActiveAt,
        lastLoginAt: new Date(u.lastLoginAt || 0) > new Date(existing.lastLoginAt || 0) ? u.lastLoginAt : existing.lastLoginAt,
        createdAt: new Date(existing.createdAt || 0) < new Date(u.createdAt || 0) ? existing.createdAt : (u.createdAt || existing.createdAt),
        role: existing.role === 'admin' || u.role === 'admin' ? 'admin' : 'client'
      };

      if (preferredCanonicalKey !== existingKey && preferredCanonicalKey.includes('@')) {
        uniqueUsersMap.delete(existingKey);
        uniqueUsersMap.set(preferredCanonicalKey, merged);
      } else {
        uniqueUsersMap.set(existingKey, merged);
      }
    }
  }

  const usersList = Array.from(uniqueUsersMap.values());

  // Sort: online first, then by lastActiveAt descending
  usersList.sort((a, b) => {
    if (a.isOnline && !b.isOnline) return -1;
    if (!a.isOnline && b.isOnline) return 1;
    return new Date(b.lastActiveAt || 0).getTime() - new Date(a.lastActiveAt || 0).getTime();
  });

  const onlineCount = usersList.filter((u) => u.isOnline).length;
  const offlineCount = usersList.length - onlineCount;
  const loginsToday = store.events.filter((e) => e.type === 'login' && isToday(e.timestamp)).length;
  const signupsToday = store.events.filter((e) => e.type === 'signup' && isToday(e.timestamp)).length;

  return {
    users: usersList,
    recentEvents: store.events.slice(0, 100),
    stats: {
      totalUsers: usersList.length,
      onlineCount,
      offlineCount,
      loginsToday,
      signupsToday,
      serverTime: new Date().toISOString()
    }
  };
}

export function recordActivityEvent(payload: {
  userId?: string;
  email?: string;
  name?: string;
  photoURL?: string | null;
  type?: 'signup' | 'login' | 'logout' | 'heartbeat';
  device?: string;
  details?: string;
}): { success: boolean; timestamp: string } {
  const { userId, email, name, photoURL, type, device, details } = payload || {};
  if (!email && !userId) {
    throw new Error('Missing email or userId');
  }

  const store = loadActivityStore();
  const nowIso = new Date().toISOString();

  // Find user by normalized email first, then by userId
  const normalizedEmail = (email || '').toLowerCase().trim();
  const existingKey = resolveUniqueUserKey(store.users, { email, userId });
  const userKey = normalizedEmail || existingKey || (userId || '').trim().toLowerCase();

  // If user was previously keyed by an old ID, clean up the old duplicate key
  if (existingKey && existingKey !== userKey && normalizedEmail) {
    delete store.users[existingKey];
  }

  const isAdmin = ADMIN_EMAILS.some((adm) => adm.toLowerCase() === userKey || (normalizedEmail && adm.toLowerCase() === normalizedEmail));

  const existing: ActivityUser = store.users[userKey] || (existingKey ? store.users[existingKey] : null) || {
    id: userId || `usr_${Date.now()}`,
    email: email || userKey,
    name: name || (email ? email.split('@')[0] : 'User'),
    photoURL: photoURL || null,
    role: isAdmin ? 'admin' : 'client',
    createdAt: nowIso,
    lastLoginAt: nowIso,
    lastLogoutAt: null,
    lastActiveAt: nowIso,
    device: device || 'Web Browser'
  };

  if (userId) existing.id = userId;
  if (email) existing.email = email;
  if (name) existing.name = name;
  if (photoURL) existing.photoURL = photoURL;
  if (device) existing.device = device;

  if (type === 'signup') {
    existing.createdAt = nowIso;
    existing.lastLoginAt = nowIso;
    existing.lastLogoutAt = null;
    existing.lastActiveAt = nowIso;
  } else if (type === 'login') {
    existing.lastLoginAt = nowIso;
    existing.lastLogoutAt = null;
    existing.lastActiveAt = nowIso;
  } else if (type === 'logout') {
    existing.lastLogoutAt = nowIso;
    existing.lastActiveAt = nowIso;
  } else if (type === 'heartbeat') {
    existing.lastActiveAt = nowIso;
    if (existing.lastLogoutAt && new Date(nowIso).getTime() > new Date(existing.lastLogoutAt).getTime()) {
      existing.lastLogoutAt = null;
    }
  }

  store.users[userKey] = existing;

  if (type !== 'heartbeat') {
    store.events.unshift({
      id: `evt_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      userId: existing.id,
      name: existing.name,
      email: existing.email,
      photoURL: existing.photoURL,
      type: type || 'login',
      timestamp: nowIso,
      device: device || existing.device,
      details: details || `${existing.name} ${type === 'signup' ? 'created a new account' : type === 'login' ? 'logged in' : 'logged out'}`
    });

    if (store.events.length > 150) {
      store.events = store.events.slice(0, 150);
    }
  }

  saveActivityStore(store);
  return { success: true, timestamp: nowIso };
}

export function deleteActivityUser(keyOrId: string): boolean {
  try {
    const store = loadActivityStore();
    const searchKey = (keyOrId || '').toLowerCase().trim();
    const keysToDelete: string[] = [];

    for (const [key, user] of Object.entries(store.users)) {
      if (
        key.toLowerCase() === searchKey ||
        user.id === keyOrId ||
        (user.email && user.email.toLowerCase() === searchKey)
      ) {
        keysToDelete.push(key);
      }
    }

    if (keysToDelete.length > 0) {
      for (const k of keysToDelete) {
        delete store.users[k];
      }
      store.events = store.events.filter(
        (e) => e.email?.toLowerCase() !== searchKey && e.userId !== keyOrId
      );
      saveActivityStore(store);
      return true;
    }
  } catch (err) {
    console.error('Error deleting activity user:', err);
  }
  return false;
}

export const DEFAULT_PROJECTS_LIST = [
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
    imageUrl: "/src/assets/images/workflow-automation-systems.webp",
    videoUrl: "https://www.instagram.com/reel/C8q8qK2J9nO/",
    mediaType: "both"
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
    imageUrl: "/src/assets/images/ai-intelligence-neural-systems.webp",
    videoUrl: "",
    mediaType: "image"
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
    imageUrl: "/src/assets/images/custom-app-development-architecture.webp",
    videoUrl: "",
    mediaType: "image"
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
    imageUrl: "/src/assets/images/bespoke-digital-business-solutions.webp",
    videoUrl: "",
    mediaType: "image"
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
    imageUrl: "/src/assets/images/full-stack-web-development-kolkata.webp",
    videoUrl: "",
    mediaType: "image"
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
    imageUrl: "/src/assets/images/enterprise-software-development-systems.webp",
    videoUrl: "",
    mediaType: "image"
  }
];

export function getProjectsList(): any[] {
  try {
    if (fs.existsSync(projectsFilePath)) {
      const raw = fs.readFileSync(projectsFilePath, 'utf8');
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed;
      }
    }
  } catch (err) {
    console.error('Error reading projects file:', err);
  }
  return [];
}

export function saveProjectsList(projects: any[]): boolean {
  if (!Array.isArray(projects)) return false;
  try {
    if (!fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir, { recursive: true });
    }
    fs.writeFileSync(projectsFilePath, JSON.stringify(projects, null, 2), 'utf8');
    return true;
  } catch (err) {
    console.error('Error saving projects list:', err);
    return false;
  }
}

export const DEFAULT_PROJECT_CATEGORIES: string[] = [
  'Full-Stack SaaS',
  'AI & Intelligence',
  'Cloud & Infra',
  'Fintech & Web3'
];

const projectCategoriesFilePath = path.join(dataDir, 'project_categories.json');

export function sanitizeProjectCategories(input: any): string[] {
  if (!Array.isArray(input)) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of input) {
    if (typeof item !== 'string') continue;
    const cleaned = item.replace(/\s+/g, ' ').trim().slice(0, 60);
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (key === 'all' || seen.has(key)) continue;
    seen.add(key);
    result.push(cleaned);
    if (result.length >= 50) break;
  }
  return result;
}

export function getProjectCategoriesList(): string[] {
  try {
    if (fs.existsSync(projectCategoriesFilePath)) {
      const raw = fs.readFileSync(projectCategoriesFilePath, 'utf8');
      const parsed = JSON.parse(raw);
      const cleaned = sanitizeProjectCategories(parsed);
      if (cleaned.length > 0) return cleaned;
    }
  } catch (err) {
    console.error('Error reading project categories file:', err);
  }
  return [...DEFAULT_PROJECT_CATEGORIES];
}

export function saveProjectCategoriesList(categories: any[]): string[] {
  const cleaned = sanitizeProjectCategories(categories);
  if (cleaned.length === 0) return [];
  try {
    if (!fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir, { recursive: true });
    }
    fs.writeFileSync(projectCategoriesFilePath, JSON.stringify(cleaned, null, 2), 'utf8');
  } catch (err) {
    console.error('Error saving project categories list:', err);
  }
  return cleaned;
}

export function getPackagesList(): any[] {
  try {
    if (fs.existsSync(packagesFilePath)) {
      const raw = fs.readFileSync(packagesFilePath, 'utf8');
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed;
      }
    }
  } catch (err) {
    console.error('Error reading packages file:', err);
  }
  return [];
}

export function savePackagesList(packages: any[]): boolean {
  if (!Array.isArray(packages)) return false;
  try {
    if (!fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir, { recursive: true });
    }
    fs.writeFileSync(packagesFilePath, JSON.stringify(packages, null, 2), 'utf8');
    return true;
  } catch (err) {
    console.error('Error saving packages list:', err);
    return false;
  }
}

/**
 * Packages v2: stored as one envelope { v: 2, rev, packages } in its own file.
 * The old packages.json is never touched, so older cached site versions that
 * still write their built-in default plans to it cannot overwrite the new data.
 */
export function isPackagesEnvelope(x: any): boolean {
  return Boolean(x) && typeof x === 'object' && typeof x.rev === 'number' && Array.isArray(x.packages);
}

export function getPackagesEnvelope(): any | null {
  try {
    if (fs.existsSync(packagesEnvelopePath)) {
      const parsed = JSON.parse(fs.readFileSync(packagesEnvelopePath, 'utf8'));
      if (isPackagesEnvelope(parsed)) return parsed;
    }
  } catch (err) {
    console.error('Error reading packages v2 file:', err);
  }
  return null;
}

export function savePackagesEnvelope(env: any): boolean {
  if (!isPackagesEnvelope(env)) return false;
  try {
    const current = getPackagesEnvelope();
    // Never replace a newer copy with an older one
    if (current && current.rev > env.rev) return true;
    if (!fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir, { recursive: true });
    }
    fs.writeFileSync(packagesEnvelopePath, JSON.stringify(env, null, 2), 'utf8');
    return true;
  } catch (err) {
    console.error('Error saving packages v2 file:', err);
    return false;
  }
}

export function handleUpload(payload: { filename: string; folder?: string; data: string }): { url: string; filename: string } {
  const folder = String(payload.folder || 'media').replace(/[^a-zA-Z0-9_-]/g, '') || 'media';
  const uploadsBase = path.join(uploadsDir, folder);
  if (!fs.existsSync(uploadsBase)) {
    fs.mkdirSync(uploadsBase, { recursive: true });
  }

  const cleanName = `${Date.now()}_${payload.filename.replace(/[^a-zA-Z0-9.-]/g, '_')}`;
  const targetFile = path.join(uploadsBase, cleanName);

  const rawData = payload.data;
  const matches = rawData.match(/^data:([A-Za-z-+\/]+);base64,(.+)$/);
  let buffer: Buffer;
  if (matches && matches.length === 3) {
    buffer = Buffer.from(matches[2], 'base64');
  } else {
    buffer = Buffer.from(rawData, 'base64');
  }

  fs.writeFileSync(targetFile, buffer);
  return {
    url: `/uploads/${folder}/${cleanName}`,
    filename: cleanName
  };
}
