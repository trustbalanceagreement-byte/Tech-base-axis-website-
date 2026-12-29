import "dotenv/config";
import express from "express";
import path from "path";
import fs from "fs";
import { 
  registerAdminSubscription,
  unregisterAdminSubscription,
  getRecentNotifications,
  type AdminNotificationEvent 
} from "./server/onesignalService.ts";
import {
  dispatchAdminNotification,
  getNotificationDeliveryStatusList,
  getSafeNotificationHealth
} from "./server/notificationOrchestrator.ts";
import {
  buildAdminCookieHeader,
  checkRateLimit,
  computeCsrfToken,
  createAdminSession,
  getClientIp,
  recordAuditLog,
  revokeSessionId,
  verifyAdminCredentials,
  verifyAdminRequest,
  verifyFirebaseAdminIdToken
} from "./server/adminSecurity.ts";
import {
  getVapidPublicKey,
  listAdminDevicesSanitized,
  registerAuthorizedAdminDevice,
  revokeAdminDevice
} from "./server/webPushService.ts";
import { processVerifyPayment } from "./server/verifyPayment.ts";
import { generateSitemapXml } from "./server/sitemapService.ts";
import { 
  handleCreateRazorpayOrder, 
  handleVerifyRazorpaySignature 
} from "./server/razorpayHelper.ts";
import { resolveInstagramMedia } from "./server/instagramMediaHelper.ts";
import { 
  handleSupabaseUploadStream,
  createSignedSupabaseUploadUrl, 
  syncProjectsToSupabase, 
  getProjectsFromSupabase,
  syncProjectCategoriesToSupabase,
  getProjectCategoriesFromSupabase,
  syncPackagesToSupabase,
  getPackagesFromSupabase,
  syncPackagesEnvelopeToSupabase,
  getPackagesEnvelopeFromSupabase
} from "./server/supabaseHelper.ts";
import {
  getActivityDashboard,
  recordActivityEvent,
  deleteActivityUser,
  getProjectCategoriesList,
  saveProjectCategoriesList,
  sanitizeProjectCategories,
  getPackagesEnvelope,
  savePackagesEnvelope,
  isPackagesEnvelope
} from "./server/activityHelper.ts";
import {
  getInquiriesList,
  saveInquiry,
  updateInquiry,
  deleteInquiry,
  purgeDummyInquiries,
  recordInquiryFromNotification
} from "./server/inquiryHelper.ts";
import {
  isKnownDummyOrTestInquiry,
  issueHumanChallenge,
  issueNotifyProofToken,
  stripBotGuardFields,
  validateHumanSubmission,
  verifyNotifyProofToken
} from "./server/botGuard.ts";
import {
  acknowledgeCredoConfirmation,
  deleteCredoConfirmation,
  ensureCredoHydrated,
  getCredoConfirmationsList,
  getSafeCredoIntegrationConfig,
  processCredoWebhook,
  pullMissedCredoConfirmations,
  updateCredoInternalNotes
} from "./server/credoPartnerService.ts";

const app = express();
app.use((req, res, next) => {
  const origin = String(req.headers.origin || '').trim();
  const isAllowed =
    !origin ||
    origin === 'https://www.tbaonline.online' ||
    origin === 'https://tbaonline.online' ||
    origin.endsWith('.run.app') ||
    origin.endsWith('.vercel.app') ||
    origin.startsWith('http://localhost:') ||
    origin.startsWith('http://127.0.0.1:');

  if (origin && isAllowed) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Credentials', 'true');
  } else {
    res.setHeader('Access-Control-Allow-Origin', '*');
  }
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-CSRF-Token, X-Credo-Signature-256');
  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }
  next();
});
app.use(express.json({
  limit: "200mb",
  verify: (req: any, _res, buf) => {
    if (Buffer.isBuffer(buf)) {
      req.rawBody = buf.toString("utf8");
    }
  }
}));
app.use(express.urlencoded({ limit: "200mb", extended: true }));

// Storage folders for uploads and data persistence
const uploadsDir = path.join(process.cwd(), "uploads");
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

const dataDir = path.join(process.cwd(), "data");
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}
const projectsFilePath = path.join(dataDir, "projects.json");
const packagesFilePath = path.join(dataDir, "packages.json");
const activityFilePath = path.join(dataDir, "user_activity.json");

// Static route for uploaded media
app.use("/uploads", express.static(uploadsDir));

// GET /api/inquiries - Scoped user plans (?plans=email) or admin-only full inquiries list
app.get("/api/inquiries", (req, res) => {
  try {
    res.setHeader("Cache-Control", "no-store");
    const planEmail = String(req.query?.plans || '').trim().toLowerCase();
    if (!planEmail) {
      const auth = verifyAdminRequest(req, { requireCsrf: false });
      if (!auth.ok) {
        return res.status(auth.status).json({ error: auth.error, inquiries: [], plans: [] });
      }
    }

    const inquiries = getInquiriesList();
    const mappedPlans = inquiries
      .filter((i: any) => i.planCategory || i.planDecision)
      .filter((i: any) => !planEmail || String(i.email || '').trim().toLowerCase() === planEmail)
      .map((i: any) => ({
        id: i.id,
        clientName: i.clientName,
        email: i.email,
        phone: i.phone,
        selectedPackage: i.selectedPackage,
        projectType: i.projectType,
        planCategory: i.planCategory,
        planTerm: i.planTerm,
        planDecision: i.planDecision,
        planStartAt: i.planStartAt,
        planEndAt: i.planEndAt,
        totalPrice: i.totalPrice,
        status: i.status
      }));

    if (planEmail) {
      return res.status(200).json({ success: true, plans: mappedPlans });
    }
    res.status(200).json({ success: true, inquiries, plans: mappedPlans });
  } catch (err: any) {
    console.error("Error fetching inquiries:", err);
    res.status(500).json({ error: "Failed to load inquiries", inquiries: [], plans: [] });
  }
});

