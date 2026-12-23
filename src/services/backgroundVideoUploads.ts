import { uploadMediaToCloud } from './mediaStorageService';

export interface ActiveVideoUploadStatus {
  projectId: string;
  percent: number;
  state: 'running' | 'error';
  error?: string;
}

export interface VideoUploadSession {
  file: File;
  localPreviewUrl: string;
  promise: Promise<any>;
  boundProjectId: string | null;
  result?: any;
  error?: string;
  lastPercent: number;
}

const sessionBlobUrls = new Set<string>();
const activeStatuses: Record<string, ActiveVideoUploadStatus> = {};
const listeners = new Set<(statuses: Record<string, ActiveVideoUploadStatus>) => void>();

let beforeUnloadAttached = false;
let completionHandler: ((projectId: string, cloudResult: any, fileName: string) => void) | null = null;
let failureHandler: ((projectId: string, errorMessage: string) => void) | null = null;

function notify() {
  const snapshot = { ...activeStatuses };
  listeners.forEach((fn) => {
    try {
      fn(snapshot);
    } catch (_) {}
  });
  syncBeforeUnloadGuard();
}

function handleBeforeUnload(e: BeforeUnloadEvent) {
  e.preventDefault();
  e.returnValue = '';
}

function syncBeforeUnloadGuard() {
  if (typeof window === 'undefined') return;
  const hasRunning = Object.keys(activeStatuses).some((id) => activeStatuses[id]?.state === 'running');
  if (hasRunning && !beforeUnloadAttached) {
    window.addEventListener('beforeunload', handleBeforeUnload);
    beforeUnloadAttached = true;
  } else if (!hasRunning && beforeUnloadAttached) {
    window.removeEventListener('beforeunload', handleBeforeUnload);
    beforeUnloadAttached = false;
  }
}

export function registerSessionBlobUrl(url?: string): void {
  if (url && url.startsWith('blob:')) {
    sessionBlobUrls.add(url);
  }
}

export function isLiveSessionBlobUrl(url?: string): boolean {
  return Boolean(url && url.startsWith('blob:') && sessionBlobUrls.has(url));
}

export function configureBackgroundUploadHandlers(handlers: {
  onComplete: (projectId: string, cloudResult: any, fileName: string) => void;
  onError?: (projectId: string, errorMessage: string) => void;
}): void {
  completionHandler = handlers.onComplete;
  failureHandler = handlers.onError || null;
}

export function subscribeBackgroundVideoUploads(
  listener: (statuses: Record<string, ActiveVideoUploadStatus>) => void
): () => void {
  listeners.add(listener);
  listener({ ...activeStatuses });
  return () => {
    listeners.delete(listener);
  };
}

export function getBackgroundVideoUploadStatus(projectId: string): ActiveVideoUploadStatus | undefined {
  return activeStatuses[projectId];
}

export function clearBackgroundVideoUploadStatus(projectId: string): void {
  if (activeStatuses[projectId]) {
    delete activeStatuses[projectId];
    notify();
  }
}

/**
 * Starts a direct-to-Supabase video upload immediately in the background.
 * Survives modal closes and route/tab switches (Admin -> Projects) so uploads NEVER get dropped.
 */
export function startBackgroundVideoUpload(
  file: File,
  localPreviewUrl: string,
  projectIdHint: string,
  onModalProgress?: (percent: number) => void,
  onModalSuccess?: (result: any) => void,
  onModalError?: (message: string) => void
): VideoUploadSession {
  registerSessionBlobUrl(localPreviewUrl);

  const session: VideoUploadSession = {
    file,
    localPreviewUrl,
    promise: Promise.resolve(null),
    boundProjectId: null,
    lastPercent: 0
  };

  session.promise = uploadMediaToCloud(file, {
    folder: 'videos',
    projectId: projectIdHint || 'proj-media',
    onProgress: (info) => {
      session.lastPercent = info.percent;
      if (onModalProgress) onModalProgress(info.percent);
      if (session.boundProjectId) {
        const pid = session.boundProjectId;
        if (activeStatuses[pid]?.state !== 'error') {
          activeStatuses[pid] = { projectId: pid, percent: info.percent, state: 'running' };
          notify();
        }
      }
    }
  })
    .then((result) => {
      if (result && result.url && !result.url.startsWith('blob:')) {
        session.result = result;
        if (onModalSuccess) onModalSuccess(result);
      }
      return result;
    })
    .catch((err: any) => {
      const msg = String(err?.message || '').trim() || 'Cloud upload failed.';
      session.error = msg;
      console.warn('[Background Video Upload] Notice:', msg);
      if (onModalError) onModalError(msg);
      return null;
    });

  return session;
}

/**
 * Binds an already-running upload session to a published project ID.
 * When the Supabase upload finishes (even after leaving the Admin tab),
 * it automatically invokes the global App handler to persist the permanent Supabase CDN URL.
 */
export function bindVideoUploadToProject(projectId: string, session: VideoUploadSession): void {
  session.boundProjectId = projectId;
  activeStatuses[projectId] = {
    projectId,
    percent: session.lastPercent || 0,
    state: 'running'
  };
  notify();

  const finalize = async () => {
    let cloudRes = session.result || (await session.promise);

    // One clean retry if the first attempt had a transient network error (never retry hard size/mime rejections)
    if ((!cloudRes || !cloudRes.url || cloudRes.url.startsWith('blob:')) && session.file) {
      const isHardReject = /exceeded the maximum allowed size|payload too large|entity too large|mime type.*not supported|file size|quota/i.test(
        session.error || ''
      );
      if (!isHardReject) {
        try {
          cloudRes = await uploadMediaToCloud(session.file, {
            folder: 'videos',
            projectId,
            onProgress: (info) => {
              session.lastPercent = info.percent;
              activeStatuses[projectId] = { projectId, percent: info.percent, state: 'running' };
              notify();
            }
          });
        } catch (retryErr: any) {
          session.error = retryErr?.message || session.error;
        }
      }
    }

    if (cloudRes && cloudRes.url && !cloudRes.url.startsWith('blob:')) {
      session.result = cloudRes;
      delete activeStatuses[projectId];
      notify();
      if (completionHandler) {
        completionHandler(projectId, cloudRes, session.file?.name || 'video.mp4');
      }
      return;
    }

    const errMsg =
      session.error ||
      'Video upload failed. Please edit the project and re-upload (max 50 MB on Supabase Free plan).';
    activeStatuses[projectId] = { projectId, percent: 0, state: 'error', error: errMsg };
    notify();
    if (failureHandler) {
      failureHandler(projectId, errMsg);
    }
  };

  void finalize();
}
