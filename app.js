/* Ironhouse Fitness — front-end. Plain DOM, no build step. */

const $ = (sel, root = document) => root.querySelector(sel);
const viewEl = $("#view");
const state = { staff: null, view: "dashboard", members: [], memberFilter: "" };

/* ---------------- helpers ---------------- */

const escapeHtml = (value) =>
  String(value ?? "").replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[ch]));

const money = (value) =>
  "KES " + Number(value || 0).toLocaleString("en-KE", { minimumFractionDigits: 0, maximumFractionDigits: 2 });

function fmtDate(value) {
  if (!value) return "—";
  const d = new Date(String(value).slice(0, 10) + "T00:00:00");
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

function fmtDateTime(value) {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short" }) + " · " +
    d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
}

function fmtTime(value) {
  if (!value) return "—";
  const [h, m] = String(value).split(":").map(Number);
  if (Number.isNaN(h)) return escapeHtml(value);
  const suffix = h >= 12 ? "pm" : "am";
  const hour = h % 12 === 0 ? 12 : h % 12;
  return `${hour}:${String(m || 0).padStart(2, "0")} ${suffix}`;
}

function daysNote(days) {
  if (days === null || days === undefined) return "";
  if (days < 0) return `${Math.abs(days)} day${Math.abs(days) === 1 ? "" : "s"} ago`;
  if (days === 0) return "ends today";
  return `${days} day${days === 1 ? "" : "s"} left`;
}

const pill = (label, tone = "") => `<span class="pill ${tone}">${escapeHtml(label)}</span>`;

function statusPill(status) {
  const tone = status === "Active" ? "green" : status === "Expired" ? "red" : "amber";
  return pill(status || "—", tone);
}

function membershipPill(row) {
  const status = row.membership_status || "None";
  const tone = status === "Active" ? "green" : status === "Expired" ? "red" : "amber";
  const note = status === "None" ? "" : `<span class="muted small"> · ${escapeHtml(daysNote(row.days_left))}</span>`;
  return pill(status, tone) + note;
}

const methodPill = (method) => pill(method || "Cash", "blue");

function table(columns, rows, emptyText = "Nothing here yet.") {
  const head = columns.map((col) => `<th class="${col.cls || ""}">${escapeHtml(col.label)}</th>`).join("");
  const body = rows.length
    ? rows.map((row) => `<tr>${columns.map((col) =>
        `<td class="${col.cls || col.cellCls || ""}">${col.render(row)}</td>`).join("")}</tr>`).join("")
    : `<tr><td class="empty" colspan="${columns.length}">${escapeHtml(emptyText)}</td></tr>`;
  return `<table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>`;
}

async function api(path, options = {}) {
  const response = await fetch(path, {
    headers: { "content-type": "application/json" },
    credentials: "same-origin",
    ...options,
  });
  let body = {};
  try { body = await response.json(); } catch { body = {}; }
  if (!response.ok) {
    const error = new Error(body.error || "Something went wrong. Please try again.");
    error.status = response.status;
    throw error;
  }
  return body;
}

function toast(message, bad = false) {
  const note = document.createElement("div");
  note.className = "toast" + (bad ? " bad" : "");
  note.textContent = message;
  document.body.appendChild(note);
  setTimeout(() => note.remove(), 3200);
}

/* ---------------- forms & modals ---------------- */

function fieldHtml(field) {
  const name = escapeHtml(field.name);
  const label = escapeHtml(field.label);
  const required = field.required ? " required" : "";
  const value = field.value === undefined || field.value === null ? "" : String(field.value);

  if (field.type === "select") {
    const options = (field.options || []).map((opt) => {
      const option = typeof opt === "object" ? opt : { value: opt, label: opt };
      const selected = String(option.value) === value ? " selected" : "";
      return `<option value="${escapeHtml(option.value)}"${selected}>${escapeHtml(option.label)}</option>`;
    }).join("");
    return `<label><span>${label}</span><select name="${name}"${required}>${options}</select></label>`;
  }

  if (field.type === "textarea") {
    return `<label><span>${label}</span><textarea name="${name}" rows="2"${required}>${escapeHtml(value)}</textarea></label>`;
  }

  const type = field.type || "text";
  const placeholder = field.placeholder ? ` placeholder="${escapeHtml(field.placeholder)}"` : "";
  const step = type === "number" ? ' step="any"' : "";
  return `<label><span>${label}</span><input name="${name}" type="${type}" value="${escapeHtml(value)}"${placeholder}${step}${required} /></label>`;
}

function openForm({ title, fields, submit = "Save", note = "", onSubmit }) {
  const wrap = document.createElement("div");
  wrap.className = "modal";
  wrap.innerHTML = `
    <form class="modal-card" novalidate>
      <header>
        <h3>${escapeHtml(title)}</h3>
        <button type="button" class="icon-btn" data-close>✕</button>
      </header>
      ${note ? `<p class="muted small">${escapeHtml(note)}</p>` : ""}
      <div class="fields">${fields.map(fieldHtml).join("")}</div>
      <p class="form-error" hidden></p>
      <footer>
        <button type="button" class="btn ghost" data-close>Cancel</button>
        <button class="btn" type="submit">${escapeHtml(submit)}</button>
      </footer>
    </form>`;
  document.body.appendChild(wrap);

  const form = $("form", wrap);
  const errorEl = $(".form-error", wrap);
  const button = $('button[type="submit"]', wrap);

  wrap.addEventListener("click", (event) => {
    if (event.target === wrap || event.target.dataset.close !== undefined) wrap.remove();
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const values = {};
    for (const [key, value] of new FormData(form).entries()) values[key] = String(value).trim();
    button.disabled = true;
    errorEl.hidden = true;
    try {
      await onSubmit(values);
      wrap.remove();
    } catch (error) {
      errorEl.textContent = error.message;
      errorEl.hidden = false;
      button.disabled = false;
    }
  });

  const first = $("input, select, textarea", form);
  if (first) first.focus();
}

function openPanel(title, bodyHtml) {
  const wrap = document.createElement("div");
  wrap.className = "modal";
  wrap.innerHTML = `
    <div class="modal-card">
      <header>
        <h3>${escapeHtml(title)}</h3>
        <button type="button" class="icon-btn" data-close>✕</button>
      </header>
      <div class="detail-grid">${bodyHtml}</div>
      <footer><button type="button" class="btn ghost" data-close>Close</button></footer>
    </div>`;
  document.body.appendChild(wrap);
  wrap.addEventListener("click", (event) => {
    if (event.target === wrap || event.target.dataset.close !== undefined) wrap.remove();
  });
  return wrap;
}

const line = (label, value) =>
  `<div class="detail-line"><span class="muted small">${escapeHtml(label)}</span><span>${value}</span></div>`;

/* ---------------- boot & login ---------------- */

async function boot() {
  try {
    const { staff } = await api("/api/me");
    showApp(staff);
  } catch {
    $("#login-screen").hidden = false;
  }
}

function showApp(staff) {
  state.staff = staff;
  $("#login-screen").hidden = true;
  $("#app").hidden = false;
  $("#who-name").textContent = staff.full_name;
  $("#who-meta").textContent = `${staff.role} · ${staff.staff_number}`;
  navigate("dashboard");
}

$("#login-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.target;
  const errorEl = $(".form-error", form);
  const button = $('button[type="submit"]', form);
  errorEl.hidden = true;
  button.disabled = true;

  const data = Object.fromEntries(new FormData(form).entries());
  try {
    const { staff } = await api("/api/login", { method: "POST", body: JSON.stringify(data) });
    showApp(staff);
  } catch (error) {
    errorEl.textContent = error.message;
    errorEl.hidden = false;
  } finally {
    button.disabled = false;
  }
});

