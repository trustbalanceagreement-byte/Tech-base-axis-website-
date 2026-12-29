import { createClient } from '@supabase/supabase-js';

// Supabase Project Credentials
export const SUPABASE_PROJECT_ID = 'httjpsskqtgjtmjgrjgs';
export const SUPABASE_URL = 
  import.meta.env.VITE_SUPABASE_URL || 
  `https://${SUPABASE_PROJECT_ID}.supabase.co`;

export const SUPABASE_ANON_KEY = 
  import.meta.env.VITE_SUPABASE_ANON_KEY || 
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imh0dGpwc3NrcXRnanRtamdyamdzIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTE3MTUzNzgsImV4cCI6MjEwNzI5MTM3OH0.eVOKyUCewMVfjxd7ACwu1GnsnL4ZK2NrKhyw7VAm0Fw';

const rawServiceKey = String(import.meta.env.VITE_SUPABASE_SERVICE_ROLE_KEY || '').trim();
export const SUPABASE_SERVICE_ROLE_KEY = rawServiceKey.replace(/^bearer\s+/i, '').trim();
export const HAS_SUPABASE_ADMIN_KEY = Boolean(
  SUPABASE_SERVICE_ROLE_KEY &&
  (SUPABASE_SERVICE_ROLE_KEY.split('.').length === 3 || SUPABASE_SERVICE_ROLE_KEY.startsWith('sb_secret_'))
);

export const SUPABASE_STORAGE_BUCKET = 'Tech Base Axis Storege';

/**
 * Initialized Supabase client for client-side public reads
 */
export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true
  }
});

/**
 * Direct Privileged Client when VITE_SUPABASE_SERVICE_ROLE_KEY is explicitly configured;
 * otherwise reuses the public anon client so initialization never fails.
 */
export const supabaseAdmin = HAS_SUPABASE_ADMIN_KEY
  ? createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
      auth: {
        persistSession: false,
        autoRefreshToken: false
      }
    })
  : supabase;

export interface SupabaseUploadResult {
  url: string;
  fullPath: string;
  filename: string;
  bucket: string;
  provider: 'supabase';
}

export interface SupabaseUploadOptions {
  folder?: string;
  filename?: string;
  projectId?: string;
  contentType?: string;
  onProgress?: (percent: number) => void;
}

/**
 * Fast direct binary PUT straight to Supabase's signed upload URL using XMLHttpRequest.
 * Gives full native browser upload speed, bypasses Vercel's 4.5MB limit, and reports live %.
 */
function putFileToSignedUrl(
  signedUrl: string,
  file: File | Blob,
  contentType: string,
  onProgress?: (percent: number) => void
): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', signedUrl, true);
    xhr.setRequestHeader('Content-Type', contentType);
    xhr.setRequestHeader('x-upsert', 'true');
    xhr.setRequestHeader('cache-control', 'max-age=3600');

    xhr.upload.onprogress = (evt) => {
      if (evt.lengthComputable && evt.total > 0 && onProgress) {
        onProgress(Math.min(99, Math.round((evt.loaded / evt.total) * 100)));
      }
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        if (onProgress) onProgress(100);
        resolve();
        return;
      }
      let message = `HTTP ${xhr.status}`;
      try {
        const parsed = JSON.parse(xhr.responseText || '{}');
        if (parsed?.message || parsed?.error) {
          message = String(parsed.message || parsed.error);
        }
      } catch (_) {}
      reject(new Error(message));
    };

    xhr.onerror = () => reject(new Error('Network error during direct cloud upload'));
    xhr.onabort = () => reject(new Error('Upload canceled'));
    xhr.send(file);
  });
}

/**
 * Uploads a file (photo or video) directly to the Supabase Storage Bucket.
 * Automatically obtains the public global CDN URL so everyone worldwide can view it.
 * Uses direct client-to-cloud upload so it works 100% on Custom Domains, Vercel, Netlify, and GitHub deploys.
 */
