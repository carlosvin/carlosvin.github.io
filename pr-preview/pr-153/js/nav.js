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

    function syncToViewport() {
      menu.open = isDesktop();
    }

    function closeIfMobile() {
      if (!isDesktop()) {
        menu.open = false;
      }
    }

    syncToViewport();

    if (typeof desktopQuery.addEventListener === "function") {
      desktopQuery.addEventListener("change", syncToViewport);
    } else if (typeof desktopQuery.addListener === "function") {
      desktopQuery.addListener(syncToViewport);
    }

    if (summary) {
      summary.addEventListener("click", function (e) {
        if (isDesktop()) {
          e.preventDefault();
          menu.open = true;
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
      menu.open = false;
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
      menu.open = false;
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initNavMenu);
  } else {
    initNavMenu();
  }
})();