// GET /api/human-challenge - Issue stateless signed math check for real human verification
app.get("/api/human-challenge", (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const ip = getClientIp(req);
  const limit = checkRateLimit(`challenge:${ip}`, 40, 60 * 1000);
  if (!limit.allowed) {
    res.setHeader("Retry-After", String(limit.retryAfterSec));
    return res.status(429).json({ error: "Too many requests. Please wait a moment." });
  }
  return res.status(200).json({ success: true, ...issueHumanChallenge() });
});

// POST /api/inquiries/purge-dummy - Admin-only cleanup of AI/demo/test records
app.post("/api/inquiries/purge-dummy", (req, res) => {
  const auth = verifyAdminRequest(req, { requireCsrf: false });
  if (!auth.ok) {
    return res.status(auth.status).json({ error: auth.error });
  }
  const result = purgeDummyInquiries();
  return res.status(200).json({
    success: true,
    removedCount: result.removedIds.length,
    removedIds: result.removedIds,
    remaining: result.remaining
  });
});

// POST /api/inquiries - Bot-protected client inquiry submission
app.post("/api/inquiries", (req, res) => {
  try {
    const payload = req.body;
    if (!payload || typeof payload !== "object") {
      return res.status(400).json({ error: "Invalid inquiry payload" });
    }
    const humanCheck = validateHumanSubmission(payload, req, {
      requireChallenge: true,
      requireEmail: true
    });
    if (!humanCheck.ok) {
      return res.status(humanCheck.status).json({ error: humanCheck.error, code: humanCheck.code });
    }
    const cleanPayload = stripBotGuardFields(payload);
    const result = saveInquiry(cleanPayload);
    const notifyProof = issueNotifyProofToken(
      String(result.id || cleanPayload.id || ""),
      String(cleanPayload.eventType || "contact_enquiry")
    );
    res.status(200).json({ ...result, _notifyProof: notifyProof });
  } catch (err: any) {
    console.error("Error saving inquiry:", err);
    res.status(500).json({ error: err?.message || "Failed to save inquiry" });
  }
});

// PUT /api/inquiries - Update inquiry status or notes (Admin only)
app.put("/api/inquiries", (req, res) => {
  const auth = verifyAdminRequest(req, { requireCsrf: false });
  if (!auth.ok) {
    return res.status(auth.status).json({ error: auth.error });
  }
  try {
    const { id, patch } = req.body || {};
    if (!id) {
      return res.status(400).json({ error: "Missing inquiry ID" });
    }
    const result = updateInquiry(id, patch || req.body);
    res.status(200).json(result);
  } catch (err: any) {
    console.error("Error updating inquiry:", err);
    res.status(500).json({ error: err?.message || "Failed to update inquiry" });
  }
});

// DELETE /api/inquiries - Remove an inquiry (Admin only)
app.delete("/api/inquiries", (req, res) => {
  const auth = verifyAdminRequest(req, { requireCsrf: false });
  if (!auth.ok) {
    return res.status(auth.status).json({ error: auth.error });
  }
  try {
    const id = (req.query.id || req.body?.id || "").toString();
    if (!id) {
      return res.status(400).json({ error: "Missing inquiry ID" });
    }
    const result = deleteInquiry(id);
    res.status(200).json(result);
  } catch (err: any) {
    console.error("Error deleting inquiry:", err);
    res.status(500).json({ error: err?.message || "Failed to delete inquiry" });
  }
});

// GET /api/activity - Real-time activity dashboard, online/offline presence & user directory
app.get("/api/activity", (_req, res) => {
  try {
    const data = getActivityDashboard();
    res.status(200).json(data);
  } catch (err: any) {
    console.error("Activity API error:", err);
    res.status(500).json({ error: "Failed to retrieve user activity" });
  }
});

// POST /api/activity/event - Record user signup, login, logout, or presence heartbeat
app.post("/api/activity/event", (req, res) => {
  try {
    let payload = req.body;
    if (typeof payload === "string") {
      try {
        payload = JSON.parse(payload);
      } catch (_) {}
    }

    const { email, userId } = payload || {};
    if (!email && !userId) {
      return res.status(400).json({ error: "Missing email or userId" });
    }

    const result = recordActivityEvent(payload);
    res.status(200).json(result);
  } catch (err: any) {
    console.error("Error logging activity event:", err);
    res.status(500).json({ error: "Failed to record activity event" });
  }
});

// DELETE /api/activity/user - Remove user from activity directory
app.delete("/api/activity/user", (req, res) => {
  try {
    const userKey = (req.query.user || req.body?.user || req.body?.email || req.body?.userId || "").toString().toLowerCase().trim();
    if (!userKey) {
      return res.status(400).json({ error: "Missing user key" });
    }
    const success = deleteActivityUser(userKey);
    if (success) {
      return res.status(200).json({ success: true });
    }
    res.status(404).json({ error: "User not found" });
  } catch (err: any) {
    console.error("Error deleting activity user:", err);
    res.status(500).json({ error: "Failed to delete user" });
  }
});

