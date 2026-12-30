/**
 * admin/dashboard.js
 * Street-Mark AirCanvas Administrative Dashboard controller.
 *
 * Implements Sections 3, 5, and 6 of the Implementation Plan:
 *  - Administrator Sign-In gate & Sign-Out (Supabase Auth or clearly labelled Demo Mode)
 *  - Live calculated Overview statistics & category summary
 *  - Inspection Reports table with search + Status, Category, Severity & Date filters
 *  - Report Details modal with real Storage signed-URL image preview & persistent status updates
 *  - Interactive Leaflet / OpenStreetMap Hazard Map plotting GPS-tagged reports
 */

import {
  getBackendMode,
  getAdminSession,
  adminSignIn,
  adminSignOut,
  fetchInspections,
  getInspectionImageUrl,
  updateInspectionStatus,
  resetDemoReports,
} from '../js/supabaseClient.js';
import { DEMO_ADMIN_CREDENTIALS } from '../js/supabaseConfig.js';

const $ = (id) => document.getElementById(id);

let reports = [];
let selectedReportId = null;
let currentSession = null;
let currentView = 'overview';

// Leaflet map state
let leafletMap = null;
let mapMarkersLayer = null;

// ---------- Formatting & Escaping Helpers ----------

function escapeHtml(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

const statusClass = (value) => String(value || 'pending').toLowerCase().replaceAll(' ', '-');

function formatDate(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleDateString('en-PH', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

function formatDateTime(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleString('en-PH', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function isoDateOnly(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

const statusBadge = (value) =>
  `<span class="status ${statusClass(value)}">${escapeHtml(value)}</span>`;

const severityBadge = (value) =>
  `<span class="severity ${String(value || 'low').toLowerCase()}">${escapeHtml(value)}</span>`;

function initialsFromName(name) {
  const parts = String(name || 'AD').trim().split(/\s+/);
  return ((parts[0]?.[0] || 'A') + (parts[1]?.[0] || parts[0]?.[1] || 'D')).toUpperCase();
}

// ---------- Auth Gate & Environment UI ----------

function configureEnvironmentLabels() {
  const isLive = getBackendMode() === 'supabase';

  // Auth screen notice
  const authNotice = $('authModeNotice');
  if (isLive) {
    authNotice.className = 'auth-mode-notice';
    authNotice.innerHTML =
      '<strong>Supabase Auth connected:</strong> Sign in with an authorized municipal administrator account.';
    $('fillDemoCredsBtn').hidden = true;
  } else {
    authNotice.className = 'auth-mode-notice demo';
    authNotice.innerHTML =
      `<strong>Demo Mode (Supabase not configured yet):</strong> Uses browser-local sample data. ` +
      `Preview sign-in: <code>${escapeHtml(DEMO_ADMIN_CREDENTIALS.email)}</code> / ` +
      `<code>${escapeHtml(DEMO_ADMIN_CREDENTIALS.password)}</code>`;
    $('fillDemoCredsBtn').hidden = false;
  }

  // Dashboard shell labels
  const envPill = $('environmentPill');
  const envNotice = $('overviewEnvNotice');
  const sidebarDot = $('sidebarEnvDot');

  if (isLive) {
    envPill.textContent = 'SUPABASE LIVE';
    envPill.classList.add('live');
    sidebarDot.classList.add('live');
    $('sidebarEnvTitle').textContent = 'Supabase connected';
    $('sidebarEnvSub').textContent = 'Persistent database & storage';
    $('resetDemoBtn').hidden = true;
    $('footerModeText').textContent = 'Supabase persistent build';
    envNotice.className = 'notice';
    envNotice.innerHTML =
      '<strong>Live database connected:</strong> All submitted reports, annotated images, and status updates are persisted in Supabase with Row Level Security.';
  } else {
    envPill.textContent = 'DEMO / SAMPLE DATA';
    envPill.classList.remove('live');
    sidebarDot.classList.remove('live');
    $('sidebarEnvTitle').textContent = 'Demo environment';
    $('sidebarEnvSub').textContent = 'Sample + local preview data';
    $('resetDemoBtn').hidden = false;
    $('footerModeText').textContent = 'Demo Mode (configure js/supabaseConfig.js for Supabase)';
    envNotice.className = 'notice demo';
    envNotice.innerHTML =
      '<strong>Demo Mode Notice:</strong> Supabase is not configured yet. Initial records are clearly labelled illustrative sample records, and new submissions or status changes are stored only in this browser until Supabase is connected.';
  }
}

function showAuthGate() {
  currentSession = null;
  reports = [];
  $('adminShell').hidden = true;
  $('authGate').hidden = false;
  $('adminPasswordInput').value = '';
}

async function enterDashboard(session) {
  currentSession = session;
  $('adminNameLabel').textContent = session.fullName || 'Administrator';
  $('adminEmailLabel').textContent = session.email || '';
  $('adminAvatar').textContent = initialsFromName(session.fullName || session.email);

  $('authGate').hidden = true;
  $('adminShell').hidden = false;

  await loadReports();
}

// ---------- Data Loading & State Banners ----------

function setLoading(isLoading) {
  $('loadingBanner').hidden = !isLoading;
}

function showGlobalError(msg) {
  if (!msg) {
    $('errorBanner').hidden = true;
    $('errorBanner').textContent = '';
    return;
  }
  $('errorBanner').textContent = msg;
  $('errorBanner').hidden = false;
}

async function loadReports() {
  setLoading(true);
  showGlobalError('');
  try {
    reports = await fetchInspections();
    populateCategoryFilter();
    renderAll();
  } catch (err) {
    showGlobalError(err.message || 'Failed to load inspection reports.');
  } finally {
    setLoading(false);
  }
}

// ---------- Rendering: Overview & Reports ----------

function populateCategoryFilter() {
  const select = $('categoryFilter');
  const prev = select.value;
  const categories = Array.from(new Set(reports.map((r) => r.hazard_category).filter(Boolean))).sort();

  select.innerHTML = '<option value="all">All categories</option>';
  categories.forEach((cat) => {
    const opt = document.createElement('option');
    opt.value = cat;
    opt.textContent = cat;
    select.appendChild(opt);
  });

  if (categories.includes(prev)) {
    select.value = prev;
  }
}

function updateStats() {
  const total = reports.length;
  const pending = reports.filter((r) => r.status === 'Pending').length;
  const underReview = reports.filter((r) => r.status === 'Under Review').length;
  const resolved = reports.filter((r) => r.status === 'Resolved').length;
  const mappedCount = reports.filter(
    (r) => typeof r.latitude === 'number' && typeof r.longitude === 'number'
  ).length;

  $('totalReports').textContent = String(total);
  $('pendingReports').textContent = String(pending);
  $('reviewReports').textContent = String(underReview);
  $('resolvedReports').textContent = String(resolved);
  $('navReportCount').textContent = String(total);
  $('navMapCount').textContent = String(mappedCount);

  const isLive = getBackendMode() === 'supabase';
  $('recordsLabel').textContent = `${total} ${isLive ? 'database' : 'demo/sample'} record${total === 1 ? '' : 's'}`;
  $('totalSubLabel').textContent = isLive ? 'Stored in Supabase' : 'Sample + local demo submissions';
}

function renderRecent() {
  const tbody = $('recentTableBody');
  const empty = $('recentEmptyState');

  if (reports.length === 0) {
    tbody.innerHTML = '';
    empty.hidden = false;
    return;
  }

  empty.hidden = true;
  tbody.innerHTML = reports
    .slice(0, 5)
    .map(
      (r) => `
      <tr>
        <td>
          <span class="report-id">${escapeHtml(r.report_code || r.id)}</span>
          ${r.is_sample ? '<span class="sample-tag">SAMPLE</span>' : ''}
        </td>
        <td><span class="hazard-name">${escapeHtml(r.hazard_category)}</span></td>
        <td>${severityBadge(r.severity)}</td>
        <td>${formatDate(r.created_at)}</td>
        <td>${statusBadge(r.status)}</td>
        <td><button type="button" class="row-action" data-open="${escapeHtml(r.id)}">View</button></td>
      </tr>`
    )
    .join('');
}

function renderCategories() {
  const container = $('categorySummary');
  if (reports.length === 0) {
    container.innerHTML = '<p class="muted">No category data available yet.</p>';
    return;
  }

  const counts = {};
  reports.forEach((r) => {
    const key = r.hazard_category || 'Unspecified';
    counts[key] = (counts[key] || 0) + 1;
  });

  const sorted = Object.entries(counts).sort((a, b) => b[1] - a[1]);
  const max = Math.max(1, ...sorted.map(([, c]) => c));

  container.innerHTML = sorted
    .map(
      ([name, count]) => `
      <div class="category-row">
        <div class="category-meta">
          <span>${escapeHtml(name)}</span>
          <strong>${count}</strong>
        </div>
        <div class="bar-track">
          <div class="bar-fill" style="width:${(count / max) * 100}%"></div>
        </div>
      </div>`
    )
    .join('');

  $('categorySummaryFoot').textContent = `Calculated from ${reports.length} report${reports.length === 1 ? '' : 's'} in the current data source.`;
}

function renderReports() {
  const query = $('searchInput').value.trim().toLowerCase();
  const status = $('statusFilter').value;
  const category = $('categoryFilter').value;
  const severity = $('severityFilter').value;
  const dateVal = $('dateFilter').value;

  const hasFilter =
    query !== '' || status !== 'all' || category !== 'all' || severity !== 'all' || dateVal !== '';
  $('clearFiltersBtn').hidden = !hasFilter;

  const filtered = reports.filter((r) => {
    const haystack = `${r.report_code || r.id} ${r.hazard_category} ${r.location_summary} ${r.inspector_name} ${r.description}`.toLowerCase();
    const matchesQuery = !query || haystack.includes(query);
    const matchesStatus = status === 'all' || r.status === status;
    const matchesCategory = category === 'all' || r.hazard_category === category;
    const matchesSeverity = severity === 'all' || r.severity === severity;
    const matchesDate = !dateVal || isoDateOnly(r.created_at) === dateVal;
    return matchesQuery && matchesStatus && matchesCategory && matchesSeverity && matchesDate;
  });

  $('reportsTableBody').innerHTML = filtered
    .map(
      (r) => `
      <tr>
        <td>
          <span class="report-id">${escapeHtml(r.report_code || r.id)}</span>
          ${r.is_sample ? '<span class="sample-tag">SAMPLE</span>' : ''}
        </td>
        <td><span class="hazard-name">${escapeHtml(r.hazard_category)}</span></td>
        <td>${escapeHtml(r.location_summary || 'Location not specified')}</td>
        <td>${escapeHtml(r.inspector_name || 'Field Inspector')}</td>
        <td>${severityBadge(r.severity)}</td>
        <td>${formatDate(r.created_at)}</td>
        <td>${statusBadge(r.status)}</td>
        <td><button type="button" class="row-action" data-open="${escapeHtml(r.id)}">View details</button></td>
      </tr>`
    )
    .join('');

  $('emptyState').hidden = filtered.length !== 0;
}

function renderAll() {
  updateStats();
  renderRecent();
  renderCategories();
  renderReports();
  if (currentView === 'map') {
    renderMapMarkers();
  }
}

// ---------- Leaflet Hazard Map (Section 6) ----------

const SEVERITY_COLORS = {
  High: '#dc2626',
  Medium: '#d97706',
  Low: '#16a34a',
};

function ensureMapInitialized() {
  if (leafletMap) return true;
  if (typeof window.L === 'undefined') {
    $('hazardMapContainer').innerHTML =
      '<div class="empty-state">Leaflet map library could not be loaded (check internet connection).</div>';
    return false;
  }

  leafletMap = window.L.map('hazardMapContainer', {
    center: [14.5378, 121.0014], // Pasay City default center
    zoom: 13,
  });

  window.L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; OpenStreetMap contributors',
  }).addTo(leafletMap);

  mapMarkersLayer = window.L.layerGroup().addTo(leafletMap);
  return true;
}

function renderMapMarkers(fitBounds = false) {
  if (!ensureMapInitialized()) return;

  mapMarkersLayer.clearLayers();
  const statusFilter = $('mapStatusFilter').value;

  const geoReports = reports.filter((r) => {
    const hasCoords =
      typeof r.latitude === 'number' &&
      !Number.isNaN(r.latitude) &&
      typeof r.longitude === 'number' &&
      !Number.isNaN(r.longitude);
    const matchesStatus = statusFilter === 'all' || r.status === statusFilter;
    return hasCoords && matchesStatus;
  });

  const bounds = [];

  geoReports.forEach((r) => {
    const color = SEVERITY_COLORS[r.severity] || '#2563eb';
    const marker = window.L.circleMarker([r.latitude, r.longitude], {
      radius: 9,
      fillColor: color,
      color: '#ffffff',
      weight: 2.5,
      opacity: 1,
      fillOpacity: 0.92,
    });

    const popupHtml = `
      <div style="min-width:190px;font-family:Segoe UI,system-ui,sans-serif;">
        <div style="font-size:11px;font-weight:800;color:#24476e;">${escapeHtml(r.report_code || r.id)}</div>
        <div style="font-size:13px;font-weight:700;margin:2px 0;">${escapeHtml(r.hazard_category)}</div>
        <div style="font-size:11.5px;color:#475569;">${escapeHtml(r.location_summary || '')}</div>
        <div style="font-size:11px;margin-top:4px;">
          <strong>Severity:</strong> ${escapeHtml(r.severity)} &middot;
          <strong>Status:</strong> ${escapeHtml(r.status)}
        </div>
        <button type="button" class="popup-btn" data-open="${escapeHtml(r.id)}">View Report Details</button>
      </div>
    `;

    marker.bindPopup(popupHtml);
    marker.addTo(mapMarkersLayer);
    bounds.push([r.latitude, r.longitude]);
  });

  $('mapCountLabel').textContent = `${geoReports.length} GPS-tagged report${geoReports.length === 1 ? '' : 's'}`;

  const missingGpsCount = reports.filter(
    (r) => typeof r.latitude !== 'number' || typeof r.longitude !== 'number'
  ).length;
  $('mapFootnote').textContent =
    missingGpsCount > 0
      ? `Showing ${geoReports.length} mapped report(s). ${missingGpsCount} report(s) do not have GPS coordinates attached.`
      : `Showing all ${geoReports.length} GPS-tagged report(s).`;

  if (fitBounds && bounds.length > 0) {
    leafletMap.fitBounds(bounds, { padding: [40, 40], maxZoom: 16 });
  }
}

// ---------- Report Details Modal & Status Update ----------

async function openReport(id) {
  const r = reports.find((item) => item.id === id);
  if (!r) return;

  selectedReportId = id;
  $('detailEyebrow').textContent = r.is_sample
    ? 'ILLUSTRATIVE SAMPLE RECORD'
    : 'INSPECTION RECORD';
  $('detailTitle').textContent = r.report_code || r.id;

  const latText = typeof r.latitude === 'number' ? r.latitude.toFixed(6) : 'Not recorded';
  const lngText = typeof r.longitude === 'number' ? r.longitude.toFixed(6) : 'Not recorded';

  $('detailContent').innerHTML = `
    <div class="detail-grid">
      <div class="detail-field"><small>Hazard category</small><strong>${escapeHtml(r.hazard_category)}</strong></div>
      <div class="detail-field"><small>Severity</small><strong>${severityBadge(r.severity)}</strong></div>
      <div class="detail-field"><small>Location</small><strong>${escapeHtml(r.location_summary || 'Location not specified')}</strong></div>
      <div class="detail-field"><small>Date submitted</small><strong>${formatDateTime(r.created_at)}</strong></div>
      <div class="detail-field"><small>Inspector</small><strong>${escapeHtml(r.inspector_name || 'Field Inspector')}</strong></div>
      <div class="detail-field"><small>Current status</small><strong>${statusBadge(r.status)}</strong></div>
      <div class="detail-field detail-description"><small>Description</small><strong>${escapeHtml(r.description || 'No description provided.')}</strong></div>
      <div class="detail-field"><small>Latitude</small><strong>${latText}</strong></div>
      <div class="detail-field"><small>Longitude</small><strong>${lngText}</strong></div>
    </div>
    <div class="evidence-box" id="modalEvidenceBox">
      <div class="image-placeholder">Loading annotated inspection image...</div>
    </div>
  `;

  $('detailStatus').value = r.status;
  $('modalStatusFeedback').hidden = true;
  $('detailModal').hidden = false;

  // Load annotated image asynchronously (Supabase private signed URL or local demo image)
  const evidenceBox = $('modalEvidenceBox');
  try {
    const imgUrl = await getInspectionImageUrl(r);
    if (selectedReportId !== id) return; // User closed or switched reports

    if (imgUrl) {
      evidenceBox.innerHTML = '';
      const img = document.createElement('img');
      img.src = imgUrl;
      img.alt = `Annotated evidence for ${r.report_code || r.id}`;
      evidenceBox.appendChild(img);
    } else {
      evidenceBox.innerHTML = `
        <div class="image-placeholder">
          <strong>No uploaded image attached</strong><br />
          ${
            r.is_sample
              ? 'This is an illustrative sample record. Submit a new inspection from AirCanvas to view real annotated PNG evidence here.'
              : 'No image path was found for this record.'
          }
        </div>`;
    }
  } catch (err) {
    if (selectedReportId !== id) return;
    evidenceBox.innerHTML = `
      <div class="image-placeholder" style="color:#b91c1c;">
        <strong>Unable to load inspection image</strong><br />
        ${escapeHtml(err.message)}
      </div>`;
  }
}

async function handleSaveStatus() {
  const report = reports.find((r) => r.id === selectedReportId);
  if (!report) return;

  const newStatus = $('detailStatus').value;
  const btn = $('saveStatus');
  const feedback = $('modalStatusFeedback');

  btn.disabled = true;
  btn.textContent = 'Saving...';
  feedback.hidden = true;

  try {
    await updateInspectionStatus(report.id, newStatus);
    report.status = newStatus;
    renderAll();

    feedback.className = 'modal-status-feedback success';
    feedback.textContent =
      getBackendMode() === 'supabase'
        ? `Status updated to "${newStatus}" and saved to Supabase.`
        : `Status updated to "${newStatus}" in local Demo Mode.`;
    feedback.hidden = false;

    // Update badge inside open modal immediately
    setTimeout(() => {
      $('detailModal').hidden = true;
    }, 550);
  } catch (err) {
    feedback.className = 'modal-status-feedback error';
    feedback.textContent = err.message || 'Unable to save status update.';
    feedback.hidden = false;
  } finally {
    btn.disabled = false;
    btn.textContent = 'Save status';
  }
}

// ---------- Navigation & Event Listeners ----------

function switchView(view) {
  currentView = view;
  $('overviewView').hidden = view !== 'overview';
  $('reportsView').hidden = view !== 'reports';
  $('mapView').hidden = view !== 'map';

  document.querySelectorAll('.nav-link').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.view === view);
  });

  const titles = {
    overview: 'Overview',
    reports: 'Inspection Reports',
    map: 'Hazard Map',
  };
  $('breadcrumbCurrent').textContent = titles[view] || 'Overview';
  $('sidebar').classList.remove('open');

  if (view === 'map') {
    setTimeout(() => {
      ensureMapInitialized();
      if (leafletMap) leafletMap.invalidateSize();
      renderMapMarkers(true);
    }, 50);
  }
}

document.addEventListener('click', (event) => {
  const openBtn = event.target.closest('[data-open]');
  if (openBtn) {
    openReport(openBtn.dataset.open);
    return;
  }
  const navBtn = event.target.closest('[data-view]');
  if (navBtn) {
    switchView(navBtn.dataset.view);
    return;
  }
  const goBtn = event.target.closest('[data-go]');
  if (goBtn) {
    switchView(goBtn.dataset.go);
  }
});

// Login form events
$('adminLoginForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const errorBox = $('authErrorBox');
  const submitBtn = $('loginSubmitBtn');
  errorBox.hidden = true;

  submitBtn.disabled = true;
  submitBtn.textContent = 'Signing In...';

  try {
    const session = await adminSignIn(
      $('adminEmailInput').value,
      $('adminPasswordInput').value
    );
    await enterDashboard(session);
  } catch (err) {
    errorBox.textContent = err.message || 'Sign-in failed.';
    errorBox.hidden = false;
  } finally {
    submitBtn.disabled = false;
    submitBtn.textContent = 'Sign In to Dashboard';
  }
});