$("#logout").addEventListener("click", async () => {
  try { await api("/api/logout", { method: "POST" }); } catch { /* ignore */ }
  location.reload();
});

document.querySelectorAll(".nav-item").forEach((button) => {
  button.addEventListener("click", () => navigate(button.dataset.view));
});

/* ---------------- routing ---------------- */

const TITLES = {
  dashboard: ["Dashboard", "A quick look at the club today."],
  members: ["Members", "The member register, plans and contact details."],
  memberships: ["Memberships", "Plans on sale and every membership sold."],
  payments: ["Payments", "Money received at the counter and by mobile."],
  checkins: ["Check-ins", "Who is in the building, and when."],
  classes: ["Classes", "The weekly group-class timetable."],
  trainers: ["Trainers", "The coaching team and their specialties."],
  staff: ["Staff", "Accounts that can sign in to this system."],
};

function navigate(view) {
  state.view = view;
  document.querySelectorAll(".nav-item").forEach((button) => {
    button.classList.toggle("active", button.dataset.view === view);
  });
  const [title, sub] = TITLES[view] || TITLES.dashboard;
  $("#view-title").textContent = title;
  $("#view-sub").textContent = sub;
  render();
}

async function render() {
  viewEl.innerHTML = `<p class="muted small">Loading…</p>`;
  try {
    await VIEWS[state.view]();
  } catch (error) {
    if (error.status === 401) { location.reload(); return; }
    viewEl.innerHTML = `<div class="panel"><div class="panel-body pad"><p class="muted">${escapeHtml(error.message)}</p></div></div>`;
  }
}

