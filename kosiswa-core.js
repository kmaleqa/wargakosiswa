/**
 * =========================================================================
 * WARGA KOSISWA & MYAKAUN PRO (UMT) — FRONTEND CORE
 * File: kosiswa-core.js
 * Purpose: Live API client, 8-hour session token handling, PBAC UI hiding
 *          (NONE / VIEW / EDIT / MANAGE), multi-branch dropdown scoping,
 *          CSV export, and shared utilities.
 * Note: Claims module permanently removed.
 * =========================================================================
 */

const KOSISWA_CONFIG = {
  API_URL: 'https://script.google.com/macros/s/AKfycbyiUdjBSSMFqpMSw9m-SlnfuADyumphKSi6YWZRGcV4xcPvwGKjUyZhqHMbBgOQ2it_/exec',
  TOKEN_KEY: 'kosiswa_session_token',
  USER_KEY: 'kosiswa_session_user',

  PERM_LEVELS: {
    NONE: 0,
    VIEW: 1,
    EDIT: 2,
    MANAGE: 3
  },

  // Map HTML filenames to their required PBAC module
  PAGE_MODULES: {
    'myakaun.html': 'REPORTS',
    'journal.html': 'JOURNAL',
    'arap.html': 'ARAP',
    'budget.html': 'BUDGETS',
    'akaun-admin.html': 'ADMIN'
  }
};

/* =========================================================================
 * 1. SESSION & API CLIENT
 * ========================================================================= */

function getSessionToken() {
  return localStorage.getItem(KOSISWA_CONFIG.TOKEN_KEY) || '';
}