// GET /api/instagram-media?id=<shortcode> - Official Graph API inline video resolver
app.get("/api/instagram-media", async (req, res) => {
  res.setHeader("Cache-Control", "public, max-age=300");
  try {
    const id = String(req.query.id || "").trim();
    const result = await resolveInstagramMedia(id);
    return res.status(200).json(result);
  } catch {
    return res.status(200).json({ playable: false, configured: false });
  }
});

// GET /api/project-categories - Shared public project categories
app.get("/api/project-categories", async (_req, res) => {
  res.setHeader("Cache-Control", "no-store");
  try {
    const localCatsPath = path.join(dataDir, "project_categories.json");
    if (fs.existsSync(localCatsPath)) {
      return res.status(200).json({ success: true, categories: getProjectCategoriesList() });
    }
    const supaCats = await getProjectCategoriesFromSupabase();
    if (Array.isArray(supaCats)) {
      const cleanedSupa = sanitizeProjectCategories(supaCats);
      saveProjectCategoriesList(cleanedSupa);
      return res.status(200).json({ success: true, categories: cleanedSupa });
    }
    return res.status(200).json({ success: true, categories: getProjectCategoriesList() });
  } catch {
    return res.status(200).json({ success: true, categories: getProjectCategoriesList() });
  }
});

// POST /api/project-categories - Admin-authenticated save & cloud sync
app.post("/api/project-categories", async (req, res) => {
  const auth = verifyAdminRequest(req, { requireCsrf: true });
  if (!auth.ok) return res.status(auth.status).json({ error: auth.error });
  try {
    const rawList = Array.isArray(req.body) ? req.body : req.body?.categories;
    if (!Array.isArray(rawList)) {
      return res.status(400).json({ error: "Expected categories array." });
    }
    const saved = saveProjectCategoriesList(rawList);
    const cloudSynced = await syncProjectCategoriesToSupabase(saved);
    return res.status(200).json({ success: true, categories: saved, cloudSynced });
  } catch (err: any) {
    return res.status(400).json({ error: err?.message || "Invalid categories payload" });
  }
});

// GET /api/projects - Shared public projects list for all live visitors
app.get("/api/projects", async (_req, res) => {
  try {
    res.setHeader("Cache-Control", "no-store");
    // Always prefer the real Supabase Storage bucket so dev & production stay 100% synced
    const supaProjects = await getProjectsFromSupabase();
    if (Array.isArray(supaProjects)) {
      try {
        fs.writeFileSync(projectsFilePath, JSON.stringify(supaProjects, null, 2), "utf8");
      } catch (_) {}
      return res.status(200).json(supaProjects);
    }

    // Fallback to local cache only when Supabase is unreachable
    if (fs.existsSync(projectsFilePath)) {
      const raw = fs.readFileSync(projectsFilePath, "utf8");
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return res.status(200).json(parsed);
      }
    }

    return res.status(503).json({ error: "Cloud storage unavailable", cloudSynced: false });
  } catch (err: any) {
    console.error("Error reading projects:", err);
    res.status(503).json({ error: err?.message || "Cloud storage unavailable", cloudSynced: false });
  }
});

// POST /api/projects - Saves projects list from admin
app.post("/api/projects", async (req, res) => {
  try {
    const projects = req.body;
    if (Array.isArray(projects)) {
      fs.writeFileSync(projectsFilePath, JSON.stringify(projects, null, 2), "utf8");
      // Cloud persistence to Supabase bucket
      const cloudSynced = await syncProjectsToSupabase(projects).catch(() => false);
      return res.status(200).json({ success: true, count: projects.length, cloudSynced });
    }
    res.status(400).json({ error: "Expected an array of projects" });
  } catch (err: any) {
    console.error("Error saving projects:", err);
    res.status(500).json({ error: err?.message || "Failed to save projects" });
  }
});

// GET /api/packages-v2 - newest packages envelope { v, rev, packages } (local file vs Supabase copy)
app.get("/api/packages-v2", async (_req, res) => {
  try {
    const local = getPackagesEnvelope();
    const supa = await getPackagesEnvelopeFromSupabase();
    const best = local && supa ? (supa.rev > local.rev ? supa : local) : (local || supa || null);
    res.setHeader("Cache-Control", "no-store");
    return res.status(200).json(best);
  } catch (err) {
    console.error("Error reading packages v2:", err);
    return res.status(200).json(null);
  }
});

// POST /api/packages-v2 - saves the packages envelope from the admin console
app.post("/api/packages-v2", (req, res) => {
  try {
    const env = req.body;
    if (!isPackagesEnvelope(env)) {
      return res.status(400).json({ error: "Expected { v: 2, rev: number, packages: [] }" });
    }
    savePackagesEnvelope(env);
    syncPackagesEnvelopeToSupabase(env).catch(() => {});
    return res.status(200).json({ success: true, rev: env.rev, count: env.packages.length });
  } catch (err: any) {
    console.error("Error saving packages v2:", err);
    return res.status(500).json({ error: err?.message || "Failed to save packages" });
  }
});