const refresh = () => render();

/* ---------------- dashboard ---------------- */

const VIEWS = {};

VIEWS.dashboard = async () => {
  const data = await api("/api/overview");
  const counts = data.counts;

  const stats = `
    <div class="cards">
      <div class="stat"><span class="label">Active members</span><strong>${counts.active_members}</strong><span class="note">${counts.new_members} joined this month</span></div>
      <div class="stat"><span class="label">Check-ins today</span><strong>${data.checkins_today}</strong><span class="note">${counts.active_memberships} active memberships</span></div>
      <div class="stat"><span class="label">Revenue this month</span><strong>${money(data.revenue_month)}</strong><span class="note">${money(data.revenue_total)} all time</span></div>
      <div class="stat"><span class="label">Expiring in 7 days</span><strong>${counts.expiring}</strong><span class="note">Renew before the gate says no</span></div>
    </div>`;

  const checkinTable = table([
    { label: "Member", render: (row) => `<strong>${escapeHtml(row.member_name)}</strong><div class="muted small">${escapeHtml(row.member_number)}</div>` },
    { label: "Plan", render: (row) => escapeHtml(row.plan_name || "—") },
    { label: "Time", cls: "num", render: (row) => escapeHtml(fmtDateTime(row.checked_in_at)) },
  ], data.recent_checkins, "No check-ins yet today.");

  const expiringTable = table([
    { label: "Member", render: (row) => `<strong>${escapeHtml(row.member_name)}</strong><div class="muted small">${escapeHtml(row.plan_name)}</div>` },
    { label: "Ends", render: (row) => `${escapeHtml(fmtDate(row.end_date))}<div class="muted small">${escapeHtml(daysNote(row.days_left))}</div>` },
  ], data.expiring_memberships, "Nothing expires in the next week.");

  const paymentTable = table([
    { label: "Member", render: (row) => escapeHtml(row.member_name) },
    { label: "Amount", cls: "num", render: (row) => money(row.amount) },
    { label: "Paid", cls: "num", render: (row) => escapeHtml(fmtDateTime(row.paid_at)) },
  ], data.recent_payments, "No payments yet.");

  const activity = data.recent_activity.length
    ? data.recent_activity.map((row) =>
        `<div class="detail-line"><span>${escapeHtml(row.actor_name)} ${escapeHtml(row.action)}</span>
         <span class="muted small">${escapeHtml(row.details)} · ${escapeHtml(fmtDateTime(row.created_at))}</span></div>`).join("")
    : `<p class="muted small">No activity yet.</p>`;

  viewEl.innerHTML = `
    ${stats}
    <div class="grid-two">
      <div class="panel">
        <div class="panel-head"><h2>Recent check-ins</h2><span class="muted small">${data.checkins_today} today</span></div>
        <div class="panel-body">${checkinTable}</div>
      </div>
      <div class="panel">
        <div class="panel-head"><h2>Expiring soon</h2></div>
        <div class="panel-body">${expiringTable}</div>
      </div>
    </div>
    <div class="grid-two">
      <div class="panel">
        <div class="panel-head"><h2>Latest payments</h2><span class="muted small">${money(data.revenue_month)} this month</span></div>
        <div class="panel-body">${paymentTable}</div>
      </div>
      <div class="panel">
        <div class="panel-head"><h2>Activity</h2></div>
        <div class="panel-body pad">${activity}</div>
      </div>
    </div>`;
};

/* ---------------- members ---------------- */

