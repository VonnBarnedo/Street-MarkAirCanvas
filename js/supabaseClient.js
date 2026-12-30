/**
 * supabaseClient.js
 * Unified data, storage, and admin authentication layer for Street-Mark AirCanvas.
 *
 * - When SUPABASE_URL and SUPABASE_ANON_KEY are configured in supabaseConfig.js:
 *   Uses @supabase/supabase-js v2 for Supabase Auth, Postgres (`inspections`),
 *   and private Supabase Storage (`inspection-images` with signed URLs).
 * - When unconfigured:
 *   Runs in clearly labelled Demo Mode backed by browser localStorage seeded
 *   with illustrative Pasay City sample records (Section 3.2).
 */

import {
  SUPABASE_CONFIG,
  DEMO_ADMIN_CREDENTIALS,
  isSupabaseConfigured,
} from './supabaseConfig.js';
import { dataUrlToBlob } from './imageCapture.js';

const SUPABASE_ESM_URL = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
const DEMO_STORAGE_KEY = 'streetmark_demo_inspections_v1';
const DEMO_SESSION_KEY = 'streetmark_demo_admin_session_v1';

export const ALLOWED_CATEGORIES = Object.freeze([
  'Road Pothole',
  'Cracked Pavement',
  'Damaged Sidewalk',
  'Drainage Concern',
  'Damaged Signage / Guardrail',
  'Road Obstruction',
  'Other Infrastructure Hazard',
]);

export const ALLOWED_SEVERITIES = Object.freeze(['High', 'Medium', 'Low']);

export const ALLOWED_STATUSES = Object.freeze([
  'Pending',
  'Under Review',
  'Resolved',
  'Rejected',
]);

// Clearly labelled illustrative sample records (preserved from dashboard demo)
const SEED_SAMPLE_REPORTS = [
  {
    id: 'SM-2026-006',
    report_code: 'SM-2026-006',
    hazard_category: 'Road Pothole',
    location_summary: 'Rizal Avenue, Pasay City',
    severity: 'High',
    created_at: '2026-12-18T09:15:00+08:00',
    status: 'Pending',
    description:
      'Large pothole reported along the outer lane. Illustrative sample record.',
    latitude: 14.5378,
    longitude: 121.0014,
    inspector_name: 'Inspector 01',
    image_path: null,
    demo_image_data_url: null,
    is_sample: true,
  },
  {
    id: 'SM-2026-005',
    report_code: 'SM-2026-005',
    hazard_category: 'Cracked Pavement',
    location_summary: 'Taft Avenue, Pasay City',
    severity: 'Medium',
    created_at: '2026-12-16T14:30:00+08:00',
    status: 'Under Review',
    description:
      'Visible pavement cracking near a pedestrian crossing. Further assessment is required.',
    latitude: 14.5522,
    longitude: 120.9977,
    inspector_name: 'Inspector 02',
    image_path: null,
    demo_image_data_url: null,
    is_sample: true,
  },
  {
    id: 'SM-2026-004',
    report_code: 'SM-2026-004',
    hazard_category: 'Damaged Sidewalk',
    location_summary: 'F.B. Harrison Street, Pasay City',
    severity: 'Low',
    created_at: '2026-12-14T10:05:00+08:00',
    status: 'Resolved',
    description:
      'Minor sidewalk surface damage. Illustrative sample record marked as resolved.',
    latitude: 14.5451,
    longitude: 120.9991,
    inspector_name: 'Inspector 01',
    image_path: null,
    demo_image_data_url: null,
    is_sample: true,
  },
  {
    id: 'SM-2026-003',
    report_code: 'SM-2026-003',
    hazard_category: 'Road Pothole',
    location_summary: 'EDSA Extension, Pasay City',
    severity: 'High',
    created_at: '2026-12-12T16:45:00+08:00',
    status: 'Pending',
    description:
      'Road surface depression that may affect passing vehicles. Illustrative sample report requires review.',
    latitude: 14.5318,
    longitude: 121.0019,
    inspector_name: 'Inspector 03',
    image_path: null,
    demo_image_data_url: null,
    is_sample: true,
  },
  {
    id: 'SM-2026-002',
    report_code: 'SM-2026-002',
    hazard_category: 'Drainage Concern',
    location_summary: 'M. Dela Cruz Street, Pasay City',
    severity: 'Medium',
    created_at: '2026-12-10T11:20:00+08:00',
    status: 'Rejected',
    description:
      'Sample report does not contain enough information for validation.',
    latitude: 14.548,
    longitude: 121.0062,
    inspector_name: 'Inspector 02',
    image_path: null,
    demo_image_data_url: null,
    is_sample: true,
  },
  {
    id: 'SM-2026-001',
    report_code: 'SM-2026-001',
    hazard_category: 'Cracked Pavement',
    location_summary: 'Domestic Road, Pasay City',
    severity: 'Low',
    created_at: '2026-12-08T08:50:00+08:00',
    status: 'Resolved',
    description:
      'Small pavement crack recorded during an illustrative sample inspection.',
    latitude: 14.5189,
    longitude: 121.012,
    inspector_name: 'Inspector 01',
    image_path: null,
    demo_image_data_url: null,
    is_sample: true,
  },
];