// GET /api/packages - Shared public packages & pricing for all visitor phones & devices
app.get("/api/packages", async (_req, res) => {
  try {
    if (fs.existsSync(packagesFilePath)) {
      const raw = fs.readFileSync(packagesFilePath, "utf8");
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return res.status(200).json(parsed);
      }
    }

    // If local file is empty or missing, fetch from Supabase cloud storage bucket
    const supaPackages = await getPackagesFromSupabase();
    if (Array.isArray(supaPackages) && supaPackages.length > 0) {
      try {
        fs.writeFileSync(packagesFilePath, JSON.stringify(supaPackages, null, 2), "utf8");
      } catch (_) {}
      return res.status(200).json(supaPackages);
    }

    return res.status(200).json([]);
  } catch (err: any) {
    console.error("Error reading packages:", err);
    res.status(200).json([]);
  }
});

// POST /api/packages - Saves packages list from admin console
app.post("/api/packages", (req, res) => {
  try {
    const packages = req.body;
    if (Array.isArray(packages)) {
      fs.writeFileSync(packagesFilePath, JSON.stringify(packages, null, 2), "utf8");
      // Cloud persistence to Supabase bucket
      syncPackagesToSupabase(packages).catch(() => {});
      return res.status(200).json({ success: true, count: packages.length });
    }
    res.status(400).json({ error: "Expected an array of packages" });
  } catch (err: any) {
    console.error("Error saving packages:", err);
    res.status(500).json({ error: err?.message || "Failed to save packages" });
  }
});

// POST /api/supabase/upload - Direct stream upload to Supabase Storage Bucket ('Tech Base Axis Storege')
app.post("/api/supabase/upload", handleSupabaseUploadStream);

// POST /api/supabase/signed-upload-url - Generates single-use signed upload URL for direct browser -> Supabase upload
app.post("/api/supabase/signed-upload-url", async (req, res) => {
  try {
    const filename = String(req.body?.filename || `upload_${Date.now()}`);
    const folder = String(req.body?.folder || "videos");
    const contentType = String(req.body?.contentType || "application/octet-stream");
    const result = await createSignedSupabaseUploadUrl(filename, folder, contentType);
    return res.status(200).json({ success: true, ...result });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || "Failed to create signed upload URL" });
  }
});

// POST /api/upload-raw or /api/upload/raw - Ultra-fast raw binary stream upload for instant photo/video saving
app.post(["/api/upload-raw", "/api/upload/raw"], (req, res) => {
  try {
    const rawFilename = (req.query.filename as string) || (req.headers["x-filename"] as string) || `upload_${Date.now()}`;
    const rawFolder = (req.query.folder as string) || (req.headers["x-folder"] as string) || "media";
    const safeFilename = rawFilename.replace(/[^a-zA-Z0-9._-]/g, "_");
    const safeFolder = rawFolder.replace(/[^a-zA-Z0-9_-]/g, "");

    const folderDir = path.join(uploadsDir, safeFolder);
    if (!fs.existsSync(folderDir)) {
      fs.mkdirSync(folderDir, { recursive: true });
    }
    const targetPath = path.join(folderDir, safeFilename);
    const writeStream = fs.createWriteStream(targetPath);

    req.pipe(writeStream);

    writeStream.on("finish", () => {
      const publicUrl = `/uploads/${safeFolder}/${safeFilename}`;
      res.status(200).json({ success: true, url: publicUrl, filename: safeFilename });
    });

    writeStream.on("error", (err) => {
      console.error("Raw upload write error:", err);
      res.status(500).json({ error: err.message || "Failed to write raw stream" });
    });
  } catch (err: any) {
    console.error("Raw upload setup error:", err);
    res.status(500).json({ error: err?.message || "Failed to initiate upload stream" });
  }
});

// POST /api/upload - Reliable cloud upload endpoint for photos and videos
app.post("/api/upload", (req, res) => {
  try {
    const { filename, folder, data } = req.body;
    if (!filename || !data) {
      return res.status(400).json({ error: "Missing filename or data" });
    }

    const matches = data.match(/^data:([A-Za-z-+\/]+);base64,(.+)$/);
    let buffer: Buffer;
    if (matches && matches.length === 3) {
      buffer = Buffer.from(matches[2], "base64");
    } else {
      buffer = Buffer.from(data, "base64");
    }

    const safeFilename = filename.replace(/[^a-zA-Z0-9._-]/g, "_");
    let targetPath = path.join(uploadsDir, safeFilename);
    let publicUrl = `/uploads/${safeFilename}`;

    if (folder) {
      const safeFolder = folder.replace(/[^a-zA-Z0-9_-]/g, "");
      const folderDir = path.join(uploadsDir, safeFolder);
      if (!fs.existsSync(folderDir)) {
        fs.mkdirSync(folderDir, { recursive: true });
      }
      targetPath = path.join(folderDir, safeFilename);
      publicUrl = `/uploads/${safeFolder}/${safeFilename}`;
    }

    fs.writeFileSync(targetPath, buffer);
    res.status(200).json({ success: true, url: publicUrl, filename: safeFilename });
  } catch (err: any) {
    console.error("Upload error:", err);
    res.status(500).json({ error: err?.message || "Failed to process upload" });
  }
});

// Cloud Run health check endpoints
app.get(["/healthz", "/health"], (_req, res) => {
  res.status(200).send("OK");
});

const PORT = process.env.PORT ? parseInt(process.env.PORT, 10) : 3000;