export async function uploadFileToSupabase(
  file: File | Blob,
  options: SupabaseUploadOptions = {}
): Promise<SupabaseUploadResult> {
  const folder = options.folder || (file.type.startsWith('video/') ? 'videos' : 'images');
  const originalName = (file as File).name || `upload_${Date.now()}`;
  const sanitized = originalName.replace(/[^a-zA-Z0-9.-]/g, '_');
  const filename = options.filename || `${Date.now()}_${sanitized}`;
  const filePath = `${folder}/${filename}`;
  const contentType = options.contentType || file.type || (folder === 'videos' ? 'video/mp4' : 'image/jpeg');

  let lastSupabaseError = '';

  // 1. PRIMARY: Direct Browser -> Supabase Storage upload via single-use Signed Upload URL.
  // Bypasses Vercel's 4.5MB body limit AND Supabase anon RLS without exposing service_role key.
  try {
    const signRes = await fetch('/api/supabase/signed-upload-url', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ filename, folder, contentType })
    });

    if (signRes.ok) {
      const signData = await signRes.json();
      if (signData && signData.signedUrl && signData.path && signData.publicUrl && signData.bucket) {
        try {
          await putFileToSignedUrl(signData.signedUrl, file, contentType, options.onProgress);
          return {
            url: signData.publicUrl,
            fullPath: `${signData.bucket}/${signData.path}`,
            filename: signData.filename || filename,
            bucket: signData.bucket,
            provider: 'supabase'
          };
        } catch (xhrErr: any) {
          const xhrMsg = xhrErr?.message || String(xhrErr);
          const isSizeOrMimeError = /exceeded the maximum allowed size|payload too large|entity too large|mime type.*not supported|file size|quota/i.test(xhrMsg);
          if (isSizeOrMimeError) {
            lastSupabaseError = xhrMsg;
          } else if (signData.token) {
            // Secondary signed-URL transport using Supabase JS SDK
            const { error: signedErr } = await supabase.storage
              .from(signData.bucket)
              .uploadToSignedUrl(signData.path, signData.token, file, {
                contentType,
                upsert: true
              });
            if (!signedErr) {
              if (options.onProgress) options.onProgress(100);
              return {
                url: signData.publicUrl,
                fullPath: `${signData.bucket}/${signData.path}`,
                filename: signData.filename || filename,
                bucket: signData.bucket,
                provider: 'supabase'
              };
            }
            lastSupabaseError = signedErr.message || xhrMsg;
          } else {
            lastSupabaseError = xhrMsg;
          }
          console.warn('[Signed Supabase Upload] Notice:', lastSupabaseError);
        }
      } else {
        lastSupabaseError = 'Server returned incomplete signed upload details.';
      }
    } else {
      const errJson = await signRes.json().catch(() => null);
      lastSupabaseError = errJson?.error || `Signed upload URL request failed (HTTP ${signRes.status})`;
      console.warn('[Signed Supabase Upload] Token request notice:', lastSupabaseError);
    }
  } catch (signedFlowErr: any) {
    lastSupabaseError = signedFlowErr?.message || String(signedFlowErr);
    console.warn('[Signed Supabase Upload] Notice:', signedFlowErr);
  }

  // If Supabase explicitly rejected the file size/type/quota, fail fast with the real reason
  // instead of falling back to Vercel's 4.5MB serverless proxy.
  const isHardStorageReject = /exceeded the maximum allowed size|payload too large|entity too large|mime type.*not supported|file size|quota/i.test(
    lastSupabaseError
  );
  if (isHardStorageReject) {
    if (/exceeded the maximum allowed size|payload too large|entity too large|file size/i.test(lastSupabaseError)) {
      const sizeMB = (file.size / (1024 * 1024)).toFixed(1);
      throw new Error(
        `This file is ${sizeMB} MB, which exceeds Supabase Free plan's 50 MB limit. Compress it under 50 MB or paste a YouTube/Google Drive link.`
      );
    }
    throw new Error(`Supabase Storage rejected this file: ${lastSupabaseError}`);
  }

  // 2. Fallback: Direct Client-to-Supabase Storage Upload (admin client if configured, else public client if bucket policy permits)
  const clientForUpload = HAS_SUPABASE_ADMIN_KEY ? supabaseAdmin : supabase;
  try {
    const { data, error } = await clientForUpload.storage
      .from(SUPABASE_STORAGE_BUCKET)
      .upload(filePath, file, {
        contentType,
        upsert: true
      });

    if (!error && data) {
      const { data: pubData } = supabase.storage
        .from(SUPABASE_STORAGE_BUCKET)
        .getPublicUrl(filePath);

      if (pubData && pubData.publicUrl) {
        return {
          url: pubData.publicUrl,
          fullPath: data.fullPath || `${SUPABASE_STORAGE_BUCKET}/${filePath}`,
          filename,
          bucket: SUPABASE_STORAGE_BUCKET,
          provider: 'supabase'
        };
      }
    } else if (error) {
      if (!lastSupabaseError) lastSupabaseError = error.message;
      console.warn('[Direct Supabase Upload] Notice:', error.message);
    }
  } catch (directErr: any) {
    if (!lastSupabaseError) lastSupabaseError = directErr?.message || String(directErr);
    console.warn('[Direct Supabase Upload] Direct attempt notice:', directErr);
  }

  // Server proxy routes are limited by Vercel's 4.5MB body cap — only attempt for smaller files.
  const isSmallEnoughForProxy = file.size <= 4 * 1024 * 1024;
  if (isSmallEnoughForProxy) {
    // 3. Server-side stream upload (only viable <= 4MB on Vercel)
    try {
      const response = await fetch(`/api/supabase/upload?filename=${encodeURIComponent(filename)}&folder=${encodeURIComponent(folder)}&contentType=${encodeURIComponent(contentType)}`, {
        method: 'POST',
        headers: {
          'Content-Type': contentType,
          'x-filename': filename,
          'x-folder': folder
        },
        body: file
      });

      if (response.ok) {
        const json = await response.json();
        if (json && json.url) {
          return {
            url: json.url,
            fullPath: json.fullPath || `${SUPABASE_STORAGE_BUCKET}/${filePath}`,
            filename: json.filename || filename,
            bucket: SUPABASE_STORAGE_BUCKET,
            provider: 'supabase'
          };
        }
      }
    } catch (serverErr) {
      console.warn('[Supabase Server Stream] Upload note:', serverErr);
    }

    // 4. Fallback: Fast stream upload to local/server endpoint
    try {
      const rawResponse = await fetch(`/api/upload-raw?filename=${encodeURIComponent(filename)}&folder=${encodeURIComponent(folder)}`, {
        method: 'POST',
        headers: { 'Content-Type': contentType },
        body: file
      });

      if (rawResponse.ok) {
        const rawJson = await rawResponse.json();
        if (rawJson && rawJson.url) {
          return {
            url: rawJson.url,
            fullPath: rawJson.url,
            filename: rawJson.filename || filename,
            bucket: SUPABASE_STORAGE_BUCKET,
            provider: 'supabase'
          };
        }
      }
    } catch (_) {}
  }

  throw new Error(
    lastSupabaseError
      ? `Supabase Storage upload failed: ${lastSupabaseError}`
      : 'Supabase Storage upload failed. Please verify network connection.'
  );
}
