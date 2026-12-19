/* Interactive Operations Center & Technician Mobile Portal for Prime Mobile Detailing (Miami, FL) */
(() => {
  const Store = window.PrimeDemoStore;
  let db = Store.loadDB();

  const urlParams = new URLSearchParams(window.location.search);
  const today = Store.todayISO();

  const STATUS_META = {
    pending: { label: "Por confirmar", cls: "badge--pending" },
    confirmed: { label: "Confirmada", cls: "badge--confirmed" },
    in_progress: { label: "En servicio", cls: "badge--in_progress" },
    completed: { label: "Completada", cls: "badge--completed" },
    cancelled: { label: "Cancelada", cls: "badge--cancelled" }
  };

  const WEEKDAYS_ES = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
  const MONTHS_ES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

  const SESSION_KEY = "prime_carwash_sistema_session_v4";
  function loadSession() {
    try {
      const raw = sessionStorage.getItem(SESSION_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (e) { return null; }
  }
  function saveSession(sess) {
    try {
      if (sess) sessionStorage.setItem(SESSION_KEY, JSON.stringify(sess));
      else sessionStorage.removeItem(SESSION_KEY);
    } catch (e) {}
  }

  const savedSession = loadSession();
  const viewParam = urlParams.get("view");
  const defaultAdmin = (db.users && db.users[0]) || {
    id: "usr-demo", email: "demo@gmail.com", password: "demo123", name: "Demo", initials: "DM", role: "admin", roleLabel: "Administrador · Miami"
  };

  let initialMode = "login";
  if (viewParam === "tecnico") initialMode = "tecnico";
  else if (viewParam && viewParam !== "login") initialMode = "admin";
  else if (savedSession) initialMode = savedSession.role === "tecnico" ? "tecnico" : "admin";

  const ui = {
    mode: initialMode,
    currentUser: savedSession || defaultAdmin,
    loginRole: "admin",
    loginEmail: "demo@gmail.com",
    loginPassword: "demo123",
    loginShowPwd: false,
    loginError: "",
    section: ["home", "orders", "customers", "services", "calendar", "agents", "technicians", "reports", "alerts", "worksheet", "invoice"].includes(viewParam)
      ? viewParam
      : (viewParam === "mapa" ? "calendar" : "home"),
    calMode: viewParam === "mapa" || urlParams.get("mapa") === "1" ? "map" : "day",
    calDate: urlParams.get("date") || today,
    calTech: urlParams.get("tech") || "all",
    calStatus: "all",
    activeTechUser: urlParams.get("tech") || (savedSession && savedSession.techId) || db.technicians[0].id,
    selectedApptId: urlParams.get("appt") || null,
    worksheetApptId: null,
    invoiceApptId: null,
    selectedCustomerId: null,
    customerQuery: "",
    editingServiceId: null,
    pendingDamagePoint: null,
    pendingDamageKind: "scratch",
    orderPreset: null,
    mobileMenuOpen: false,
    navStack: []
  };

  let opsMap = null;

  function esc(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function initials(name) {
    return String(name || "PM")
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() || "")
      .join("");
  }

  function formatPhone(p) {
    const d = String(p || "").replace(/\D/g, "");
    if (d.length === 10) return `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}`;
    if (d.length === 11 && d[0] === "1") return `(${d.slice(1, 4)}) ${d.slice(4, 7)}-${d.slice(7)}`;
    return p || "";
  }

  function dateInfo(iso) {
    const [y, m, d] = iso.split("-").map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
    return {
      y,
      m,
      d,
      dow: dt.getUTCDay(),
      weekday: WEEKDAYS_ES[dt.getUTCDay()],
      month: MONTHS_ES[m - 1],
      long: `${WEEKDAYS_ES[dt.getUTCDay()]} ${d} de ${MONTHS_ES[m - 1]} de ${y}`,
      short: `${WEEKDAYS_ES[dt.getUTCDay()].slice(0, 3)} ${d} ${MONTHS_ES[m - 1].slice(0, 3)}`
    };
  }

  function showToast(msg) {
    const root = document.getElementById("toastRoot");
    if (!root) return;
    root.innerHTML = `<div class="toast">${icon("checkCircle", 17)}<span>${esc(msg)}</span></div>`;
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => { root.innerHTML = ""; }, 2900);
  }

  function enrichAppt(appt) {
    const customer = db.customers.find((c) => c.id === appt.customerId) || db.customers[0];
    const address = customer?.addresses.find((a) => a.id === appt.addressId) || customer?.addresses[0] || {
      line1: "1200 Brickell Bay Dr", unit: "", city: "Miami", state: "FL", zip: "33131", lat: 25.7617, lng: -80.1918
    };
    const vehicle = customer?.vehicles.find((v) => v.id === appt.vehicleId) || customer?.vehicles[0] || null;
    const service = db.services.find((s) => s.id === appt.serviceId) || db.services[0];
    const technician = db.technicians.find((t) => t.id === appt.technicianId) || db.technicians[0];
    const agent = db.agents.find((ag) => ag.id === appt.agentId) || db.agents[0];
    const vehText = vehicle
      ? `${[vehicle.make, vehicle.model, vehicle.year].filter(Boolean).join(" ")}${vehicle.color ? " · " + vehicle.color : ""} (${Store.VEHICLE_SIZE_LABELS[vehicle.size]?.es || vehicle.size})`
      : "Vehículo";
    const fullAddr = `${address.line1}${address.unit ? " " + address.unit : ""}, ${address.city}, ${address.state} ${address.zip}`;
    return { ...appt, customer, address, vehicle, service, technician, agent, vehText, fullAddr };
  }

  function findOverlaps(date) {
    const dayAppts = db.appointments.filter((a) => a.date === date && a.status !== "cancelled");
    const ids = new Set();
    for (let i = 0; i < dayAppts.length; i++) {
      for (let j = i + 1; j < dayAppts.length; j++) {
        const a = dayAppts[i];
        const b = dayAppts[j];
        if (a.technicianId !== b.technicianId) continue;
        if (a.startMin < b.startMin + b.durationMin && a.startMin + a.durationMin > b.startMin) {
          ids.add(a.id);
          ids.add(b.id);
        }
      }
    }
    return ids;
  }

  function computeAlerts() {
    const alerts = [];
    const pendingList = db.appointments.filter((a) => a.status === "pending");
    pendingList.forEach((a) => {
      const e = enrichAppt(a);
      alerts.push({
        kind: "pending",
        tone: "warning",
        apptId: a.id,
        title: `Reserva por confirmar · ${a.code}`,
        detail: `${e.customer.firstName} ${e.customer.lastName} · ${e.service.name} (${dateInfo(a.date).short}, ${Store.formatMinutes(a.startMin)})`
      });
    });

    const unpaidList = db.appointments.filter((a) => a.status === "completed" && !a.paid);
    unpaidList.forEach((a) => {
      const e = enrichAppt(a);
      alerts.push({
        kind: "unpaid",
        tone: "attention",
        apptId: a.id,
        title: `Lavado completado pendiente de cobro · ${Store.formatMoney(a.priceCents)}`,
        detail: `${a.code} · ${e.customer.firstName} ${e.customer.lastName} (${e.vehText})`
      });
    });

    const overlaps = findOverlaps(today);
    overlaps.forEach((id) => {
      const a = db.appointments.find((x) => x.id === id);
      if (a) {
        const e = enrichAppt(a);
        alerts.push({
          kind: "overlap",
          tone: "attention",
          apptId: a.id,
          title: `Choque de horario hoy en ${e.technician.name}`,
          detail: `${a.code} a las ${Store.formatMinutes(a.startMin)}`
        });
      }
    });
    return alerts;
  }

  function statusBadge(status) {
    const m = STATUS_META[status] || STATUS_META.pending;
    return `<span class="badge ${m.cls}">${m.label}</span>`;
  }

  function icon(name, size = 17) {
    const paths = {
      home: '<rect x="3" y="3" width="7.8" height="7.8" rx="2" fill="currentColor" fill-opacity="0.16"/><rect x="13.2" y="3" width="7.8" height="7.8" rx="2"/><rect x="3" y="13.2" width="7.8" height="7.8" rx="2"/><rect class="s-slot-dot" x="13.2" y="13.2" width="7.8" height="7.8" rx="2" fill="currentColor" fill-opacity="0.22"/>',
      plus: '<circle cx="12" cy="12" r="9.2" fill="currentColor" fill-opacity="0.12" stroke-opacity="0.45"/><g class="s-plus-rot"><path d="M12 7.5v9M7.5 12h9"/></g>',
      users: '<circle cx="9" cy="8" r="3.4" fill="currentColor" fill-opacity="0.15"/><path d="M2.6 20a6.4 6.4 0 0 1 12.8 0"/><path d="M16.2 5.4a3 3 0 0 1 0 5.4M18.2 14.6a5.4 5.4 0 0 1 3.3 5"/>',
      tag: '<path fill="currentColor" fill-opacity="0.14" d="M20.4 13.2 13.2 20.4a2 2 0 0 1-2.8 0L3 13V3h10l7.4 7.4a2 2 0 0 1 0 2.8z"/><circle class="s-slot-dot" cx="7.6" cy="7.6" r="1.6" fill="currentColor" stroke="none"/><path class="s-sheen" d="M11 8.5l4.5 4.5"/>',
      calendar: '<rect x="3" y="4.2" width="18" height="16.8" rx="2.6" fill="currentColor" fill-opacity="0.1"/><path d="M16 2.3v3.8M8 2.3v3.8M3 9.8h18"/><circle class="s-slot-dot" cx="12" cy="15.2" r="2" fill="currentColor" stroke="none"/>',
      routeMap: '<path fill="currentColor" fill-opacity="0.1" d="M3 6.5 9 4l6 2.5L21 4v13.5L15 20l-6-2.5L3 20z"/><path d="M9 4v13.5M15 6.5V20"/><circle class="s-radar-ring" cx="15" cy="11.5" r="3.2" stroke-opacity="0.5"/><circle class="s-slot-dot" cx="15" cy="11.5" r="1.6" fill="currentColor" stroke="none"/>',
      agent: '<path d="M4 13a8 8 0 0 1 16 0v3a2 2 0 0 1-2 2h-2v-5h4M4 13h4v5H6a2 2 0 0 1-2-2z"/><path d="M12 21h4a2 2 0 0 0 2-2v-1"/><circle class="s-slot-dot" cx="12" cy="13" r="1.4" fill="currentColor" stroke="none"/>',
      wrench: '<path fill="currentColor" fill-opacity="0.14" d="M4.2 17H2.5V7.8A1.8 1.8 0 0 1 4.3 6H14v11"/><path d="M14 9.5h4.2l3 3.5V17h-1.6"/><path d="M8.6 17h6.2"/><circle class="s-wheel" cx="6.4" cy="17" r="2.1"/><circle class="s-wheel" cx="17.3" cy="17" r="2.1"/><path class="s-sheen" d="M5.2 9.6h5.5"/>',
      van: '<path fill="currentColor" fill-opacity="0.15" d="M4.2 17H2.5V7.8A1.8 1.8 0 0 1 4.3 6H14v11"/><path d="M14 9.5h4.2l3 3.5V17h-1.6"/><path d="M8.6 17h6.2"/><circle class="s-wheel s-wheel-live" cx="6.4" cy="17" r="2.1"/><circle class="s-wheel s-wheel-live" cx="17.3" cy="17" r="2.1"/><circle class="s-slot-dot" cx="9" cy="4" r="1.1" fill="currentColor" stroke="none"/>',
      car: '<path fill="currentColor" fill-opacity="0.14" d="M5 17H3.5a.5.5 0 0 1-.5-.5v-3c0-.5.3-.9.8-1.1l1.9-.7 2.2-3.3a2 2 0 0 1 1.7-.9h5.6a2 2 0 0 1 1.5.7l3 3.5 1.4.4c.5.1.9.6.9 1.1v3.3a.5.5 0 0 1-.5.5H19"/><path d="M9 17h6"/><circle class="s-wheel" cx="7" cy="17" r="2"/><circle class="s-wheel" cx="17" cy="17" r="2"/><path class="s-sheen" d="M7.5 11.6h9.5"/>',
      carLive: '<path fill="currentColor" fill-opacity="0.16" d="M5 17H3.5a.5.5 0 0 1-.5-.5v-3c0-.5.3-.9.8-1.1l1.9-.7 2.2-3.3a2 2 0 0 1 1.7-.9h5.6a2 2 0 0 1 1.5.7l3 3.5 1.4.4c.5.1.9.6.9 1.1v3.3a.5.5 0 0 1-.5.5H19"/><path d="M9 17h6"/><circle class="s-wheel s-wheel-live" cx="7" cy="17" r="2"/><circle class="s-wheel s-wheel-live" cx="17" cy="17" r="2"/><path class="s-vapor-1" d="M9 3.5c0 1.2 1.2 1.8 0 3"/><path class="s-vapor-2" d="M14.5 3.5c0 1.2 1.2 1.8 0 3"/>',
      report: '<path d="M3.5 20h17"/><rect class="s-bar-1" x="6" y="12" width="2.6" height="5.5" rx="0.8" fill="currentColor" fill-opacity="0.3"/><rect class="s-bar-2" x="10.7" y="8.5" width="2.6" height="9" rx="0.8" fill="currentColor" fill-opacity="0.5"/><rect class="s-bar-3" x="15.4" y="5.5" width="2.6" height="12" rx="0.8" fill="currentColor" fill-opacity="0.8"/><path d="m5.5 9.5 4.5-3 3.5 1.5 5-4"/>',
      bell: '<g class="s-bell-clapper"><path fill="currentColor" fill-opacity="0.14" d="M18 8.2a6 6 0 0 0-12 0c0 6.6-2.8 7.8-2.8 7.8h17.6S18 14.8 18 8.2z"/><path d="M10.3 19.6a2 2 0 0 0 3.4 0"/></g>',
      pin: '<circle class="s-radar-ring" cx="12" cy="10" r="4.2" stroke-opacity="0.45"/><g class="s-pin-float"><path fill="currentColor" fill-opacity="0.16" d="M19.4 10c0 5.6-7.4 11.4-7.4 11.4S4.6 15.6 4.6 10a7.4 7.4 0 0 1 14.8 0z"/><circle cx="12" cy="10" r="2.5"/></g>',
      search: '<circle cx="11" cy="11" r="7" fill="currentColor" fill-opacity="0.08"/><path d="m20 20-3.6-3.6"/>',
      check: '<path class="s-check-draw" d="M20 6 9 17l-5-5"/>',
      checkCircle: '<circle cx="12" cy="12" r="9.2" fill="currentColor" fill-opacity="0.14"/><path class="s-check-draw" d="m8.2 12.3 2.6 2.6 5.2-5.4"/>',
      close: '<path d="M18 6 6 18M6 6l12 12"/>',
      print: '<path d="M6 9V3h12v6"/><rect x="3" y="9" width="18" height="8" rx="2" fill="currentColor" fill-opacity="0.1"/><path d="M6 14h12v7H6z"/>',
      phone: '<path fill="currentColor" fill-opacity="0.12" d="M21 16.8v2.6a1.9 1.9 0 0 1-2.1 1.9 18.6 18.6 0 0 1-8.1-3 18.3 18.3 0 0 1-5.6-5.6 18.6 18.6 0 0 1-3-8.1A1.9 1.9 0 0 1 4.1 2.5h2.6a1.9 1.9 0 0 1 1.9 1.6c.1.8.3 1.6.6 2.4a1.9 1.9 0 0 1-.4 2L7.6 9.7a15 15 0 0 0 5.6 5.6l1.2-1.2a1.9 1.9 0 0 1 2-.4c.8.3 1.6.5 2.4.6a1.9 1.9 0 0 1 2.2 2.5z"/><path class="s-phone-wave" d="M14.5 3.8a5.2 5.2 0 0 1 5 5"/><path class="s-phone-wave s-phone-wave--2" d="M14.5 7.2a2 2 0 0 1 1.9 1.9"/>',
      whatsapp: '<path fill="currentColor" stroke="none" d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2c-1.6 0-3.1-.4-4.4-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.3-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2c0 1.3.9 2.5 1.1 2.7.1.2 1.8 2.8 4.4 3.9 1.6.7 2.3.8 3.1.6.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.1-.3-.2-.5-.3z"/>',
      compass: '<circle cx="12" cy="12" r="9.2" fill="currentColor" fill-opacity="0.1"/><polygon class="s-compass-needle" points="16.2,7.8 13.5,13.5 7.8,16.2 10.5,10.5" fill="currentColor" fill-opacity="0.28"/>',
      worksheet: '<rect x="4.5" y="3.5" width="15" height="17.5" rx="2.4" fill="currentColor" fill-opacity="0.1"/><path d="M9 3.5h6v2.2H9z"/><path class="s-scan-line" d="M7.5 10.5h9" stroke="#0ea5e9"/><path d="m8 15.2 1.8 1.8 3.4-3.5"/>',
      camera: '<path fill="currentColor" fill-opacity="0.12" d="M3.5 8.2A2 2 0 0 1 5.5 6.2h2l1.4-2h6.2l1.4 2h2a2 2 0 0 1 2 2v9.6a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/><circle class="s-aperture" cx="12" cy="12.8" r="3.4"/>',
      bolt: '<path class="s-volt" fill="currentColor" fill-opacity="0.22" d="M13.2 2 4.2 13.5h7.6L10.8 22l9-11.5h-7.6z"/>',
      miamiSun: '<g class="s-sun-rays"><circle cx="12" cy="10.5" r="3.5" fill="#0ea5e9" fill-opacity="0.25"/><path d="M12 3.2v1.8M12 16v1.8M4.7 10.5h1.8M17.5 10.5h1.8M6.8 5.3l1.3 1.3M15.9 14.4l1.3 1.3M17.2 5.3l-1.3 1.3M8.1 14.4l-1.3 1.3"/></g><path d="M3 19.5c2.2-1.2 4.4 1.2 6.6 0s4.4-1.2 6.6 0 3.2.8 4.8 0" stroke="#0284c7"/>',
      mobile: '<rect x="6.2" y="2.2" width="11.6" height="19.6" rx="2.5" fill="currentColor" fill-opacity="0.12"/><path d="M10.4 18.8h3.2"/><circle class="s-slot-dot" cx="12" cy="10.5" r="2" fill="currentColor" stroke="none"/>',
      logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5M21 12H9"/>',
      building: '<rect x="4" y="3" width="16" height="18" rx="2" fill="currentColor" fill-opacity="0.12"/><path d="M9 7h2M13 7h2M9 11h2M13 11h2M9 15h2M13 15h2M10 21v-3h4v3"/>',
      mail: '<rect x="2.5" y="4.5" width="19" height="15" rx="2.4" fill="currentColor" fill-opacity="0.1"/><path d="m3 6.5 9 6 9-6"/>',
      download: '<path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/><g class="s-dl-arrow"><path d="M12 3v12M7.5 10.8 12 15.3l4.5-4.5"/></g>',
      refresh: '<path d="M21 12a9 9 0 1 1-2.6-6.4"/><path d="M21 3v6h-6"/>',
      eye: '<path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z"/><circle cx="12" cy="12" r="2.8"/>',
      eyeOff: '<path d="M17.9 17.9A10.6 10.6 0 0 1 12 19c-6.4 0-10-7-10-7a18 18 0 0 1 5.1-5.8M9.9 5.2A9.8 9.8 0 0 1 12 5c6.4 0 10 7 10 7a18.4 18.4 0 0 1-2.3 3.4"/><path d="M3 3l18 18"/>',
      arrowRight: '<path d="M5 12h14M13 6l6 6-6 6"/>',
      arrowLeft: '<path d="M19 12H5M11 18l-6-6 6-6"/>',
      menu: '<path d="M4 6.5h16M4 12h16M4 17.5h11"/>',
      shield: '<path fill="currentColor" fill-opacity="0.14" d="M12 2.5 4.5 5.5v5.6c0 4.6 3.2 8.5 7.5 10.4 4.3-1.9 7.5-5.8 7.5-10.4V5.5z"/><path class="s-check-draw" d="m8.6 12.2 2.3 2.3 4.6-4.8"/>'
    };
    return `<svg class="s-ico" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name] || paths.home}</svg>`;
  }

  /* ============================
     1. DASHBOARD VIEW (/inicio)
     ============================ */
  function renderDashboard() {
    const tInfo = dateInfo(today);
    const todayAppts = db.appointments
      .filter((a) => a.date === today && a.status !== "cancelled")
      .sort((a, b) => a.startMin - b.startMin)
      .map(enrichAppt);

    const confirmedCount = todayAppts.filter((a) => a.status === "confirmed" || a.status === "in_progress").length;
    const completedCount = todayAppts.filter((a) => a.status === "completed").length;
    const pendingAll = db.appointments.filter((a) => a.status === "pending").length;
    const overlapsToday = findOverlaps(today).size;

    const ymPrefix = today.slice(0, 7);
    const monthAppts = db.appointments.filter((a) => a.date.startsWith(ymPrefix) && a.status !== "cancelled");
    const monthTotalCents = monthAppts.reduce((s, a) => s + a.priceCents, 0);
    const monthPaidCents = monthAppts.filter((a) => a.paid).reduce((s, a) => s + a.priceCents, 0);

    const unpaidDone = db.appointments.filter((a) => a.status === "completed" && !a.paid);
    const unpaidCents = unpaidDone.reduce((s, a) => s + a.priceCents, 0);

    const nextAppt = todayAppts.find((a) => a.status === "in_progress") || todayAppts.find((a) => a.status === "confirmed" || a.status === "pending");

    // 7-day chart data
    const chartDays = [];
    for (let offset = -4; offset <= 2; offset++) {
      const iso = Store.addDays(today, offset);
      const list = db.appointments.filter((a) => a.date === iso && a.status !== "cancelled");
      const cents = list.reduce((s, a) => s + a.priceCents, 0);
      chartDays.push({ iso, label: dateInfo(iso).short, count: list.length, cents });
    }
    const maxCents = Math.max(10000, ...chartDays.map((d) => d.cents));

    // Top services
    const svcTotals = db.services.map((svc) => {
      const list = db.appointments.filter((a) => a.serviceId === svc.id && a.status !== "cancelled");
      return {
        svc,
        count: list.length,
        cents: list.reduce((s, a) => s + a.priceCents, 0)
      };
    }).sort((a, b) => b.cents - a.cents);
    const topSvcMax = Math.max(1, ...svcTotals.map((s) => s.cents));

    return `
      <div class="page-wrap">
        <div class="page-head">
          <div>
            <p class="page-sub" style="margin:0 0 2px">${tInfo.weekday} ${tInfo.d} de ${tInfo.month} · Miami</p>
            <h1 class="page-title">Hola, ${esc(ui.currentUser?.name || "Demo")}</h1>
          </div>
          <div style="display:flex;gap:0.45rem;flex-wrap:wrap">
            <button type="button" class="btn btn-brand btn-sm" data-nav="orders">${icon("plus", 15)} Nuevo pedido</button>
            <button type="button" class="btn btn-sm" data-nav-cal="map">${icon("routeMap", 15)} Rutas GPS</button>
          </div>
        </div>

        ${nextAppt ? `
          <button type="button" class="live-strip" data-open-appt="${nextAppt.id}">
            <div style="display:flex;align-items:center;gap:0.7rem;min-width:0">
              <span class="live-pulse-dot"></span>
              <div style="min-width:0">
                <div style="font-size:0.72rem;color:#7dd3fc;font-weight:700;text-transform:uppercase;letter-spacing:0.06em">
                  ${nextAppt.status === "in_progress" ? "En servicio ahora" : "Próximo servicio"} · ${Store.formatMinutes(nextAppt.startMin)}
                </div>
                <div style="font-size:0.9rem;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">
                  ${esc(nextAppt.customer.firstName)} ${esc(nextAppt.customer.lastName)} · ${esc(nextAppt.service.shortName || nextAppt.service.name)}
                </div>
                <div style="font-size:0.75rem;color:#94a3b8;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">
                  ${esc(nextAppt.address.city)} · ${esc(nextAppt.technician.name)}
                </div>
              </div>
            </div>
            <span style="color:#38bdf8;flex-shrink:0">${icon("arrowRight", 18)}</span>
          </button>
        ` : ""}

        <div class="kpi-grid">
          <button type="button" class="kpi-card" data-nav-cal="day">
            <span style="font-size:0.8rem;color:var(--soft);font-weight:600;display:flex;justify-content:space-between;width:100%">Citas hoy <span class="kpi-ico-box" style="background:var(--brand-soft);color:var(--brand)">${icon("calendar", 17)}</span></span>
            <span class="kpi-val">${todayAppts.length}</span>
            <span style="font-size:0.75rem;color:var(--muted)">${confirmedCount} en agenda · ${completedCount} completadas</span>
          </button>
          <button type="button" class="kpi-card" data-nav="alerts">
            <span style="font-size:0.8rem;color:var(--soft);font-weight:600;display:flex;justify-content:space-between;width:100%">Por confirmar <span class="kpi-ico-box" style="background:var(--warning-soft);color:var(--warning)">${icon("bell", 17)}</span></span>
            <span class="kpi-val" style="color:${pendingAll > 0 ? "var(--warning)" : "var(--ink)"}">${pendingAll}</span>
            <span style="font-size:0.75rem;color:var(--muted)">Reservas web entrantes</span>
          </button>
          <button type="button" class="kpi-card" data-nav-cal="day">
            <span style="font-size:0.8rem;color:var(--soft);font-weight:600;display:flex;justify-content:space-between;width:100%">Conflictos hoy <span class="kpi-ico-box" style="background:var(--success-soft);color:var(--success)">${icon("shield", 17)}</span></span>
            <span class="kpi-val" style="color:${overlapsToday > 0 ? "var(--attention)" : "var(--ink)"}">${overlapsToday}</span>
            <span style="font-size:0.75rem;color:var(--muted)">${overlapsToday > 0 ? "Revisa los horarios" : "Sin choques entre vans"}</span>
          </button>
          <button type="button" class="kpi-card" data-nav="reports">
            <span style="font-size:0.8rem;color:var(--soft);font-weight:600;display:flex;justify-content:space-between;width:100%">Vendido en ${tInfo.month} <span class="kpi-ico-box" style="background:var(--brand-soft);color:var(--brand)">${icon("report", 17)}</span></span>
            <span class="kpi-val">${Store.formatMoney(monthTotalCents)}</span>
            <span style="font-size:0.75rem;color:var(--muted)">${monthAppts.length} servicios · ${Store.formatMoney(monthPaidCents)} cobrado</span>
          </button>
          <button type="button" class="kpi-card" data-nav="alerts">
            <span style="font-size:0.8rem;color:var(--soft);font-weight:600;display:flex;justify-content:space-between;width:100%">Pendiente de cobro <span class="kpi-ico-box" style="background:var(--attention-soft);color:var(--attention)">${icon("tag", 17)}</span></span>
            <span class="kpi-val" style="color:${unpaidCents > 0 ? "var(--attention)" : "var(--ink)"}">${Store.formatMoney(unpaidCents)}</span>
            <span style="font-size:0.75rem;color:var(--muted)">${unpaidDone.length} completada(s) sin cobrar</span>
          </button>
        </div>

        <div class="dash-cols">
          <section class="card">
            <h2 class="card-title">
              <span>Agenda de hoy en Miami (${todayAppts.length} servicios)</span>
              <button type="button" class="btn btn-sm" data-nav-cal="map">${icon("pin", 14)} Ver en mapa</button>
            </h2>
            <div style="display:flex;flex-direction:column;gap:0.55rem">
              ${todayAppts.map((a) => `
                <div class="route-stop-row" data-open-appt="${a.id}" style="margin:0;padding:0.7rem 0.8rem">
                  <span class="tech-dot" style="background:${a.technician.color}">${initials(a.technician.name)}</span>
                  <div style="flex:1;min-width:0">
                    <div style="display:flex;align-items:center;justify-content:space-between;gap:0.5rem">
                      <strong style="font-size:0.88rem">${Store.formatRange(a.startMin, a.durationMin)} · ${esc(a.customer.firstName)} ${esc(a.customer.lastName)}</strong>
                      ${statusBadge(a.status)}
                    </div>
                    <div style="font-size:0.8rem;color:var(--brand-ink);font-weight:600;margin-top:2px">${esc(a.service.name)} · ${Store.formatMoney(a.priceCents)}</div>
                    <div style="font-size:0.77rem;color:var(--soft);margin-top:2px"><span class="inline-meta">${icon("car", 14)} ${esc(a.vehText)}</span> · <span class="inline-meta">${icon("pin", 14)} ${esc(a.address.line1)}, ${esc(a.address.city)}</span></div>
                  </div>
                </div>
              `).join("")}
            </div>
          </section>

          <div style="display:flex;flex-direction:column;gap:1rem">
            <section class="card">
              <h2 class="card-title"><span>Movimiento (7 días)</span><span style="font-size:0.78rem;color:var(--muted);font-weight:500">Miami Metro</span></h2>
              <div style="display:grid;grid-template-columns:repeat(7,1fr);gap:0.45rem;align-items:end;height:148px;padding-top:1rem">
                ${chartDays.map((d) => {
                  const pct = Math.max(10, Math.round((d.cents / maxCents) * 100));
                  const isT = d.iso === today;
                  return `
                    <div style="display:flex;flex-direction:column;align-items:center;gap:4px;height:100%;justify-content:flex-end">
                      <span style="font-size:0.68rem;font-weight:700;color:var(--soft)">${d.cents ? Store.formatMoney(d.cents) : "—"}</span>
                      <div style="width:100%;max-width:30px;height:${pct}%;border-radius:6px 6px 3px 3px;background:${isT ? "var(--brand)" : "#bae6fd"}"></div>
                      <span style="font-size:0.68rem;color:${isT ? "var(--brand-ink)" : "var(--muted)"};font-weight:${isT ? "700" : "500"}">${d.label.split(" ")[0]} ${d.label.split(" ")[1]}</span>
                    </div>
                  `;
                }).join("")}
              </div>
            </section>

            <section class="card">
              <h2 class="card-title"><span>Paquetes más solicitados</span></h2>
              <div style="display:flex;flex-direction:column;gap:0.65rem">
                ${svcTotals.map(({ svc, count, cents }) => `
                  <div>
                    <div style="display:flex;justify-content:space-between;font-size:0.82rem;margin-bottom:4px">
                      <strong>${esc(svc.name)}</strong>
                      <span style="color:var(--soft)">${count} citas · <strong>${Store.formatMoney(cents)}</strong></span>
                    </div>
                    <div style="height:7px;border-radius:999px;background:var(--canvas);overflow:hidden">
                      <div style="height:100%;width:${Math.round((cents / topSvcMax) * 100)}%;background:linear-gradient(90deg,#38bdf8,#0284c7);border-radius:999px"></div>
                    </div>
                  </div>
                `).join("")}
              </div>
            </section>
          </div>
        </div>
      </div>
    `;
  }

  /* ============================================
     2. CALENDAR (DAY / WEEK / MONTH) & MIAMI MAP
     ============================================ */
  function renderCalendar() {
    const dInfo = dateInfo(ui.calDate);
    const activeTechs = db.technicians.filter((t) => t.active);
    const visibleTechs = ui.calTech === "all" ? activeTechs : activeTechs.filter((t) => t.id === ui.calTech);

    const filterFn = (a) => {
      if (a.status === "cancelled" && ui.calStatus !== "cancelled") return false;
      if (ui.calTech !== "all" && a.technicianId !== ui.calTech) return false;
      if (ui.calStatus !== "all" && a.status !== ui.calStatus) return false;
      return true;
    };

    const toolbar = `
      <div class="cal-toolbar">
        <div style="display:flex;flex-wrap:wrap;align-items:center;gap:0.5rem">
          <div class="seg-group">
            <button type="button" class="seg-btn${ui.calMode === "day" ? " is-active" : ""}" data-cal-mode="day">Día</button>
            <button type="button" class="seg-btn${ui.calMode === "week" ? " is-active" : ""}" data-cal-mode="week">Semana</button>
            <button type="button" class="seg-btn${ui.calMode === "month" ? " is-active" : ""}" data-cal-mode="month">Mes</button>
            <button type="button" class="seg-btn${ui.calMode === "map" ? " is-active" : ""}" data-cal-mode="map">${icon("routeMap", 15)} Mapa y rutas</button>
          </div>
          <div style="display:inline-flex;align-items:center;gap:4px">
            <button type="button" class="btn btn-sm" id="calPrevBtn">‹</button>
            <button type="button" class="btn btn-sm" id="calTodayBtn" style="${ui.calDate === today ? "background:var(--brand-soft);color:var(--brand-ink);border-color:#7dd3fc" : ""}">Hoy</button>
            <button type="button" class="btn btn-sm" id="calNextBtn">›</button>
            <input type="date" class="inp" id="calDatePicker" value="${ui.calDate}" style="width:auto;padding:0.3rem 0.55rem;font-size:0.8rem">
          </div>
        </div>
        <div style="display:flex;flex-wrap:wrap;align-items:center;gap:0.5rem">
          <select class="inp" id="calTechFilter" style="width:auto;padding:0.35rem 0.65rem;font-size:0.8rem">
            <option value="all">Todas las vans (${activeTechs.length})</option>
            ${activeTechs.map((t) => `<option value="${t.id}" ${ui.calTech === t.id ? "selected" : ""}>${esc(t.name)} (${esc(t.unit.split(" · ")[0])})</option>`).join("")}
          </select>
          <select class="inp" id="calStatusFilter" style="width:auto;padding:0.35rem 0.65rem;font-size:0.8rem">
            <option value="all" ${ui.calStatus === "all" ? "selected" : ""}>Todos los estados</option>
            <option value="pending" ${ui.calStatus === "pending" ? "selected" : ""}>Por confirmar</option>
            <option value="confirmed" ${ui.calStatus === "confirmed" ? "selected" : ""}>Confirmadas</option>
            <option value="in_progress" ${ui.calStatus === "in_progress" ? "selected" : ""}>En servicio</option>
            <option value="completed" ${ui.calStatus === "completed" ? "selected" : ""}>Completadas</option>
          </select>
          <button type="button" class="btn btn-brand btn-sm" data-nav="orders">${icon("plus", 14)} Nuevo pedido</button>
        </div>
      </div>
    `;

    let bodyHtml = "";

    if (ui.calMode === "day") {
      const dayAppts = db.appointments.filter((a) => a.date === ui.calDate && filterFn(a)).map(enrichAppt);
      const startHour = 8;
      const endHour = 19; // 8 AM to 7 PM
      const pxPerHour = 68;
      const cols = `66px repeat(${visibleTechs.length}, minmax(210px, 1fr))`;

      const hoursCells = [];
      for (let h = startHour; h < endHour; h++) {
        hoursCells.push(`<div class="hour-cell">${Store.formatMinutes(h * 60)}</div>`);
      }

      bodyHtml = `
        <div class="day-board">
          <div class="day-board-inner">
            <div class="lane-headers" style="grid-template-columns:${cols}">
              <div style="padding:0.7rem 0.5rem;font-size:0.72rem;color:var(--muted);text-align:right;font-weight:700">HORA</div>
              ${visibleTechs.map((t) => {
                const count = dayAppts.filter((a) => a.technicianId === t.id).length;
                return `
                  <div class="lane-hdr">
                    <span class="tech-dot" style="background:${t.color}">${initials(t.name)}</span>
                    <div style="min-width:0">
                      <div style="font-weight:700;font-size:0.86rem">${esc(t.name)}</div>
                      <div style="font-size:0.72rem;color:var(--muted)">${esc(t.unit)} · ${count} cita(s)</div>
                    </div>
                  </div>
                `;
              }).join("")}
            </div>
            <div class="lanes-body" style="grid-template-columns:${cols}">
              <div class="hours-col">${hoursCells.join("")}</div>
              ${visibleTechs.map((t) => {
                const techAppts = dayAppts.filter((a) => a.technicianId === t.id);
                const slotHits = [];
                for (let h = startHour; h < endHour; h++) {
                  slotHits.push(`<div class="lane-slot-hit" title="Crear cita a las ${Store.formatMinutes(h * 60)} con ${esc(t.name)}" data-quick-slot="${h * 60}" data-quick-tech="${t.id}"></div>`);
                }
                const tickets = techAppts.map((a) => {
                  const topPx = Math.max(0, ((a.startMin - startHour * 60) / 60) * pxPerHour);
                  const heightPx = Math.max(54, (a.durationMin / 60) * pxPerHour - 4);
                  return `
                    <div class="appt-ticket" data-open-appt="${a.id}" style="top:${topPx}px;height:${heightPx}px;border-left-color:${t.color}">
                      <div style="display:flex;justify-content:space-between;align-items:center;gap:4px">
                        <strong style="font-size:0.76rem;color:var(--ink)">${Store.formatMinutes(a.startMin)} · ${esc(a.customer.firstName)} ${esc(a.customer.lastName)}</strong>
                        ${statusBadge(a.status)}
                      </div>
                      <div style="font-size:0.75rem;font-weight:700;color:var(--brand-ink)">${esc(a.service.shortName || a.service.name)} · ${Store.formatMoney(a.priceCents)}</div>
                      <div style="font-size:0.72rem;color:var(--soft);white-space:nowrap;overflow:hidden;text-overflow:ellipsis" class="inline-meta">${icon("car", 13)} ${esc(a.vehText)}</div>
                      <div style="font-size:0.7rem;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis" class="inline-meta">${icon("pin", 13)} ${esc(a.address.city)} (${esc(a.address.zip)})</div>
                    </div>
                  `;
                }).join("");
                return `<div class="tech-lane">${slotHits.join("")}${tickets}</div>`;
              }).join("")}
            </div>
          </div>
        </div>
      `;
    } else if (ui.calMode === "week") {
      const baseInfo = dateInfo(ui.calDate);
      const startOfWeek = Store.addDays(ui.calDate, -baseInfo.dow);
      const days = Array.from({ length: 7 }, (_, i) => Store.addDays(startOfWeek, i));
      bodyHtml = `
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:0.75rem">
          ${days.map((iso) => {
            const inf = dateInfo(iso);
            const list = db.appointments.filter((a) => a.date === iso && filterFn(a)).sort((a, b) => a.startMin - b.startMin).map(enrichAppt);
            const isT = iso === today;
            return `
              <div class="card" style="padding:0.85rem;border-color:${isT ? "var(--brand)" : "var(--hair)"}">
                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:0.65rem">
                  <button type="button" class="btn btn-sm" data-jump-day="${iso}" style="font-weight:700">${inf.weekday.slice(0, 3)} ${inf.d}</button>
                  <span style="font-size:0.75rem;color:var(--muted)">${list.length} cita(s)</span>
                </div>
                <div style="display:flex;flex-direction:column;gap:0.45rem">
                  ${list.length ? list.map((a) => `
                    <div class="route-stop-row" data-open-appt="${a.id}" style="margin:0;flex-direction:column;align-items:flex-start;gap:2px;border-left:3px solid ${a.technician.color}">
                      <div style="display:flex;justify-content:space-between;width:100%;font-size:0.76rem">
                        <strong>${Store.formatMinutes(a.startMin)}</strong>
                        <span>${Store.formatMoney(a.priceCents)}</span>
                      </div>
                      <div style="font-size:0.8rem;font-weight:600">${esc(a.customer.firstName)} ${esc(a.customer.lastName)}</div>
                      <div style="font-size:0.73rem;color:var(--soft)">${esc(a.service.shortName || a.service.name)} · ${esc(a.address.city)}</div>
                    </div>
                  `).join("") : `<p style="font-size:0.78rem;color:var(--muted);margin:0.5rem 0">Sin servicios</p>`}
                </div>
              </div>
            `;
          }).join("")}
        </div>
      `;
    } else if (ui.calMode === "month") {
      const [y, m] = ui.calDate.split("-").map(Number);
      const firstDow = new Date(Date.UTC(y, m - 1, 1, 12, 0, 0)).getUTCDay();
      const totalDays = new Date(y, m, 0).getDate();
      const cells = [];
      for (let i = 0; i < firstDow; i++) cells.push(`<div style="background:#f8fafc;min-height:84px;border-radius:8px"></div>`);
      for (let d = 1; d <= totalDays; d++) {
        const iso = `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
        const list = db.appointments.filter((a) => a.date === iso && filterFn(a));
        const rev = list.reduce((s, a) => s + a.priceCents, 0);
        cells.push(`
          <button type="button" data-jump-day="${iso}" class="card" style="padding:0.55rem;min-height:88px;text-align:left;cursor:pointer;display:flex;flex-direction:column;justify-content:space-between;border-color:${iso === today ? "var(--brand)" : "var(--hair)"}">
            <span style="font-weight:700;font-size:0.84rem">${d}</span>
            ${list.length ? `
              <div>
                <span class="badge badge--confirmed" style="font-size:0.68rem">${list.length} lavado(s)</span>
                <div style="font-size:0.72rem;font-weight:700;color:var(--soft);margin-top:2px">${Store.formatMoney(rev)}</div>
              </div>
            ` : `<span style="font-size:0.7rem;color:#cbd5e1">—</span>`}
          </button>
        `);
      }
      bodyHtml = `
        <div class="card">
          <div style="display:grid;grid-template-columns:repeat(7,1fr);gap:6px;margin-bottom:6px;text-align:center;font-size:0.74rem;font-weight:700;color:var(--muted)">
            <span>Dom</span><span>Lun</span><span>Mar</span><span>Mié</span><span>Jue</span><span>Vie</span><span>Sáb</span>
          </div>
          <div style="display:grid;grid-template-columns:repeat(7,1fr);gap:6px">${cells.join("")}</div>
        </div>
      `;
    } else if (ui.calMode === "map") {
      const mapAppts = getOrderedStopsForDate(ui.calDate, visibleTechs);
      bodyHtml = `
        <div class="map-split">
          <div class="card" style="max-height:560px;overflow-y:auto">
            <h2 class="card-title">
              <span>Rutas del día · Miami</span>
              <button type="button" class="btn btn-sm" id="optimizeRoutesBtn" title="Ordenar paradas por cercanía en Miami">${icon("bolt", 15)} Optimizar rutas</button>
            </h2>
            ${visibleTechs.map((t) => {
              const stops = mapAppts.filter((s) => s.technicianId === t.id);
              const miles = calcRouteMiles(stops);
              return `
                <div style="margin-bottom:1rem">
                  <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:0.45rem">
                    <span style="display:inline-flex;align-items:center;gap:0.45rem;font-weight:700;font-size:0.86rem">
                      <span style="width:12px;height:12px;border-radius:99px;background:${t.color};display:inline-block"></span>
                      ${esc(t.name)}
                    </span>
                    <span style="font-size:0.74rem;color:var(--muted)">${stops.length} paradas · ${miles.toFixed(1)} mi (~${Math.round(miles * 2.6)} min)</span>
                  </div>
                  ${stops.length ? stops.map((s, idx) => `
                    <div class="route-stop-row" data-open-appt="${s.id}">
                      <span class="stop-num-pin" style="background:${t.color}">${idx + 1}</span>
                      <div style="flex:1;min-width:0">
                        <div style="font-size:0.8rem;font-weight:700">${Store.formatMinutes(s.startMin)} · ${esc(s.customer.firstName)} ${esc(s.customer.lastName)}</div>
                        <div style="font-size:0.73rem;color:var(--soft);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(s.service.shortName || s.service.name)} · ${esc(s.address.line1)}, ${esc(s.address.city)}</div>
                      </div>
                      <div style="display:flex;flex-direction:column;gap:2px">
                        <button type="button" class="btn btn-sm" style="padding:1px 5px;font-size:0.68rem" data-move-stop="${s.id}" data-dir="-1" data-tech="${t.id}" ${idx === 0 ? "disabled" : ""}>↑</button>
                        <button type="button" class="btn btn-sm" style="padding:1px 5px;font-size:0.68rem" data-move-stop="${s.id}" data-dir="1" data-tech="${t.id}" ${idx === stops.length - 1 ? "disabled" : ""}>↓</button>
                      </div>
                    </div>
                  `).join("") : `<p style="font-size:0.78rem;color:var(--muted);margin:0.25rem 0 0.6rem">Sin paradas asignadas este día.</p>`}
                </div>
              `;
            }).join("")}
          </div>
          <div class="miami-ops-map" id="miamiOpsMap"></div>
        </div>
      `;
    }

    return `
      <div class="page-wrap">
        <div class="page-head">
          <div>
            <p class="page-sub" style="margin:0 0 2px">${ui.calMode === "map" ? "Rutas GPS · Miami" : "Agenda por van"}</p>
            <h1 class="page-title">${dInfo.long}</h1>
          </div>
        </div>
        ${toolbar}
        ${bodyHtml}
      </div>
    `;
  }

  function getOrderedStopsForDate(date, techs) {
    const raw = db.appointments
      .filter((a) => a.date === date && a.status !== "cancelled" && (ui.calStatus === "all" || a.status === ui.calStatus))
      .map(enrichAppt);
    const out = [];
    techs.forEach((t) => {
      const list = raw.filter((a) => a.technicianId === t.id).sort((a, b) => a.startMin - b.startMin);
      const key = `${date}:${t.id}`;
      const savedOrder = db.routeOrders && db.routeOrders[key];
      if (Array.isArray(savedOrder) && savedOrder.length) {
        list.sort((a, b) => {
          const ia = savedOrder.indexOf(a.id);
          const ib = savedOrder.indexOf(b.id);
          return (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib);
        });
      }
      out.push(...list);
    });
    return out;
  }

  function distMiles(lat1, lng1, lat2, lng2) {
    const rad = Math.PI / 180;
    const a = Math.sin(((lat2 - lat1) * rad) / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(((lng2 - lng1) * rad) / 2) ** 2;
    return 2 * 3958.8 * Math.asin(Math.sqrt(a));
  }

  function calcRouteMiles(stops) {
    let total = 0;
    for (let i = 1; i < stops.length; i++) {
      total += distMiles(stops[i - 1].address.lat, stops[i - 1].address.lng, stops[i].address.lat, stops[i].address.lng);
    }
    return total;
  }

  function mountMiamiOpsMap() {
    const el = document.getElementById("miamiOpsMap");
    if (!el) return;
    if (!window.L) {
      const activeTechs = db.technicians.filter((t) => t.active);
      const visibleTechs = ui.calTech === "all" ? activeTechs : activeTechs.filter((t) => t.id === ui.calTech);
      const ordered = getOrderedStopsForDate(ui.calDate, visibleTechs);
      const proj = (lat, lng) => {
        const x = ((lng - (-80.44)) / ((-80.09) - (-80.44))) * 680;
        const y = ((25.99 - lat) / (25.99 - 25.63)) * 520;
        return [Math.max(36, Math.min(644, x)), Math.max(36, Math.min(484, y))];
      };
      const linesHtml = [];
      const pinsHtml = [];
      visibleTechs.forEach((t) => {
        const stops = ordered.filter((s) => s.technicianId === t.id);
        const pts = stops.map((s) => proj(s.address.lat, s.address.lng));
        if (pts.length > 1) {
          linesHtml.push(`<polyline points="${pts.map((p) => p[0].toFixed(1) + "," + p[1].toFixed(1)).join(" ")}" fill="none" stroke="${t.color}" class="s-route-dash" stroke-width="3.5" stroke-dasharray="8 6" opacity="0.92"/>`);
        }
        stops.forEach((s, idx) => {
          const [x, y] = pts[idx];
          pinsHtml.push(`<g data-svg-stop="${s.id}" style="cursor:pointer">
            <circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="15" fill="${t.color}" stroke="#fff" stroke-width="2.5"/>
            <text x="${x.toFixed(1)}" y="${(y + 4).toFixed(1)}" text-anchor="middle" fill="#fff" font-size="11.5" font-weight="800">${idx + 1}</text>
            <rect x="${(x + 18).toFixed(1)}" y="${(y - 12).toFixed(1)}" width="136" height="24" rx="6" fill="rgba(11,18,32,0.86)"/>
            <text x="${(x + 25).toFixed(1)}" y="${(y + 4).toFixed(1)}" fill="#fff" font-size="10.5" font-weight="600">${esc(s.customer.firstName)} · ${esc(s.address.city)}</text>
          </g>`);
        });
      });
      el.innerHTML = `<svg viewBox="0 0 680 520" style="width:100%;height:100%;display:block;background:#dbeafe">
        <rect width="680" height="520" fill="#f1f5f9"/>
        <!-- Biscayne Bay & Atlantic Ocean -->
        <path d="M510 0 L495 140 L482 265 L470 390 L445 520 L680 520 L680 0 Z" fill="#bae6fd"/>
        <!-- Miami Beach barrier island -->
        <path d="M548 80 C560 155 556 235 546 295 C538 295 532 235 536 80 Z" fill="#f8fafc" stroke="#93c5fd"/>
        <!-- Key Biscayne -->
        <path d="M532 355 C540 385 538 418 530 435 C522 418 522 385 532 355 Z" fill="#f8fafc" stroke="#93c5fd"/>
        <!-- Major Miami Highways I-95 / 836 / 826 -->
        <path d="M475 0 L458 175 L442 290 L380 410 L320 520" stroke="#cbd5e1" stroke-width="5" fill="none"/>
        <path d="M80 282 L442 290 L548 268" stroke="#cbd5e1" stroke-width="4" fill="none"/>
        <path d="M458 95 C310 100 230 175 225 285 C220 380 250 455 310 510" stroke="#cbd5e1" stroke-width="4" fill="none"/>
        <text x="435" y="312" text-anchor="end" fill="#64748b" font-size="11" font-weight="700">BRICKELL · MIAMI</text>
        <text x="215" y="268" text-anchor="middle" fill="#94a3b8" font-size="10.5" font-weight="700">DORAL</text>
        <text x="355" y="365" text-anchor="middle" fill="#94a3b8" font-size="10.5" font-weight="700">CORAL GABLES</text>
        <text x="588" y="248" text-anchor="start" fill="#0369a1" font-size="10.5" font-weight="700">MIAMI BEACH</text>
        <text x="505" y="45" text-anchor="end" fill="#94a3b8" font-size="10.5" font-weight="700">AVENTURA</text>
        <text x="255" y="465" text-anchor="middle" fill="#94a3b8" font-size="10.5" font-weight="700">KENDALL</text>
        ${linesHtml.join("")}
        ${pinsHtml.join("")}
      </svg>`;
      el.querySelectorAll("[data-svg-stop]").forEach((g) => {
        g.addEventListener("click", () => {
          ui.selectedApptId = g.dataset.svgStop;
          renderDrawer();
        });
      });
      return;
    }
    opsMap = L.map(el).setView([25.774, -80.21], 11);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: "&copy; OpenStreetMap"
    }).addTo(opsMap);

    const activeTechs = db.technicians.filter((t) => t.active);
    const visibleTechs = ui.calTech === "all" ? activeTechs : activeTechs.filter((t) => t.id === ui.calTech);
    const ordered = getOrderedStopsForDate(ui.calDate, visibleTechs);
    const bounds = [];

    visibleTechs.forEach((t) => {
      const stops = ordered.filter((s) => s.technicianId === t.id);
      const latlngs = [];
      stops.forEach((stop, idx) => {
        const pt = [stop.address.lat, stop.address.lng];
        latlngs.push(pt);
        bounds.push(pt);
        const unconf = stop.status === "pending";
        const markerHtml = `
          <div style="position:relative">
            <div style="width:30px;height:30px;border-radius:999px;background:${t.color};color:#fff;border:2.5px solid #fff;font-weight:800;font-size:12px;display:flex;align-items:center;justify-content:center;box-shadow:0 4px 10px rgba(0,0,0,0.35)">${idx + 1}</div>
            ${unconf ? '<span style="position:absolute;top:-5px;right:-5px;width:15px;height:15px;border-radius:99px;background:#d97706;color:#fff;font-size:10px;font-weight:900;display:flex;align-items:center;justify-content:center;border:1.5px solid #fff">!</span>' : ""}
          </div>
        `;
        const mk = L.marker(pt, {
          icon: L.divIcon({ html: markerHtml, className: "", iconSize: [30, 30], iconAnchor: [15, 15] })
        }).addTo(opsMap);
        mk.bindTooltip(`<strong>#${idx + 1} · ${Store.formatMinutes(stop.startMin)}</strong><br>${esc(stop.customer.firstName)} ${esc(stop.customer.lastName)}<br>${esc(stop.service.shortName || stop.service.name)} · ${esc(stop.address.city)}`, { direction: "top", offset: [0, -14] });
        mk.on("click", () => {
          ui.selectedApptId = stop.id;
          renderDrawer();
        });
      });
      if (latlngs.length > 1) {
        L.polyline(latlngs, { color: t.color, weight: 4, opacity: 0.82, dashArray: "8 6" }).addTo(opsMap);
      }
    });

    if (bounds.length > 1) {
      opsMap.fitBounds(bounds, { padding: [42, 42] });
    } else if (bounds.length === 1) {
      opsMap.setView(bounds[0], 13);
    }
  }

  /* ============================================
     3. NEW ORDER BUILDER (/orders/new)
     ============================================ */
  function renderNewOrder() {
    const preset = ui.orderPreset || {};
    const firstCust = db.customers[0];
    const firstSvc = db.services[1] || db.services[0];
    return `
      <div class="page-wrap" style="max-width:54rem">
        <div class="page-head">
          <div>
            <p class="page-sub" style="margin:0 0 2px">Miami, FL</p>
            <h1 class="page-title">Nuevo pedido</h1>
          </div>
        </div>
        <form class="card" id="newOrderForm" style="display:flex;flex-direction:column;gap:1.1rem">
          <div class="form-grid form-grid--2">
            <label class="lbl">
              <span>Cliente</span>
              <select class="inp" id="ordCustomerSelect" name="customerId">
                ${db.customers.map((c) => `<option value="${c.id}" ${preset.customerId === c.id ? "selected" : ""}>${esc(c.firstName)} ${esc(c.lastName)} · ${formatPhone(c.phone)}</option>`).join("")}
                <option value="__new__">+ Crear cliente nuevo rápido…</option>
              </select>
            </label>
            <label class="lbl">
              <span>Unidad móvil / Técnico</span>
              <select class="inp" name="technicianId">
                ${db.technicians.filter((t) => t.active).map((t) => `<option value="${t.id}" ${preset.technicianId === t.id ? "selected" : ""}>${esc(t.name)} (${esc(t.unit)})</option>`).join("")}
              </select>
            </label>
          </div>

          <div id="quickNewCustomerFields" hidden style="padding:0.9rem;border-radius:10px;background:var(--canvas);border:1px solid var(--hair)">
            <div style="font-size:0.82rem;font-weight:700;margin-bottom:0.6rem;color:var(--brand-ink)">Datos del nuevo cliente y su vehículo</div>
            <div class="form-grid form-grid--3">
              <label class="lbl"><span>Nombre *</span><input class="inp" name="newFirstName" placeholder="Carlos"></label>
              <label class="lbl"><span>Apellido *</span><input class="inp" name="newLastName" placeholder="Rivera"></label>
              <label class="lbl"><span>Teléfono *</span><input class="inp" name="newPhone" placeholder="(305) 555-0190"></label>
              <label class="lbl"><span>Dirección en Miami *</span><input class="inp" name="newLine1" placeholder="1450 Brickell Ave"></label>
              <label class="lbl"><span>Ciudad</span><input class="inp" name="newCity" value="Miami"></label>
              <label class="lbl"><span>ZIP</span><input class="inp" name="newZip" value="33131" maxlength="5"></label>
              <label class="lbl"><span>Marca vehículo</span><input class="inp" name="newMake" placeholder="BMW"></label>
              <label class="lbl"><span>Modelo</span><input class="inp" name="newModel" placeholder="X5"></label>
              <label class="lbl">
                <span>Tamaño</span>
                <select class="inp" id="ordNewSize" name="newSize">
                  <option value="sedan">Sedán / coupé</option>
                  <option value="suv" selected>SUV</option>
                  <option value="pickup">Pickup / truck</option>
                  <option value="van">Van / minivan</option>
                </select>
              </label>
            </div>
          </div>

          <div id="existingCustomerSubfields" class="form-grid form-grid--2">
            <label class="lbl">
              <span>Vehículo del cliente</span>
              <select class="inp" id="ordVehicleSelect" name="vehicleId"></select>
            </label>
            <label class="lbl">
              <span>Dirección del servicio</span>
              <select class="inp" id="ordAddressSelect" name="addressId"></select>
            </label>
          </div>

          <div class="form-grid form-grid--3">
            <label class="lbl">
              <span>Paquete / Servicio</span>
              <select class="inp" id="ordServiceSelect" name="serviceId">
                ${db.services.filter((s) => s.active).map((s) => `<option value="${s.id}" ${s.id === firstSvc.id ? "selected" : ""}>${esc(s.name)} (${s.durationMin} min)</option>`).join("")}
              </select>
            </label>
            <label class="lbl">
              <span>Fecha</span>
              <input type="date" class="inp" name="date" value="${preset.date || ui.calDate}">
            </label>
            <label class="lbl">
              <span>Hora de llegada</span>
              <select class="inp" name="startMin">
                ${[480, 510, 540, 570, 600, 660, 720, 780, 840, 900, 960].map((m) => `<option value="${m}" ${(preset.startMin || 600) === m ? "selected" : ""}>${Store.formatMinutes(m)}</option>`).join("")}
              </select>
            </label>
          </div>

          <div class="form-grid form-grid--2">
            <label class="lbl">
              <span>Precio calculado según vehículo (USD)</span>
              <input type="number" class="inp" id="ordPriceDollars" name="priceDollars" value="${Store.priceForSize(firstSvc, firstCust?.vehicles[0]?.size || "sedan") / 100}">
            </label>
            <label class="lbl">
              <span>Estado inicial</span>
              <select class="inp" name="status">
                <option value="confirmed">Confirmada</option>
                <option value="pending">Por confirmar</option>
              </select>
            </label>
          </div>

          <label class="lbl">
            <span>Notas operativas para el técnico</span>
            <textarea class="inp" name="notes" rows="2" placeholder="Código de portón, estacionamiento, pelo de mascota, detalles especiales…"></textarea>
          </label>

          <div style="display:flex;justify-content:flex-end;gap:0.6rem">
            <button type="button" class="btn" data-nav="calendar">Cancelar</button>
            <button type="submit" class="btn btn-brand">Guardar cita en calendario</button>
          </div>
        </form>
      </div>
    `;
  }

  /* ============================================
     4. CUSTOMERS & VEHICLES (/customers)
     ============================================ */
  function renderCustomers() {
    if (ui.selectedCustomerId) {
      const cust = db.customers.find((c) => c.id === ui.selectedCustomerId);
      if (!cust) { ui.selectedCustomerId = null; return renderCustomers(); }
      const custAppts = db.appointments.filter((a) => a.customerId === cust.id).sort((a, b) => b.date.localeCompare(a.date)).map(enrichAppt);
      return `
        <div class="page-wrap">
          <div>
            <button type="button" class="btn-back" id="backCustomersBtn">${icon("arrowLeft", 15)}<span>Anterior</span></button>
          </div>
          <div class="page-head">
            <div>
              <p class="page-sub" style="margin:0">${esc(cust.code)} · ${formatPhone(cust.phone)} · ${esc(cust.email)}</p>
              <h1 class="page-title">${esc(cust.firstName)} ${esc(cust.lastName)}</h1>
            </div>
            <button type="button" class="btn btn-brand" data-order-for="${cust.id}">${icon("plus", 15)} Agendar lavado</button>
          </div>

          <div class="dash-cols">
            <section class="card">
              <h2 class="card-title"><span>Flota de vehículos (${cust.vehicles.length})</span></h2>
              <div style="display:flex;flex-direction:column;gap:0.55rem;margin-bottom:1rem">
                ${cust.vehicles.map((v) => `
                  <div style="padding:0.7rem 0.85rem;border-radius:10px;border:1px solid var(--hair);display:flex;justify-content:space-between;align-items:center;gap:0.5rem">
                    <div>
                      <strong class="inline-meta">${icon("car", 16)} ${esc(v.make)} ${esc(v.model)} ${v.year || ""}</strong>
                      <span class="badge badge--confirmed" style="margin-left:6px">${Store.VEHICLE_SIZE_LABELS[v.size]?.es || v.size}</span>
                      <div style="font-size:0.78rem;color:var(--soft);margin-top:2px">Color: ${esc(v.color || "—")} · Placa: <strong>${esc(v.plate || "—")}</strong> ${v.notes ? "· " + esc(v.notes) : ""}</div>
                    </div>
                  </div>
                `).join("")}
              </div>
              <form id="addVehicleForm" style="padding:0.8rem;border-radius:10px;background:var(--canvas);display:flex;flex-direction:column;gap:0.6rem">
                <strong style="font-size:0.8rem">+ Agregar otro vehículo</strong>
                <div class="form-grid form-grid--3">
                  <input class="inp" name="make" placeholder="Marca (ej. Porsche)" required>
                  <input class="inp" name="model" placeholder="Modelo (ej. 911)" required>
                  <input class="inp" name="year" type="number" placeholder="Año (2024)" value="2024">
                  <input class="inp" name="color" placeholder="Color">
                  <input class="inp" name="plate" placeholder="Placa">
                  <select class="inp" name="size">
                    <option value="sedan">Sedán / coupé</option>
                    <option value="suv">SUV</option>
                    <option value="pickup">Pickup</option>
                    <option value="van">Van / minivan</option>
                  </select>
                </div>
                <button type="submit" class="btn btn-brand btn-sm" style="align-self:flex-start">Guardar vehículo</button>
              </form>
            </section>

            <section class="card">
              <h2 class="card-title"><span>Direcciones en Miami (${cust.addresses.length})</span></h2>
              <div style="display:flex;flex-direction:column;gap:0.55rem;margin-bottom:1rem">
                ${cust.addresses.map((ad) => `
                  <div style="padding:0.7rem 0.85rem;border-radius:10px;border:1px solid var(--hair)">
                    <strong class="inline-meta">${icon("pin", 15)} ${esc(ad.label || ad.city)}</strong>
                    <div style="font-size:0.82rem;color:var(--soft);margin-top:2px">${esc(ad.line1)}${ad.unit ? " " + esc(ad.unit) : ""}, ${esc(ad.city)}, ${esc(ad.state)} ${esc(ad.zip)}</div>
                  </div>
                `).join("")}
              </div>
              ${cust.notes ? `<div style="padding:0.7rem;border-radius:9px;background:var(--warning-soft);color:var(--warning);font-size:0.82rem"><strong>Notas del cliente:</strong> ${esc(cust.notes)}</div>` : ""}
            </section>
          </div>

          <section class="card">
            <h2 class="card-title"><span>Historial de lavados (${custAppts.length})</span></h2>
            <div style="overflow-x:auto">
              <table class="data-table">
                <thead><tr><th>Código</th><th>Fecha y hora</th><th>Paquete</th><th>Vehículo</th><th>Técnico</th><th>Total</th><th>Estado</th></tr></thead>
                <tbody>
                  ${custAppts.map((a) => `
                    <tr style="cursor:pointer" data-open-appt="${a.id}">
                      <td><strong>${a.code}</strong></td>
                      <td>${dateInfo(a.date).short} · ${Store.formatMinutes(a.startMin)}</td>
                      <td>${esc(a.service.name)}</td>
                      <td>${esc(a.vehText)}</td>
                      <td>${esc(a.technician.name)}</td>
                      <td><strong>${Store.formatMoney(a.priceCents)}</strong></td>
                      <td>${statusBadge(a.status)}</td>
                    </tr>
                  `).join("")}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      `;
    }

    const q = ui.customerQuery.trim().toLowerCase();
    const filtered = db.customers.filter((c) => {
      if (!q) return true;
      const hay = `${c.firstName} ${c.lastName} ${c.phone} ${c.email} ${c.vehicles.map((v) => v.make + " " + v.model + " " + v.plate).join(" ")}`.toLowerCase();
      return hay.includes(q);
    });

    return `
      <div class="page-wrap">
        <div class="page-head">
          <div>
            <p class="page-sub" style="margin:0">Flota y direcciones</p>
            <h1 class="page-title">Clientes (${db.customers.length})</h1>
          </div>
          <div style="display:flex;gap:0.5rem">
            <input class="inp" id="custSearchInp" value="${esc(ui.customerQuery)}" placeholder="Buscar cliente, teléfono, placa o auto…" style="width:250px">
          </div>
        </div>
        <section class="card" style="padding:0;overflow-x:auto">
          <table class="data-table">
            <thead>
              <tr><th>Cliente</th><th>Contacto</th><th>Zona Miami</th><th>Vehículos registrados</th><th>Acción</th></tr>
            </thead>
            <tbody>
              ${filtered.map((c) => `
                <tr>
                  <td>
                    <button type="button" data-view-cust="${c.id}" style="border:0;background:none;padding:0;font-weight:700;color:var(--brand-ink);cursor:pointer;font-size:0.9rem">
                      ${esc(c.firstName)} ${esc(c.lastName)}
                    </button>
                    <div style="font-size:0.74rem;color:var(--muted)">${c.code}</div>
                  </td>
                  <td>${formatPhone(c.phone)}<div style="font-size:0.75rem;color:var(--muted)">${esc(c.email)}</div></td>
                  <td>${esc(c.addresses[0]?.city || "Miami")} (${esc(c.addresses[0]?.zip || "33131")})</td>
                  <td>${c.vehicles.map((v) => `<span class="badge badge--confirmed" style="margin:2px">${esc(v.make)} ${esc(v.model)} · ${esc(v.plate || v.size.toUpperCase())}</span>`).join("")}</td>
                  <td><button type="button" class="btn btn-sm" data-view-cust="${c.id}">Ver ficha →</button></td>
                </tr>
              `).join("")}
            </tbody>
          </table>
        </section>
      </div>
    `;
  }

  /* ============================================
     5. SERVICES & SIZE PRICING (/services)
     ============================================ */
  function renderServices() {
    return `
      <div class="page-wrap">
        <div class="page-head">
          <div>
            <p class="page-sub" style="margin:0">Tarifas por tamaño</p>
            <h1 class="page-title">Paquetes y Servicios</h1>
          </div>
        </div>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(310px,1fr));gap:1rem">
          ${db.services.map((svc) => `
            <form class="card svc-edit-form" data-svc-id="${svc.id}" style="display:flex;flex-direction:column;gap:0.75rem">
              <div style="display:flex;justify-content:space-between;align-items:center">
                <strong style="font-family:var(--font-display);font-size:1.1rem">${esc(svc.name)}</strong>
                <span class="badge ${svc.active ? "badge--completed" : "badge--cancelled"}">${svc.active ? "Paquete activo" : "Pausado"}</span>
              </div>
              <p style="margin:0;font-size:0.82rem;color:var(--soft)">${esc(svc.description)}</p>
              <div class="form-grid form-grid--2">
                <label class="lbl"><span>Sedán / coupé ($)</span><input class="inp" type="number" name="sedan" value="${(svc.sizePrices?.sedan || svc.basePriceCents) / 100}"></label>
                <label class="lbl"><span>SUV ($)</span><input class="inp" type="number" name="suv" value="${(svc.sizePrices?.suv || svc.basePriceCents) / 100}"></label>
                <label class="lbl"><span>Pickup / truck ($)</span><input class="inp" type="number" name="pickup" value="${(svc.sizePrices?.pickup || svc.basePriceCents) / 100}"></label>
                <label class="lbl"><span>Duración (min)</span><input class="inp" type="number" name="durationMin" value="${svc.durationMin}"></label>
              </div>
              <div style="font-size:0.76rem;color:var(--muted)">
                Checklist operativo: ${svc.checklist.reduce((n, g) => n + g.items.length, 0)} tareas (${svc.checklist.map((g) => g.title).join(" + ")})
              </div>
              <div style="display:flex;justify-content:space-between;align-items:center;margin-top:auto;padding-top:0.4rem">
                <label style="font-size:0.8rem;display:inline-flex;align-items:center;gap:6px;cursor:pointer">
                  <input type="checkbox" name="active" ${svc.active ? "checked" : ""}> Visible online
                </label>
                <button type="submit" class="btn btn-brand btn-sm">Guardar precios</button>
              </div>
            </form>
          `).join("")}
        </div>
      </div>
    `;
  }

  /* ============================================
     6. TECHNICIANS & AGENTS
     ============================================ */
  function renderTechnicians() {
    return `
      <div class="page-wrap">
        <div class="page-head">
          <div>
            <p class="page-sub" style="margin:0">Unidades activas</p>
            <h1 class="page-title">Técnicos y Vans Móviles</h1>
          </div>
        </div>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(290px,1fr));gap:1rem">
          ${db.technicians.map((t) => {
            const countToday = db.appointments.filter((a) => a.date === today && a.technicianId === t.id && a.status !== "cancelled").length;
            return `
              <div class="card" style="display:flex;flex-direction:column;gap:0.75rem">
                <div style="display:flex;align-items:center;gap:0.7rem">
                  <span class="tech-dot" style="width:40px;height:40px;font-size:0.9rem;background:${t.color}">${initials(t.name)}</span>
                  <div>
                    <strong style="font-size:1rem;display:block">${esc(t.name)}</strong>
                    <span style="font-size:0.8rem;color:var(--soft)">${esc(t.unit)}</span>
                  </div>
                </div>
                <div style="font-size:0.82rem;color:var(--soft)"><span class="inline-meta">${icon("phone", 14)} ${esc(t.phone)}</span> · <span class="inline-meta">${icon("mail", 14)} ${esc(t.email)}</span></div>
                <div style="font-size:0.82rem">Servicios asignados hoy: <strong>${countToday}</strong></div>
                <div style="display:flex;gap:0.5rem;margin-top:0.25rem">
                  <button type="button" class="btn btn-brand btn-sm" data-open-tech-portal="${t.id}">${icon("mobile", 15)} Abrir su App de Técnico</button>
                  <button type="button" class="btn btn-sm" data-filter-tech-cal="${t.id}">Ver agenda</button>
                </div>
              </div>
            `;
          }).join("")}
        </div>
      </div>
    `;
  }

  function renderAgents() {
    return `
      <div class="page-wrap" style="max-width:56rem">
        <div class="page-head">
          <div>
            <p class="page-sub" style="margin:0">Equipo de despacho</p>
            <h1 class="page-title">Agentes y Administradores</h1>
          </div>
        </div>
        <section class="card" style="padding:0;overflow-x:auto">
          <table class="data-table">
            <thead><tr><th>Nombre</th><th>Rol</th><th>Correo</th><th>Teléfono</th><th>Comisión</th><th>Estado</th></tr></thead>
            <tbody>
              ${db.agents.map((ag) => `
                <tr>
                  <td><strong>${esc(ag.name)}</strong></td>
                  <td>${ag.role === "admin" ? "Administrador" : "Agente de despacho"}</td>
                  <td>${esc(ag.email)}</td>
                  <td>${esc(ag.phone)}</td>
                  <td>${ag.commissionPct}%</td>
                  <td><span class="badge badge--completed">Activo</span></td>
                </tr>
              `).join("")}
            </tbody>
          </table>
        </section>
      </div>
    `;
  }

  /* ============================================
     7. ALERTS & REPORTS
     ============================================ */
  function renderAlerts() {
    const alerts = computeAlerts();
    return `
      <div class="page-wrap" style="max-width:54rem">
        <div class="page-head">
          <div>
            <p class="page-sub" style="margin:0">Pendientes de atención</p>
            <h1 class="page-title">Centro de Alertas (${alerts.length})</h1>
          </div>
        </div>
        ${alerts.length === 0 ? `
          <div class="card" style="text-align:center;padding:2.5rem">
            <strong style="font-size:1.05rem;color:var(--success)" class="inline-meta">${icon("checkCircle", 18)} Todo al día en Miami</strong>
            <p style="font-size:0.86rem;color:var(--soft);margin:0.35rem 0 0">No hay reservas sin confirmar ni cobros pendientes.</p>
          </div>
        ` : `
          <div style="display:flex;flex-direction:column;gap:0.65rem">
            ${alerts.map((al) => `
              <div class="card" style="display:flex;align-items:center;justify-content:space-between;gap:1rem;border-left:4px solid ${al.tone === "warning" ? "var(--warning)" : "var(--attention)"}">
                <div>
                  <strong style="font-size:0.92rem;display:block">${esc(al.title)}</strong>
                  <span style="font-size:0.82rem;color:var(--soft)">${esc(al.detail)}</span>
                </div>
                <button type="button" class="btn btn-sm btn-brand" data-open-appt="${al.apptId}">Resolver →</button>
              </div>
            `).join("")}
          </div>
        `}
      </div>
    `;
  }

  function renderReports() {
    const valid = db.appointments.filter((a) => a.status !== "cancelled");
    const totalRev = valid.reduce((s, a) => s + a.priceCents, 0);
    const paidRev = valid.filter((a) => a.paid).reduce((s, a) => s + a.priceCents, 0);
    return `
      <div class="page-wrap">
        <div class="page-head">
          <div>
            <p class="page-sub" style="margin:0">Resumen financiero</p>
            <h1 class="page-title">Reportes Financieros</h1>
          </div>
          <div style="display:flex;gap:0.5rem">
            <button type="button" class="btn" id="exportCsvBtn">${icon("download", 15)} Exportar CSV</button>
            <button type="button" class="btn btn-brand" onclick="window.print()">${icon("print", 15)} Imprimir / PDF</button>
          </div>
        </div>
        <div class="kpi-grid">
          <div class="card"><div style="font-size:0.78rem;color:var(--soft)">Facturación total</div><div class="kpi-val" style="margin-top:6px">${Store.formatMoney(totalRev)}</div></div>
          <div class="card"><div style="font-size:0.78rem;color:var(--soft)">Cobrado</div><div class="kpi-val" style="margin-top:6px;color:var(--success)">${Store.formatMoney(paidRev)}</div></div>
          <div class="card"><div style="font-size:0.78rem;color:var(--soft)">Por cobrar</div><div class="kpi-val" style="margin-top:6px;color:var(--warning)">${Store.formatMoney(totalRev - paidRev)}</div></div>
          <div class="card"><div style="font-size:0.78rem;color:var(--soft)">Ticket promedio</div><div class="kpi-val" style="margin-top:6px">${Store.formatMoney(valid.length ? Math.round(totalRev / valid.length) : 0)}</div></div>
        </div>
        <div class="dash-cols">
          <section class="card">
            <h2 class="card-title"><span>Producción por Técnico / Van Móvil</span></h2>
            <table class="data-table">
              <thead><tr><th>Técnico</th><th>Servicios</th><th>Facturado</th><th>Cobrado</th></tr></thead>
              <tbody>
                ${db.technicians.map((t) => {
                  const list = valid.filter((a) => a.technicianId === t.id);
                  const sum = list.reduce((s, a) => s + a.priceCents, 0);
                  const paid = list.filter((a) => a.paid).reduce((s, a) => s + a.priceCents, 0);
                  return `<tr><td><strong>${esc(t.name)}</strong><div style="font-size:0.74rem;color:var(--muted)">${esc(t.unit)}</div></td><td>${list.length}</td><td><strong>${Store.formatMoney(sum)}</strong></td><td>${Store.formatMoney(paid)}</td></tr>`;
                }).join("")}
              </tbody>
            </table>
          </section>
          <section class="card">
            <h2 class="card-title"><span>Comisiones por Agente</span></h2>
            <table class="data-table">
              <thead><tr><th>Agente</th><th>Citas gestionadas</th><th>Ventas</th><th>Comisión</th></tr></thead>
              <tbody>
                ${db.agents.map((ag) => {
                  const list = valid.filter((a) => a.agentId === ag.id);
                  const sum = list.reduce((s, a) => s + a.priceCents, 0);
                  const comm = Math.round(sum * (ag.commissionPct / 100));
                  return `<tr><td><strong>${esc(ag.name)}</strong></td><td>${list.length}</td><td>${Store.formatMoney(sum)}</td><td><strong>${Store.formatMoney(comm)}</strong> (${ag.commissionPct}%)</td></tr>`;
                }).join("")}
              </tbody>
            </table>
          </section>
        </div>
      </div>
    `;
  }

  /* ==============================================================
     8. WORKSHEET (/trabajo) WITH INTERACTIVE VEHICLE DAMAGE DIAGRAM
     ============================================================== */
  function renderWorksheet(apptId, isTechMode) {
    const raw = db.appointments.find((a) => a.id === apptId);
    if (!raw) return `<div class="page-wrap"><p>Cita no encontrada.</p></div>`;
    const a = enrichAppt(raw);
    const marks = raw.inspection?.marks || [];
    const notes = raw.inspection?.notes || "";
    const doneMap = raw.checklistDone || {};
    const allTasks = a.service.checklist.flatMap((g) => g.items);
    const doneTasksCount = allTasks.filter((t) => doneMap[t]).length;

    return `
      <div class="page-wrap" style="max-width:52rem">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:0.6rem;flex-wrap:wrap">
          <button type="button" class="btn-back" id="closeWorksheetBtn">${icon("arrowLeft", 15)}<span>Anterior</span></button>
          <div style="display:flex;gap:0.45rem;align-items:center">
            <button type="button" class="btn btn-sm" data-open-invoice="${a.id}">${icon("print", 14)} Ver Recibo / PDF</button>
            ${raw.status !== "completed" ? `<button type="button" class="btn btn-success btn-sm" id="finishServiceBtn">${icon("checkCircle", 15)} Completar servicio</button>` : ""}
          </div>
        </div>

        <div class="page-head">
          <div>
            <div style="display:flex;align-items:center;gap:0.55rem">
              <h1 class="page-title">Hoja de trabajo</h1>
              <span style="font-family:var(--font-display);font-weight:700;color:var(--soft)">${a.code}</span>
              ${statusBadge(a.status)}
            </div>
            <p class="page-sub">${dateInfo(a.date).long} · ${Store.formatRange(a.startMin, a.durationMin)} · Técnico: <strong>${esc(a.technician.name)}</strong></p>
          </div>
        </div>

        <section class="card" style="display:flex;flex-direction:column;gap:0.65rem">
          <div style="display:flex;flex-wrap:wrap;justify-content:space-between;gap:0.75rem">
            <div>
              <strong style="font-size:1rem">${esc(a.service.name)} (${Store.formatMoney(a.priceCents)})</strong>
              <div style="font-size:0.86rem;color:var(--brand-ink);font-weight:600;margin-top:2px" class="inline-meta">${icon("car", 13)} ${esc(a.vehText)}</div>
            </div>
            <div style="display:flex;gap:0.45rem;align-items:center">
              <a class="btn btn-sm" href="tel:${a.customer.phone}">${icon("phone", 14)} ${esc(a.customer.firstName)}</a>
              <a class="btn btn-sm" target="_blank" rel="noreferrer" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(a.fullAddr)}">${icon("compass", 14)} Abrir GPS</a>
            </div>
          </div>
          <div style="font-size:0.83rem;color:var(--soft)" class="inline-meta">${icon("pin", 14)} ${esc(a.fullAddr)}</div>
          ${a.notes ? `<div style="padding:0.55rem 0.75rem;border-radius:8px;background:var(--warning-soft);color:var(--warning);font-size:0.82rem"><strong>Notas:</strong> ${esc(a.notes)}</div>` : ""}
        </section>

        <!-- STEP 1: INTERACTIVE CAR DAMAGE DIAGRAM -->
        <section class="card">
          <h2 class="card-title">
            <span>1. Inspección previa y diagrama de daños del vehículo</span>
            <span class="badge ${marks.length ? "badge--pending" : "badge--completed"}">${marks.length ? `${marks.length} marca(s)` : "Sin daños"}</span>
          </h2>
          <p style="margin:-0.4rem 0 0.9rem;font-size:0.82rem;color:var(--soft)">Toca cualquier punto del vehículo visto desde arriba para registrar rayones, golpes, rines o manchas antes de iniciar el lavado.</p>

          <div class="worksheet-grid">
            <div class="car-diagram-wrap">
              <svg id="damageCarSvg" class="car-diagram-svg" viewBox="0 0 200 400" role="img" aria-label="Diagrama superior del vehículo">
                <text x="100" y="14" text-anchor="middle" fill="#475569" font-size="11" font-weight="700" letter-spacing="2">FRENTE</text>
                <g fill="none" stroke="#64748b" stroke-width="2.5" stroke-linejoin="round">
                  <rect x="26" y="66" width="16" height="58" rx="6" fill="#e2e8f0"/>
                  <rect x="158" y="66" width="16" height="58" rx="6" fill="#e2e8f0"/>
                  <rect x="26" y="276" width="16" height="58" rx="6" fill="#e2e8f0"/>
                  <rect x="158" y="276" width="16" height="58" rx="6" fill="#e2e8f0"/>
                  <path d="M100 22c-40 0-58 14-60 46l-2 94v120l2 54c2 30 20 46 60 46s58-16 60-46l2-54V162l-2-94c-2-32-20-46-60-46z" fill="#ffffff"/>
                  <ellipse cx="34" cy="150" rx="8" ry="5" fill="#ffffff"/>
                  <ellipse cx="166" cy="150" rx="8" ry="5" fill="#ffffff"/>
                  <path d="M52 132c14-10 82-10 96 0l-8 34H60z" fill="#e0f2fe"/>
                  <path d="M60 166h80v104H60z" fill="#f8fafc"/>
                  <path d="M60 270h80l6 26c-14 8-78 8-92 0z" fill="#e0f2fe"/>
                  <path d="M44 120c6-30 18-46 56-48 38 2 50 18 56 48" stroke-dasharray="4 5"/>
                  <path d="M48 214h-8M152 214h8"/>
                </g>
                <text x="100" y="396" text-anchor="middle" fill="#475569" font-size="11" font-weight="700" letter-spacing="2">ATRÁS</text>
                ${marks.map((mk, i) => {
                  const col = Store.DAMAGE_KINDS[mk.kind]?.color || "#d97706";
                  return `
                    <g transform="translate(${mk.x * 2} ${mk.y * 4})">
                      <circle r="11" fill="${col}" stroke="#fff" stroke-width="2.5"/>
                      <text y="4" text-anchor="middle" fill="#fff" font-size="11" font-weight="800">${i + 1}</text>
                    </g>
                  `;
                }).join("")}
                ${ui.pendingDamagePoint ? `
                  <g transform="translate(${ui.pendingDamagePoint.x * 2} ${ui.pendingDamagePoint.y * 4})">
                    <circle r="13" fill="none" stroke="#0284c7" stroke-width="2.5" stroke-dasharray="4 3"/>
                  </g>
                ` : ""}
              </svg>
            </div>

            <div style="display:flex;flex-direction:column;gap:0.75rem">
              ${ui.pendingDamagePoint ? `
                <div style="padding:0.85rem;border-radius:10px;border:1.5px solid var(--brand);background:var(--brand-soft);display:flex;flex-direction:column;gap:0.65rem">
                  <strong style="font-size:0.86rem">Nueva marca #${marks.length + 1}: ¿qué detalle tiene en este punto?</strong>
                  <div class="kind-grid">
                    ${Object.entries(Store.DAMAGE_KINDS).map(([k, info]) => `
                      <button type="button" class="kind-btn${ui.pendingDamageKind === k ? " is-active" : ""}" data-pick-kind="${k}">
                        <span style="width:11px;height:11px;border-radius:99px;background:${info.color};flex-shrink:0"></span>
                        <span>${info.label}</span>
                      </button>
                    `).join("")}
                  </div>
                  <input class="inp" id="pendingDamageNote" placeholder="Detalle opcional (ej. rayón previo de 4 cm, roce de acera…)">
                  <div style="display:flex;gap:0.5rem">
                    <button type="button" class="btn btn-brand btn-sm" id="confirmAddMarkBtn">Agregar marca al diagrama</button>
                    <button type="button" class="btn btn-sm" id="cancelMarkBtn">Cancelar</button>
                  </div>
                </div>
              ` : ""}

              ${marks.length === 0 ? `
                <div style="padding:0.7rem 0.9rem;border-radius:9px;background:var(--success-soft);color:var(--success);font-size:0.84rem;font-weight:600" class="inline-meta">${icon("checkCircle", 16)} Sin daños previos marcados en la carrocería.</div>
              ` : `
                <div style="display:flex;flex-direction:column;gap:0.4rem">
                  ${marks.map((mk, i) => {
                    const info = Store.DAMAGE_KINDS[mk.kind] || Store.DAMAGE_KINDS.other;
                    return `
                      <div style="display:flex;align-items:center;gap:0.6rem;padding:0.5rem 0.7rem;border-radius:8px;border:1px solid var(--hair);background:#fff">
                        <span style="width:23px;height:23px;border-radius:99px;background:${info.color};color:#fff;font-size:0.74rem;font-weight:800;display:flex;align-items:center;justify-content:center;flex-shrink:0">${i + 1}</span>
                        <div style="flex:1;min-width:0;font-size:0.83rem">
                          <strong>${info.label}</strong>
                          ${mk.note ? `<div style="font-size:0.76rem;color:var(--soft)">${esc(mk.note)}</div>` : ""}
                        </div>
                        <button type="button" class="btn btn-sm btn-danger" data-del-mark="${i}" style="padding:2px 8px" aria-label="Eliminar marca">${icon("close", 13)}</button>
                      </div>
                    `;
                  }).join("")}
                </div>
              `}

              <label class="lbl">
                <span>Observaciones generales de recepción</span>
                <textarea class="inp" id="inspectionNotesInp" rows="2" placeholder="Nivel de suciedad, objetos personales, estado de tapicería…">${esc(notes)}</textarea>
              </label>
              <div>
                <button type="button" class="btn btn-sm btn-brand" id="saveInspectionNotesBtn">Guardar observaciones</button>
              </div>
            </div>
          </div>
        </section>

        <!-- STEP 2: INSPECTION PHOTOS BY ANGLE -->
        <section class="card">
          <h2 class="card-title">
            <span>2. Evidencia fotográfica por ángulo</span>
            <span style="font-size:0.78rem;color:var(--muted);font-weight:500">${(raw.photos || []).length} / 6 ángulos</span>
          </h2>
          <div class="photo-angles-grid">
            ${Store.INSPECTION_ANGLES.map((ang) => {
              const found = (raw.photos || []).find((p) => p.angle === ang.key);
              return `
                <div class="angle-card">
                  <div style="display:flex;justify-content:space-between;align-items:center;font-size:0.76rem;font-weight:700">
                    <span>${ang.label}</span>
                    ${found ? `<span style="color:var(--success)">${icon("checkCircle", 14)}</span>` : ""}
                  </div>
                  ${found ? `
                    <img src="${esc(found.url)}" alt="${ang.label}">
                    <button type="button" class="btn btn-sm" data-remove-photo="${ang.key}" style="font-size:0.72rem">Cambiar</button>
                  ` : `
                    <label class="btn btn-sm" style="cursor:pointer;margin-top:auto">
                      ${icon("camera", 14)} Subir foto
                      <input type="file" accept="image/*" hidden data-upload-angle="${ang.key}" data-upload-label="${ang.label}">
                    </label>
                    <button type="button" class="btn btn-sm" style="font-size:0.7rem;color:var(--brand-ink)" data-demo-photo="${ang.key}" data-upload-label="${ang.label}">Usar foto demo</button>
                  `}
                </div>
              `;
            }).join("")}
          </div>
        </section>

        <!-- STEP 3: PACKAGE CHECKLIST -->
        <section class="card">
          <h2 class="card-title">
            <span>3. Checklist operativo · ${esc(a.service.name)}</span>
            <span class="badge ${doneTasksCount === allTasks.length ? "badge--completed" : "badge--in_progress"}">${doneTasksCount} de ${allTasks.length}</span>
          </h2>
          <div style="height:7px;border-radius:999px;background:var(--canvas);overflow:hidden;margin-bottom:1rem">
            <div style="height:100%;width:${allTasks.length ? Math.round((doneTasksCount / allTasks.length) * 100) : 0}%;background:var(--success);transition:width 0.25s"></div>
          </div>
          <div style="display:flex;flex-direction:column;gap:0.9rem">
            ${a.service.checklist.map((grp) => `
              <div>
                <div style="font-size:0.82rem;font-weight:700;color:var(--brand-ink);margin-bottom:0.4rem">${esc(grp.title)}</div>
                <div style="display:flex;flex-direction:column;gap:0.35rem">
                  ${grp.items.map((task) => {
                    const checked = Boolean(doneMap[task]);
                    return `
                      <label style="display:flex;align-items:center;gap:0.6rem;padding:0.5rem 0.65rem;border-radius:8px;border:1px solid var(--hair);background:${checked ? "#f0fdf4" : "#fff"};cursor:pointer;font-size:0.84rem">
                        <input type="checkbox" data-toggle-task="${esc(task)}" ${checked ? "checked" : ""}>
                        <span style="flex:1;${checked ? "text-decoration:line-through;color:var(--soft)" : ""}">${esc(task)}</span>
                        ${checked ? `<span style="font-size:0.7rem;color:var(--success)">${icon("check", 12)} ${esc(doneMap[task].at)}</span>` : ""}
                      </label>
                    `;
                  }).join("")}
                </div>
              </div>
            `).join("")}
          </div>
        </section>
      </div>
    `;
  }

  /* ============================================
     9. PRINTABLE INVOICE / RECEIPT VIEW
     ============================================ */
  function renderInvoice(apptId) {
    const raw = db.appointments.find((a) => a.id === apptId);
    if (!raw) return `<div class="page-wrap"><p>Recibo no encontrado.</p></div>`;
    const a = enrichAppt(raw);
    return `
      <div class="page-wrap" style="max-width:44rem">
        <div class="no-print" style="display:flex;justify-content:space-between;align-items:center">
          <button type="button" class="btn-back" id="closeInvoiceBtn">${icon("arrowLeft", 15)}<span>Anterior</span></button>
          <button type="button" class="btn btn-brand btn-sm" onclick="window.print()">${icon("print", 15)} Imprimir / Guardar PDF</button>
        </div>
        <section class="card" style="padding:2rem">
          <div style="display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid var(--ink);padding-bottom:1.1rem;margin-bottom:1.25rem">
            <div style="display:flex;align-items:center;gap:0.75rem">
              <img src="assets/prime-badge.svg" alt="Prime" width="48" height="48" style="border-radius:10px">
              <div>
                <strong style="font-family:var(--font-display);font-size:1.25rem;display:block">Prime Mobile Detailing</strong>
                <span style="font-size:0.8rem;color:var(--soft)">Mobile Car Wash & Auto Care · Greater Miami, FL</span>
                <span style="font-size:0.78rem;color:var(--muted);display:block">(305) 555-0194 · info@primemobiledetailing.com</span>
              </div>
            </div>
            <div style="text-align:right">
              <span style="font-size:0.75rem;text-transform:uppercase;letter-spacing:0.08em;color:var(--muted);font-weight:700">Orden / Recibo</span>
              <strong style="font-family:var(--font-display);font-size:1.3rem;display:block">${a.code}</strong>
              <span style="font-size:0.8rem;color:var(--soft)">${dateInfo(a.date).long}</span>
            </div>
          </div>

          <div class="form-grid form-grid--2" style="margin-bottom:1.35rem;font-size:0.85rem">
            <div>
              <div style="font-size:0.72rem;text-transform:uppercase;color:var(--muted);font-weight:700;margin-bottom:3px">Cliente</div>
              <strong>${esc(a.customer.firstName)} ${esc(a.customer.lastName)}</strong>
              <div>${formatPhone(a.customer.phone)}</div>
              <div>${esc(a.fullAddr)}</div>
            </div>
            <div>
              <div style="font-size:0.72rem;text-transform:uppercase;color:var(--muted);font-weight:700;margin-bottom:3px">Vehículo atendido</div>
              <strong>${esc(a.vehText)}</strong>
              <div>Placa: ${esc(a.vehicle?.plate || "N/A")}</div>
              <div>Unidad móvil: ${esc(a.technician.name)}</div>
            </div>
          </div>

          <table class="data-table" style="margin-bottom:1.25rem">
            <thead><tr><th>Concepto</th><th>Duración est.</th><th style="text-align:right">Importe</th></tr></thead>
            <tbody>
              <tr>
                <td>
                  <strong>${esc(a.service.name)}</strong>
                  <div style="font-size:0.78rem;color:var(--soft)">${esc(a.service.description)}</div>
                </td>
                <td>${a.durationMin} min</td>
                <td style="text-align:right"><strong>${Store.formatMoney(a.priceCents)}</strong></td>
              </tr>
            </tbody>
          </table>

          <div style="display:flex;justify-content:space-between;align-items:center;padding-top:0.9rem;border-top:1px solid var(--hair)">
            <div>
              <span class="badge ${a.paid ? "badge--completed" : "badge--pending"}">${a.paid ? `PAGADO (${a.paymentMethod || "Confirmado"})` : "PENDIENTE DE PAGO"}</span>
            </div>
            <div style="text-align:right">
              <span style="font-size:0.82rem;color:var(--soft)">Total USD</span>
              <strong style="font-family:var(--font-display);font-size:1.6rem;display:block">${Store.formatMoney(a.priceCents)}</strong>
            </div>
          </div>
        </section>
      </div>
    `;
  }

  /* ============================================
     10. TECHNICIAN MOBILE PORTAL (/tecnico)
     ============================================ */
  function renderTechnicianPortal() {
    const tech = db.technicians.find((t) => t.id === ui.activeTechUser) || db.technicians[0];
    const dInfo = dateInfo(ui.calDate);
    const appts = db.appointments
      .filter((a) => a.date === ui.calDate && a.technicianId === tech.id && a.status !== "cancelled")
      .sort((a, b) => a.startMin - b.startMin)
      .map(enrichAppt);
    const pendingCount = appts.filter((a) => a.status !== "completed").length;

    return `
      <div class="tech-shell">
        <header class="tech-header">
          <button type="button" class="btn btn-sm" data-switch-mode="admin" style="background:var(--rail-raised);color:#fff;border-color:var(--rail-line)">${icon("arrowLeft", 15)} Anterior</button>
          <strong style="font-family:var(--font-display);font-size:0.92rem">App Técnico</strong>
          <select class="inp" id="techActorSwitch" style="width:auto;margin-left:auto;background:var(--rail-raised);color:#fff;border-color:var(--rail-line);padding:0.35rem 0.6rem;font-size:0.8rem">
            ${db.technicians.map((t) => `<option value="${t.id}" ${t.id === tech.id ? "selected" : ""}>${esc(t.name)} (${esc(t.unit.split(" · ")[0])})</option>`).join("")}
          </select>
        </header>

        ${ui.worksheetApptId ? renderWorksheet(ui.worksheetApptId, true) : `
          <main class="tech-main">
            <div>
              <p style="margin:0;font-size:0.85rem;color:var(--soft);font-weight:600">Hola, ${esc(tech.name.split(" ")[0])} · ${esc(tech.unit)}</p>
              <h1 style="margin:0.2rem 0;font-family:var(--font-display);font-size:1.55rem">${ui.calDate === today ? "Tus lavados de hoy" : dInfo.long}</h1>
              <p style="margin:0;font-size:0.85rem;color:var(--soft)">${appts.length === 0 ? "No tienes servicios asignados este día." : `${appts.length} servicio(s), ${pendingCount > 0 ? `${pendingCount} por completar` : "todos completados"}.`}</p>
            </div>

            <div style="display:flex;border-radius:11px;overflow:hidden;border:1px solid var(--hair);background:var(--paper)">
              <button type="button" id="techPrevDay" style="border:0;background:transparent;padding:0.65rem 1rem;cursor:pointer;font-weight:700">‹</button>
              <button type="button" id="techTodayBtn" style="flex:1;border:0;border-left:1px solid var(--hair);border-right:1px solid var(--hair);background:${ui.calDate === today ? "var(--brand-soft)" : "transparent"};color:${ui.calDate === today ? "var(--brand-ink)" : "var(--ink)"};font-weight:700;cursor:pointer">${ui.calDate === today ? "Hoy" : "Volver a hoy"}</button>
              <button type="button" id="techNextDay" style="border:0;background:transparent;padding:0.65rem 1rem;cursor:pointer;font-weight:700">›</button>
            </div>

            ${appts.length === 0 ? `
              <div class="card" style="text-align:center;padding:3rem 1.5rem">
                <strong style="font-size:1.1rem">Día sin rutas asignadas</strong>
                <p style="font-size:0.85rem;color:var(--soft);margin:0.35rem 0 0">Cambia de fecha o elige otra Van Móvil arriba para ver sus servicios.</p>
              </div>
            ` : appts.map((a, idx) => `
              <article class="card" style="display:flex;flex-direction:column;gap:0.8rem;border-left:4px solid ${tech.color}">
                <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:0.5rem">
                  <div>
                    <span style="font-size:0.72rem;font-weight:800;color:var(--muted)">PARADA #${idx + 1} · ${a.code}</span>
                    <div style="font-family:var(--font-display);font-size:1.15rem;font-weight:700">${Store.formatRange(a.startMin, a.durationMin)}</div>
                    <div style="font-size:0.88rem;font-weight:700;color:var(--brand-ink)">${esc(a.service.name)}</div>
                  </div>
                  ${statusBadge(a.status)}
                </div>

                <div style="display:flex;flex-direction:column;gap:0.35rem;font-size:0.86rem">
                  <div class="inline-meta">${icon("users", 15)} <strong>${esc(a.customer.firstName)} ${esc(a.customer.lastName)}</strong> · ${formatPhone(a.customer.phone)}</div>
                  <div class="inline-meta">${icon("car", 15)} <strong>${esc(a.vehText)}</strong> ${a.vehicle?.plate ? `· Placa ${esc(a.vehicle.plate)}` : ""}</div>
                  <div class="inline-meta">${icon("pin", 14)} ${esc(a.fullAddr)}</div>
                  ${a.notes ? `<div style="padding:0.5rem 0.7rem;border-radius:8px;background:var(--warning-soft);color:var(--warning);font-size:0.8rem">${esc(a.notes)}</div>` : ""}
                </div>

                <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:0.45rem">
                  <a class="btn btn-sm" href="tel:${a.customer.phone}">${icon("phone", 14)} Llamar</a>
                  <a class="btn btn-sm" target="_blank" rel="noopener" href="https://wa.me/1${String(a.customer.phone).replace(/\D/g, "")}">${icon("whatsapp", 14)} WhatsApp</a>
                  <a class="btn btn-sm" target="_blank" rel="noreferrer" href="https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(a.fullAddr)}">${icon("compass", 14)} Ir (GPS)</a>
                </div>

                <button type="button" class="btn btn-brand" style="padding:0.7rem" data-open-worksheet="${a.id}">
                  ${icon("worksheet", 16)} ${a.status === "completed" ? "Ver hoja de trabajo e inspección" : "Abrir hoja de trabajo (Diagrama + Checklist)"}
                </button>
              </article>
            `).join("")}
          </main>
        `}
        
      </div>
    `;
  }

  /* ==============================================================
     11. AUTHENTIC LOGIN SCREEN WITH PRE-CREATED EXAMPLE USERS
     ============================================================== */
  function renderLoginPreview() {
    const users = db.users || [];
    const todayCount = db.appointments.filter((a) => a.date === today && a.status !== "cancelled").length;
    const activeVansCount = db.technicians.filter((t) => t.active).length;

    return `
      <main class="login-shell">
        <section class="login-hero">
          <!-- Animated Greater Miami Route Telemetry Background -->
          <svg class="login-telemetry-bg" viewBox="0 0 800 600" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
            <defs>
              <radialGradient id="lgGlow" cx="0.5" cy="0.5" r="0.5">
                <stop offset="0%" stop-color="#38bdf8" stop-opacity="0.25"/>
                <stop offset="100%" stop-color="#0ea5e9" stop-opacity="0"/>
              </radialGradient>
            </defs>
            <circle cx="430" cy="290" r="270" fill="url(#lgGlow)"/>
            <!-- Biscayne Bay Coastline & Highways -->
            <path d="M545 0 C535 120 520 245 508 360 C495 450 475 530 455 600" stroke="rgba(56,189,248,0.18)" stroke-width="2" fill="none"/>
            <path d="M470 0 L452 170 L430 290 L382 395 L325 560" stroke="rgba(148,163,184,0.16)" stroke-width="2.5" fill="none"/>
            <path d="M110 272 L430 290 L588 266" stroke="rgba(148,163,184,0.16)" stroke-width="2" fill="none"/>
            <!-- Animated Active Van Routes in Miami -->
            <path id="miamiLiveRoute1" class="s-route-dash" d="M430 290 C445 220 495 118 525 98 C562 140 592 215 588 266 C582 335 572 392 558 418 C495 425 445 340 430 290" fill="none" stroke="#38bdf8" stroke-width="2.4" opacity="0.75"/>
            <path class="s-route-dash" d="M430 290 C350 285 268 272 238 268 C230 340 282 435 312 485 C355 430 375 352 430 290" fill="none" stroke="#2dd4bf" stroke-width="2" opacity="0.55"/>
            <!-- Zone Nodes -->
            <g fill="#38bdf8" font-family="IBM Plex Sans, sans-serif" font-size="11" font-weight="600">
              <circle cx="430" cy="290" r="6" fill="#0ea5e9" stroke="#fff" stroke-width="2"/>
              <text x="416" y="312" fill="#e2e8f0" text-anchor="end">Brickell HQ</text>
              <circle cx="588" cy="266" r="4.5"/><text x="600" y="270" fill="#94a3b8">Miami Beach</text>
              <circle cx="525" cy="98" r="4.5"/><text x="537" y="102" fill="#94a3b8">Aventura</text>
              <circle cx="238" cy="268" r="4.5" fill="#2dd4bf"/><text x="225" y="272" fill="#94a3b8" text-anchor="end">Doral</text>
              <circle cx="362" cy="348" r="4.5" fill="#2dd4bf"/><text x="348" y="352" fill="#94a3b8" text-anchor="end">Coral Gables</text>
              <circle cx="558" cy="418" r="4.5"/><text x="570" y="422" fill="#94a3b8">Key Biscayne</text>
              <circle cx="312" cy="485" r="4.5" fill="#2dd4bf"/><text x="298" y="489" fill="#94a3b8" text-anchor="end">Kendall</text>
            </g>
            <!-- Moving Telemetry Beacon along Route 1 -->
            <g>
              <circle r="11" fill="rgba(56,189,248,0.28)"/>
              <circle r="5" fill="#fff" stroke="#0284c7" stroke-width="2"/>
              <animateMotion dur="16s" repeatCount="indefinite" path="M430 290 C445 220 495 118 525 98 C562 140 592 215 588 266 C582 335 572 392 558 418 C495 425 445 340 430 290"/>
            </g>
          </svg>

          <div style="position:relative;z-index:2;display:flex;align-items:center;gap:0.8rem">
            <img src="assets/prime-badge.svg" alt="Prime Mobile Detailing" width="46" height="46" style="border-radius:12px;box-shadow:0 8px 24px rgba(14,165,233,0.35)">
            <div>
              <strong style="font-family:var(--font-display);font-size:1.18rem;display:block;letter-spacing:-0.01em">Prime Mobile Detailing</strong>
              <span style="font-size:0.72rem;text-transform:uppercase;letter-spacing:0.16em;color:#7dd3fc;font-weight:600">Centro de Operaciones · Miami, FL</span>
            </div>
          </div>

          <div style="position:relative;z-index:2;max-width:34rem;margin:2.2rem 0">
            <h1 style="font-family:var(--font-display);font-size:clamp(1.85rem,3.6vw,2.9rem);line-height:1.08;margin:0;letter-spacing:-0.02em">
              Citas, rutas GPS y vans.
              <span style="display:block;color:#38bdf8;margin-top:0.2rem">En tiempo real.</span>
            </h1>
            <p style="color:#94a3b8;font-size:0.9rem;line-height:1.5;margin:0.85rem 0 1.25rem">
              Despacho móvil, inspección con diagrama de daños y control por técnico en Miami.
            </p>
            <div style="display:flex;flex-wrap:wrap;gap:0.55rem">
              <span style="display:inline-flex;align-items:center;gap:0.4rem;padding:0.4rem 0.75rem;border-radius:999px;background:rgba(14,165,233,0.14);border:1px solid rgba(56,189,248,0.3);font-size:0.78rem;color:#e0f2fe">
                ${icon("calendar", 15)} <strong>${todayCount} citas</strong> cargadas hoy
              </span>
              <span style="display:inline-flex;align-items:center;gap:0.4rem;padding:0.4rem 0.75rem;border-radius:999px;background:rgba(14,165,233,0.14);border:1px solid rgba(56,189,248,0.3);font-size:0.78rem;color:#e0f2fe">
                ${icon("van", 15)} <strong>${activeVansCount} vans</strong> con ruta en Miami
              </span>
              <span style="display:inline-flex;align-items:center;gap:0.4rem;padding:0.4rem 0.75rem;border-radius:999px;background:rgba(14,165,233,0.14);border:1px solid rgba(56,189,248,0.3);font-size:0.78rem;color:#e0f2fe">
                ${icon("worksheet", 15)} Diagrama + Checklist
              </span>
            </div>
          </div>

          <div style="position:relative;z-index:2;font-size:0.78rem;color:#64748b;display:flex;align-items:center;gap:0.45rem">
            ${icon("shield", 15)}
            <span>Company Solutions · Plataforma operativa con usuario, citas y rutas de demostración</span>
          </div>
        </section>

        <section class="login-panel-col">
          <div class="login-card">
            <div>
              <h2 style="margin:0;font-family:var(--font-display);font-size:1.5rem;letter-spacing:-0.01em">Iniciar sesión</h2>
              <p style="margin:0.3rem 0 0;font-size:0.84rem;color:#94a3b8">Ingresa con el usuario de ejemplo preconfigurado:</p>
            </div>

            <div style="margin-top:1.1rem">
              <span style="font-size:0.78rem;font-weight:600;color:#cbd5e1">Modo de acceso</span>
              <div class="role-tabs" role="tablist">
                <button type="button" class="role-tab${ui.loginRole === "admin" ? " is-active" : ""}" data-pick-login-role="admin">
                  ${icon("building", 18)}
                  <span style="line-height:1.15">
                    <strong style="display:block;font-size:0.82rem">Administrador</strong>
                    <span style="font-size:0.69rem;opacity:0.78">Tablero y Rutas</span>
                  </span>
                </button>
                <button type="button" class="role-tab${ui.loginRole === "tecnico" ? " is-active" : ""}" data-pick-login-role="tecnico">
                  ${icon("van", 18)}
                  <span style="line-height:1.15">
                    <strong style="display:block;font-size:0.82rem">Técnico Móvil</strong>
                    <span style="font-size:0.69rem;opacity:0.78">App en Campo</span>
                  </span>
                </button>
              </div>
            </div>

            <form id="systemLoginForm" style="margin-top:1.05rem;display:flex;flex-direction:column;gap:0.85rem">
              <div>
                <label for="loginEmailInp" style="display:block;font-size:0.8rem;font-weight:600;color:#cbd5e1">Correo electrónico</label>
                <input id="loginEmailInp" name="email" type="email" required class="login-field-inp" value="${esc(ui.loginEmail)}" placeholder="demo@gmail.com">
              </div>

              <div>
                <label for="loginPwdInp" style="display:block;font-size:0.8rem;font-weight:600;color:#cbd5e1">Contraseña</label>
                <div style="position:relative">
                  <input id="loginPwdInp" name="password" type="${ui.loginShowPwd ? "text" : "password"}" required class="login-field-inp" style="padding-right:2.6rem" value="${esc(ui.loginPassword)}">
                  <button type="button" id="toggleLoginPwdBtn" aria-label="Mostrar u ocultar contraseña" style="position:absolute;right:8px;bottom:6px;width:34px;height:34px;border:0;background:transparent;color:#94a3b8;cursor:pointer;display:flex;align-items:center;justify-content:center">
                    ${icon(ui.loginShowPwd ? "eyeOff" : "eye", 17)}
                  </button>
                </div>
              </div>

              ${ui.loginError ? `
                <div style="padding:0.6rem 0.8rem;border-radius:10px;background:rgba(239,68,68,0.16);border:1px solid rgba(248,113,113,0.35);color:#fecaca;font-size:0.8rem">
                  ${esc(ui.loginError)}
                </div>
              ` : ""}

              <button type="submit" class="login-submit-btn" style="margin-top:0.25rem">
                <span>${ui.loginRole === "tecnico" ? "Entrar a la App del Técnico" : "Entrar al Centro de Operaciones"}</span>
                ${icon("arrowRight", 17)}
              </button>
            </form>

            <div class="demo-cred-box">
              <div style="display:flex;align-items:center;justify-content:space-between;font-size:0.73rem;color:#7dd3fc;font-weight:700;text-transform:uppercase;letter-spacing:0.05em">
                <span>Acceso Demo</span>
                <span style="text-transform:none;font-family:monospace;font-size:0.79rem">demo123</span>
              </div>
              <button type="button" class="demo-user-pill" data-instant-user="usr-demo">
                <span style="display:flex;align-items:center;gap:0.55rem;min-width:0">
                  <span class="actor-avatar" style="width:28px;height:28px;font-size:0.7rem">DM</span>
                  <span style="min-width:0">
                    <strong style="display:block;font-size:0.82rem;color:#fff">Demo</strong>
                    <span style="display:block;font-size:0.72rem;color:#94a3b8;overflow:hidden;text-overflow:ellipsis">demo@gmail.com</span>
                  </span>
                </span>
                <span style="color:#38bdf8;font-weight:700;font-size:0.76rem;white-space:nowrap">Entrar →</span>
              </button>
            </div>
          </div>
        </section>
      </main>
    `;
  }

  function renderDrawer() {
    const drawerRoot = document.getElementById("drawerRoot");
    if (!drawerRoot) return;
    if (!ui.selectedApptId) {
      drawerRoot.innerHTML = "";
      return;
    }
    const raw = db.appointments.find((a) => a.id === ui.selectedApptId);
    if (!raw) {
      ui.selectedApptId = null;
      drawerRoot.innerHTML = "";
      return;
    }
    const a = enrichAppt(raw);
    const marksCount = raw.inspection?.marks?.length || 0;
    const allTasks = a.service.checklist.flatMap((g) => g.items);
    const doneCount = allTasks.filter((t) => (raw.checklistDone || {})[t]).length;

    drawerRoot.innerHTML = `
      <div class="drawer-backdrop" id="drawerBackdrop">
        <aside class="drawer-panel" onclick="event.stopPropagation()">
          <div class="drawer-head">
            <div>
              <div style="display:flex;align-items:center;gap:0.5rem">
                <strong style="font-family:var(--font-display);font-size:1.15rem">${a.code}</strong>
                ${statusBadge(a.status)}
                ${a.paid ? '<span class="badge badge--completed">Pagado</span>' : '<span class="badge badge--pending">Sin pagar</span>'}
              </div>
              <div style="font-size:0.78rem;color:var(--soft);margin-top:2px">${dateInfo(a.date).long} · ${Store.formatRange(a.startMin, a.durationMin)}</div>
            </div>
            <button type="button" class="btn btn-sm" id="closeDrawerBtn">${icon("close", 14)} Cerrar</button>
          </div>

          <div class="drawer-body">
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:0.5rem">
              <button type="button" class="btn btn-brand" data-open-worksheet="${a.id}">${icon("worksheet", 15)} Hoja de trabajo (${doneCount}/${allTasks.length})</button>
              <button type="button" class="btn" data-open-invoice="${a.id}">${icon("print", 15)} Recibo / PDF</button>
            </div>

            <div class="card" style="padding:0.9rem;background:var(--canvas)">
              <div style="display:flex;justify-content:space-between;align-items:flex-start">
                <div>
                  <strong style="font-size:0.95rem">${esc(a.customer.firstName)} ${esc(a.customer.lastName)}</strong>
                  <div style="font-size:0.82rem;color:var(--soft)">${formatPhone(a.customer.phone)} · ${esc(a.customer.email)}</div>
                </div>
                <button type="button" class="btn btn-sm" data-drawer-cust="${a.customer.id}">Ficha →</button>
              </div>
              <div style="margin-top:0.6rem;font-size:0.84rem;font-weight:600;color:var(--brand-ink)" class="inline-meta">${icon("car", 15)} ${esc(a.vehText)} ${a.vehicle?.plate ? `· Placa ${esc(a.vehicle.plate)}` : ""}</div>
              <div style="margin-top:0.3rem;font-size:0.82rem;color:var(--soft)" class="inline-meta">${icon("pin", 14)} ${esc(a.fullAddr)}</div>
              <div style="display:flex;gap:0.45rem;margin-top:0.65rem">
                <a class="btn btn-sm" href="tel:${a.customer.phone}">${icon("phone", 14)} Llamar</a>
                <a class="btn btn-sm" target="_blank" rel="noopener" href="https://wa.me/1${String(a.customer.phone).replace(/\D/g, "")}">${icon("whatsapp", 14)} WhatsApp</a>
                <a class="btn btn-sm" target="_blank" rel="noreferrer" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(a.fullAddr)}">${icon("compass", 14)} Google Maps</a>
              </div>
            </div>

            <form id="drawerEditForm" style="display:flex;flex-direction:column;gap:0.75rem">
              <div class="form-grid form-grid--2">
                <label class="lbl">
                  <span>Estado de la cita</span>
                  <select class="inp" name="status">
                    <option value="pending" ${a.status === "pending" ? "selected" : ""}>Por confirmar</option>
                    <option value="confirmed" ${a.status === "confirmed" ? "selected" : ""}>Confirmada</option>
                    <option value="in_progress" ${a.status === "in_progress" ? "selected" : ""}>En servicio (Lavando)</option>
                    <option value="completed" ${a.status === "completed" ? "selected" : ""}>Completada</option>
                    <option value="cancelled" ${a.status === "cancelled" ? "selected" : ""}>Cancelada</option>
                  </select>
                </label>
                <label class="lbl">
                  <span>Técnico / Van Móvil</span>
                  <select class="inp" name="technicianId">
                    ${db.technicians.map((t) => `<option value="${t.id}" ${a.technicianId === t.id ? "selected" : ""}>${esc(t.name)}</option>`).join("")}
                  </select>
                </label>
                <label class="lbl">
                  <span>Fecha</span>
                  <input type="date" class="inp" name="date" value="${a.date}">
                </label>
                <label class="lbl">
                  <span>Hora de inicio</span>
                  <select class="inp" name="startMin">
                    ${[480, 510, 540, 570, 600, 630, 660, 690, 720, 780, 840, 900, 960, 1020].map((m) => `<option value="${m}" ${a.startMin === m ? "selected" : ""}>${Store.formatMinutes(m)}</option>`).join("")}
                  </select>
                </label>
              </div>

              <div class="form-grid form-grid--2">
                <label class="lbl">
                  <span>Paquete</span>
                  <select class="inp" name="serviceId">
                    ${db.services.map((s) => `<option value="${s.id}" ${a.serviceId === s.id ? "selected" : ""}>${esc(s.name)}</option>`).join("")}
                  </select>
                </label>
                <label class="lbl">
                  <span>Total (USD $)</span>
                  <input type="number" class="inp" name="priceDollars" value="${a.priceCents / 100}">
                </label>
              </div>

              <div class="form-grid form-grid--2" style="padding:0.7rem;border-radius:9px;background:#f8fafc;border:1px solid var(--hair)">
                <label class="lbl">
                  <span>Cobro</span>
                  <select class="inp" name="paid">
                    <option value="0" ${!a.paid ? "selected" : ""}>Pendiente de cobro</option>
                    <option value="1" ${a.paid ? "selected" : ""}>Pagado</option>
                  </select>
                </label>
                <label class="lbl">
                  <span>Método de pago</span>
                  <select class="inp" name="paymentMethod">
                    <option value="" ${!a.paymentMethod ? "selected" : ""}>Seleccionar…</option>
                    <option value="Zelle" ${a.paymentMethod === "Zelle" ? "selected" : ""}>Zelle</option>
                    <option value="Tarjeta" ${a.paymentMethod === "Tarjeta" ? "selected" : ""}>Tarjeta / Stripe</option>
                    <option value="Efectivo" ${a.paymentMethod === "Efectivo" ? "selected" : ""}>Efectivo</option>
                  </select>
                </label>
              </div>

              <label class="lbl">
                <span>Notas operativas</span>
                <textarea class="inp" name="notes" rows="2">${esc(a.notes)}</textarea>
              </label>

              <button type="submit" class="btn btn-brand">Guardar cambios de la cita</button>
            </form>

            <div style="padding:0.75rem;border-radius:9px;border:1px solid var(--hair);font-size:0.81rem">
              <strong>Resumen de inspección del vehículo:</strong>
              <div style="color:var(--soft);margin-top:3px">
                • Marcas en diagrama: <strong>${marksCount}</strong> · Fotos: <strong>${(raw.photos || []).length}/6</strong> · Checklist: <strong>${doneCount}/${allTasks.length}</strong>
              </div>
            </div>

            ${(raw.history && raw.history.length) ? `
              <div>
                <div style="font-size:0.78rem;font-weight:700;color:var(--muted);margin-bottom:0.4rem">HISTORIAL DE CAMBIOS</div>
                <div style="display:flex;flex-direction:column;gap:0.3rem;font-size:0.78rem;color:var(--soft)">
                  ${raw.history.map((h) => `<div>• <strong>${esc(h.at)}</strong> — ${esc(h.text)}</div>`).join("")}
                </div>
              </div>
            ` : ""}
          </div>
        </aside>
      </div>
    `;

    document.getElementById("drawerBackdrop").addEventListener("click", () => {
      ui.selectedApptId = null;
      renderDrawer();
    });
    document.getElementById("closeDrawerBtn").addEventListener("click", () => {
      ui.selectedApptId = null;
      renderDrawer();
    });
    drawerRoot.querySelectorAll("[data-open-worksheet]").forEach((btn) => {
      btn.addEventListener("click", () => {
        ui.worksheetApptId = btn.dataset.openWorksheet;
        ui.selectedApptId = null;
        ui.section = "worksheet";
        renderDrawer();
        renderAll();
      });
    });
    drawerRoot.querySelectorAll("[data-open-invoice]").forEach((btn) => {
      btn.addEventListener("click", () => {
        ui.invoiceApptId = btn.dataset.openInvoice;
        ui.selectedApptId = null;
        ui.section = "invoice";
        renderDrawer();
        renderAll();
      });
    });
    drawerRoot.querySelectorAll("[data-drawer-cust]").forEach((btn) => {
      btn.addEventListener("click", () => {
        ui.selectedCustomerId = btn.dataset.drawerCust;
        ui.selectedApptId = null;
        ui.section = "customers";
        renderDrawer();
        renderAll();
      });
    });

    document.getElementById("drawerEditForm").addEventListener("submit", (ev) => {
      ev.preventDefault();
      const fd = new FormData(ev.currentTarget);
      raw.status = fd.get("status");
      raw.technicianId = fd.get("technicianId");
      raw.date = fd.get("date");
      raw.startMin = Number(fd.get("startMin"));
      raw.serviceId = fd.get("serviceId");
      const svc = db.services.find((s) => s.id === raw.serviceId);
      if (svc) raw.durationMin = svc.durationMin;
      raw.priceCents = Math.round(Number(fd.get("priceDollars") || 0) * 100);
      raw.paid = fd.get("paid") === "1";
      raw.paymentMethod = fd.get("paymentMethod") || "";
      raw.notes = fd.get("notes") || "";
      raw.history = raw.history || [];
      raw.history.unshift({ at: "Ahora", text: `Actualizado (${STATUS_META[raw.status]?.label || raw.status})` });
      Store.saveDB(db);
      showToast(`Cita ${raw.code} actualizada`);
      ui.selectedApptId = null;
      renderDrawer();
      renderAll();
    });
  }

  /* ============================================
     MAIN SHELL RENDER & EVENT DELEGATION
     ============================================ */
  function renderAll() {
    db = Store.loadDB();
    const root = document.getElementById("systemRoot");
    if (!root) return;

    if (ui.mode === "login") {
      root.innerHTML = renderLoginPreview();
      bindGlobalActions();
      return;
    }

    if (ui.mode === "tecnico") {
      root.innerHTML = renderTechnicianPortal();
      bindGlobalActions();
      bindWorksheetEvents();
      return;
    }

    const alerts = computeAlerts();
    const tInfo = dateInfo(today);
    const activeWashes = db.appointments.filter((a) => a.date === today && a.status === "in_progress").length;

    const navItems = [
      { key: "home", label: "Inicio", icon: "home" },
      { key: "calendar", label: "Calendario", icon: "calendar", calMode: "day" },
      { key: "routes", label: "Mapa y Rutas GPS", icon: "routeMap", calMode: "map" },
      { key: "orders", label: "Nuevo pedido", icon: "plus" },
      { key: "customers", label: "Clientes", icon: "users" },
      { key: "services", label: "Paquetes y Precios", icon: "tag" },
      { key: "technicians", label: "Técnicos y Vans", icon: "wrench" },
      { key: "agents", label: "Agentes", icon: "agent" },
      { key: "reports", label: "Reportes", icon: "report" },
      { key: "alerts", label: "Alertas", icon: "bell", badge: alerts.length }
    ];

    const sectionTitles = {
      home: "Prime Ops",
      calendar: ui.calMode === "map" ? "Mapa y Rutas" : "Calendario",
      orders: "Nuevo pedido",
      customers: ui.selectedCustomerId ? "Ficha cliente" : "Clientes",
      services: "Paquetes",
      technicians: "Técnicos",
      agents: "Agentes",
      reports: "Reportes",
      alerts: "Alertas",
      worksheet: "Hoja de trabajo",
      invoice: "Recibo"
    };
    const showGlobalBack = ui.section !== "home" && ui.section !== "worksheet" && ui.section !== "invoice" && !(ui.section === "customers" && ui.selectedCustomerId);

    let mainPage = "";
    if (ui.section === "worksheet" && ui.worksheetApptId) mainPage = renderWorksheet(ui.worksheetApptId, false);
    else if (ui.section === "invoice" && ui.invoiceApptId) mainPage = renderInvoice(ui.invoiceApptId);
    else if (ui.section === "calendar") mainPage = renderCalendar();
    else if (ui.section === "orders") mainPage = renderNewOrder();
    else if (ui.section === "customers") mainPage = renderCustomers();
    else if (ui.section === "services") mainPage = renderServices();
    else if (ui.section === "technicians") mainPage = renderTechnicians();
    else if (ui.section === "agents") mainPage = renderAgents();
    else if (ui.section === "reports") mainPage = renderReports();
    else if (ui.section === "alerts") mainPage = renderAlerts();
    else mainPage = renderDashboard();

    if (showGlobalBack) {
      mainPage = mainPage.replace(
        /<div class="page-wrap"([^>]*)>/,
        `<div class="page-wrap"$1><div class="nav-back-row no-print"><button type="button" class="btn-back" id="navBackBtn">${icon("arrowLeft", 15)}<span>Anterior</span></button></div>`
      );
    }

    const miamiClock = new Intl.DateTimeFormat("es-US", {
      timeZone: "America/New_York",
      hour: "numeric",
      minute: "2-digit"
    }).format(new Date());

    root.innerHTML = `
      <div class="app-shell">
        <aside class="rail">
          <div class="rail-scroll">
            <a class="rail-brand" data-nav="home">
              <img src="assets/prime-badge.svg" alt="Prime Mobile Detailing">
              <span>
                <span class="rail-brand-title">Prime Detailing</span>
                <span class="rail-brand-sub">Operaciones · Miami, FL</span>
              </span>
            </a>

            <button type="button" class="today-box" data-nav-cal="day">
              <span class="today-num">${tInfo.d}</span>
              <span style="min-width:0">
                <span style="display:block;font-size:0.84rem;font-weight:600">Hoy, ${tInfo.weekday.toLowerCase()}</span>
                <span style="display:block;font-size:0.73rem;color:var(--rail-text);text-transform:capitalize">${tInfo.month} ${tInfo.y}</span>
              </span>
            </button>

            <nav class="rail-nav" aria-label="Principal">
              ${navItems.map((it) => {
                const isAct = it.key === "routes"
                  ? (ui.section === "calendar" && ui.calMode === "map")
                  : (it.key === "calendar" ? (ui.section === "calendar" && ui.calMode !== "map") : ui.section === it.key);
                const attr = it.calMode ? `data-nav-cal="${it.calMode}"` : `data-nav="${it.key}"`;
                return `
                <button type="button" class="rail-link${isAct ? " is-active" : ""}" ${attr}>
                  ${icon(it.icon, 18)}
                  <span>${it.label}</span>
                  ${it.badge ? `<span class="rail-badge">${it.badge}</span>` : ""}
                </button>`;
              }).join("")}
            </nav>
          </div>

          <div class="rail-footer">
            <div class="actor-row">
              <span class="actor-avatar">${esc(ui.currentUser?.initials || "DM")}</span>
              <div style="min-width:0">
                <div style="font-size:0.84rem;font-weight:600;color:#fff">${esc(ui.currentUser?.name || "Demo")}</div>
                <div style="font-size:0.71rem;color:var(--rail-text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(ui.currentUser?.roleLabel || "Administrador · Miami")}</div>
              </div>
            </div>
            <div class="mode-switch-grid">
              <button type="button" class="mode-mini-btn" data-switch-mode="tecnico">${icon("mobile", 14)}<span>App Técnico</span></button>
              <button type="button" class="mode-mini-btn" id="resetDemoBtn">${icon("refresh", 14)}<span>Reset Demo</span></button>
              <button type="button" class="mode-mini-btn" id="logoutSystemBtn" style="grid-column:span 2;border-color:rgba(248,113,113,0.28);color:#fca5a5">${icon("logout", 14)}<span>Cerrar sesión</span></button>
            </div>
          </div>
        </aside>

        <header class="mobile-bar">
          <div class="mobile-bar-left">
            <button type="button" class="menu-burger-btn" id="openMobileMenuBtn" aria-label="Abrir menú lateral" aria-expanded="${ui.mobileMenuOpen ? "true" : "false"}">
              ${icon("menu", 20)}
            </button>
            <div style="display:flex;align-items:center;gap:0.48rem;min-width:0;cursor:pointer" data-nav="home">
              <img src="assets/prime-badge.svg" alt="Prime" width="28" height="28" style="border-radius:7px;flex-shrink:0">
              <strong style="font-family:var(--font-display);font-size:0.95rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(sectionTitles[ui.section] || "Prime Ops")}</strong>
            </div>
          </div>
          <div class="mobile-bar-actions">
            <button type="button" class="mobile-icon-btn" data-nav="alerts" aria-label="Alertas">
              ${icon("bell", 16)}
              ${alerts.length ? `<span class="mobile-alert-dot">${alerts.length}</span>` : ""}
            </button>
            <button type="button" class="mobile-icon-btn mobile-icon-btn--brand" data-switch-mode="tecnico">
              ${icon("mobile", 15)}<span>Técnico</span>
            </button>
          </div>
        </header>

        <div class="mobile-drawer-backdrop${ui.mobileMenuOpen ? " is-open" : ""}" id="mobileDrawerBackdrop"></div>
        <aside class="mobile-drawer${ui.mobileMenuOpen ? " is-open" : ""}" id="mobileDrawer" aria-label="Menú lateral">
          <div class="mobile-drawer-head">
            <div style="display:flex;align-items:center;gap:0.6rem">
              <img src="assets/prime-badge.svg" alt="Prime" width="34" height="34" style="border-radius:9px">
              <div>
                <span class="rail-brand-title" style="font-size:0.95rem">Prime Detailing</span>
                <span class="rail-brand-sub">Miami, FL</span>
              </div>
            </div>
            <button type="button" class="mobile-drawer-close" id="closeMobileMenuBtn" aria-label="Cerrar menú">${icon("close", 18)}</button>
          </div>
          <div class="rail-scroll" style="padding:0.85rem">
            <nav class="rail-nav" aria-label="Menú móvil">
              ${navItems.map((it) => {
                const isAct = it.key === "routes"
                  ? (ui.section === "calendar" && ui.calMode === "map")
                  : (it.key === "calendar" ? (ui.section === "calendar" && ui.calMode !== "map") : ui.section === it.key);
                const attr = it.calMode ? `data-nav-cal="${it.calMode}"` : `data-nav="${it.key}"`;
                return `
                <button type="button" class="rail-link${isAct ? " is-active" : ""}" ${attr}>
                  ${icon(it.icon, 18)}
                  <span>${it.label}</span>
                  ${it.badge ? `<span class="rail-badge">${it.badge}</span>` : ""}
                </button>`;
              }).join("")}
            </nav>
          </div>
          <div class="rail-footer">
            <div class="actor-row">
              <span class="actor-avatar">${esc(ui.currentUser?.initials || "DM")}</span>
              <div style="min-width:0">
                <div style="font-size:0.84rem;font-weight:600;color:#fff">${esc(ui.currentUser?.name || "Demo")}</div>
                <div style="font-size:0.71rem;color:var(--rail-text)">demo@gmail.com</div>
              </div>
            </div>
            <div class="mode-switch-grid">
              <button type="button" class="mode-mini-btn" data-switch-mode="tecnico">${icon("mobile", 14)}<span>App Técnico</span></button>
              <button type="button" class="mode-mini-btn" data-reset-demo="1">${icon("refresh", 14)}<span>Reset</span></button>
              <button type="button" class="mode-mini-btn" data-logout-trigger="1" style="grid-column:span 2;border-color:rgba(248,113,113,0.28);color:#fca5a5">${icon("logout", 14)}<span>Cerrar sesión</span></button>
            </div>
          </div>
        </aside>

        <div class="content-col">
          <header class="topbar">
            <div class="search-wrap">
              <span class="search-icon">${icon("search", 15)}</span>
              <input class="search-input" id="globalSearchInp" placeholder="Buscar cita (PMD-…), cliente, placa o auto…">
              <div class="search-results" id="globalSearchRes" hidden></div>
            </div>
            <div class="topbar-right">
              <span class="city-clock">${icon("miamiSun", 16)} <span>Miami, FL · ${miamiClock}</span></span>
              <button type="button" class="btn btn-pill btn-brand" data-nav="orders">${icon("plus", 15)} Nuevo pedido</button>
              <button type="button" class="btn btn-pill" data-nav-cal="map">${icon("routeMap", 15)} Mapa y rutas</button>
              <button type="button" class="btn btn-pill" data-nav-cal="day" title="Lavados en curso">${icon("carLive", 16)} <span>${activeWashes} en curso</span></button>
              <button type="button" class="btn btn-pill" data-nav="alerts" style="${alerts.length ? "border-color:#fca5a5;background:#fef2f2;color:var(--attention)" : ""}">
                ${icon("bell", 15)} ${alerts.length}
              </button>
            </div>
          </header>

          ${mainPage}
        </div>

        <nav class="mobile-tabs">
          <button type="button" class="mobile-tab${ui.section === "home" ? " is-active" : ""}" data-nav="home">${icon("home", 18)}<span>Inicio</span></button>
          <button type="button" class="mobile-tab${ui.section === "calendar" && ui.calMode !== "map" ? " is-active" : ""}" data-nav-cal="day">${icon("calendar", 18)}<span>Agenda</span></button>
          <button type="button" class="mobile-tab${ui.section === "calendar" && ui.calMode === "map" ? " is-active" : ""}" data-nav-cal="map">${icon("routeMap", 18)}<span>Rutas</span></button>
          <button type="button" class="mobile-tab${ui.section === "orders" ? " is-active" : ""}" data-nav="orders">${icon("plus", 18)}<span>Pedido</span></button>
          <button type="button" class="mobile-tab${ui.section === "customers" ? " is-active" : ""}" data-nav="customers">${icon("users", 18)}<span>Clientes</span></button>
        </nav>
      </div>
      
    `;

    bindGlobalActions();
    bindSectionEvents();
    bindWorksheetEvents();
    renderDrawer();
    if (ui.section === "calendar" && ui.calMode === "map") {
      mountMiamiOpsMap();
    }
  }

  function bindGlobalActions() {
    // Login form & session actions
    document.querySelectorAll("[data-pick-login-role]").forEach((b) => {
      b.addEventListener("click", () => {
        const r = b.dataset.pickLoginRole;
        ui.loginRole = r;
        const match = (db.users || []).find((u) => u.role === r) || (db.users || [])[0];
        if (match) {
          ui.loginEmail = match.email;
          ui.loginPassword = match.password;
        }
        ui.loginError = "";
        renderAll();
      });
    });

    const togglePwd = document.getElementById("toggleLoginPwdBtn");
    if (togglePwd) {
      togglePwd.addEventListener("click", () => {
        const eInp = document.getElementById("loginEmailInp");
        const pInp = document.getElementById("loginPwdInp");
        if (eInp) ui.loginEmail = eInp.value;
        if (pInp) ui.loginPassword = pInp.value;
        ui.loginShowPwd = !ui.loginShowPwd;
        renderAll();
      });
    }

    const loginForm = document.getElementById("systemLoginForm");
    if (loginForm) {
      loginForm.addEventListener("submit", (ev) => {
        ev.preventDefault();
        const fd = new FormData(loginForm);
        const email = String(fd.get("email") || "").trim().toLowerCase();
        const pwd = String(fd.get("password") || "").trim();
        ui.loginEmail = email;
        ui.loginPassword = pwd;
        const users = db.users || [];
        const found = users.find((u) => u.role === ui.loginRole && u.email.toLowerCase() === email && u.password.toLowerCase() === pwd.toLowerCase())
          || users.find((u) => u.email.toLowerCase() === email && u.password.toLowerCase() === pwd.toLowerCase());
        if (!found) {
          ui.loginError = "Credenciales inválidas. Usa el usuario demo@gmail.com y contraseña demo123.";
          renderAll();
          return;
        }
        ui.loginError = "";
        ui.currentUser = found;
        saveSession(found);
        if (ui.loginRole === "tecnico" || found.role === "tecnico") {
          ui.mode = "tecnico";
          if (found.techId) ui.activeTechUser = found.techId;
        } else {
          ui.mode = "admin";
          ui.section = "home";
        }
        showToast(`Sesión iniciada · ${found.name}`);
        renderAll();
      });
    }

    document.querySelectorAll("[data-instant-user]").forEach((b) => {
      b.addEventListener("click", () => {
        const u = (db.users || [])[0] || defaultAdmin;
        ui.currentUser = u;
        ui.loginEmail = u.email;
        ui.loginPassword = u.password;
        ui.loginError = "";
        saveSession(u);
        if (ui.loginRole === "tecnico") {
          ui.mode = "tecnico";
        } else {
          ui.mode = "admin";
          ui.section = "home";
        }
        showToast(`Bienvenido, ${u.name}`);
        renderAll();
      });
    });

    const doLogout = () => {
      saveSession(null);
      ui.mode = "login";
      ui.selectedApptId = null;
      ui.worksheetApptId = null;
      ui.mobileMenuOpen = false;
      ui.navStack = [];
      renderDrawer();
      showToast("Sesión cerrada correctamente");
      renderAll();
    };
    const logoutBtn = document.getElementById("logoutSystemBtn");
    if (logoutBtn) logoutBtn.addEventListener("click", doLogout);
    document.querySelectorAll("[data-logout-trigger]").forEach((b) => b.addEventListener("click", doLogout));
    const pushHistory = () => {
      const snap = { section: ui.section, calMode: ui.calMode, selectedCustomerId: ui.selectedCustomerId };
      const last = ui.navStack[ui.navStack.length - 1];
      if (!last || last.section !== snap.section || last.calMode !== snap.calMode || last.selectedCustomerId !== snap.selectedCustomerId) {
        ui.navStack.push(snap);
        if (ui.navStack.length > 20) ui.navStack.shift();
      }
    };

    const setMobileDrawer = (open) => {
      ui.mobileMenuOpen = open;
      const dr = document.getElementById("mobileDrawer");
      const bd = document.getElementById("mobileDrawerBackdrop");
      const bg = document.getElementById("openMobileMenuBtn");
      if (dr) dr.classList.toggle("is-open", open);
      if (bd) bd.classList.toggle("is-open", open);
      if (bg) bg.setAttribute("aria-expanded", String(open));
    };

    const openMenuBtn = document.getElementById("openMobileMenuBtn");
    const closeMenuBtn = document.getElementById("closeMobileMenuBtn");
    const drawerBd = document.getElementById("mobileDrawerBackdrop");
    if (openMenuBtn) openMenuBtn.addEventListener("click", () => setMobileDrawer(true));
    if (closeMenuBtn) closeMenuBtn.addEventListener("click", () => setMobileDrawer(false));
    if (drawerBd) drawerBd.addEventListener("click", () => setMobileDrawer(false));

    const navBackBtn = document.getElementById("navBackBtn");
    if (navBackBtn) {
      navBackBtn.addEventListener("click", () => {
        const prev = ui.navStack.pop();
        if (prev) {
          ui.section = prev.section;
          ui.calMode = prev.calMode || "day";
          ui.selectedCustomerId = prev.selectedCustomerId || null;
        } else {
          ui.section = "home";
          ui.selectedCustomerId = null;
        }
        ui.worksheetApptId = null;
        ui.invoiceApptId = null;
        ui.mobileMenuOpen = false;
        renderAll();
        window.scrollTo({ top: 0, behavior: "smooth" });
      });
    }

    document.querySelectorAll("[data-switch-mode]").forEach((btn) => {
      btn.addEventListener("click", () => {
        ui.mobileMenuOpen = false;
        ui.mode = btn.dataset.switchMode;
        ui.worksheetApptId = null;
        renderAll();
      });
    });

    document.querySelectorAll("[data-nav]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const target = btn.dataset.nav;
        if (target !== ui.section || ui.selectedCustomerId) pushHistory();
        ui.mobileMenuOpen = false;
        ui.section = target;
        ui.selectedCustomerId = null;
        ui.worksheetApptId = null;
        ui.invoiceApptId = null;
        ui.orderPreset = null;
        renderAll();
        window.scrollTo({ top: 0, behavior: "smooth" });
      });
    });

    document.querySelectorAll("[data-nav-cal]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const targetMode = btn.dataset.navCal;
        if (ui.section !== "calendar" || ui.calMode !== targetMode) pushHistory();
        ui.mobileMenuOpen = false;
        ui.section = "calendar";
        ui.calMode = targetMode;
        renderAll();
        window.scrollTo({ top: 0, behavior: "smooth" });
      });
    });

    document.querySelectorAll("[data-open-appt]").forEach((el) => {
      el.addEventListener("click", () => {
        ui.selectedApptId = el.dataset.openAppt;
        renderDrawer();
      });
    });

    document.querySelectorAll("[data-open-worksheet]").forEach((btn) => {
      btn.addEventListener("click", () => {
        ui.worksheetApptId = btn.dataset.openWorksheet;
        if (ui.mode === "admin") ui.section = "worksheet";
        renderAll();
      });
    });

    document.querySelectorAll("[data-open-invoice]").forEach((btn) => {
      btn.addEventListener("click", () => {
        ui.invoiceApptId = btn.dataset.openInvoice;
        ui.mode = "admin";
        ui.section = "invoice";
        renderAll();
      });
    });

    const doReset = () => {
      db = Store.resetDB();
      ui.selectedApptId = null;
      ui.worksheetApptId = null;
      ui.mobileMenuOpen = false;
      showToast("Datos demo de Miami restaurados");
      renderAll();
    };
    const resetBtn = document.getElementById("resetDemoBtn");
    if (resetBtn) resetBtn.addEventListener("click", doReset);
    document.querySelectorAll("[data-reset-demo]").forEach((b) => b.addEventListener("click", doReset));

    // Technician Portal header controls
    const techSwitch = document.getElementById("techActorSwitch");
    if (techSwitch) {
      techSwitch.addEventListener("change", () => {
        ui.activeTechUser = techSwitch.value;
        ui.worksheetApptId = null;
        renderAll();
      });
    }
    const tp = document.getElementById("techPrevDay");
    const tt = document.getElementById("techTodayBtn");
    const tn = document.getElementById("techNextDay");
    if (tp) tp.addEventListener("click", () => { ui.calDate = Store.addDays(ui.calDate, -1); renderAll(); });
    if (tt) tt.addEventListener("click", () => { ui.calDate = today; renderAll(); });
    if (tn) tn.addEventListener("click", () => { ui.calDate = Store.addDays(ui.calDate, 1); renderAll(); });

    // Global Search
    const sInp = document.getElementById("globalSearchInp");
    const sRes = document.getElementById("globalSearchRes");
    if (sInp && sRes) {
      sInp.addEventListener("input", () => {
        const q = sInp.value.trim().toLowerCase();
        if (!q) { sRes.hidden = true; return; }
        const matches = db.appointments
          .map(enrichAppt)
          .filter((a) => `${a.code} ${a.customer.firstName} ${a.customer.lastName} ${a.vehText} ${a.vehicle?.plate || ""} ${a.address.city}`.toLowerCase().includes(q))
          .slice(0, 6);
        if (!matches.length) {
          sRes.innerHTML = `<div style="padding:0.65rem 0.85rem;font-size:0.8rem;color:var(--muted)">Sin resultados para "${esc(q)}"</div>`;
          sRes.hidden = false;
          return;
        }
        sRes.innerHTML = matches.map((a) => `
          <button type="button" class="search-item" data-search-appt="${a.id}">
            <strong style="font-size:0.83rem">${a.code} · ${esc(a.customer.firstName)} ${esc(a.customer.lastName)}</strong>
            <span style="font-size:0.74rem;color:var(--soft)">${esc(a.service.shortName || a.service.name)} · ${esc(a.vehText)} (${dateInfo(a.date).short})</span>
          </button>
        `).join("");
        sRes.hidden = false;
        sRes.querySelectorAll("[data-search-appt]").forEach((b) => {
          b.addEventListener("mousedown", (ev) => {
            ev.preventDefault();
            ui.selectedApptId = b.dataset.searchAppt;
            sRes.hidden = true;
            sInp.value = "";
            renderDrawer();
          });
        });
      });
      sInp.addEventListener("blur", () => setTimeout(() => { sRes.hidden = true; }, 160));
    }
  }

  function bindSectionEvents() {
    // Calendar controls
    document.querySelectorAll("[data-cal-mode]").forEach((b) => {
      b.addEventListener("click", () => { ui.calMode = b.dataset.calMode; renderAll(); });
    });
    const prev = document.getElementById("calPrevBtn");
    const tod = document.getElementById("calTodayBtn");
    const next = document.getElementById("calNextBtn");
    const picker = document.getElementById("calDatePicker");
    const stepDays = ui.calMode === "week" ? 7 : (ui.calMode === "month" ? 30 : 1);
    if (prev) prev.addEventListener("click", () => { ui.calDate = Store.addDays(ui.calDate, -stepDays); renderAll(); });
    if (tod) tod.addEventListener("click", () => { ui.calDate = today; renderAll(); });
    if (next) next.addEventListener("click", () => { ui.calDate = Store.addDays(ui.calDate, stepDays); renderAll(); });
    if (picker) picker.addEventListener("change", () => { if (picker.value) { ui.calDate = picker.value; renderAll(); } });

    const tf = document.getElementById("calTechFilter");
    const sf = document.getElementById("calStatusFilter");
    if (tf) tf.addEventListener("change", () => { ui.calTech = tf.value; renderAll(); });
    if (sf) sf.addEventListener("change", () => { ui.calStatus = sf.value; renderAll(); });

    document.querySelectorAll("[data-jump-day]").forEach((b) => {
      b.addEventListener("click", () => {
        ui.calDate = b.dataset.jumpDay;
        ui.calMode = "day";
        renderAll();
      });
    });

    document.querySelectorAll("[data-quick-slot]").forEach((cell) => {
      cell.addEventListener("click", () => {
        ui.orderPreset = {
          date: ui.calDate,
          startMin: Number(cell.dataset.quickSlot),
          technicianId: cell.dataset.quickTech
        };
        ui.section = "orders";
        renderAll();
      });
    });

    // Reorder & optimize route stops on Miami Map
    document.querySelectorAll("[data-move-stop]").forEach((b) => {
      b.addEventListener("click", (ev) => {
        ev.stopPropagation();
        const techId = b.dataset.tech;
        const stopId = b.dataset.moveStop;
        const dir = Number(b.dataset.dir);
        const techObj = db.technicians.find((t) => t.id === techId);
        const current = getOrderedStopsForDate(ui.calDate, [techObj]).map((s) => s.id);
        const idx = current.indexOf(stopId);
        const swap = idx + dir;
        if (idx >= 0 && swap >= 0 && swap < current.length) {
          [current[idx], current[swap]] = [current[swap], current[idx]];
          db.routeOrders = db.routeOrders || {};
          db.routeOrders[`${ui.calDate}:${techId}`] = current;
          Store.saveDB(db);
          showToast("Orden de ruta actualizado en el mapa");
          renderAll();
        }
      });
    });

    const optBtn = document.getElementById("optimizeRoutesBtn");
    if (optBtn) {
      optBtn.addEventListener("click", () => {
        db.routeOrders = db.routeOrders || {};
        db.technicians.filter((t) => t.active).forEach((t) => {
          const stops = getOrderedStopsForDate(ui.calDate, [t]);
          if (stops.length < 2) return;
          // Nearest-neighbor starting from Miami Brickell HQ
          const remaining = [...stops];
          const orderedIds = [];
          let curLat = 25.7617, curLng = -80.1918;
          while (remaining.length) {
            remaining.sort((a, b) => distMiles(curLat, curLng, a.address.lat, a.address.lng) - distMiles(curLat, curLng, b.address.lat, b.address.lng));
            const nextStop = remaining.shift();
            orderedIds.push(nextStop.id);
            curLat = nextStop.address.lat;
            curLng = nextStop.address.lng;
          }
          db.routeOrders[`${ui.calDate}:${t.id}`] = orderedIds;
        });
        Store.saveDB(db);
        showToast("Rutas optimizadas por cercanía geográfica en Miami");
        renderAll();
      });
    }

    // New Order Form dynamic vehicle/address & price sync
    const ordForm = document.getElementById("newOrderForm");
    if (ordForm) {
      const custSel = document.getElementById("ordCustomerSelect");
      const vehSel = document.getElementById("ordVehicleSelect");
      const addrSel = document.getElementById("ordAddressSelect");
      const svcSel = document.getElementById("ordServiceSelect");
      const priceInp = document.getElementById("ordPriceDollars");
      const newBox = document.getElementById("quickNewCustomerFields");
      const existBox = document.getElementById("existingCustomerSubfields");
      const newSizeSel = document.getElementById("ordNewSize");

      const syncPrice = () => {
        const svc = db.services.find((s) => s.id === svcSel.value);
        let sz = "sedan";
        if (custSel.value === "__new__") {
          sz = newSizeSel.value;
        } else {
          const c = db.customers.find((x) => x.id === custSel.value);
          const v = c?.vehicles.find((x) => x.id === vehSel.value);
          if (v) sz = v.size;
        }
        priceInp.value = Store.priceForSize(svc, sz) / 100;
      };

      const populateCustomerAssets = () => {
        const isNew = custSel.value === "__new__";
        newBox.hidden = !isNew;
        existBox.style.display = isNew ? "none" : "";
        if (!isNew) {
          const c = db.customers.find((x) => x.id === custSel.value) || db.customers[0];
          vehSel.innerHTML = c.vehicles.map((v) => `<option value="${v.id}">${esc(v.make)} ${esc(v.model)} (${Store.VEHICLE_SIZE_LABELS[v.size]?.es || v.size})</option>`).join("");
          addrSel.innerHTML = c.addresses.map((ad) => `<option value="${ad.id}">${esc(ad.line1)}, ${esc(ad.city)} ${esc(ad.zip)}</option>`).join("");
        }
        syncPrice();
      };

      custSel.addEventListener("change", populateCustomerAssets);
      vehSel.addEventListener("change", syncPrice);
      svcSel.addEventListener("change", syncPrice);
      newSizeSel.addEventListener("change", syncPrice);
      populateCustomerAssets();

      ordForm.addEventListener("submit", (ev) => {
        ev.preventDefault();
        const fd = new FormData(ordForm);
        let custId = fd.get("customerId");
        let addrId = fd.get("addressId");
        let vehId = fd.get("vehicleId");

        if (custId === "__new__") {
          const fn = String(fd.get("newFirstName") || "").trim() || "Cliente";
          const ln = String(fd.get("newLastName") || "").trim() || "Miami";
          const ph = String(fd.get("newPhone") || "").replace(/\D/g, "") || "3055550155";
          const line1 = String(fd.get("newLine1") || "").trim() || "1200 Brickell Ave";
          const city = String(fd.get("newCity") || "Miami").trim();
          const zip = String(fd.get("newZip") || "33131").trim();
          const coords = Store.resolveCoords(zip, city);
          addrId = "addr-" + Date.now();
          vehId = "veh-" + Date.now();
          custId = "cust-" + Date.now();
          db.customers.unshift({
            id: custId,
            code: "CLI-" + (101 + db.customers.length),
            firstName: fn,
            lastName: ln,
            phone: ph,
            email: "",
            notes: "",
            addresses: [{ id: addrId, label: city, line1, unit: "", city, state: "FL", zip, lat: coords.lat, lng: coords.lng }],
            vehicles: [{ id: vehId, make: String(fd.get("newMake") || "Auto"), model: String(fd.get("newModel") || ""), year: 2024, color: "", plate: "", size: fd.get("newSize") || "suv", notes: "" }]
          });
        }

        const svc = db.services.find((s) => s.id === fd.get("serviceId")) || db.services[0];
        const code = `PMD-${1040 + db.appointments.length + 1}`;
        const newAppt = {
          id: "apt-" + Date.now(),
          code,
          date: fd.get("date") || today,
          startMin: Number(fd.get("startMin")),
          durationMin: svc.durationMin,
          status: fd.get("status") || "confirmed",
          paid: false,
          paymentMethod: "",
          priceCents: Math.round(Number(fd.get("priceDollars") || 150) * 100),
          customerId: custId,
          addressId: addrId,
          vehicleId: vehId,
          serviceId: svc.id,
          technicianId: fd.get("technicianId"),
          agentId: db.agents[0].id,
          source: "panel",
          notes: String(fd.get("notes") || ""),
          inspection: null,
          photos: [],
          checklistDone: {},
          history: [{ at: "Ahora", text: "Pedido creado por Demo en el panel" }]
        };
        db.appointments.push(newAppt);
        Store.saveDB(db);
        ui.calDate = newAppt.date;
        ui.section = "calendar";
        ui.calMode = "day";
        ui.selectedApptId = newAppt.id;
        showToast(`Pedido ${code} agendado en Miami`);
        renderAll();
      });
    }

    // Customers actions
    document.querySelectorAll("[data-view-cust]").forEach((b) => {
      b.addEventListener("click", () => { ui.selectedCustomerId = b.dataset.viewCust; renderAll(); });
    });
    const backCust = document.getElementById("backCustomersBtn");
    if (backCust) backCust.addEventListener("click", () => { ui.selectedCustomerId = null; renderAll(); });
    const custSearch = document.getElementById("custSearchInp");
    if (custSearch) {
      custSearch.addEventListener("input", () => {
        ui.customerQuery = custSearch.value;
        renderAll();
        const el = document.getElementById("custSearchInp");
        if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); }
      });
    }
    document.querySelectorAll("[data-order-for]").forEach((b) => {
      b.addEventListener("click", () => {
        ui.orderPreset = { customerId: b.dataset.orderFor };
        ui.section = "orders";
        renderAll();
      });
    });
    const addVehForm = document.getElementById("addVehicleForm");
    if (addVehForm) {
      addVehForm.addEventListener("submit", (ev) => {
        ev.preventDefault();
        const fd = new FormData(addVehForm);
        const cust = db.customers.find((c) => c.id === ui.selectedCustomerId);
        if (cust) {
          cust.vehicles.push({
            id: "veh-" + Date.now(),
            make: fd.get("make"),
            model: fd.get("model"),
            year: Number(fd.get("year")) || 2024,
            color: fd.get("color") || "",
            plate: String(fd.get("plate") || "").toUpperCase(),
            size: fd.get("size") || "sedan",
            notes: ""
          });
          Store.saveDB(db);
          showToast("Vehículo agregado a la ficha del cliente");
          renderAll();
        }
      });
    }

    // Services price update
    document.querySelectorAll(".svc-edit-form").forEach((form) => {
      form.addEventListener("submit", (ev) => {
        ev.preventDefault();
        const svc = db.services.find((s) => s.id === form.dataset.svcId);
        if (!svc) return;
        const fd = new FormData(form);
        const sedan = Math.round(Number(fd.get("sedan")) * 100);
        const suv = Math.round(Number(fd.get("suv")) * 100);
        const pickup = Math.round(Number(fd.get("pickup")) * 100);
        svc.basePriceCents = sedan;
        svc.sizePrices = { sedan, suv, pickup, van: suv + 1500, other: suv };
        svc.durationMin = Number(fd.get("durationMin")) || svc.durationMin;
        svc.active = fd.get("active") === "on";
        Store.saveDB(db);
        showToast(`Precios de ${svc.name} actualizados en el catálogo operativo`);
        renderAll();
      });
    });

    // Technicians shortcuts
    document.querySelectorAll("[data-open-tech-portal]").forEach((b) => {
      b.addEventListener("click", () => {
        ui.activeTechUser = b.dataset.openTechPortal;
        ui.mode = "tecnico";
        renderAll();
      });
    });
    document.querySelectorAll("[data-filter-tech-cal]").forEach((b) => {
      b.addEventListener("click", () => {
        ui.calTech = b.dataset.filterTechCal;
        ui.section = "calendar";
        ui.calMode = "day";
        renderAll();
      });
    });

    // Invoice close & CSV export
    const closeInv = document.getElementById("closeInvoiceBtn");
    if (closeInv) closeInv.addEventListener("click", () => { ui.invoiceApptId = null; ui.section = "calendar"; renderAll(); });

    const csvBtn = document.getElementById("exportCsvBtn");
    if (csvBtn) {
      csvBtn.addEventListener("click", () => {
        const rows = [["Codigo", "Fecha", "Hora", "Cliente", "Vehiculo", "Paquete", "Tecnico", "Total_USD", "Pagado", "Estado"]];
        db.appointments.map(enrichAppt).forEach((a) => {
          rows.push([a.code, a.date, Store.formatMinutes(a.startMin), `${a.customer.firstName} ${a.customer.lastName}`, a.vehText, a.service.name, a.technician.name, (a.priceCents / 100).toFixed(2), a.paid ? "Si" : "No", a.status]);
        });
        const csv = rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(",")).join("\n");
        const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
        const link = document.createElement("a");
        link.href = URL.createObjectURL(blob);
        link.download = `reporte-prime-detailing-miami-${today}.csv`;
        link.click();
        showToast("Reporte CSV descargado");
      });
    }
  }

  function bindWorksheetEvents() {
    if (!ui.worksheetApptId) return;
    const raw = db.appointments.find((a) => a.id === ui.worksheetApptId);
    if (!raw) return;

    const closeBtn = document.getElementById("closeWorksheetBtn");
    if (closeBtn) {
      closeBtn.addEventListener("click", () => {
        ui.worksheetApptId = null;
        ui.pendingDamagePoint = null;
        if (ui.mode === "admin") ui.section = "calendar";
        renderAll();
      });
    }

    const finishBtn = document.getElementById("finishServiceBtn");
    if (finishBtn) {
      finishBtn.addEventListener("click", () => {
        raw.status = "completed";
        raw.history = raw.history || [];
        raw.history.unshift({ at: "Ahora", text: "Hoja de trabajo finalizada y lavado marcado como Completado" });
        Store.saveDB(db);
        showToast(`¡Lavado ${raw.code} completado!`);
        renderAll();
      });
    }

    // Interactive SVG Car Damage Diagram
    const svg = document.getElementById("damageCarSvg");
    if (svg) {
      svg.addEventListener("click", (ev) => {
        const rect = svg.getBoundingClientRect();
        const x = Math.round(((ev.clientX - rect.left) / rect.width) * 1000) / 10;
        const y = Math.round(((ev.clientY - rect.top) / rect.height) * 1000) / 10;
        ui.pendingDamagePoint = { x: Math.min(96, Math.max(4, x)), y: Math.min(96, Math.max(4, y)) };
        renderAll();
      });
    }

    document.querySelectorAll("[data-pick-kind]").forEach((b) => {
      b.addEventListener("click", () => {
        ui.pendingDamageKind = b.dataset.pickKind;
        renderAll();
      });
    });

    const confirmMark = document.getElementById("confirmAddMarkBtn");
    if (confirmMark) {
      confirmMark.addEventListener("click", () => {
        if (!ui.pendingDamagePoint) return;
        const noteEl = document.getElementById("pendingDamageNote");
        raw.inspection = raw.inspection || { marks: [], notes: "", at: "Ahora", by: "Equipo" };
        raw.inspection.marks.push({
          x: ui.pendingDamagePoint.x,
          y: ui.pendingDamagePoint.y,
          kind: ui.pendingDamageKind,
          note: noteEl ? noteEl.value.trim() : ""
        });
        if (raw.status === "confirmed" || raw.status === "pending") raw.status = "in_progress";
        ui.pendingDamagePoint = null;
        Store.saveDB(db);
        showToast("Marca registrada en el diagrama del vehículo");
        renderAll();
      });
    }

    const cancelMark = document.getElementById("cancelMarkBtn");
    if (cancelMark) cancelMark.addEventListener("click", () => { ui.pendingDamagePoint = null; renderAll(); });

    document.querySelectorAll("[data-del-mark]").forEach((b) => {
      b.addEventListener("click", () => {
        const idx = Number(b.dataset.delMark);
        if (raw.inspection?.marks) {
          raw.inspection.marks.splice(idx, 1);
          Store.saveDB(db);
          renderAll();
        }
      });
    });

    const saveNotesBtn = document.getElementById("saveInspectionNotesBtn");
    if (saveNotesBtn) {
      saveNotesBtn.addEventListener("click", () => {
        const val = document.getElementById("inspectionNotesInp")?.value || "";
        raw.inspection = raw.inspection || { marks: [], notes: "", at: "Ahora", by: "Equipo" };
        raw.inspection.notes = val;
        Store.saveDB(db);
        showToast("Observaciones de inspección guardadas");
      });
    }

    // Photo upload & demo photo
    document.querySelectorAll("[data-upload-angle]").forEach((inp) => {
      inp.addEventListener("change", () => {
        const file = inp.files && inp.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
          raw.photos = (raw.photos || []).filter((p) => p.angle !== inp.dataset.uploadAngle);
          raw.photos.push({ id: "ph-" + Date.now(), angle: inp.dataset.uploadAngle, label: inp.dataset.uploadLabel, url: reader.result, at: "Ahora" });
          Store.saveDB(db);
          showToast(`Foto (${inp.dataset.uploadLabel}) cargada`);
          renderAll();
        };
        reader.readAsDataURL(file);
      });
    });

    const DEMO_ANGLE_IMAGES = {
      front: "assets/reel/miami-foam-wash.webp",
      back: "assets/results/pickup-before-after.webp",
      left: "assets/reel/miami-gloss-finish.webp",
      right: "assets/reel/miami-foam-wash.webp",
      interior: "assets/results/seat-light-after.webp",
      dashboard: "assets/reel/miami-steam-interior.webp"
    };
    document.querySelectorAll("[data-demo-photo]").forEach((b) => {
      b.addEventListener("click", () => {
        const ang = b.dataset.demoPhoto;
        raw.photos = (raw.photos || []).filter((p) => p.angle !== ang);
        raw.photos.push({ id: "ph-" + Date.now(), angle: ang, label: b.dataset.uploadLabel, url: DEMO_ANGLE_IMAGES[ang] || "assets/reel/miami-gloss-finish.webp", at: "Ahora" });
        Store.saveDB(db);
        showToast(`Foto demo (${b.dataset.uploadLabel}) adjuntada`);
        renderAll();
      });
    });

    document.querySelectorAll("[data-remove-photo]").forEach((b) => {
      b.addEventListener("click", () => {
        raw.photos = (raw.photos || []).filter((p) => p.angle !== b.dataset.removePhoto);
        Store.saveDB(db);
        renderAll();
      });
    });

    // Checklist toggles
    document.querySelectorAll("[data-toggle-task]").forEach((chk) => {
      chk.addEventListener("change", () => {
        const task = chk.dataset.toggleTask;
        raw.checklistDone = raw.checklistDone || {};
        if (chk.checked) {
          const nowStr = new Intl.DateTimeFormat("es-US", { hour: "numeric", minute: "2-digit" }).format(new Date());
          raw.checklistDone[task] = { at: nowStr, by: ui.mode === "tecnico" ? "Técnico" : "Admin" };
          if (raw.status === "pending" || raw.status === "confirmed") raw.status = "in_progress";
        } else {
          delete raw.checklistDone[task];
        }
        Store.saveDB(db);
        renderAll();
      });
    });
  }

  renderAll();
})();