// Dynamic automated sitemap.xml for Google, Bing, and search engine crawlers
app.get("/sitemap.xml", (req, res) => {
  const prebuiltSitemap = path.join(process.cwd(), "dist", "sitemap.xml");
  res.setHeader("Content-Type", "application/xml; charset=utf-8");
  res.setHeader("Cache-Control", "public, max-age=3600, s-maxage=86400");
  if (fs.existsSync(prebuiltSitemap)) {
    return res.status(200).send(fs.readFileSync(prebuiltSitemap, "utf-8"));
  }
  const host = req.get("host");
  const protocol = req.protocol === "https" || req.get("x-forwarded-proto") === "https" ? "https" : "http";
  const baseUrl = host ? `${protocol}://${host}` : "https://www.tbaonline.online";
  return res.status(200).send(generateSitemapXml(baseUrl));
});

// Automated robots.txt route
app.get("/robots.txt", (req, res) => {
  const host = req.get("host");
  const protocol = req.protocol === "https" || req.get("x-forwarded-proto") === "https" ? "https" : "http";
  const baseUrl = host ? `${protocol}://${host}` : "https://www.tbaonline.online";

  const robots = `# Tech Base Axis (TECH BASE AXIS / TBA) - Crawler & Indexing Policy
# Canonical Website: https://www.tbaonline.online

User-agent: *
Allow: /
Disallow: /admin
Disallow: /api/

User-agent: Googlebot
Allow: /
Disallow: /admin
Disallow: /api/

User-agent: Googlebot-Image
Allow: /
Allow: /bikram-ghosh.jpg
Allow: /bikram-ghosh-lead-architect-kolkata.webp
Allow: /tab_logo.png
Allow: /tab_logo.webp
Allow: /og-image.jpg
Allow: /assets/
Disallow: /admin
Disallow: /api/

User-agent: Bingbot
Allow: /
Disallow: /admin
Disallow: /api/

User-agent: Applebot
Allow: /
Disallow: /admin
Disallow: /api/

User-agent: Applebot-Extended
Allow: /
Disallow: /admin
Disallow: /api/

User-agent: GPTBot
Allow: /
Disallow: /admin
Disallow: /api/

User-agent: ChatGPT-User
Allow: /
Disallow: /admin
Disallow: /api/

User-agent: OAI-SearchBot
Allow: /
Disallow: /admin
Disallow: /api/

User-agent: ClaudeBot
Allow: /
Disallow: /admin
Disallow: /api/

User-agent: Claude-SearchBot
Allow: /
Disallow: /admin
Disallow: /api/

User-agent: Claude-User
Allow: /
Disallow: /admin
Disallow: /api/

User-agent: PerplexityBot
Allow: /
Disallow: /admin
Disallow: /api/

User-agent: Perplexity-User
Allow: /
Disallow: /admin
Disallow: /api/

User-agent: Google-Extended
Allow: /
Disallow: /admin
Disallow: /api/

Sitemap: ${baseUrl}/sitemap.xml
`;
  res.setHeader("Content-Type", "text/plain; charset=utf-8");
  res.setHeader("Cache-Control", "public, max-age=86400");
  res.status(200).send(robots);
});

// Health check endpoint for Cloud Run and container probes
app.get("/api/health", (_req, res) => {
  res.status(200).json({ 
    status: "ok", 
    ...getSafeNotificationHealth()
  });
});

// Diagnostic check (Safe: never prints secrets or tokens)
app.get("/api/notification-status", (_req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.status(200).json(getSafeNotificationHealth());
});

// Admin Session Authentication & CSRF Token Endpoints
app.get("/api/admin/session", (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const auth = verifyAdminRequest(req, { requireCsrf: false });
  if (!auth.ok) {
    return res.status(auth.status).json({ authenticated: false, error: auth.error });
  }
  return res.status(200).json({
    authenticated: true,
    email: auth.session.email,
    deviceId: auth.session.deviceId,
    csrfToken: computeCsrfToken(auth.session.sid),
    expiresAt: auth.session.exp
  });
});

app.post("/api/admin/session", async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const ip = getClientIp(req);
  const limit = checkRateLimit(`admin_login:${ip}`, 15, 15 * 60 * 1000);
  if (!limit.allowed) {
    res.setHeader("Retry-After", String(limit.retryAfterSec));
    return res.status(429).json({ error: "Too many authentication attempts. Try again later." });
  }

  try {
    const { email, password, firebaseIdToken, deviceId } = req.body || {};
    let verifiedEmail: string | undefined;

    if (firebaseIdToken) {
      const fb = await verifyFirebaseAdminIdToken(firebaseIdToken);
      if (fb.ok && fb.email) verifiedEmail = fb.email;
    }

    if (!verifiedEmail && email && password) {
      const cred = await verifyAdminCredentials(email, password);
      if (cred.ok && cred.email) {
        verifiedEmail = cred.email;
      } else {
        recordAuditLog({
          action: "admin_login",
          actorEmail: String(email || "").toLowerCase(),
          status: "denied",
          detail: cred.error
        });
        return res.status(401).json({ error: cred.error || "Invalid administrator credentials." });
      }
    }

    if (!verifiedEmail) {
      return res.status(401).json({ error: "Valid administrator credentials or Firebase token required." });
    }

    const { token, csrfToken, session } = createAdminSession(verifiedEmail, deviceId);
    res.setHeader("Set-Cookie", buildAdminCookieHeader(token, req, false));

    recordAuditLog({
      action: "admin_login",
      actorEmail: session.email,
      deviceId: session.deviceId,
      status: "success"
    });

    return res.status(200).json({
      authenticated: true,
      email: session.email,
      deviceId: session.deviceId,
      csrfToken,
      sessionToken: token,
      expiresAt: session.exp
    });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || "Admin session error" });
  }
});