function memberRows(rows) {
  const filter = state.memberFilter.trim().toLowerCase();
  const shown = filter
    ? rows.filter((row) => `${row.full_name} ${row.member_number} ${row.phone || ""} ${row.email || ""}`.toLowerCase().includes(filter))
    : rows;

  return table([
    {
      label: "Member",
      render: (row) => `<button class="link" data-open="${row.id}">${escapeHtml(row.full_name)}</button>
        <div class="muted small">${escapeHtml(row.member_number)} · joined ${escapeHtml(fmtDate(row.joined_on))}</div>`,
    },
    {
      label: "Contact",
      render: (row) => `${escapeHtml(row.phone || "—")}<div class="muted small">${escapeHtml(row.email || "")}</div>`,
    },
    { label: "Plan", render: (row) => (row.plan_name ? escapeHtml(row.plan_name) : `<span class="muted">No plan</span>`) },
    { label: "Membership", render: (row) => membershipPill(row) },
    { label: "Check-ins", cls: "num", render: (row) => row.checkin_count },
    { label: "Paid", cls: "num", render: (row) => money(row.total_paid) },
    {
      label: "",
      cls: "num",
      render: (row) => `<div class="row-actions">
        <button class="btn ghost small" data-checkin="${row.id}">Check in</button>
        <button class="btn small" data-sell="${row.id}">Sell plan</button>
      </div>`,
    },
  ], shown, filter ? "No member matches that search." : "No members yet. Add the first one.");
}

async function sellMembershipForm(memberId) {
  const [{ rows: members }, { rows: plans }] = await Promise.all([api("/api/members"), api("/api/plans")]);
  if (!plans.length) { toast("Add a plan before you sell one.", true); return; }

  openForm({
    title: "Sell a membership",
    note: "The payment is recorded in the same step. A renewal starts the day after the current plan ends.",
    submit: "Sell plan",
    fields: [
      {
        name: "member_id",
        label: "Member",
        type: "select",
        value: memberId ? String(memberId) : "",
        options: [{ value: "", label: "Choose a member" }, ...members.map((m) => ({ value: m.id, label: `${m.full_name} (${m.member_number})` }))],
        required: true,
      },
      {
        name: "plan_id",
        label: "Plan",
        type: "select",
        required: true,
        options: plans.map((p) => ({ value: p.id, label: `${p.name} · ${money(p.price)} · ${p.duration_days} days` })),
      },
      { name: "method", label: "Payment method", type: "select", options: ["Cash", "M-Pesa", "Card", "Bank transfer"] },
      { name: "start_date", label: "Start date (optional)", type: "date" },
      { name: "reference", label: "Payment reference (optional)", placeholder: "M-Pesa code, receipt no." },
    ],
    onSubmit: async (values) => {
      if (!values.member_id) throw new Error("Choose the member.");
      await api("/api/memberships", { method: "POST", body: JSON.stringify(values) });
      toast("Membership sold and payment recorded.");
      await refresh();
    },
  });
}

async function memberDetail(id) {
  const data = await api(`/api/members/${id}`);
  const member = data.member;

  const memberships = data.memberships.length
    ? data.memberships.map((row) =>
        `<div class="detail-line"><span>${escapeHtml(row.plan_name)}</span>
         <span class="muted small">${escapeHtml(fmtDate(row.start_date))} → ${escapeHtml(fmtDate(row.end_date))}</span>
         ${statusPill(row.status)}</div>`).join("")
    : `<p class="muted small">No membership yet.</p>`;

  const payments = data.payments.length
    ? data.payments.map((row) =>
        `<div class="detail-line"><span>${money(row.amount)}</span>
         <span class="muted small">${escapeHtml(row.method)} · ${escapeHtml(fmtDateTime(row.paid_at))}</span></div>`).join("")
    : `<p class="muted small">No payments yet.</p>`;

  const checkins = data.checkins.length
    ? data.checkins.map((row) =>
        `<div class="detail-line"><span>${escapeHtml(fmtDateTime(row.checked_in_at))}</span>
         <span class="muted small">${escapeHtml(row.staff_name || "front desk")}</span></div>`).join("")
    : `<p class="muted small">No check-ins yet.</p>`;

  const wrap = openPanel(member.full_name, `
    ${line("Member number", escapeHtml(member.member_number))}
    ${line("Status", statusPill(member.status))}
    ${line("Phone", escapeHtml(member.phone || "—"))}
    ${line("Email", escapeHtml(member.email || "—"))}
    ${line("Gender", escapeHtml(member.gender || "—"))}
    ${line("Date of birth", escapeHtml(fmtDate(member.date_of_birth)))}
    ${line("Address", escapeHtml(member.address || "—"))}
    ${line("Emergency contact", escapeHtml(member.emergency_contact || "—"))}
    ${line("Joined", escapeHtml(fmtDate(member.joined_on)))}
    <div><h4>Memberships</h4>${memberships}</div>
    <div><h4>Payments</h4>${payments}</div>
    <div><h4>Check-ins</h4>${checkins}</div>`);

  const footer = $("footer", wrap);
  const sell = document.createElement("button");
  sell.className = "btn";
  sell.textContent = "Sell a plan";
  sell.addEventListener("click", () => { wrap.remove(); sellMembershipForm(member.id); });
  footer.prepend(sell);

  const checkin = document.createElement("button");
  checkin.className = "btn ghost";
  checkin.textContent = "Check in";
  checkin.addEventListener("click", () => { wrap.remove(); doCheckin(member.id); });
  footer.prepend(checkin);
}

