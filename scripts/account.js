"use strict";

/** Account page: My profile, and the staff access request with its status. */
(function () {
  const { auth, ui } = window.NasserED;
  const $ = (id) => document.getElementById(id);
  const staffSection = $("staff-access");

  let user;
  let request;
  let governorates;

  const profileWorkplace = ui.createWorkplace({
    governorate: $("governorateId"),
    hospital: $("hospitalId"),
    department: $("departmentId"),
    hospitalName: $("hospitalName"),
    departmentName: $("departmentName"),
  });
  const requestWorkplace = ui.createWorkplace({
    governorate: $("requestGovernorateId"),
    hospital: $("requestHospitalId"),
    department: $("requestDepartmentId"),
  });

  const goToSignIn = () => location.replace(ui.getSignInUrl());

  function handleError(error, box) {
    if (error.code === "UNAUTHENTICATED" || error.code === "ACCOUNT_SUSPENDED") return goToSignIn();
    ui.showMessage(box, "error", error.message);
  }

  /* ---------- My profile ---------- */
  function updateWorkplaceFields() {
    const type = $("workplaceType").value;
    $("governorateField").hidden = type === "none";
    $("listedFields").hidden = type !== "listed";
    $("unlistedFields").hidden = type !== "unlisted";
  }

  function renderProfile() {
    $("profileEmail").textContent = user.email;
    ["fullName", "profileRole", "mobile"].forEach((name) => ($(name).value = user[name] || ""));
    $("emailNews").checked = user.emailNews;
    renderWorkplace();
  }

  function renderWorkplace() {
    $("hospitalName").value = user.hospitalName || "";
    $("departmentName").value = user.departmentName || "";
    $("workplaceType").value = user.workplaceType;
    profileWorkplace.setLocations(governorates, user);
    updateWorkplaceFields();
  }

  /** Asks before a move that would remove access. Closing the dialog in any other way means no. */
  function confirmMove(text) {
    const dialog = $("moveDialog");
    $("moveText").textContent = text;
    dialog.returnValue = "";
    dialog.showModal();
    return new Promise((resolve) => dialog.addEventListener("close", () => resolve(dialog.returnValue === "confirm"), { once: true }));
  }

  $("workplaceType").addEventListener("change", updateWorkplaceFields);

  $("profileForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    const type = $("workplaceType").value;
    ui.showMessage($("profileMessage"));
    if (!ui.validate([...ui.profileChecks($("fullName"), $("profileRole"), $("mobile")), ...profileWorkplace.checks(type)])) return;

    const workplace = profileWorkplace.values(type);
    const moved = workplace.hospitalId !== user.hospitalId || workplace.departmentId !== user.departmentId;
    if (moved && user.role === "staff") {
      if (!(await confirmMove("This removes your staff access. You will need a new request to be approved."))) return;
    } else if (moved && request?.status === "pending") {
      if (!(await confirmMove("This cancels your staff access request. You can then send a new one."))) return;
    }

    ui.withBusy($("saveProfileBtn"), "Saving…", async () => {
      try {
        const result = await auth.saveProfile({
          fullName: $("fullName").value.trim(),
          profileRole: $("profileRole").value,
          mobile: $("mobile").value.trim() || null,
          emailNews: $("emailNews").checked,
          ...workplace,
        });
        user = result.user;
        ui.renderHeader(user);
        ui.showMessage($("profileMessage"), "success", result.staffAccessRemoved ? "Your profile is saved. Your staff access was removed." : "Your profile is saved.");
        if (moved) request = await auth.getRequestStatus();
        renderStaffAccess();
      } catch (error) {
        handleError(error, $("profileMessage"));
      }
    });
  });

  /* ---------- Staff access ---------- */
  function placeNames({ hospitalId, departmentId }) {
    const hospital = governorates.flatMap(({ hospitals }) => hospitals).find(({ id }) => id === hospitalId);
    const department = hospital?.departments.find(({ id }) => id === departmentId);
    return [
      ["Hospital", hospital?.name || "Not available"],
      ["Department", department?.name || "Not available"],
    ];
  }

  function fillDetails(list, rows) {
    list.replaceChildren(
      ...rows.flatMap(([label, value]) => {
        const term = document.createElement("dt");
        const detail = document.createElement("dd");
        term.textContent = label;
        detail.textContent = value;
        return [term, detail];
      }),
    );
  }

  function showStaffStep(name) {
    ui.showStep(staffSection, name, { focus: false });
  }

  function showRequestForm() {
    requestWorkplace.setLocations(governorates, user);
    showStaffStep("form");
  }

  function renderStaffAccess() {
    if (user.role === "admin") return showStaffStep("admin");
    if (user.role === "staff") {
      fillDetails($("accessDetails"), placeNames(user.staffAccess));
      return showStaffStep("approved");
    }
    // An approved request without the staff role is an old one, from before a move.
    if (!request || request.status === "approved") return showRequestForm();

    const rows = [
      ...placeNames(request),
      ["Job title", request.jobTitle],
      ["Role needed", auth.STAFF_ROLES.find(({ id }) => id === request.staffRole)?.name || request.staffRole],
      ...(request.workEmail ? [["Work email", request.workEmail]] : []),
      ["Sent", new Date(request.submittedAt).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })],
    ];
    staffSection.querySelectorAll("[data-request-details]").forEach((list) => fillDetails(list, rows));
    staffSection.querySelector("[data-rejection-reason]").textContent = request.rejectionReason || "";
    showStaffStep(request.status);
  }

  $("newRequestBtn").addEventListener("click", () => {
    showRequestForm();
    $("requestGovernorateId").focus();
  });

  $("requestForm").addEventListener("submit", (event) => {
    event.preventDefault();
    const [jobTitle, staffRole, workEmail] = ["jobTitle", "staffRole", "workEmail"].map($);
    const email = workEmail.value.trim().toLowerCase();
    ui.showMessage($("requestMessage"));
    const valid = ui.validate([
      ...requestWorkplace.checks("listed"),
      [jobTitle, !jobTitle.value.trim() && "Enter your job title."],
      [staffRole, !staffRole.value && "Choose the role you need."],
      [workEmail, email && !ui.isEmail(email) && "Enter a valid email address, or leave this empty."],
    ]);
    if (!valid) return;

    ui.withBusy($("sendRequestBtn"), "Sending…", async () => {
      const { governorateId, hospitalId, departmentId } = requestWorkplace.values("listed");
      try {
        request = await auth.requestStaffAccess({ governorateId, hospitalId, departmentId, jobTitle: jobTitle.value.trim(), staffRole: staffRole.value, workEmail: email || null });
        // The server also saves this workplace in the profile, so both always agree.
        user = { ...user, workplaceType: "listed", governorateId, hospitalId, departmentId, hospitalName: null, departmentName: null };
        renderWorkplace();
        renderStaffAccess();
        $("staffTitle").focus();
      } catch (error) {
        handleError(error, $("requestMessage"));
      }
    });
  });

  /* ---------- Start ---------- */
  function goToSection() {
    if (location.hash !== "#staff-access") return;
    staffSection.scrollIntoView();
    $("staffTitle").focus({ preventScroll: true });
  }

  async function load() {
    const status = $("accountStatus");
    ui.showStep(status, "loading");
    try {
      const session = await ui.session;
      if (session.error) throw session.error;
      user = session.user;
      // The sign-in page also finishes an incomplete profile, then returns here.
      if (!user || !user.workplaceCompleted || !user.profileCompleted) return goToSignIn();
      const [locations, latest] = await Promise.all([auth.getLocations(), auth.getRequestStatus()]);
      governorates = locations.governorates;
      request = latest;
      renderProfile();
      renderStaffAccess();
      status.hidden = true;
      $("accountContent").hidden = false;
      goToSection();
    } catch (error) {
      ui.showStep(status, "error");
      handleError(error, $("accountMessage"));
    }
  }

  ui.fillSelect($("profileRole"), auth.PROFILE_ROLES, "Choose a role");
  ui.fillSelect($("staffRole"), auth.STAFF_ROLES, "Choose a role");
  $("retryAccountBtn").addEventListener("click", () => location.reload());
  window.addEventListener("hashchange", goToSection);
  load();
})();