app.post("/api/admin/logout", (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const auth = verifyAdminRequest(req, { requireCsrf: false });
  const { deviceId, endpoint, onesignalSubscriptionId } = req.body || {};
  if (auth.ok) {
    revokeSessionId(auth.session.sid, auth.session.exp);
    revokeAdminDevice({
      sessionId: auth.session.sid,
      deviceId: deviceId || auth.session.deviceId,
      endpoint,
      onesignalSubscriptionId
    });
    if (onesignalSubscriptionId) unregisterAdminSubscription(onesignalSubscriptionId);
    recordAuditLog({
      action: "admin_logout",
      actorEmail: auth.session.email,
      deviceId: deviceId || auth.session.deviceId,
      status: "success"
    });
  }
  res.setHeader("Set-Cookie", buildAdminCookieHeader("", req, true));
  return res.status(200).json({ success: true, loggedOut: true });
});

app.get("/api/admin/vapid-public-key", (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const auth = verifyAdminRequest(req, { requireCsrf: false });
  if (!auth.ok) return res.status(auth.status).json({ error: auth.error });
  return res.status(200).json({ publicKey: getVapidPublicKey() });
});

app.get("/api/admin/devices", (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const auth = verifyAdminRequest(req, { requireCsrf: false });
  if (!auth.ok) return res.status(auth.status).json({ error: auth.error });
  return res.status(200).json({ success: true, devices: listAdminDevicesSanitized() });
});

app.delete("/api/admin/devices", (req, res) => {
  const auth = verifyAdminRequest(req, { requireCsrf: true });
  if (!auth.ok) return res.status(auth.status).json({ error: auth.error });
  const deviceId = String(req.query?.deviceId || req.body?.deviceId || "").trim();
  if (!deviceId) return res.status(400).json({ error: "Missing deviceId" });
  const revoked = revokeAdminDevice({ deviceId });
  recordAuditLog({
    action: "admin_device_removed",
    actorEmail: auth.session.email,
    deviceId,
    status: "success"
  });
  return res.status(200).json({ success: true, revoked });
});

app.post("/api/admin/test-notification", async (req, res) => {
  const auth = verifyAdminRequest(req, { requireCsrf: true });
  if (!auth.ok) return res.status(auth.status).json({ error: auth.error });
  try {
    const result = await dispatchAdminNotification({
      eventType: req.body?.eventType || "contact_enquiry",
      clientName: req.body?.clientName || "TEST ALERT",
      email: req.body?.email || auth.session.email,
      subject: req.body?.subject || "Test notification from Admin panel",
      message: req.body?.message || "Verified secure admin notification test across Telegram and authorized admin devices.",
      idempotencyKey: `test:${Date.now()}`,
      timestamp: new Date().toISOString()
    });
    return res.status(200).json(result);
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || "Test alert error" });
  }
});

// GET /api/notifications/recent - Admin-authenticated ONLY (never exposes private customer info publicly)
app.get("/api/notifications/recent", (req, res) => {
  const auth = verifyAdminRequest(req, { requireCsrf: false });
  if (!auth.ok) {
    return res.status(auth.status).json({ error: auth.error, notifications: [] });
  }
  try {
    const list = getRecentNotifications();
    res.setHeader("Cache-Control", "no-store");
    res.status(200).json({ success: true, notifications: list });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Failed to load recent notifications", notifications: [] });
  }
});

// GET /api/notifications/status - Admin-authenticated delivery tracking ledger
app.get("/api/notifications/status", (req, res) => {
  const auth = verifyAdminRequest(req, { requireCsrf: false });
  if (!auth.ok) {
    return res.status(auth.status).json({ error: auth.error });
  }
  res.setHeader("Cache-Control", "no-store");
  res.status(200).json({ success: true, events: getNotificationDeliveryStatusList() });
});

// POST /api/notify-booking (Legacy alias routed through bot-protected validated orchestrator)
app.post("/api/notify-booking", async (req, res) => {
  const ip = getClientIp(req);
  const limit = checkRateLimit(`notify:${ip}`, 10, 60 * 1000);
  if (!limit.allowed) {
    res.setHeader("Retry-After", String(limit.retryAfterSec));
    return res.status(429).json({ error: "Too many requests" });
  }
  try {
    const payload: any = req.body;
    const proofRef = payload?.bookingId || payload?.appointmentId || payload?.inquiryId || payload?.clientId;
    const hasValidProof = verifyNotifyProofToken(payload?._notifyProof, proofRef ? String(proofRef) : undefined);
    if (!hasValidProof) {
      const humanCheck = validateHumanSubmission(payload, req, {
        requireChallenge: true,
        requireEmail: true
      });
      if (!humanCheck.ok) {
        return res.status(humanCheck.status).json({ error: humanCheck.error, code: humanCheck.code });
      }
    }
    const result = await dispatchAdminNotification({
      ...stripBotGuardFields(payload),
      eventType: payload.eventType || "inquiry_message"
    });
    res.status(200).json(result);
  } catch (error: any) {
    res.status(500).json({ error: error?.message || "Internal server error" });
  }
});