VIEWS.members = async () => {
  const { rows } = await api("/api/members");
  state.members = rows;

  viewEl.innerHTML = `
    <div class="panel">
      <div class="panel-head">
        <h2>${rows.length} members</h2>
        <div class="toolbar">
          <input id="member-search" class="search" type="search" placeholder="Search name, number or phone" value="${escapeHtml(state.memberFilter)}" />
          <button class="btn" id="new-member">New member</button>
        </div>
      </div>
      <div class="panel-body" id="member-table">${memberRows(rows)}</div>
    </div>`;

  $("#member-search").addEventListener("input", (event) => {
    state.memberFilter = event.target.value;
    $("#member-table").innerHTML = memberRows(state.members);
  });

  $("#new-member").addEventListener("click", async () => {
    const { rows: plans } = await api("/api/plans");
    openForm({
      title: "New member",
      submit: "Register member",
      fields: [
        { name: "full_name", label: "Full name", required: true },
        { name: "phone", label: "Phone", type: "tel", placeholder: "+254 7xx xxx xxx" },
        { name: "email", label: "Email", type: "email" },
        { name: "gender", label: "Gender", type: "select", options: ["", "Female", "Male", "Other"] },
        { name: "date_of_birth", label: "Date of birth", type: "date" },
        { name: "address", label: "Address" },
        { name: "emergency_contact", label: "Emergency contact" },
        { name: "notes", label: "Notes", type: "textarea" },
        {
          name: "plan_id",
          label: "Start a plan now (optional)",
          type: "select",
          options: [{ value: "", label: "No plan yet" }, ...plans.map((p) => ({ value: p.id, label: `${p.name} · ${money(p.price)}` }))],
        },
        { name: "method", label: "Payment method", type: "select", options: ["Cash", "M-Pesa", "Card", "Bank transfer"] },
      ],
      onSubmit: async (values) => {
        if (!values.full_name) throw new Error("A member name is required.");
        const payload = { ...values };
        if (!payload.plan_id) delete payload.plan_id;
        await api("/api/members", { method: "POST", body: JSON.stringify(payload) });
        toast("Member registered.");
        await refresh();
      },
    });
  });
};

/* ---------------- memberships ---------------- */

VIEWS.memberships = async () => {
  const [{ rows: memberships }, { rows: plans }] = await Promise.all([
    api("/api/memberships"),
    api("/api/plans"),
  ]);

  const planTable = table([
    { label: "Plan", render: (row) => `<strong>${escapeHtml(row.name)}</strong><div class="muted small">${escapeHtml(row.description || "")}</div>` },
    { label: "Price", cls: "num", render: (row) => money(row.price) },
    { label: "Days", cls: "num", render: (row) => row.duration_days },
  ], plans, "No plans on sale.");

  const rows = table([
    {
      label: "Member",
      render: (row) => `<button class="link" data-open="${row.member_id}">${escapeHtml(row.member_name)}</button><div class="muted small">${escapeHtml(row.member_number)}</div>`,
    },
    { label: "Plan", render: (row) => escapeHtml(row.plan_name) },
    { label: "Start", render: (row) => escapeHtml(fmtDate(row.start_date)) },
    { label: "End", render: (row) => `${escapeHtml(fmtDate(row.end_date))}<div class="muted small">${escapeHtml(daysNote(row.days_left))}</div>` },
    { label: "Price", cls: "num", render: (row) => money(row.price) },
    { label: "Status", render: (row) => statusPill(row.status) },
  ], memberships, "No memberships sold yet.");

  viewEl.innerHTML = `
    <div class="grid-two">
      <div class="panel">
        <div class="panel-head"><h2>Plans on sale</h2>
          ${state.staff && state.staff.is_admin ? `<button class="btn small" id="new-plan">Add plan</button>` : ""}
        </div>
        <div class="panel-body">${planTable}</div>
      </div>
      <div class="panel">
        <div class="panel-head"><h2>Sell a plan</h2></div>
        <div class="panel-body pad">
          <p class="muted small">Pick a member and a plan. The sale records the membership and its payment together.</p>
          <button class="btn wide" id="sell-any">New sale</button>
        </div>
      </div>
    </div>
    <div class="panel">
      <div class="panel-head"><h2>Memberships sold</h2><span class="muted small">Latest 250</span></div>
      <div class="panel-body">${rows}</div>
    </div>`;

  $("#sell-any").addEventListener("click", () => sellMembershipForm(null));

  const planButton = $("#new-plan");
  if (planButton) {
    planButton.addEventListener("click", () => {
      openForm({
        title: "New plan",
        submit: "Add plan",
        fields: [
          { name: "name", label: "Plan name", required: true },
          { name: "price", label: "Price (KES)", type: "number", required: true, value: "4500" },
          { name: "duration_days", label: "Duration (days)", type: "number", required: true, value: "30" },
          { name: "description", label: "Description", type: "textarea" },
        ],
        onSubmit: async (values) => {
          await api("/api/plans", { method: "POST", body: JSON.stringify(values) });
          toast("Plan added.");
          await refresh();
        },
      });
    });
  }
};

