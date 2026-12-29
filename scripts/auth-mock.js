"use strict";

/**
 * LOCAL DEVELOPMENT ONLY - DO NOT DEPLOY THIS FILE.
 * Pretends to be the backend described in API.md. Loaded only by auth-api.js, only on localhost.
 * State is kept in sessionStorage, so it is fake, per-tab and gone when the tab closes.
 *
 * Code for every email: 123456 (000000 behaves as an expired code).
 * member@ pending@ rejected@ staff@ admin@ suspended@example.com sign in as that person.
 * limit@example.com gets "too many requests". Any other email is a new member.
 */
(function () {
  const STORE_KEY = "nasser-mock";
  const VALID_CODE = "123456";
  const EXPIRED_CODE = "000000";
  const CODE_LIFETIME_S = 600;
  const RESEND_AFTER_S = 60;
  const MAX_ATTEMPTS = 5;

  const PERSONAS = ["guest", "member", "pending", "rejected", "staff", "admin", "suspended"];
  const SCENARIOS = { normal: "Normal", slow: "Slow (3 s)", empty: "Empty lists", offline: "Network error", error: "Server error" };

  /* ---------- State ---------- */
  function read() {
    try {
      return { persona: "guest", scenario: "normal", ...JSON.parse(sessionStorage.getItem(STORE_KEY)) };
    } catch {
      return { persona: "guest", scenario: "normal" };
    }
  }
  const state = read();
  const save = () => sessionStorage.setItem(STORE_KEY, JSON.stringify(state));

  function newUser(email) {
    return {
      id: "user-" + email,
      email,
      role: "member",
      fullName: null,
      profileRole: null,
      mobile: null,
      emailNews: false,
      workplaceType: null,
      governorateId: null,
      hospitalId: null,
      departmentId: null,
      hospitalName: null,
      departmentName: null,
      workplaceCompleted: false,
      profileCompleted: false,
      staffAccess: null,
    };
  }

  function becomePersona(persona) {
    state.persona = persona;
    state.request = null;
    state.user = null;
    if (persona === "guest" || persona === "suspended") return;

    const workplace = { governorateId: "gov-a", hospitalId: "hosp-a1", departmentId: "hosp-a1-ed" };
    state.user = {
      ...newUser(`${persona}@example.com`),
      ...workplace,
      role: persona === "staff" || persona === "admin" ? persona : "member",
      fullName: `Sample ${persona[0].toUpperCase()}${persona.slice(1)}`,
      profileRole: "nurse",
      workplaceType: "listed",
      workplaceCompleted: true,
      profileCompleted: true,
      staffAccess: persona === "staff" ? { hospitalId: "hosp-a1", departmentId: "hosp-a1-ed" } : null,
    };
    const status = { pending: "pending", rejected: "rejected", staff: "approved" }[persona];
    if (status) {
      state.request = {
        id: "request-1",
        status,
        ...workplace,
        jobTitle: "Charge nurse",
        staffRole: "deputy",
        workEmail: null,
        submittedAt: "2026-01-10T08:00:00Z",
        reviewedAt: status === "pending" ? null : "2026-01-11T08:00:00Z",
        rejectionReason: status === "rejected" ? "Sample reason: we could not confirm your job title." : null,
      };
    }
  }

  function findDepartment(hospitalId, departmentId) {
    const hospital = window.NasserED.sampleLocations.governorates.flatMap(({ hospitals }) => hospitals).find(({ id }) => id === hospitalId);
    const department = hospital?.departments.find(({ id }) => id === departmentId);
    return department && { hospitalId, hospitalName: hospital.name, departmentId, departmentName: department.name };
  }

  /* ---------- Endpoints ---------- */
  const ok = (body, status = 200) => ({ status, body });
  const fail = (status, code, details) => ({ status, body: { error: { code, ...details } } });
  const secondsSince = (time) => (Date.now() - time) / 1000;

  const routes = {
    "GET /auth/me": () => (state.persona === "suspended" ? fail(403, "ACCOUNT_SUSPENDED") : ok({ user: state.user || null })),

    "POST /auth/send-code": ({ email }) => {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email || "")) return fail(422, "INVALID_EMAIL");
      if (email === "limit@example.com") return fail(429, "RATE_LIMITED", { retryAfterSeconds: 90 });
      const previous = state.code;
      if (previous?.email === email && secondsSince(previous.sentAt) < RESEND_AFTER_S) {
        return fail(429, "RATE_LIMITED", { retryAfterSeconds: Math.ceil(RESEND_AFTER_S - secondsSince(previous.sentAt)) });
      }
      state.code = { email, sentAt: Date.now(), attempts: 0 };
      return ok({ resendAfterSeconds: RESEND_AFTER_S, expiresInSeconds: CODE_LIFETIME_S });
    },

    "POST /auth/verify-code": ({ email, code }) => {
      const sent = state.code;
      if (!sent || sent.email !== email || secondsSince(sent.sentAt) > CODE_LIFETIME_S || code === EXPIRED_CODE) return fail(410, "CODE_EXPIRED");
      if (sent.attempts >= MAX_ATTEMPTS) return fail(429, "CODE_LOCKED");
      if (code !== VALID_CODE) {
        sent.attempts += 1;
        const attemptsLeft = MAX_ATTEMPTS - sent.attempts;
        return attemptsLeft ? fail(400, "CODE_INCORRECT", { attemptsLeft }) : fail(429, "CODE_LOCKED");
      }
      state.code = null;
      const persona = PERSONAS.slice(1).find((name) => email === `${name}@example.com`);
      if (persona === "suspended") return fail(403, "ACCOUNT_SUSPENDED");
      becomePersona(persona || "guest");
      if (!persona) {
        state.persona = "member";
        state.user = newUser(email);
      }
      return ok({ user: state.user });
    },

    "POST /auth/sign-out": () => {
      becomePersona("guest");
      return ok(null, 204);
    },

    "PATCH /profile": (changes) => {
      const user = state.user;
      if (!user) return fail(401, "UNAUTHENTICATED");
      const { privacyAccepted, ...fields } = changes;
      const allowed = ["fullName", "profileRole", "mobile", "emailNews", "workplaceType", "governorateId", "hospitalId", "departmentId", "hospitalName", "departmentName"];
      if (Object.keys(fields).some((name) => !allowed.includes(name))) return fail(422, "VALIDATION_ERROR");
      if (!user.profileCompleted && "fullName" in fields && !privacyAccepted) return fail(422, "VALIDATION_ERROR", { fields: { privacyAccepted: "REQUIRED" } });

      const moved = ["hospitalId", "departmentId"].some((name) => name in fields && fields[name] !== user[name]);
      const staffAccessRemoved = moved && user.role === "staff";
      Object.assign(user, fields);
      if (staffAccessRemoved) {
        Object.assign(user, { role: "member", staffAccess: null });
        state.persona = "member";
        state.request = null;
      }
      if (moved && state.request?.status === "pending") {
        state.request = null;
        state.persona = "member";
      }
      if (user.workplaceType) user.workplaceCompleted = true;
      if (user.fullName && user.profileRole) user.profileCompleted = true;
      return ok({ user, staffAccessRemoved });
    },

    "GET /locations": () => ok(state.scenario === "empty" ? { governorates: [] } : window.NasserED.sampleLocations),

    "GET /staff-requests/me": () => (state.user ? ok({ request: state.request || null }) : fail(401, "UNAUTHENTICATED")),

    "POST /staff-requests": (details) => {
      if (!state.user) return fail(401, "UNAUTHENTICATED");
      if (state.user.role !== "member") return fail(403, "FORBIDDEN");
      if (state.request?.status === "pending") return fail(409, "REQUEST_EXISTS");
      const missing = ["hospitalId", "departmentId", "jobTitle", "staffRole"].filter((name) => !details[name]);
      if (missing.length) return fail(422, "VALIDATION_ERROR", { fields: Object.fromEntries(missing.map((name) => [name, "REQUIRED"])) });
      if (!findDepartment(details.hospitalId, details.departmentId)) return fail(422, "VALIDATION_ERROR", { fields: { departmentId: "INVALID" } });
      const { governorateId, hospitalId, departmentId } = details;
      Object.assign(state.user, { workplaceType: "listed", governorateId, hospitalId, departmentId, hospitalName: null, departmentName: null });
      state.request = { id: "request-" + Date.now(), status: "pending", workEmail: null, ...details, submittedAt: new Date().toISOString(), reviewedAt: null, rejectionReason: null };
      state.persona = "pending";
      return ok({ request: state.request }, 201);
    },

    "GET /hand-over": (query) => {
      const { user } = state;
      if (!user) return fail(401, "UNAUTHENTICATED");
      if (user.role !== "staff" && user.role !== "admin") return fail(403, "FORBIDDEN");
      const wanted = user.role === "staff" ? user.staffAccess : query;
      const department = findDepartment(wanted.hospitalId, wanted.departmentId);
      if (!department) return fail(404, "NOT_FOUND");
      const notice = {
        title: "Future Work",
        text: "We are preparing structured handover resources to improve communication, continuity, and patient safety between shifts.",
      };
      return ok({ ...department, items: [], notice: state.scenario === "empty" ? null : notice });
    },
  };

  async function handle(method, fullPath, body) {
    const [path, query] = fullPath.split("?");
    const key = `${method} ${path}`;
    await new Promise((resolve) => setTimeout(resolve, state.scenario === "slow" ? 3000 : 250));
    // The header keeps working so that every screen can still be reached while previewing failures.
    if (key !== "GET /auth/me") {
      if (state.scenario === "offline") throw new TypeError("Mock network error");
      if (state.scenario === "error") return fail(500, "SERVER_ERROR");
    }
    const result = routes[key] ? routes[key](body || Object.fromEntries(new URLSearchParams(query))) : fail(404, "SERVER_ERROR");
    save();
    renderSwitcher();
    return JSON.parse(JSON.stringify(result)); // a copy, as if it came over the network
  }

  /* ---------- Preview switcher (local only, so its styles stay in this file) ---------- */
  let switcher;
  function renderSwitcher() {
    if (!switcher) {
      const style = document.createElement("style");
      style.textContent = `
        .mock-switcher{position:fixed;left:12px;bottom:12px;z-index:900;max-width:220px;padding:8px 12px;font-size:12px;color:#fff;background:#7c2d12;border-radius:8px;box-shadow:0 4px 16px rgba(0,0,0,.3)}
        .mock-switcher summary{cursor:pointer;font-weight:600}
        .mock-switcher label{display:block;margin-top:8px}
        .mock-switcher select{display:block;width:100%;margin-top:2px;padding:4px;color:#111;background:#fff;border-radius:4px}
        .mock-switcher p{margin:8px 0 0}
        .mock-switcher :focus-visible{outline:2px solid #fff;outline-offset:2px}`;
      document.head.appendChild(style);
      switcher = document.createElement("details");
      switcher.className = "mock-switcher";
      const options = (entries) => entries.map(([value, label]) => `<option value="${value}">${label}</option>`).join("");
      switcher.innerHTML = `
        <summary>Mock: <span></span></summary>
        <label>User <select name="persona">${options(PERSONAS.map((name) => [name, name]))}</select></label>
        <label>Server <select name="scenario">${options(Object.entries(SCENARIOS))}</select></label>
        <p>Sign-in code: ${VALID_CODE}<br>Expired code: ${EXPIRED_CODE}</p>`;
      switcher.addEventListener("change", ({ target }) => {
        if (target.name === "persona") becomePersona(target.value);
        else state.scenario = target.value;
        save();
        location.reload();
      });
      document.body.appendChild(switcher);
    }
    switcher.querySelector("span").textContent = state.persona;
    switcher.querySelector("[name=persona]").value = state.persona;
    switcher.querySelector("[name=scenario]").value = state.scenario;
  }

  window.NasserED.authMock = { handle };
  renderSwitcher();
})();
