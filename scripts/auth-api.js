"use strict";

/**
 * All backend calls for sign-in and staff access live here. Pages use NasserED.auth only.
 * The contract (URLs, fields, errors) is documented in API.md.
 */
(function () {
  /* ---------------------------------------------------------------------------
     THE ONE SETTING: "mock" = local sample data, "real" = the /api endpoints.
     The mock only ever loads on this computer (localhost or an opened file).
     On any other host the real API is used, whatever this says.
  --------------------------------------------------------------------------- */
  const API_MODE = "mock";

  const API_BASE = "/api";
  const TIMEOUT_MS = 15000;

  const isLocal = location.protocol === "file:" || ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname);
  const useMock = API_MODE === "mock" && isLocal;
  const scriptsBase = new URL(".", document.currentScript.src);

  const MESSAGES = {
    INVALID_EMAIL: "Enter a valid email address, like name@example.com.",
    CODE_INCORRECT: "That code is incorrect. Check the email and try again.",
    CODE_EXPIRED: "This code has expired. Request a new one.",
    CODE_LOCKED: "Too many incorrect attempts. This code is cancelled. Request a new one.",
    RATE_LIMITED: "Too many requests. Please wait before trying again.",
    ACCOUNT_SUSPENDED: "This account is suspended. Contact the department administrator.",
    UNAUTHENTICATED: "Your session has ended. Sign in again to continue.",
    FORBIDDEN: "You do not have access to this.",
    NOT_FOUND: "We could not find that department. Choose another one.",
    REQUEST_EXISTS: "You already have a request under review.",
    VALIDATION_ERROR: "Some details are missing or not valid. Check the form and try again.",
    NETWORK_ERROR: "We could not connect. Check your internet connection and try again.",
    SERVER_ERROR: "Something went wrong on our side. Please try again.",
  };

  class AuthError extends Error {
    constructor(code, details = {}) {
      const known = MESSAGES[code] ? code : "SERVER_ERROR";
      super(MESSAGES[known]);
      this.code = known;
      this.fields = details.fields || {};
      this.attemptsLeft = details.attemptsLeft;
      this.retryAfterSeconds = details.retryAfterSeconds;
      if (known === "CODE_INCORRECT" && this.attemptsLeft > 0) {
        this.message += ` ${this.attemptsLeft} ${this.attemptsLeft === 1 ? "attempt" : "attempts"} left.`;
      }
      if (known === "RATE_LIMITED" && this.retryAfterSeconds > 0) {
        this.message = `Too many requests. Try again in ${this.retryAfterSeconds} seconds.`;
      }
    }
  }

  function loadScript(name) {
    return new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = new URL(name, scriptsBase).href;
      script.onload = resolve;
      script.onerror = () => reject(new Error(`Could not load ${name}`));
      document.head.appendChild(script);
    });
  }

  const mockReady = useMock ? loadScript("sample-locations.js").then(() => loadScript("auth-mock.js")) : null;

  /** Both transports resolve to { status, body }, so everything after this point is identical. */
  async function mockTransport(method, path, body) {
    await mockReady;
    return window.NasserED.authMock.handle(method, path, body);
  }

  async function realTransport(method, path, body) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      const response = await fetch(API_BASE + path, {
        method,
        credentials: "same-origin", // sends the HttpOnly session cookie
        cache: "no-store",
        headers: body ? { Accept: "application/json", "Content-Type": "application/json" } : { Accept: "application/json" },
        body: body ? JSON.stringify(body) : undefined,
        signal: controller.signal,
      });
      const text = await response.text();
      return { status: response.status, body: text ? JSON.parse(text) : null };
    } finally {
      clearTimeout(timer);
    }
  }

  async function request(method, path, body) {
    let result;
    try {
      result = await (useMock ? mockTransport : realTransport)(method, path, body);
    } catch (error) {
      throw new AuthError(error instanceof SyntaxError ? "SERVER_ERROR" : "NETWORK_ERROR");
    }
    if (result.status >= 200 && result.status < 300) return result.body;
    const details = result.body?.error || {};
    throw new AuthError(details.code, details);
  }

  window.NasserED = window.NasserED || {};
  window.NasserED.auth = {
    /** Shown in the profile form. These describe the person and never grant access. */
    PROFILE_ROLES: [
      { id: "emergency_specialist", name: "Emergency specialist" },
      { id: "board_fellowship_doctor", name: "Board or fellowship doctor" },
      { id: "general_doctor", name: "General doctor" },
      { id: "nurse", name: "Nurse" },
      { id: "paramedic", name: "Paramedic" },
      { id: "medical_student", name: "Medical student" },
      { id: "researcher", name: "Researcher" },
      { id: "health_administration", name: "Health administration" },
      { id: "community_member", name: "Member of the community" },
      { id: "other", name: "Other" },
    ],

    /** What a member can ask for in a staff access request. */
    STAFF_ROLES: [
      { id: "head_of_department", name: "Head of department" },
      { id: "deputy", name: "Deputy" },
      { id: "reviewer", name: "Reviewer" },
    ],

    /** @returns {Promise<object|null>} the signed-in user, or null for a guest */
    getCurrentUser: async () => (await request("GET", "/auth/me")).user,
    /** @returns {Promise<{resendAfterSeconds:number, expiresInSeconds:number}>} */
    sendCode: (email) => request("POST", "/auth/send-code", { email }),
    /** @returns {Promise<object>} the signed-in user */
    verifyCode: async (email, code) => (await request("POST", "/auth/verify-code", { email, code })).user,
    /** Send only the fields that change. @returns {Promise<{user:object, staffAccessRemoved:boolean}>} */
    saveProfile: (changes) => request("PATCH", "/profile", changes),
    /** @returns {Promise<{governorates:Array}>} */
    getLocations: () => request("GET", "/locations"),
    /** @returns {Promise<object>} the new request */
    requestStaffAccess: async (details) => (await request("POST", "/staff-requests", details)).request,
    /** @returns {Promise<object|null>} the latest request, or null */
    getRequestStatus: async () => (await request("GET", "/staff-requests/me")).request,
    /**
     * The server decides what may be returned. Staff always get their own department, so only admins pass one.
     * @param {{hospitalId:string, departmentId:string}} [department]
     */
    getHandOver: (department) => request("GET", "/hand-over" + (department ? "?" + new URLSearchParams(department) : "")),
    signOut: () => request("POST", "/auth/sign-out"),
  };
})();
