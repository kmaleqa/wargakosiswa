const API_URL = "https://script.google.com/macros/s/AKfycbyiUdjBSSMFqpMSw9m-SlnfuADyumphKSi6YWZRGcV4xcPvwGKjUyZhqHMbBgOQ2it_/exec";
let session = null;

function esc(str) {
  return String(str ?? "").replace(/[&<>"']/g, m => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[m]));
}

function fmtMoney(val) {
  return Number(val || 0).toLocaleString("en-MY", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
}

function todayISO() {
  return new Date().toISOString().split("T")[0];
}

function showToast(msg, isError = false) {
  const el = document.getElementById("toast");
  if (!el) return alert(msg);
  el.textContent = msg;
  el.className = "no-print p-3 rounded-lg text-sm font-medium border " + (
    isError ? "bg-rose-50 text-rose-800 border-rose-200" : "bg-emerald-50 text-emerald-800 border-emerald-200"
  );
  el.classList.remove("hidden");
  setTimeout(() => el.classList.add("hidden"), 5000);
}

function setBtnLoading(btn, isLoading, loadingText = "Menyimpan...") {
  if (!btn) return;
  if (isLoading) {
    btn.dataset.origText = btn.textContent;
    btn.textContent = loadingText;
    btn.disabled = true;
  } else {
    btn.textContent = btn.dataset.origText || btn.textContent;
    btn.disabled = false;
  }
}

function logout() {
  localStorage.removeItem("kosiswa_session");
  window.location.href = "index.html";
}

function loadSession({ requireAuth = true, requireMyAkaun = false } = {}) {
  const raw = localStorage.getItem("kosiswa_session");
  if (!raw) {
    if (requireAuth) window.location.href = "index.html";
    return false;
  }
  try {
    session = JSON.parse(raw);
    if (!session || !session.token) throw new Error("Invalid session");
  } catch (e) {
    if (requireAuth) logout();
    return false;
  }

  if (requireMyAkaun && !session.permissions?.canAccessMyAkaun) {
    alert("Akses ditolak: Akaun anda tiada kebenaran MyAkaun Pro.");
    window.location.href = "dashboard.html";
    return false;
  }

  const badge = document.getElementById("userBadge");
  if (badge && session.user) {
    badge.textContent = `${session.user.Name} • ${session.user.Role} (${session.user.Branch_ID})`;
  }
  return true;
}

async function apiCall(action, extra = {}) {
  const res = await fetch(API_URL, {
    method: "POST",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify({ action, token: session?.token, ...extra })
  });
  const json = await res.json();
  if (!json.ok) {
    if (/token|sesi|unauth|expired/i.test(json.error || "")) {
      logout();
    }
    throw new Error(json.error || "Ralat API.");
  }
  return json.data;
}

function exportTableToCsv(tableId, filename = "export.csv") {
  const table = document.getElementById(tableId);
  if (!table) return;
  const rows = Array.from(table.querySelectorAll("tr")).map(tr =>
    Array.from(tr.querySelectorAll("th, td"))
      .filter(cell => cell.getAttribute("data-no-export") !== "true")
      .map(cell => `"${String(cell.innerText || "").replace(/"/g, '""')}"`)
      .join(",")
  );
  const blob = new Blob([rows.join("\n")], { type: "text/csv;charset=utf-8;" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
}