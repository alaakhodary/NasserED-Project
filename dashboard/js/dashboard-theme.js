"use strict";

(function () {
  const STORAGE_KEY = "dashboard-theme";
  const SIDEBAR_SCROLL_KEY = "dashboard-sidebar-scroll-top";
  const root = document.documentElement;

  function logoPath() {
    return "../img/logo-dark.webp";
  }

  function applyDashboardFavicon() {
    var browserLogo = "../img/logo.webp";
    if (browserLogo.indexOf("img/") === 0) {
      browserLogo = "../" + browserLogo;
    }
    var icon = document.querySelector('link[rel="icon"]');
    if (!icon) {
      icon = document.createElement("link");
      icon.rel = "icon";
      document.head.appendChild(icon);
    }
    icon.href = browserLogo;
  }

  function apply(theme) {
    if (theme !== "light" && theme !== "dark") theme = "dark";
    root.setAttribute("data-theme", theme);
    try {
      localStorage.setItem(STORAGE_KEY, theme);
    } catch {
      /* ignore */
    }

    var logoImgs = document.querySelectorAll(".sidebar .brand img[data-dashboard-logo]");
    if (!logoImgs.length) {
      logoImgs = document.querySelectorAll(".sidebar .brand img");
    }
    logoImgs.forEach(function (img) {
      img.src = logoPath();
    });

    document.querySelectorAll("[data-theme-toggle]").forEach(function (btn) {
      var icon = btn.querySelector("i");
      if (icon) {
        icon.className = theme === "light" ? "bi bi-moon-stars-fill" : "bi bi-sun-fill";
      }
      btn.title = theme === "light" ? "Switch to dark theme" : "Switch to light theme";
      btn.setAttribute("aria-label", btn.title);
      var label = btn.querySelector(".theme-toggle-label");
      if (label) label.textContent = theme === "light" ? "Light" : "Dark";
    });
  }

  function readStored() {
    try {
      var v = localStorage.getItem(STORAGE_KEY);
      if (v === "light" || v === "dark") return v;
    } catch {
      /* ignore */
    }
    return "dark";
  }

  function initSidebarScrollPersistence() {
    var scrollBody = document.querySelector(".dashboard-shell .sidebar-scroll-body");
    if (!scrollBody) return;

    try {
      var storedTop = sessionStorage.getItem(SIDEBAR_SCROLL_KEY);
      if (storedTop !== null) {
        scrollBody.scrollTop = Number(storedTop) || 0;
      }
    } catch {
      /* ignore */
    }

    var saveScrollTop = function () {
      try {
        sessionStorage.setItem(SIDEBAR_SCROLL_KEY, String(scrollBody.scrollTop));
      } catch {
        /* ignore */
      }
    };

    scrollBody.addEventListener("scroll", saveScrollTop, { passive: true });

    document.addEventListener("click", function (event) {
      var link = event.target.closest(".dashboard-shell .sidebar a");
      if (!link) return;
      saveScrollTop();
    });
  }

  function initSidebarScrollBody() {
    var sidebar = document.querySelector(".dashboard-shell .sidebar");
    if (!sidebar) return;
    if (sidebar.querySelector(":scope > .sidebar-scroll-body")) return;

    var brand = sidebar.querySelector(":scope > .brand");
    var scrollBody = document.createElement("div");
    scrollBody.className = "sidebar-scroll-body";

    var children = Array.from(sidebar.children);
    children.forEach(function (node) {
      if (brand && node === brand) return;
      scrollBody.appendChild(node);
    });
    sidebar.appendChild(scrollBody);
  }

  /* Tablet/mobile: the sidebar is an off-canvas drawer (see dashboard-responsive.css).
     Injects the menu button into the topbar, a close button into the drawer and a backdrop. */
  function initMobileSidebar() {
    var shell = document.querySelector(".dashboard-shell");
    if (!shell) return;
    var sidebar = shell.querySelector(":scope > .sidebar");
    var topbar = shell.querySelector(".main-panel .topbar");
    if (!sidebar || !topbar || topbar.querySelector(".sidebar-toggle")) return;

    var body = document.body;
    var mobileQuery = window.matchMedia("(max-width: 991.98px)");
    if (!sidebar.id) sidebar.id = "dashboardSidebar";

    var toggleBtn = document.createElement("button");
    toggleBtn.type = "button";
    toggleBtn.className = "sidebar-toggle";
    toggleBtn.setAttribute("aria-controls", sidebar.id);
    toggleBtn.setAttribute("aria-expanded", "false");
    toggleBtn.setAttribute("aria-label", "Open menu");
    toggleBtn.title = "Menu";
    toggleBtn.innerHTML = '<i class="bi bi-list" aria-hidden="true"></i>';
    topbar.insertBefore(toggleBtn, topbar.firstChild);

    var closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "sidebar-close";
    closeBtn.setAttribute("aria-label", "Close menu");
    closeBtn.title = "Close menu";
    closeBtn.innerHTML = '<i class="bi bi-x-lg" aria-hidden="true"></i>';
    sidebar.appendChild(closeBtn);

    var backdrop = document.createElement("div");
    backdrop.className = "sidebar-backdrop";
    backdrop.setAttribute("aria-hidden", "true");
    shell.appendChild(backdrop);

    function isOpen() {
      return body.classList.contains("sidebar-open");
    }

    function setOpen(open, restoreFocus) {
      body.classList.toggle("sidebar-open", open);
      toggleBtn.setAttribute("aria-expanded", open ? "true" : "false");
      if (open) {
        closeBtn.focus({ preventScroll: true });
      } else if (restoreFocus) {
        toggleBtn.focus({ preventScroll: true });
      }
    }

    toggleBtn.addEventListener("click", function () {
      setOpen(!isOpen());
    });

    closeBtn.addEventListener("click", function () {
      setOpen(false, true);
    });

    backdrop.addEventListener("click", function () {
      setOpen(false);
    });

    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape" && isOpen()) setOpen(false, true);
    });

    // Picking a page from the drawer closes it (dropdown headers keep it open).
    sidebar.addEventListener("click", function (event) {
      if (!mobileQuery.matches || !isOpen()) return;
      if (event.target.closest("a.nav-link-item")) setOpen(false);
    });

    // Back on desktop the drawer state no longer applies.
    var onBreakpointChange = function (event) {
      if (!event.matches && isOpen()) setOpen(false);
    };
    if (mobileQuery.addEventListener) {
      mobileQuery.addEventListener("change", onBreakpointChange);
    } else if (mobileQuery.addListener) {
      mobileQuery.addListener(onBreakpointChange);
    }
  }

  function initSidebarNavigation() {
    var nav = document.querySelector(".dashboard-shell .sidebar-nav");
    if (!nav) return;

    var prefix = "./";

    var items = [
      { type: "link", href: prefix + "admins.html", title: "Admins", icon: "bi-people" },
      {
        type: "dropdown",
        title: "Home",
        icon: "bi-house-door",
        links: [
          { href: prefix + "slider.html", label: "Slider", icon: "bi-sliders" },
          { href: prefix + "department-news.html", label: "News", icon: "bi-newspaper" },
        ],
      },
      { type: "link", href: prefix + "overview.html", title: "Overview", icon: "bi-grid-1x2" },
      {
        type: "dropdown",
        title: "Senior Staff",
        icon: "bi-person-badge",
        links: [
          { href: prefix + "senior-staff.html", label: "Senior Staff", icon: "bi-person-badge" },
          { href: prefix + "impact.html", label: "Impact", icon: "bi-bar-chart-line" },
        ],
      },
      {
        type: "dropdown",
        title: "TheEd",
        icon: "bi-hospital",
        links: [
          { href: prefix + "mci-plan.html", label: "MCI Plan", icon: "bi-journal-text" },
          { href: prefix + "registration.html", label: "Registration", icon: "bi-person-plus" },
          { href: prefix + "triage.html", label: "Triage", icon: "bi-clipboard2-pulse" },
        ],
      },
      {
        type: "dropdown",
        title: "Nursing",
        icon: "bi-heart-pulse",
        links: [
          { href: prefix + "ipc.html", label: "IPC", icon: "bi-shield" },
          { href: prefix + "monitoring.html", label: "Monitoring", icon: "bi-activity" },
          { href: prefix + "checking-stocking.html", label: "Checking and Stocking", icon: "bi-box-seam" },
          { href: prefix + "training.html", label: "Training", icon: "bi-mortarboard" },
        ],
      },
      {
        type: "dropdown",
        title: "Safeguarding",
        icon: "bi-person-hearts",
        links: [
          { href: prefix + "gbv.html", label: "GBV", icon: "bi-shield-exclamation" },
          { href: prefix + "child-protection.html", label: "Child Protection", icon: "bi-people" },
        ],
      },
      {
        type: "dropdown",
        title: "Legal",
        icon: "bi-file-earmark-text",
        links: [
          { href: prefix + "privacy-policy.html", label: "Privacy Policy", icon: "bi-file-lock2" },
          { href: prefix + "terms-of-use.html", label: "Terms of Use", icon: "bi-file-text" },
          { href: prefix + "disclaimer.html", label: "Disclaimer", icon: "bi-exclamation-triangle" },
        ],
      },
      { type: "link", href: prefix + "uk-med.html", title: "UK-MED", icon: "bi-shield-check" },
      { type: "link", href: prefix + "ed-research.html", title: "ED Research", icon: "bi-graph-up-arrow" },
      {
        type: "dropdown",
        title: "Knowledge",
        icon: "bi-journal-medical",
        links: [
          { href: prefix + "knowledge-categories.html", label: "Categories", icon: "bi-diagram-3" },
          { href: prefix + "knowledge.html", label: "Protocols", icon: "bi-journal-text" },
        ],
      },
      { type: "link", href: prefix + "telemedicine.html", title: "Telemedicine", icon: "bi-camera-video" },
      { type: "link", href: prefix + "podcast.html", title: "Podcast", icon: "bi-mic" },
      { type: "link", href: prefix + "hand-over.html", title: "Hand Over", icon: "bi-box-arrow-right" },
      { type: "link", href: prefix + "settings.html", title: "Settings", icon: "bi-gear" },
    ];

    function esc(text) {
      return String(text).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#39;");
    }

    function normalizePath(pathname) {
      return String(pathname || "")
        .replace(/\\/g, "/")
        .replace(/\/+$/, "")
        .toLowerCase();
    }

    function isHrefActive(href) {
      if (!href || href === "#") return false;
      try {
        var target = new URL(href, location.href);
        return normalizePath(target.pathname) === normalizePath(location.pathname);
      } catch {
        return false;
      }
    }

    function shouldSmoothNavigate(link) {
      if (!link) return false;
      if (link.target === "_blank" || link.hasAttribute("download")) return false;
      var hrefAttr = link.getAttribute("href") || "";
      if (!hrefAttr || hrefAttr === "#" || hrefAttr.startsWith("javascript:")) return false;
      try {
        var target = new URL(hrefAttr, location.href);
        if (target.origin !== location.origin) return false;
        return normalizePath(target.pathname) !== normalizePath(location.pathname);
      } catch {
        return false;
      }
    }

    var html = ['<p class="nav-title">Content Management</p>'];

    items.forEach(function (item) {
      if (item.type === "dropdown") {
        var hasActiveChild = item.links.some(function (child) {
          return isHrefActive(child.href);
        });
        var shouldOpenDropdown = hasActiveChild;
        html.push(
          '<details class="nav-dropdown"' +
            (shouldOpenDropdown ? " open" : "") +
            ">" +
            '<summary class="nav-link-item' +
            (hasActiveChild ? " active" : "") +
            '">' +
            '<i class="bi ' +
            esc(item.icon) +
            '"></i> ' +
            esc(item.title) +
            ' <i class="bi bi-chevron-down nav-caret"></i></summary>' +
            '<div class="nav-dropdown-menu">',
        );
        item.links.forEach(function (child) {
          var isActive = isHrefActive(child.href);
          html.push('<a class="nav-link-item nav-link-sub' + (isActive ? " active" : "") + '" href="' + esc(child.href) + '"><i class="bi ' + esc(child.icon) + '"></i> ' + esc(child.label) + "</a>");
        });
        html.push("</div></details>");
      } else {
        var isActive = isHrefActive(item.href);
        html.push('<a class="nav-link-item' + (isActive ? " active" : "") + '" href="' + esc(item.href) + '"><i class="bi ' + esc(item.icon) + '"></i> ' + esc(item.title) + "</a>");
      }
    });

    nav.innerHTML = html.join("");

    function clearActiveState() {
      nav.querySelectorAll(".nav-link-item.active").forEach(function (el) {
        el.classList.remove("active");
      });
    }

    nav.addEventListener("click", function (event) {
      var link = event.target.closest("a.nav-link-item");
      if (link) {
        var hrefAttr = link.getAttribute("href") || "";
        if (!hrefAttr || hrefAttr === "#") return;
        if (shouldSmoothNavigate(link)) {
          event.preventDefault();
          showDashboardPageLoader();
          window.setTimeout(function () {
            window.location.href = link.href;
          }, 150);
          return;
        }
        return;
      }
      var summary = event.target.closest("summary.nav-link-item");
      if (summary) {
        var details = summary.closest("details.nav-dropdown");
        if (!details) return;
        var willOpen = !details.open;
        clearActiveState();
        summary.classList.add("active");
        if (willOpen) {
          nav.querySelectorAll("details.nav-dropdown[open]").forEach(function (node) {
            if (node !== details) node.open = false;
          });
        }
      }
    });
  }

  var pageLoaderEl = null;
  function ensureDashboardPageLoader() {
    if (pageLoaderEl) return pageLoaderEl;
    pageLoaderEl = document.createElement("div");
    pageLoaderEl.className = "dashboard-page-loader";
    pageLoaderEl.setAttribute("aria-hidden", "true");
    pageLoaderEl.innerHTML =
      '<div class="dashboard-page-loader-inner">' +
      '<div class="dashboard-page-loader-comets" aria-hidden="true">' +
      '<span class="dashboard-page-loader-comet dashboard-page-loader-comet-1"></span>' +
      '<span class="dashboard-page-loader-comet dashboard-page-loader-comet-2"></span>' +
      '<span class="dashboard-page-loader-comet dashboard-page-loader-comet-3"></span>' +
      "</div></div>";
    document.body.appendChild(pageLoaderEl);
    return pageLoaderEl;
  }

  function showDashboardPageLoader() {
    var loader = ensureDashboardPageLoader();
    loader.classList.add("is-visible");
    loader.setAttribute("aria-hidden", "false");
    document.body.classList.add("dashboard-page-loading");
  }

  function syncTopbarBreadcrumb() {
    var breadcrumb = document.querySelector(".dashboard-shell .topbar-left p");
    if (!breadcrumb) return;
    var nav = document.querySelector(".dashboard-shell .sidebar-nav");
    if (!nav) return;

    function cleanText(node) {
      return String((node && node.textContent) || "")
        .replace(/\s+/g, " ")
        .replace(/▼|▾|▸/g, "")
        .trim();
    }

    var activeChild = nav.querySelector(".nav-link-item.nav-link-sub.active");
    if (activeChild) {
      var dropdown = activeChild.closest(".nav-dropdown");
      var parentSummary = dropdown ? dropdown.querySelector(":scope > summary.nav-link-item") : null;
      var parentTitle = cleanText(parentSummary);
      var childTitle = cleanText(activeChild);
      if (parentTitle && childTitle) {
        breadcrumb.textContent = "Dashboard / " + childTitle;
        return;
      }
    }

    var activeTop = nav.querySelector(".nav-link-item.active:not(.nav-link-sub)");
    if (activeTop) {
      breadcrumb.textContent = "Dashboard / " + cleanText(activeTop);
      return;
    }

    var pageTitle = document.querySelector(".dashboard-shell .topbar-left h1");
    if (pageTitle) breadcrumb.textContent = "Dashboard / " + cleanText(pageTitle);
  }

  apply(readStored());
  initSidebarNavigation();
  initSidebarScrollBody();
  initMobileSidebar();
  applyDashboardFavicon();
  syncTopbarBreadcrumb();
  initSidebarScrollPersistence();
  ensureDashboardPageLoader();

  document.addEventListener("click", function (event) {
    var btn = event.target.closest("[data-theme-toggle]");
    if (!btn) return;
    event.preventDefault();
    var current = root.getAttribute("data-theme") || "dark";
    apply(current === "dark" ? "light" : "dark");
  });
})();
