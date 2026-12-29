"use strict";

/** Shared by every page: header account area, Hand Over lock, return path and form helpers. */
(function () {
  const { auth } = window.NasserED;

  /* =============================================================================
     1) RETURN PATH - internal paths only
  ============================================================================= */

  const HOME = new URL("index.html", document.baseURI).href;
  const isSignInPage = (url) => /\/sign-in(\.html)?$/i.test(url.pathname);
  const isHandOver = (url) => /\/hand-over(\.html)?\/?$/i.test(url.pathname);

  const isAccount = (url) => /\/account(\.html)?$/i.test(url.pathname);

  /** The page to return to, as a full URL on this site. Anything else becomes the home page. */
  function getReturnUrl() {
    const raw = new URLSearchParams(location.search).get("returnTo") || "";
    try {
      const url = new URL(raw, location.href);
      const internal = raw.startsWith("/") && url.protocol === location.protocol && url.host === location.host;
      return internal && !isSignInPage(url) ? url.href : HOME;
    } catch {
      return HOME;
    }
  }

  function getGuestReturnUrl() {
    const url = getReturnUrl();
    return isHandOver(new URL(url)) || isAccount(new URL(url)) ? HOME : url;
  }

  function getSignInUrl() {
    if (isSignInPage(location)) return location.href;
    const here = location.pathname + location.search + location.hash;
    return new URL("sign-in.html?returnTo=" + encodeURIComponent(here), document.baseURI).href;
  }

  /* =============================================================================
     2) SHARED FORM HELPERS
  ============================================================================= */

  /** @param {"error"|"success"|"info"} type - pass no text to clear */
  function showMessage(box, type, text) {
    box.replaceChildren();
    if (!text) return;
    const message = document.createElement("p");
    message.className = `ui-message ui-message-${type}`;
    message.setAttribute("role", type === "error" ? "alert" : "status");
    message.textContent = text;
    box.append(message);
  }

  /** Each input has a matching <p class="ui-error" id="{input id}Error">. */
  function setFieldError(input, text) {
    const error = document.getElementById(input.id + "Error");
    error.textContent = text || "";
    if (text) input.setAttribute("aria-invalid", "true");
    else input.removeAttribute("aria-invalid");
  }

  /* An error disappears as soon as the person changes that field. */
  ["input", "change"].forEach((type) =>
    document.addEventListener(type, ({ target }) => {
      if (target.getAttribute("aria-invalid") === "true") setFieldError(target, "");
    }),
  );

  /**
   * @param {Array<[HTMLElement, string|false]>} checks - input and its error, or false when valid
   * @returns {boolean} true when everything is valid. Otherwise focuses the first problem.
   */
  function validate(checks) {
    checks.forEach(([input, error]) => setFieldError(input, error));
    const firstInvalid = checks.find(([, error]) => error);
    firstInvalid?.[0].focus();
    return !firstInvalid;
  }

  /** Runs a task once while showing the button as busy. The button keeps keyboard focus. */
  async function withBusy(button, busyText, task) {
    if (button.getAttribute("aria-disabled") === "true") return;
    const label = button.textContent;
    button.setAttribute("aria-disabled", "true");
    button.textContent = busyText;
    try {
      await task();
    } finally {
      button.removeAttribute("aria-disabled");
      button.textContent = label;
    }
  }

  /** Shows one [data-step] inside root and hides the others. Moves focus to its heading so it is announced. */
  function showStep(root, name, { focus = true } = {}) {
    let heading = null;
    root.querySelectorAll("[data-step]").forEach((step) => {
      step.hidden = step.dataset.step !== name;
      if (!step.hidden) heading = step.querySelector('[tabindex="-1"]');
    });
    if (focus) heading?.focus();
    return heading;
  }

  const isEmail = (value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);

  /** Checks for validate(), shared by the first-time profile step and My profile. */
  function profileChecks(fullName, profileRole, mobile) {
    const value = mobile.value.trim();
    const digits = value.replace(/\D/g, "").length;
    const mobileValid = !value || (/^\+?[\d\s()-]+$/.test(value) && digits >= 7 && digits <= 15);
    return [
      [fullName, !fullName.value.trim() && "Enter your full name."],
      [profileRole, !profileRole.value && "Choose a role."],
      [mobile, !mobileValid && "Enter a valid mobile number, or leave this empty."],
    ];
  }

  /** @param {Array<{id:string, name:string}>} items */
  function fillSelect(select, items, placeholder) {
    select.replaceChildren(new Option(placeholder, ""), ...items.map(({ id, name }) => new Option(name, id)));
    select.disabled = !items.length;
  }

  /**
   * Governorate -> hospital -> department selects, plus the typed names for a hospital that is not listed.
   * @param {object} fields - elements: governorate, hospital, department and, optionally, hospitalName, departmentName
   */
  function createWorkplace({ governorate, hospital, department, hospitalName, departmentName }) {
    let locations = [];
    const chosenGovernorate = () => locations.find(({ id }) => id === governorate.value);
    const chosenHospital = () => chosenGovernorate()?.hospitals.find(({ id }) => id === hospital.value);

    function fill(select, items, waiting, choose, empty) {
      setFieldError(select, "");
      fillSelect(select, items || [], !items ? waiting : items.length ? choose : empty);
    }
    function updateDepartments() {
      fill(department, chosenHospital()?.departments, "Choose a hospital first", "Choose a department", "No departments available");
    }
    function updateHospitals() {
      fill(hospital, chosenGovernorate()?.hospitals, "Choose a governorate first", "Choose a hospital", "No hospitals available");
      updateDepartments();
    }
    /** Selects an ID, or leaves the placeholder when it is no longer in the list. */
    function choose(select, id) {
      select.value = id || "";
      if (select.selectedIndex < 0) select.value = "";
    }
    governorate.addEventListener("change", updateHospitals);
    hospital.addEventListener("change", updateDepartments);

    return {
      setLocations(list, selected = {}) {
        locations = list;
        fill(governorate, locations, "", "Choose a governorate", "None available");
        choose(governorate, selected.governorateId);
        updateHospitals();
        choose(hospital, selected.hospitalId);
        updateDepartments();
        choose(department, selected.departmentId);
      },
      /** While there is no list: "Loading…" or "Could not load". */
      setPlaceholder(text) {
        locations = [];
        fillSelect(governorate, [], text);
        updateHospitals();
      },
      /** @param {"listed"|"unlisted"|"none"} type */
      checks(type) {
        const governorateCheck = [governorate, !governorate.value && "Choose a governorate."];
        if (type === "listed") return [governorateCheck, [hospital, !hospital.value && "Choose a hospital."], [department, !department.value && "Choose a department."]];
        if (type === "none") return [];
        return [
          // Without a list, someone must still be able to type their hospital.
          ...(locations.length ? [governorateCheck] : []),
          [hospitalName, !hospitalName.value.trim() && "Enter your hospital name."],
          [departmentName, !departmentName.value.trim() && "Enter your department."],
        ];
      },
      /** All workplace fields, with null for the ones that do not apply. */
      values(type) {
        const listed = type === "listed";
        const unlisted = type === "unlisted";
        return {
          workplaceType: type,
          governorateId: (type !== "none" && governorate.value) || null,
          hospitalId: listed ? hospital.value : null,
          departmentId: listed ? department.value : null,
          hospitalName: unlisted ? hospitalName.value.trim() : null,
          departmentName: unlisted ? departmentName.value.trim() : null,
        };
      },
    };
  }

  /* =============================================================================
     3) HEADER ACCOUNT AREA + HAND OVER LOCK
  ============================================================================= */

  const slot = document.getElementById("authSlot");

  function menuItem(icon, label, href) {
    const item = document.createElement(href ? "a" : "button");
    item.className = "auth-menu-item";
    if (href) item.href = href;
    else item.type = "button";
    const image = document.createElement("i");
    image.className = `bi ${icon}`;
    image.setAttribute("aria-hidden", "true");
    item.append(image, label);
    return item;
  }

  function accountItem(icon, label, hash) {
    const item = menuItem(icon, label, "account.html" + hash);
    item.addEventListener("click", (event) => {
      if (!isAccount(location)) return;
      // Already here: only the section changes, so skip the site-wide page loader.
      event.stopPropagation();
      closeMenu();
    });
    return item;
  }

  function renderGuest() {
    const link = document.createElement("a");
    link.className = "ui-btn ui-btn-primary ui-btn-small";
    link.href = getSignInUrl();
    link.textContent = "Sign in";
    if (isSignInPage(location)) link.setAttribute("aria-current", "page");
    slot.replaceChildren(link);
  }

  function renderUser(user) {
    const name = user.fullName || user.email;

    const button = document.createElement("button");
    button.type = "button";
    button.className = "auth-menu-button";
    button.setAttribute("aria-expanded", "false");
    button.setAttribute("aria-controls", "authMenu");
    button.innerHTML = `<span class="auth-avatar" aria-hidden="true"></span><span class="auth-name"></span><i class="bi bi-chevron-down" aria-hidden="true"></i>`;
    button.querySelector(".auth-avatar").textContent = name[0].toUpperCase();
    button.querySelector(".auth-name").textContent = name;

    const menu = document.createElement("div");
    menu.id = "authMenu";
    menu.className = "auth-menu";
    menu.hidden = true;

    if (user.workplaceCompleted && user.profileCompleted) {
      menu.append(accountItem("bi-person", "My profile", "#profile"));
      if (user.role === "member") menu.append(accountItem("bi-shield-lock", "Request staff access", "#staff-access"));
    } else if (!isSignInPage(location)) {
      menu.append(menuItem("bi-person", "Complete your profile", getSignInUrl()));
    }

    const signOut = menuItem("bi-box-arrow-left", "Sign out");
    const error = document.createElement("div");
    signOut.addEventListener("click", async () => {
      signOut.disabled = true;
      try {
        await auth.signOut();
        if (isSignInPage(location)) location.href = getGuestReturnUrl();
        else if (isAccount(location)) location.href = HOME;
        else location.reload();
      } catch (problem) {
        signOut.disabled = false;
        showMessage(error, "error", problem.message);
      }
    });
    menu.append(signOut, error);

    function setOpen(open) {
      menu.hidden = !open;
      button.setAttribute("aria-expanded", String(open));
    }
    button.addEventListener("click", () => setOpen(menu.hidden));
    slot.onkeydown = (event) => {
      if (event.key !== "Escape" || menu.hidden) return;
      setOpen(false);
      button.focus();
    };
    slot.onfocusout = (event) => {
      if (event.relatedTarget && !slot.contains(event.relatedTarget)) setOpen(false);
    };
    closeMenu = () => setOpen(false);

    slot.replaceChildren(button, menu);
  }

  let closeMenu = () => {};
  document.addEventListener("click", (event) => {
    if (!slot.contains(event.target)) closeMenu();
  });

  /** Display only. The server decides who may receive Hand Over data. */
  function renderHeader(user) {
    if (user) renderUser(user);
    else renderGuest();
    const hasAccess = user?.role === "staff" || user?.role === "admin";
    document.querySelectorAll("[data-staff-lock]").forEach((lock) => (lock.hidden = hasAccess));
  }

  /** One lookup per page load. If it fails the visitor simply browses as a guest. */
  const session = auth.getCurrentUser().then(
    (user) => ({ user, error: null }),
    (error) => ({ user: null, error }),
  );
  session.then(({ user }) => renderHeader(user));

  /* After signing out, the Back button must not bring a protected page back from memory. */
  window.addEventListener("pageshow", (event) => {
    if (event.persisted && (isAccount(location) || isHandOver(location))) location.reload();
  });

  window.NasserED.ui = {
    session,
    renderHeader,
    getReturnUrl,
    getGuestReturnUrl,
    getSignInUrl,
    showStep,
    showMessage,
    setFieldError,
    validate,
    withBusy,
    fillSelect,
    isEmail,
    profileChecks,
    createWorkplace,
  };
})();