/* ---------------- payments ---------------- */

VIEWS.payments = async () => {
  const [{ rows, totals }, { rows: members }] = await Promise.all([api("/api/payments"), api("/api/members")]);

  const body = table([
    {
      label: "Member",
      render: (row) => `<strong>${escapeHtml(row.member_name)}</strong><div class="muted small">${escapeHtml(row.member_number)}</div>`,
    },
    { label: "Amount", cls: "num", render: (row) => money(row.amount) },
    { label: "Method", render: (row) => methodPill(row.method) },
    { label: "Reference", render: (row) => escapeHtml(row.reference || "—") },
    { label: "Received by", render: (row) => escapeHtml(row.staff_name || "—") },
    { label: "Paid", cls: "num", render: (row) => escapeHtml(fmtDateTime(row.paid_at)) },
  ], rows, "No payments recorded yet.");

  viewEl.innerHTML = `
    <div class="panel">
      <div class="panel-head">
        <h2>Payments</h2>
        <div class="toolbar">
          <span class="muted small">${money(totals.month)} this month · ${money(totals.total)} in total</span>
          <button class="btn" id="new-payment">Record payment</button>
        </div>
      </div>
      <div class="panel-body">${body}</div>
    </div>`;

  $("#new-payment").addEventListener("click", () => {
    openForm({
      title: "Record a payment",
      submit: "Record payment",
      fields: [
        {
          name: "member_id",
          label: "Member",
          type: "select",
          required: true,
          options: [{ value: "", label: "Choose a member" }, ...members.map((m) => ({ value: m.id, label: `${m.full_name} (${m.member_number})` }))],
        },
        { name: "amount", label: "Amount (KES)", type: "number", required: true },
        { name: "method", label: "Method", type: "select", options: ["Cash", "M-Pesa", "Card", "Bank transfer"] },
        { name: "reference", label: "Reference", placeholder: "M-Pesa code, receipt no." },
        { name: "note", label: "Note", placeholder: "What was this for?" },
      ],
      onSubmit: async (values) => {
        if (!values.member_id) throw new Error("Choose the member.");
        await api("/api/payments", { method: "POST", body: JSON.stringify(values) });
        toast("Payment recorded.");
        await refresh();
      },
    });
  });
};

/* ---------------- check-ins ---------------- */

async function doCheckin(memberId) {
  try {
    await api("/api/checkins", { method: "POST", body: JSON.stringify({ member_id: memberId }) });
    toast("Checked in. Have a good session.");
  } catch (error) {
    toast(error.message, true);
  }
  if (state.view === "checkins" || state.view === "members" || state.view === "dashboard") await refresh();
}

