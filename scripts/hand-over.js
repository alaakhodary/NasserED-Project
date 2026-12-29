"use strict";

/** Hand Over page. These screens only explain; the server decides who receives any content. */
(function () {
  const { auth, ui } = window.NasserED;
  const $ = (id) => document.getElementById(id);
  const root = $("handOver");
  const content = $("handOverContent");
  const show = (step) => ui.showStep(root, step, { focus: false });

  function showError(error) {
    show("error");
    ui.showMessage($("handOverMessage"), "error", error.message);
  }

  /** Text is always inserted as text, never as HTML. */
  function renderContent({ hospitalName, departmentName, notice }) {
    const place = document.createElement("p");
    place.className = "fw-bold mb-3";
    place.textContent = `${hospitalName} · ${departmentName}`;
    const title = document.createElement("h2");
    title.className = "h3 mb-3 text-primary fw-bold";
    title.textContent = notice?.title || "Nothing here yet";
    const text = document.createElement("p");
    text.className = "mb-0 handover-note";
    text.textContent = notice?.text || "There are no hand over items for this department.";
    content.replaceChildren(place, title, text);
  }

  async function showMember() {
    const request = await auth.getRequestStatus();
    if (request?.status === "pending") return show("pending");
    const rejected = request?.status === "rejected";
    $("handOverRejected").hidden = !rejected;
    $("handOverReason").textContent = rejected ? request.rejectionReason : "";
    show("member");
  }

  async function showAdmin() {
    const picker = $("departmentPicker");
    const hospital = $("hospitalId");
    const department = $("departmentId");
    const workplace = ui.createWorkplace({ governorate: $("governorateId"), hospital, department });
    const { governorates } = await auth.getLocations();
    workplace.setLocations(governorates);
    content.textContent = governorates.length ? "Choose a department to open its Hand Over." : "No departments are available yet.";
    picker.hidden = false;
    show("content");

    let latest = 0;
    picker.addEventListener("submit", (event) => event.preventDefault());
    picker.addEventListener("change", async () => {
      const ticket = ++latest; // ignore answers for a department that is no longer selected
      if (!department.value) {
        content.textContent = "Choose a department to open its Hand Over.";
        return;
      }
      content.textContent = "Loading…";
      try {
        const handOver = await auth.getHandOver({ hospitalId: hospital.value, departmentId: department.value });
        if (ticket === latest) renderContent(handOver);
      } catch (error) {
        if (ticket !== latest) return;
        if (error.code === "UNAUTHENTICATED" || error.code === "FORBIDDEN") location.reload();
        else ui.showMessage(content, "error", error.message);
      }
    });
  }

  async function start() {
    $("handOverSignIn").href = ui.getSignInUrl();
    const { user, error } = await ui.session;
    if (error && error.code !== "ACCOUNT_SUSPENDED") return showError(error);
    if (!user) return show("guest");
    try {
      if (user.role === "admin") await showAdmin();
      else if (user.role === "staff") {
        renderContent(await auth.getHandOver());
        show("content");
      } else await showMember();
    } catch (problem) {
      if (problem.code === "UNAUTHENTICATED") show("guest");
      else if (problem.code === "FORBIDDEN") show("member"); // access was removed after the page loaded
      else showError(problem);
    }
  }

  $("handOverRetry").addEventListener("click", () => location.reload());
  start();
})();