let supabaseSingleton = null;
let memoryDemoSession = null;

export function getBackendMode() {
  return isSupabaseConfigured() ? 'supabase' : 'demo';
}

async function getSupabaseClient() {
  if (!isSupabaseConfigured()) return null;
  if (supabaseSingleton) return supabaseSingleton;

  const { createClient } = await import(SUPABASE_ESM_URL);
  supabaseSingleton = createClient(
    SUPABASE_CONFIG.SUPABASE_URL,
    SUPABASE_CONFIG.SUPABASE_ANON_KEY,
    {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
      },
    }
  );
  return supabaseSingleton;
}

function generateLocalId() {
  const year = new Date().getFullYear();
  const suffix = String(Math.floor(100 + Math.random() * 900));
  return `SM-${year}-${suffix}`;
}

function generateRandomToken() {
  if (window.crypto && typeof window.crypto.randomUUID === 'function') {
    return window.crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

// ---------- Demo Local Storage Helpers ----------

function loadDemoReports() {
  try {
    const raw = localStorage.getItem(DEMO_STORAGE_KEY);
    if (!raw) {
      const seeded = SEED_SAMPLE_REPORTS.map((r) => ({ ...r }));
      localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(seeded));
      return seeded;
    }
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : SEED_SAMPLE_REPORTS.map((r) => ({ ...r }));
  } catch (_err) {
    return SEED_SAMPLE_REPORTS.map((r) => ({ ...r }));
  }
}

function saveDemoReports(reports) {
  try {
    localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(reports));
  } catch (err) {
    throw new Error(
      'Local browser demo storage is full. Reset demo records in the dashboard or connect Supabase Storage.'
    );
  }
}

export function resetDemoReports() {
  const seeded = SEED_SAMPLE_REPORTS.map((r) => ({ ...r }));
  localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(seeded));
  return seeded;
}

/**
 * Downscale a captured PNG data URL slightly for browser localStorage Demo Mode
 * so multiple demo submissions fit comfortably without hitting quota limits.
 */
function compressDataUrlForDemo(dataUrl, maxWidth = 800) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, maxWidth / img.width);
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL('image/jpeg', 0.82));
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

// ---------- Inspector Report Submission (Section 4 & 5) ----------

/**
 * Upload annotated PNG evidence and create an inspection report record.
 * In Supabase mode, upload failure aborts cleanly without inserting an incomplete DB record.
 */
