(function () {
  var desktopQuery = window.matchMedia("(min-width: 768px)");

  function isDesktop() {
    return desktopQuery.matches;
  }

  function initNavMenu() {
    var menu = document.querySelector("header details.nav-menu");
    if (!menu) {
      return;
    }

    var summary = menu.querySelector("summary");

    function syncSummaryLabel() {
      if (!summary) {
        return;
      }
      var expanded = menu.open && !isDesktop();
      summary.setAttribute("aria-label", expanded ? "Close menu" : "Menu");
    }

    function setMenuOpen(open) {
      menu.open = open;
      syncSummaryLabel();
    }

    function syncToViewport() {
      setMenuOpen(isDesktop());
    }

    function closeIfMobile() {
      if (!isDesktop()) {
        setMenuOpen(false);
      }
    }

    syncToViewport();

    if (typeof desktopQuery.addEventListener === "function") {
      desktopQuery.addEventListener("change", syncToViewport);
    } else if (typeof desktopQuery.addListener === "function") {
      desktopQuery.addListener(syncToViewport);
    }

    menu.addEventListener("toggle", syncSummaryLabel);

    if (summary) {
      summary.addEventListener("click", function (e) {
        if (isDesktop()) {
          e.preventDefault();
          setMenuOpen(true);
        }
      });
    }

    menu.querySelectorAll("a").forEach(function (link) {
      link.addEventListener("click", closeIfMobile);
    });

    // Capture so this runs before search.js hides the results on Escape.
    document.addEventListener("keydown", function (e) {
      if (e.key !== "Escape" || isDesktop() || !menu.open) {
        return;
      }
      var results = document.getElementById("search-results");
      if (results && !results.hidden) {
        return;
      }
      setMenuOpen(false);
      if (summary) {
        summary.focus();
      }
    }, true);

    document.addEventListener("click", function (e) {
      if (isDesktop() || !menu.open) {
        return;
      }
      if (menu.contains(e.target)) {
        return;
      }
      setMenuOpen(false);
    });

    menu.addEventListener("focusout", function (e) {
      if (isDesktop() || !menu.open) {
        return;
      }
      var next = e.relatedTarget;
      if (next && menu.contains(next)) {
        return;
      }
      // A null relatedTarget is usually a click on non-focusable page chrome;
      // the click handler closes the menu in that case.
      if (!next) {
        return;
      }
      setMenuOpen(false);
    });
  }

  function initLongTocOutline() {
    var outline = document.querySelector("main > article > aside:not(.toc-compact) details");
    if (!outline) {
      return;
    }

    // Match the sticky left-column breakpoint in base.css.
    var outlineQuery = window.matchMedia("(min-width: 1024px)");

    function syncOutline() {
      outline.open = outlineQuery.matches;
    }

    syncOutline();

    if (typeof outlineQuery.addEventListener === "function") {
      outlineQuery.addEventListener("change", syncOutline);
    } else if (typeof outlineQuery.addListener === "function") {
      outlineQuery.addListener(syncOutline);
    }
  }

  function init() {
    initNavMenu();
    initLongTocOutline();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