$('fillDemoCredsBtn').addEventListener('click', () => {
  $('adminEmailInput').value = DEMO_ADMIN_CREDENTIALS.email;
  $('adminPasswordInput').value = DEMO_ADMIN_CREDENTIALS.password;
  $('authErrorBox').hidden = true;
});

$('signOutBtn').addEventListener('click', async () => {
  await adminSignOut();
  showAuthGate();
});

$('refreshBtn').addEventListener('click', () => loadReports());

$('resetDemoBtn').addEventListener('click', () => {
  resetDemoReports();
  loadReports();
});

// Filter listeners
['searchInput', 'statusFilter', 'categoryFilter', 'severityFilter', 'dateFilter'].forEach((id) => {
  $(id).addEventListener(id === 'searchInput' ? 'input' : 'change', renderReports);
});

$('clearFiltersBtn').addEventListener('click', () => {
  $('searchInput').value = '';
  $('statusFilter').value = 'all';
  $('categoryFilter').value = 'all';
  $('severityFilter').value = 'all';
  $('dateFilter').value = '';
  renderReports();
});

// Map controls
$('mapStatusFilter').addEventListener('change', () => renderMapMarkers(true));
$('fitMapBoundsBtn').addEventListener('click', () => renderMapMarkers(true));

// Modal controls
$('closeModal').addEventListener('click', () => {
  $('detailModal').hidden = true;
});
$('detailModal').addEventListener('click', (event) => {
  if (event.target === $('detailModal')) $('detailModal').hidden = true;
});
$('saveStatus').addEventListener('click', handleSaveStatus);

$('mobileMenu').addEventListener('click', () => $('sidebar').classList.toggle('open'));

window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !$('detailModal').hidden) {
    $('detailModal').hidden = true;
  }
});

// ---------- Bootstrap ----------

$('todayLabel').textContent = new Date().toLocaleDateString('en-PH', {
  weekday: 'short',
  year: 'numeric',
  month: 'short',
  day: 'numeric',
});

configureEnvironmentLabels();

(async function init() {
  try {
    const existingSession = await getAdminSession();
    if (existingSession) {
      await enterDashboard(existingSession);
    } else {
      showAuthGate();
    }
  } catch (_err) {
    showAuthGate();
  }
})();