export async function submitInspectionReport(payload) {
  const {
    hazardCategory,
    severity,
    locationSummary = '',
    inspectorName = '',
    description = '',
    latitude = null,
    longitude = null,
    imageDataUrl,
  } = payload;

  if (!imageDataUrl) {
    throw new Error('Please capture an annotated inspection image before submitting.');
  }
  if (!ALLOWED_CATEGORIES.includes(hazardCategory)) {
    throw new Error('Please select a valid hazard category.');
  }
  if (!ALLOWED_SEVERITIES.includes(severity)) {
    throw new Error('Please select a valid severity level.');
  }

  const cleanLocation =
    locationSummary.trim() ||
    (latitude !== null && longitude !== null
      ? `GPS (${latitude.toFixed(4)}, ${longitude.toFixed(4)})`
      : 'Location not specified');
  const cleanInspector = inspectorName.trim() || 'Field Inspector';
  const cleanDescription = description.trim();

  // Mode 1: Real Supabase Backend
  if (isSupabaseConfigured()) {
    const supabase = await getSupabaseClient();
    const blob = dataUrlToBlob(imageDataUrl);
    const objectPath = `reports/${Date.now()}-${generateRandomToken()}.png`;

    // Step 1: Upload annotated PNG to private Supabase Storage bucket
    const { error: uploadError } = await supabase.storage
      .from(SUPABASE_CONFIG.STORAGE_BUCKET)
      .upload(objectPath, blob, {
        contentType: 'image/png',
        upsert: false,
      });

    if (uploadError) {
      throw new Error(
        `Image upload failed (${uploadError.message}). Report was NOT saved so no incomplete record was created.`
      );
    }

    // Step 2: Insert inspection record referencing the uploaded image_path
    const insertRow = {
      hazard_category: hazardCategory,
      severity,
      location_summary: cleanLocation,
      inspector_name: cleanInspector,
      description: cleanDescription,
      image_path: objectPath,
      latitude: latitude !== null ? Number(latitude) : null,
      longitude: longitude !== null ? Number(longitude) : null,
      status: 'Pending',
    };

    const { error: insertError } = await supabase
      .from(SUPABASE_CONFIG.INSPECTIONS_TABLE)
      .insert([insertRow]);

    if (insertError) {
      // Attempt cleanup of orphaned storage object on DB failure
      await supabase.storage
        .from(SUPABASE_CONFIG.STORAGE_BUCKET)
        .remove([objectPath])
        .catch(() => {});
      throw new Error(`Failed to save inspection report: ${insertError.message}`);
    }

    return {
      mode: 'supabase',
      reportCode: 'Saved to Supabase',
      imagePath: objectPath,
    };
  }

  // Mode 2: Local Demo Mode (browser localStorage)
  const reports = loadDemoReports();
  const reportCode = generateLocalId();
  const compactPreview = await compressDataUrlForDemo(imageDataUrl);

  const newRecord = {
    id: reportCode,
    report_code: reportCode,
    hazard_category: hazardCategory,
    severity,
    location_summary: cleanLocation,
    inspector_name: cleanInspector,
    description: cleanDescription || 'No additional description provided.',
    latitude: latitude !== null ? Number(latitude) : null,
    longitude: longitude !== null ? Number(longitude) : null,
    status: 'Pending',
    created_at: new Date().toISOString(),
    image_path: `demo-local/${reportCode}.png`,
    demo_image_data_url: compactPreview,
    is_sample: false,
  };

  reports.unshift(newRecord);
  saveDemoReports(reports);

  return {
    mode: 'demo',
    reportCode,
    record: newRecord,
  };
}

// ---------- Administrator Authentication (Section 3.1 & 5.3) ----------

export async function getAdminSession() {
  if (isSupabaseConfigured()) {
    const supabase = await getSupabaseClient();
    const { data, error } = await supabase.auth.getSession();
    if (error || !data?.session?.user) {
      return null;
    }

    const user = data.session.user;
    const { data: adminRow, error: adminErr } = await supabase
      .from(SUPABASE_CONFIG.ADMIN_TABLE)
      .select('user_id, full_name, email')
      .eq('user_id', user.id)
      .maybeSingle();

    if (adminErr || !adminRow) {
      // Signed in, but not an authorized Administrator
      await supabase.auth.signOut();
      return null;
    }

    return {
      mode: 'supabase',
      userId: user.id,
      email: adminRow.email || user.email,
      fullName: adminRow.full_name || 'Administrator',
    };
  }

  // Demo Mode session (safe against strict browser storage blocking)
  if (memoryDemoSession) return memoryDemoSession;
  try {
    const raw = sessionStorage.getItem(DEMO_SESSION_KEY);
    if (!raw) return null;
    memoryDemoSession = JSON.parse(raw);
    return memoryDemoSession;
  } catch (_err) {
    return memoryDemoSession;
  }
}

