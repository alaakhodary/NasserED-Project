"use strict";

/** Sign-in page: email -> code -> workplace -> profile. The last two appear only the first time. */
(function () {
  const { auth, ui } = window.NasserED;
  const $ = (id) => document.getElementById(id);

  let email = "";
  let resendTimer;

  function showStep(name, options) {
    const heading = ui.showStep(document.querySelector("main"), name, options);
    if (heading) document.title = `NasserED | ${heading.textContent}`;
  }

  function leave() {
    showStep("done");
    setTimeout(() => location.replace(ui.getReturnUrl()), 900);
  }

  /** Send a signed-in user to whatever they have not finished yet. */
  function continueWith(user) {
    ui.renderHeader(user);
    if (!user.workplaceCompleted) {
      showStep("workplace");
      loadLocations();
    } else if (!user.profileCompleted) showStep("profile");
    else leave();
  }

  function handleError(error, box) {
    if (error.code === "ACCOUNT_SUSPENDED") return showStep("suspended");
    if (error.code === "UNAUTHENTICATED") {
      ui.renderHeader(null);
      showStep("email");
      box = $("emailMessage");
    }
    ui.showMessage(box, "error", error.message);
  }

  document.querySelectorAll("[data-continue-guest]").forEach((link) => (link.href = ui.getGuestReturnUrl()));

  /* ---------- Email ---------- */
  $("emailForm").addEventListener("submit", (event) => {
    event.preventDefault();
    const input = $("email");
    const value = input.value.trim().toLowerCase();
    ui.showMessage($("emailMessage"));
    if (!ui.validate([[input, !ui.isEmail(value) && "Enter a valid email address, like name@example.com."]])) return;

    ui.withBusy($("sendCodeBtn"), "Sending…", async () => {
      try {
        const { resendAfterSeconds } = await auth.sendCode(value);
        email = value;
        $("codeEmail").textContent = email;
        $("code").value = "";
        ui.setFieldError($("code"), "");
        ui.showMessage($("codeMessage"));
        startResendTimer(resendAfterSeconds);
        showStep("code");
      } catch (error) {
        if (error.code === "INVALID_EMAIL") ui.validate([[input, error.message]]);
        else handleError(error, $("emailMessage"));
      }
    });
  });

  /* ---------- Code ---------- */
  function startResendTimer(seconds) {
    const button = $("resendBtn");
    const endsAt = Date.now() + seconds * 1000;
    clearInterval(resendTimer);
    const tick = () => {
      const left = Math.ceil((endsAt - Date.now()) / 1000);
      button.disabled = left > 0;
      button.textContent = left > 0 ? `Resend code in ${left}s` : "Resend code";
      if (left <= 0) clearInterval(resendTimer);
    };
    tick();
    resendTimer = setInterval(tick, 500);
  }

  $("code").addEventListener("input", ({ target }) => {
    target.value = target.value.replace(/\D/g, "").slice(0, 6);
  });

  $("codeForm").addEventListener("submit", (event) => {
    event.preventDefault();
    const input = $("code");
    ui.showMessage($("codeMessage"));
    if (!ui.validate([[input, input.value.length !== 6 && "Enter the 6-digit code from your email."]])) return;

    ui.withBusy($("verifyBtn"), "Checking…", async () => {
      try {
        const user = await auth.verifyCode(email, input.value);
        clearInterval(resendTimer);
        continueWith(user);
      } catch (error) {
        if (error.code.startsWith("CODE_")) {
          input.value = "";
          ui.validate([[input, error.message]]);
        } else handleError(error, $("codeMessage"));
      }
    });
  });

  $("resendBtn").addEventListener("click", async () => {
    const button = $("resendBtn");
    button.disabled = true;
    ui.setFieldError($("code"), "");
    try {
      const { resendAfterSeconds } = await auth.sendCode(email);
      ui.showMessage($("codeMessage"), "success", "We sent you a new code. The old one no longer works.");
      startResendTimer(resendAfterSeconds);
      $("code").value = "";
      $("code").focus();
    } catch (error) {
      startResendTimer(error.retryAfterSeconds || 0);
      handleError(error, $("codeMessage"));
    }
  });

  $("changeEmailBtn").addEventListener("click", () => {
    showStep("email");
    $("email").select();
  });

  /* ---------- Workplace ---------- */
  const unlisted = $("hospitalUnlisted");
  const workplace = ui.createWorkplace({
    governorate: $("governorateId"),
    hospital: $("hospitalId"),
    department: $("departmentId"),
    hospitalName: $("hospitalName"),
    departmentName: $("departmentName"),
  });

  async function loadLocations() {
    const box = $("workplaceMessage");
    $("retryLocationsBtn").hidden = true;
    ui.showMessage(box);
    workplace.setPlaceholder("Loading…");
    try {
      const { governorates } = await auth.getLocations();
      workplace.setLocations(governorates);
      if (!governorates.length) ui.showMessage(box, "info", "No hospitals are available yet. Select “My hospital is not listed” to type yours.");
    } catch (error) {
      workplace.setPlaceholder("Could not load");
      $("retryLocationsBtn").hidden = false;
      handleError(error, box);
    }
  }

  $("retryLocationsBtn").addEventListener("click", loadLocations);
  unlisted.addEventListener("change", () => {
    $("listedFields").hidden = unlisted.checked;
    $("unlistedFields").hidden = !unlisted.checked;
  });

  function saveWorkplace(button, type) {
    ui.showMessage($("workplaceMessage"));
    if (!ui.validate(workplace.checks(type))) return;
    ui.withBusy(button, "Saving…", async () => {
      try {
        continueWith((await auth.saveProfile(workplace.values(type))).user);
      } catch (error) {
        handleError(error, $("workplaceMessage"));
      }
    });
  }

  $("workplaceForm").addEventListener("submit", (event) => {
    event.preventDefault();
    saveWorkplace($("saveWorkplaceBtn"), unlisted.checked ? "unlisted" : "listed");
  });
  $("noHospitalBtn").addEventListener("click", ({ currentTarget }) => saveWorkplace(currentTarget, "none"));

  /* ---------- Profile ---------- */
  ui.fillSelect($("profileRole"), auth.PROFILE_ROLES, "Choose a role");

  $("profileForm").addEventListener("submit", (event) => {
    event.preventDefault();
    const [fullName, profileRole, mobile, privacy] = ["fullName", "profileRole", "mobile", "privacyAccepted"].map($);
    ui.showMessage($("profileMessage"));
    const valid = ui.validate([...ui.profileChecks(fullName, profileRole, mobile), [privacy, !privacy.checked && "Agree to the Privacy Policy to continue."]]);
    if (!valid) return;

    ui.withBusy($("saveProfileBtn"), "Saving…", async () => {
      try {
        const { user } = await auth.saveProfile({
          fullName: fullName.value.trim(),
          profileRole: profileRole.value,
          mobile: mobile.value.trim() || null,
          privacyAccepted: true,
          emailNews: $("emailNews").checked,
        });
        continueWith(user);
      } catch (error) {
        handleError(error, $("profileMessage"));
      }
    });
  });

  /* ---------- Suspended ---------- */
  $("otherEmailBtn").addEventListener("click", () => {
    showStep("email");
    $("email").select();
  });

  /* ---------- Start: resume an unfinished sign-in, or skip the page if already done ---------- */
  ui.session.then(({ user, error }) => {
    if (user) continueWith(user);
    else showStep(error?.code === "ACCOUNT_SUSPENDED" ? "suspended" : "email", { focus: false });
  });
})();