// POST/DELETE /api/register-admin-device
// Admin-authenticated + CSRF-protected device & push subscription registration/revocation
app.post("/api/register-admin-device", (req, res) => {
  const auth = verifyAdminRequest(req, { requireCsrf: true });
  if (!auth.ok) {
    recordAuditLog({ action: "register_admin_device", status: "denied", detail: auth.error });
    return res.status(auth.status).json({ error: auth.error });
  }
  const { subscriptionId, pushSubscription, deviceId } = req.body || {};
  if (!subscriptionId && !pushSubscription?.endpoint) {
    return res.status(400).json({ error: "Missing pushSubscription or subscriptionId" });
  }
  const device = registerAuthorizedAdminDevice(auth.session, {
    deviceId: deviceId || auth.session.deviceId,
    pushSubscription: pushSubscription || null,
    onesignalSubscriptionId: subscriptionId || null,
    userAgent: String(req.headers?.["user-agent"] || "")
  });
  if (subscriptionId) registerAdminSubscription(subscriptionId);
  recordAuditLog({
    action: "register_admin_device",
    actorEmail: auth.session.email,
    deviceId: device.deviceId,
    status: "success"
  });
  return res.status(200).json({
    success: true,
    deviceId: device.deviceId,
    approved: device.approved,
    active: device.active
  });
});

app.delete("/api/register-admin-device", (req, res) => {
  const auth = verifyAdminRequest(req, { requireCsrf: true });
  if (!auth.ok) return res.status(auth.status).json({ error: auth.error });
  const { subscriptionId, endpoint, deviceId } = req.body || {};
  const revoked = revokeAdminDevice({
    deviceId: deviceId || auth.session.deviceId,
    sessionId: auth.session.sid,
    endpoint,
    onesignalSubscriptionId: subscriptionId
  });
  if (subscriptionId) unregisterAdminSubscription(subscriptionId);
  recordAuditLog({
    action: "revoke_admin_device",
    actorEmail: auth.session.email,
    deviceId: deviceId || auth.session.deviceId,
    status: "success"
  });
  return res.status(200).json({ success: true, revoked });
});

// POST /api/notify-admin
// Central server-side handler for all supported business events (rate-limited, bot-protected, validated, idempotent)
app.post("/api/notify-admin", async (req, res) => {
  const ip = getClientIp(req);
  const limit = checkRateLimit(`notify:${ip}`, 15, 60 * 1000);
  if (!limit.allowed) {
    res.setHeader("Retry-After", String(limit.retryAfterSec));
    return res.status(429).json({ error: "Too many notification requests. Please wait." });
  }
  try {
    const eventData = req.body;
    if (!eventData || typeof eventData !== "object") {
      return res.status(400).json({ error: "Missing notification payload" });
    }
    if (isKnownDummyOrTestInquiry(eventData)) {
      return res.status(400).json({ error: "Test or demo notifications are blocked." });
    }
    const evType = String(eventData.eventType || "").trim();
    const isSignupEvent = evType === "account_created" || evType === "user_signup";
    const isBookingEvent = !isSignupEvent && evType !== "credo_technology_booking";

    if (isSignupEvent) {
      const signupCheck = validateHumanSubmission(eventData, req, {
        requireChallenge: false,
        requireEmail: true,
        maxPerIpPer10Min: 5,
        maxPerEmailPerHour: 2
      });
      if (!signupCheck.ok) {
        return res.status(signupCheck.status).json({ error: signupCheck.error });
      }
    } else if (isBookingEvent) {
      const proofRef =
        eventData.bookingId ||
        eventData.appointmentId ||
        eventData.quoteId ||
        eventData.enquiryId ||
        eventData.inquiryId ||
        eventData.clientId ||
        eventData.eventId;
      const hasValidProof = verifyNotifyProofToken(
        eventData._notifyProof,
        proofRef ? String(proofRef) : undefined
      );
      if (!hasValidProof) {
        const humanCheck = validateHumanSubmission(eventData, req, {
          requireChallenge: true,
          requireEmail: true
        });
        if (!humanCheck.ok) {
          return res.status(humanCheck.status).json({ error: humanCheck.error, code: humanCheck.code });
        }
      }
    }
    const result = await dispatchAdminNotification(stripBotGuardFields(eventData));
    res.status(200).json(result);
  } catch (error: any) {
    const isValidation = /Unsupported|requires|must be/i.test(error?.message || "");
    res.status(isValidation ? 400 : 500).json({ error: error?.message || "Internal server error" });
  }
});

// STEP 1: Backend Create Order (Razorpay Standard Checkout)
app.post("/api/create-order", async (req, res) => {
  try {
    const result = await handleCreateRazorpayOrder(req.body);
    if (!result.success) {
      return res.status(result.statusCode).json({ error: result.error });
    }
    return res.status(result.statusCode).json(result.data);
  } catch (error: any) {
    return res.status(500).json({ error: error?.message || "Internal server error while creating order" });
  }
});

// STEP 3: Backend Verify Payment Signature (Razorpay & Webhooks)
// Only triggers notification AFTER successful backend validation (idempotent)
app.post("/api/verify-payment", async (req, res) => {
  const result = await processVerifyPayment(req.body, {
    sendAdminOneSignalNotification: dispatchAdminNotification,
    handleVerifyRazorpaySignature
  });
  return res.status(result.status).json(result.body);
});