function getSessionUser() {
  try {
    const raw = localStorage.getItem(KOSISWA_CONFIG.USER_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch (e) {
    return null;
  }
}

function saveSession(token, user) {
  if (token) localStorage.setItem(KOSISWA_CONFIG.TOKEN_KEY, token);
  if (user) localStorage.setItem(KOSISWA_CONFIG.USER_KEY, JSON.stringify(user));
}

function clearSession() {
  localStorage.removeItem(KOSISWA_CONFIG.TOKEN_KEY);
  localStorage.removeItem(KOSISWA_CONFIG.USER_KEY);
}

async function apiCall(action, payload = {}, opts = {}) {
  const token = getSessionToken();
  const body = JSON.stringify({
    action: action,
    token: token,
    payload: payload
  });

  const res = await fetch(KOSISWA_CONFIG.API_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' }, // avoids CORS preflight on Apps Script
    body: body
  });

  const data = await res.json();

  if (!data.ok && !opts.silent) {
    if (data.code === 'UNAUTHORIZED' || data.code === 'SESSION_EXPIRED') {
      clearSession();
      if (!window.location.pathname.endsWith('index.html')) {
        window.location.href = 'index.html';
      }
    } else if (data.code === 'MUST_CHANGE_PWD') {
      if (!window.location.pathname.endsWith('index.html')) {
        window.location.href = 'index.html?forceChange=1';
      }
    }
  }

  return data;
}

async function logoutUser() {
  try {
    await apiCall('logout', {}, { silent: true });
  } catch (e) {}
  clearSession();
  window.location.href = 'index.html';
}

/* =========================================================================
 * 2. PBAC PERMISSION HELPERS & AUTOMATIC UI ENFORCEMENT
 * ========================================================================= */

function getPermLevel(moduleKey) {
  const user = getSessionUser();
  if (!user) return 'NONE';
  if (user.isSuperAdmin) return 'MANAGE';
  return String((user.permissions && user.permissions[moduleKey]) || 'NONE').toUpperCase();
}

function hasPerm(moduleKey, minLevel = 'VIEW') {
  const userScore = KOSISWA_CONFIG.PERM_LEVELS[getPermLevel(moduleKey)] || 0;
  const reqScore = KOSISWA_CONFIG.PERM_LEVELS[String(minLevel).toUpperCase()] || 1;
  return userScore >= reqScore;
}

/**
 * Call on DOMContentLoaded on every protected page.
 * - Redirects to index.html if not logged in or if mustChangePwd is true.
 * - Blocks direct URL access if user has NONE permission for the current page.
 * - Hides nav links with [data-nav-module="..."] when user lacks VIEW permission.
 * - Removes/hides controls with [data-perm-module="..."][data-perm-level="EDIT|MANAGE"].
 */
function enforcePageAccess(requiredModule = null) {
  const token = getSessionToken();
  const user = getSessionUser();

  if (!token || !user) {
    window.location.href = 'index.html';
    return null;
  }
  if (user.mustChangePwd) {
    window.location.href = 'index.html?forceChange=1';
    return null;
  }

  // Detect module from filename if not explicitly passed
  const pageName = window.location.pathname.split('/').pop() || '';
  const modKey = requiredModule || KOSISWA_CONFIG.PAGE_MODULES[pageName];

  if (modKey && !hasPerm(modKey, 'VIEW')) {
    alert('Akses ditolak: Anda tiada kebenaran untuk membuka modul ' + modKey + '.');
    window.location.href = 'dashboard.html';
    return null;
  }

  // 1. Hide nav tabs the user cannot view
  document.querySelectorAll('[data-nav-module]').forEach(el => {
    const mod = el.getAttribute('data-nav-module');
    if (!hasPerm(mod, 'VIEW')) {
      el.style.display = 'none';
      el.removeAttribute('href');
    }
  });

  // 2. Hide action buttons/forms the user cannot edit or manage
  document.querySelectorAll('[data-perm-module]').forEach(el => {
    const mod = el.getAttribute('data-perm-module');
    const minLvl = el.getAttribute('data-perm-level') || 'EDIT';
    if (!hasPerm(mod, minLvl)) {
      el.remove();
    }
  });

  // 3. Populate user name/role placeholders if present
  const nameEl = document.getElementById('navUserName');
  if (nameEl) nameEl.textContent = user.fullName || user.userId;
  const roleEl = document.getElementById('navUserRole');
  if (roleEl) roleEl.textContent = user.isSuperAdmin ? 'Super Admin' : (user.roleLabel || 'Staff');

  return user;
}

/* =========================================================================
 * 3. MULTI-BRANCH DROPDOWN SCOPING
 * ========================================================================= */

async function populateBranchFilter(selectId = 'globalBranchFilter', includeAllOption = true) {
  const sel = document.getElementById(selectId);
  if (!sel) return;

  const user = getSessionUser();
  const res = await apiCall('getBranches');
  if (!res.ok) return;

  const branches = res.branches || [];
  const canSeeAll = user && (user.isSuperAdmin || (user.branchScope || []).includes('ALL'));

  sel.innerHTML = '';
  if (includeAllOption && canSeeAll) {
    const optAll = document.createElement('option');
    optAll.value = 'ALL';
    optAll.textContent = 'Semua Cawangan (Konsolidasi)';
    sel.appendChild(optAll);
  }

  branches.forEach(b => {
    const opt = document.createElement('option');
    opt.value = b.branchId;
    opt.textContent = b.branchId + ' — ' + b.branchName;
    sel.appendChild(opt);
  });

  if (!canSeeAll && branches.length === 1) {
    sel.value = branches[0].branchId;
    sel.disabled = true;
  }
}

/* =========================================================================
 * 4. SHARED UTILITIES (MYR FORMAT, CSV EXPORT, TOAST)
 * ========================================================================= */

function formatMYR(amount) {
  const num = Number(amount) || 0;
  return 'RM ' + num.toLocaleString('en-MY', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
}

function exportTableToCSV(tableId, filename = 'kosiswa-report.csv') {
  const table = document.getElementById(tableId);
  if (!table) return;

  const rows = Array.from(table.querySelectorAll('tr'));
  const csv = rows.map(row => {
    const cols = Array.from(row.querySelectorAll('th, td'));
    return cols.map(col => {
      const text = col.innerText.replace(/\s+/g, ' ').trim().replace(/"/g, '""');
      return `"${text}"`;
    }).join(',');
  }).join('\n');

  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

function showToast(message, type = 'info') {
  const colors = {
    success: 'bg-emerald-600 text-white',
    error: 'bg-red-600 text-white',
    warning: 'bg-amber-500 text-white',
    info: 'bg-purple-900 text-white'
  };
  const toast = document.createElement('div');
  toast.className = `fixed bottom-5 right-5 z-50 px-4 py-3 rounded-xl shadow-lg text-sm font-medium transition-opacity ${colors[type] || colors.info}`;
  toast.textContent = message;
  document.body.appendChild(toast);
  setTimeout(() => {
    toast.style.opacity = '0';
    setTimeout(() => toast.remove(), 300);
  }, 3200);
}