VIEWS.checkins = async () => {
  const [{ rows, today }, { rows: members }] = await Promise.all([api("/api/checkins"), api("/api/members")]);

  const body = table([
    {
      label: "Member",
      render: (row) => `<strong>${escapeHtml(row.member_name)}</strong><div class="muted small">${escapeHtml(row.member_number)}</div>`,
    },
    { label: "Plan", render: (row) => escapeHtml(row.plan_name || "—") },
    { label: "Plan ends", render: (row) => escapeHtml(fmtDate(row.end_date)) },
    { label: "Let in by", render: (row) => escapeHtml(row.staff_name || "—") },
    { label: "Time", cls: "num", render: (row) => escapeHtml(fmtDateTime(row.checked_in_at)) },
  ], rows, "No check-ins yet.");

  viewEl.innerHTML = `
    <div class="panel">
      <div class="panel-head">
        <h2>Check-ins</h2>
        <div class="toolbar">
          <span class="muted small">${today} today</span>
          <button class="btn" id="new-checkin">Check in a member</button>
        </div>
      </div>
      <div class="panel-body">${body}</div>
    </div>`;

  $("#new-checkin").addEventListener("click", () => {
    openForm({
      title: "Check in a member",
      note: "A check-in needs an active membership. One check-in per member each day.",
      submit: "Check in",
      fields: [{
        name: "member_id",
        label: "Member",
        type: "select",
        required: true,
        options: [{ value: "", label: "Choose a member" }, ...members.map((m) => ({ value: m.id, label: `${m.full_name} (${m.member_number})` }))],
      }],
      onSubmit: async (values) => {
        if (!values.member_id) throw new Error("Choose the member.");
        await api("/api/checkins", { method: "POST", body: JSON.stringify(values) });
        toast("Checked in. Have a good session.");
        await refresh();
      },
    });
  });
};

/* ---------------- classes ---------------- */

VIEWS.classes = async () => {
  const [{ rows }, { rows: trainers }] = await Promise.all([api("/api/classes"), api("/api/trainers")]);

  const body = table([
    { label: "Day", render: (row) => `<span class="weekday-tag">${escapeHtml(row.weekday)}</span>` },
    { label: "Class", render: (row) => `<strong>${escapeHtml(row.name)}</strong><div class="muted small">${escapeHtml(row.room || "")}</div>` },
    { label: "Trainer", render: (row) => escapeHtml(row.trainer_name || "—") },
    { label: "Starts", cls: "num", render: (row) => escapeHtml(fmtTime(row.start_time)) },
    { label: "Length", cls: "num", render: (row) => `${row.duration_minutes} min` },
    { label: "Capacity", cls: "num", render: (row) => row.capacity },
  ], rows, "No classes on the timetable.");

  viewEl.innerHTML = `
    <div class="panel">
      <div class="panel-head">
        <h2>Weekly timetable</h2>
        <button class="btn" id="new-class">Add class</button>
      </div>
      <div class="panel-body">${body}</div>
    </div>`;

  $("#new-class").addEventListener("click", () => {
    openForm({
      title: "Add a class",
      submit: "Add class",
      fields: [
        { name: "name", label: "Class name", required: true },
        {
          name: "weekday",
          label: "Day",
          type: "select",
          options: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"],
        },
        { name: "start_time", label: "Start time", type: "time", value: "18:00", required: true },
        { name: "duration_minutes", label: "Length (minutes)", type: "number", value: "45" },
        { name: "capacity", label: "Capacity", type: "number", value: "20" },
        {
          name: "trainer_id",
          label: "Trainer",
          type: "select",
          options: [{ value: "", label: "No trainer yet" }, ...trainers.map((t) => ({ value: t.id, label: t.full_name }))],
        },
        { name: "room", label: "Room / area", placeholder: "Studio A, Main floor" },
      ],
      onSubmit: async (values) => {
        if (!values.trainer_id) delete values.trainer_id;
        await api("/api/classes", { method: "POST", body: JSON.stringify(values) });
        toast("Class added.");
        await refresh();
      },
    });
  });
};

/* ---------------- trainers ---------------- */