// ============================================================================
// CREDO TECH PARTNER INTEGRATION (STRICT ONE-WAY TECHNOLOGY-ONLY)
// ============================================================================
app.post("/api/credo-webhook", async (req, res) => {
  const ip = getClientIp(req);
  const limit = checkRateLimit(`credo_webhook:${ip}`, 120, 60 * 1000);
  if (!limit.allowed) {
    res.setHeader("Retry-After", String(limit.retryAfterSec));
    return res.status(429).json({ ok: false, error: "Too many webhook requests." });
  }

  const rawBody =
    typeof (req as any).rawBody === "string"
      ? (req as any).rawBody
      : typeof req.body === "string"
      ? req.body
      : JSON.stringify(req.body || {});

  const result = await processCredoWebhook({
    rawBody,
    parsedBody: req.body,
    signatureHeader: req.headers["x-credo-signature-256"],
    onNewConfirmation: async (conf) => {
      await dispatchAdminNotification({
        eventType: "credo_technology_booking",
        idempotencyKey: `credo_technology_booking:${conf.confirmationCode}`,
        eventId: conf.confirmationCode,
        bookingId: conf.confirmationCode,
        clientName: conf.client.name,
        email: conf.client.email,
        phone: conf.client.phone,
        company: conf.client.companyOrRole || conf.sourcePlatform,
        packageName: conf.package.packageName,
        service: conf.package.service,
        budgetRange: conf.package.budget,
        packagePrice: conf.package.estimatedValueInr,
        details: `[Credo Tech • ${conf.confirmationCode}] ${conf.package.notes || conf.package.service}${conf.client.location ? ` (${conf.client.location})` : ""}`,
        timestamp: conf.confirmedAt
      }).catch(() => {});
    }
  });

  return res.status(result.status).json(result.body);
});

app.get("/api/admin/credo/confirmations", async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const auth = verifyAdminRequest(req, { requireCsrf: false });
  if (!auth.ok) return res.status(auth.status).json({ error: auth.error });
  await ensureCredoHydrated();
  return res.status(200).json({
    success: true,
    confirmations: getCredoConfirmationsList(),
    config: getSafeCredoIntegrationConfig()
  });
});

app.post("/api/admin/credo/sync", async (req, res) => {
  const auth = verifyAdminRequest(req, { requireCsrf: true });
  if (!auth.ok) return res.status(auth.status).json({ error: auth.error });
  const result = await pullMissedCredoConfirmations(auth.session.email);
  return res.status(result.status).json(result);
});

app.post("/api/admin/credo/acknowledge", async (req, res) => {
  const auth = verifyAdminRequest(req, { requireCsrf: true });
  if (!auth.ok) return res.status(auth.status).json({ error: auth.error });
  const { confirmationCode, status, note } = req.body || {};
  const result = await acknowledgeCredoConfirmation({
    confirmationCode,
    status,
    note,
    actorEmail: auth.session.email
  });
  return res.status(result.status).json(result);
});

app.put("/api/admin/credo/notes", async (req, res) => {
  const auth = verifyAdminRequest(req, { requireCsrf: true });
  if (!auth.ok) return res.status(auth.status).json({ error: auth.error });
  const { confirmationCode, internalNotes } = req.body || {};
  const result = await updateCredoInternalNotes(confirmationCode, internalNotes || "", auth.session.email);
  return res.status(result.ok ? 200 : 400).json(result);
});

app.delete("/api/admin/credo/confirmations", async (req, res) => {
  const auth = verifyAdminRequest(req, { requireCsrf: true });
  if (!auth.ok) return res.status(auth.status).json({ error: auth.error });
  const code = String(req.query?.confirmationCode || req.body?.confirmationCode || "").trim();
  const result = await deleteCredoConfirmation(code, auth.session.email);
  return res.status(result.ok ? 200 : 404).json(result);
});

// Ensure any unhandled API request returns JSON rather than HTML
app.all("/api/*", (_req, res) => {
  res.setHeader("X-Robots-Tag", "noindex, nofollow");
  res.status(404).json({ error: "API endpoint not found" });
});

// Serve compiled static assets from dist
const distPath = path.join(process.cwd(), "dist");
app.use(express.static(distPath));

const PRERENDERED_ROUTES = new Set(["projects", "packages", "contact", "privacy", "terms"]);

// For SPA & prerendered route serving, serve route-specific metadata HTML when available
app.get("*", (req, res) => {
  const cleanPath = req.path.replace(/^\/+|\/+$/g, "").toLowerCase();
  if (cleanPath === "admin") {
    res.setHeader("X-Robots-Tag", "noindex, nofollow");
    return res.sendFile(path.join(distPath, "index.html"));
  }
  if (PRERENDERED_ROUTES.has(cleanPath)) {
    const routeHtml = path.join(distPath, cleanPath, "index.html");
    if (fs.existsSync(routeHtml)) {
      return res.sendFile(routeHtml);
    }
  }
  if (!cleanPath) {
    return res.sendFile(path.join(distPath, "index.html"));
  }
  const notFoundHtml = path.join(distPath, "404.html");
  if (fs.existsSync(notFoundHtml)) {
    res.setHeader("X-Robots-Tag", "noindex, follow");
    return res.status(404).sendFile(notFoundHtml);
  }
  return res.sendFile(path.join(distPath, "index.html"));
});

app.listen(PORT, "0.0.0.0", () => {
  console.log(`Application server running on http://0.0.0.0:${PORT}`);
});