export async function adminSignIn(email, password) {
  const cleanEmail = (email || '').trim().toLowerCase();
  if (!cleanEmail || !password) {
    throw new Error('Please enter both your administrator email and password.');
  }

  if (isSupabaseConfigured()) {
    const supabase = await getSupabaseClient();
    const { data, error } = await supabase.auth.signInWithPassword({
      email: cleanEmail,
      password,
    });

    if (error) {
      throw new Error(error.message || 'Invalid administrator credentials.');
    }

    const user = data.user;
    const { data: adminRow, error: adminErr } = await supabase
      .from(SUPABASE_CONFIG.ADMIN_TABLE)
      .select('user_id, full_name, email')
      .eq('user_id', user.id)
      .maybeSingle();

    if (adminErr || !adminRow) {
      await supabase.auth.signOut();
      throw new Error(
        'Access denied: this account is not authorized as an Administrator.'
      );
    }

    return {
      mode: 'supabase',
      userId: user.id,
      email: adminRow.email || user.email,
      fullName: adminRow.full_name || 'Administrator',
    };
  }

  // Demo Mode sign-in check
  if (
    cleanEmail !== DEMO_ADMIN_CREDENTIALS.email ||
    password !== DEMO_ADMIN_CREDENTIALS.password
  ) {
    throw new Error(
      `Invalid demo credentials. Use ${DEMO_ADMIN_CREDENTIALS.email} / ${DEMO_ADMIN_CREDENTIALS.password}`
    );
  }

  const demoSession = {
    mode: 'demo',
    userId: 'demo-admin',
    email: DEMO_ADMIN_CREDENTIALS.email,
    fullName: DEMO_ADMIN_CREDENTIALS.fullName,
  };
  memoryDemoSession = demoSession;
  try {
    sessionStorage.setItem(DEMO_SESSION_KEY, JSON.stringify(demoSession));
  } catch (_err) {
    // Fallback to in-memory session if sessionStorage is restricted
  }
  return demoSession;
}

export async function adminSignOut() {
  memoryDemoSession = null;
  if (isSupabaseConfigured()) {
    const supabase = await getSupabaseClient();
    await supabase.auth.signOut();
    return;
  }
  try {
    sessionStorage.removeItem(DEMO_SESSION_KEY);
  } catch (_err) {
    // Ignore storage restriction on sign-out
  }
}

// ---------- Administrator Data Operations (Protected by Auth + RLS) ----------

export async function fetchInspections() {
  if (isSupabaseConfigured()) {
    const supabase = await getSupabaseClient();
    const { data, error } = await supabase
      .from(SUPABASE_CONFIG.INSPECTIONS_TABLE)
      .select(
        'id, report_code, inspector_id, inspector_name, hazard_category, severity, location_summary, description, image_path, latitude, longitude, status, created_at'
      )
      .order('created_at', { ascending: false });

    if (error) {
      throw new Error(`Unable to load inspection reports: ${error.message}`);
    }

    return (data || []).map((row) => ({
      ...row,
      report_code: row.report_code || `SM-${String(row.id).slice(0, 8).toUpperCase()}`,
      is_sample: false,
    }));
  }

  return loadDemoReports();
}

export async function getInspectionImageUrl(report) {
  if (!report) return null;

  if (isSupabaseConfigured()) {
    if (!report.image_path) return null;
    const supabase = await getSupabaseClient();
    const { data, error } = await supabase.storage
      .from(SUPABASE_CONFIG.STORAGE_BUCKET)
      .createSignedUrl(report.image_path, 3600);

    if (error) {
      throw new Error(`Could not load inspection image: ${error.message}`);
    }
    return data?.signedUrl || null;
  }

  return report.demo_image_data_url || null;
}

export async function updateInspectionStatus(id, newStatus) {
  if (!ALLOWED_STATUSES.includes(newStatus)) {
    throw new Error('Invalid status selected.');
  }

  if (isSupabaseConfigured()) {
    const supabase = await getSupabaseClient();
    const { data, error } = await supabase
      .from(SUPABASE_CONFIG.INSPECTIONS_TABLE)
      .update({ status: newStatus })
      .eq('id', id)
      .select('id, status')
      .single();

    if (error) {
      throw new Error(`Failed to update report status: ${error.message}`);
    }
    return data;
  }

  const reports = loadDemoReports();
  const target = reports.find((r) => r.id === id);
  if (!target) {
    throw new Error('Inspection report not found.');
  }
  target.status = newStatus;
  saveDemoReports(reports);
  return target;
}