VIEWS.trainers = async () => {
  const { rows } = await api("/api/trainers");

  const body = table([
    { label: "Trainer", render: (row) => `<strong>${escapeHtml(row.full_name)}</strong><div class="muted small">${escapeHtml(row.email || "")}</div>` },
    { label: "Specialty", render: (row) => pill(row.specialty, "blue") },
    { label: "Phone", render: (row) => escapeHtml(row.phone || "—") },
    { label: "Classes", cls: "num", render: (row) => row.class_count },
    { label: "Hired", render: (row) => escapeHtml(fmtDate(row.hired_on)) },
    { label: "Status", render: (row) => statusPill(row.status) },
  ], rows, "No trainers on the team yet.");

  viewEl.innerHTML = `
    <div class="panel">
      <div class="panel-head">
        <h2>Coaching team</h2>
        <button class="btn" id="new-trainer">Add trainer</button>
      </div>
      <div class="panel-body">${body}</div>
    </div>`;

  $("#new-trainer").addEventListener("click", () => {
    openForm({
      title: "Add a trainer",
      submit: "Add trainer",
      fields: [
        { name: "full_name", label: "Full name", required: true },
        { name: "email", label: "Email", type: "email" },
        { name: "phone", label: "Phone", type: "tel" },
        { name: "specialty", label: "Specialty", type: "select", options: ["Strength", "Cardio & HIIT", "Yoga", "Pilates", "Boxing", "CrossFit"] },
        { name: "hired_on", label: "Hired on", type: "date" },
      ],
      onSubmit: async (values) => {
        await api("/api/trainers", { method: "POST", body: JSON.stringify(values) });
        toast("Trainer added.");
        await refresh();
      },
    });
  });
};

/* ---------------- staff ---------------- */

VIEWS.staff = async () => {
  const [{ rows }, loginData] = await Promise.all([api("/api/staff"), api("/api/logins").catch(() => ({ rows: [] }))]);
  const isAdmin = state.staff && state.staff.is_admin;

  const body = table([
    {
      label: "Staff",
      render: (row) => `<strong>${escapeHtml(row.full_name)}</strong><div class="muted small">${escapeHtml(row.staff_number)}${row.is_admin ? " · manager" : ""}</div>`,
    },
    { label: "Email", render: (row) => escapeHtml(row.email) },
    { label: "Role", render: (row) => pill(row.role, "blue") },
    { label: "Joined", render: (row) => escapeHtml(fmtDate(row.joined_on)) },
    { label: "Last sign-in", cls: "num", render: (row) => escapeHtml(fmtDateTime(row.last_login_at)) },
    { label: "Status", render: (row) => statusPill(row.status) },
  ], rows, "No staff accounts.");

  const logRows = table([
    { label: "Email", render: (row) => escapeHtml(row.email || "—") },
    { label: "Result", render: (row) => (Number(row.success) ? pill("Signed in", "green") : pill("Failed", "red")) },
    { label: "Address", render: (row) => escapeHtml(row.ip || "—") },
    { label: "When", cls: "num", render: (row) => escapeHtml(fmtDateTime(row.created_at)) },
  ], loginData.rows.slice(0, 12), "No sign-in records yet.");

  viewEl.innerHTML = `
    <div class="panel">
      <div class="panel-head">
        <h2>Staff accounts</h2>
        ${isAdmin ? `<button class="btn" id="new-staff">Add staff</button>` : `<span class="muted small">Only the manager can add accounts.</span>`}
      </div>
      <div class="panel-body">${body}</div>
    </div>
    <div class="panel">
      <div class="panel-head"><h2>Recent sign-ins</h2></div>
      <div class="panel-body">${logRows}</div>
    </div>`;

  const button = $("#new-staff");
  if (button) {
    button.addEventListener("click", () => {
      openForm({
        title: "Add a staff account",
        note: "The new hire signs in with this email and password.",
        submit: "Add staff",
        fields: [
          { name: "full_name", label: "Full name", required: true },
          { name: "email", label: "Email for sign-in", type: "email", required: true },
          { name: "password", label: "Password (at least 8 characters)", type: "password", value: "Password123", required: true },
          { name: "role", label: "Role", type: "select", options: ["Receptionist", "Trainer", "Accountant", "Manager"] },
          { name: "joined_on", label: "Joined on", type: "date" },
        ],
        onSubmit: async (values) => {
          await api("/api/staff", { method: "POST", body: JSON.stringify(values) });
          toast("Staff account added.");
          await refresh();
        },
      });
    });
  }
};

/* ---------------- shared row actions ---------------- */

viewEl.addEventListener("click", (event) => {
  const openButton = event.target.closest("[data-open]");
  if (openButton) { memberDetail(Number(openButton.dataset.open)); return; }

  const checkinButton = event.target.closest("[data-checkin]");
  if (checkinButton) { doCheckin(Number(checkinButton.dataset.checkin)); return; }

  const sellButton = event.target.closest("[data-sell]");
  if (sellButton) { sellMembershipForm(Number(sellButton.dataset.sell)); }
});

boot();