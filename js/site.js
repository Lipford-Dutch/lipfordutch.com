/* ==========================================================================
   Lipford Dutch Progressive Enhancement Script
   Handles:
   1. Conditional popover polyfill (Modern Web Guidance: navbar)
   2. ResizeObserver inline/popover navbar layout sync (no fixed breakpoints)
   3. Color-scheme toggle (two-state header + three-state settings + storage sync)
   4. Accessible tablist with focusgroupstart, beforematch, & arrow-key fallback
   5. Scroll-header fallback for browsers without scroll-driven animations
   ========================================================================== */

(() => {
  // 1. Conditional Popover polyfill only when native support is missing
  if (!Object.hasOwn(HTMLElement.prototype, "popover")) {
    import("https://unpkg.com/@oddbird/popover-polyfill@latest/dist/popover.min.js").catch(() => {});
  }

  // 2. Responsive single-tree navbar (Modern Web Guidance: navbar)
  const header = document.querySelector(".site-header");
  const headerInner = header?.querySelector(".header-inner");
  const siteMenu = document.getElementById("site-menu");

  if (header && headerInner && siteMenu) {
    let lastWidth = 0;

    const syncNavbarLayout = () => {
      const currentWidth = header.clientWidth;
      const isCurrentlyWide = header.classList.contains("is-wide");

      // While collapsed, only remeasure when the header grows to prevent thrash
      if (!isCurrentlyWide && currentWidth <= lastWidth && lastWidth !== 0) {
        return;
      }
      lastWidth = currentWidth;

      const wasOpen = !isCurrentlyWide && siteMenu.matches(":popover-open");

      header.classList.add("is-measuring");
      siteMenu.removeAttribute("popover");
      header.classList.add("is-wide");

      const fitsInline = headerInner.scrollWidth <= headerInner.clientWidth + 1;

      if (fitsInline) {
        header.classList.add("is-wide");
        siteMenu.removeAttribute("popover");
      } else {
        header.classList.remove("is-wide");
        siteMenu.setAttribute("popover", "auto");
        if (wasOpen && typeof siteMenu.showPopover === "function") {
          try {
            siteMenu.showPopover();
          } catch {
            // Ignore if top-layer state changed mid-resize
          }
        }
      }

      requestAnimationFrame(() => {
        header.classList.remove("is-measuring");
      });
    };

    const navObserver = new ResizeObserver(syncNavbarLayout);
    navObserver.observe(header);
    navObserver.observe(siteMenu);
    syncNavbarLayout();

    // Close mobile popover when choosing an in-page anchor
    siteMenu.addEventListener("click", (event) => {
      if (
        !header.classList.contains("is-wide") &&
        event.target instanceof Element &&
        event.target.closest("a") &&
        typeof siteMenu.hidePopover === "function"
      ) {
        try {
          siteMenu.hidePopover();
        } catch {
          // Ignore if already closed
        }
      }
    });
  }

  // 3. Light-first color-scheme toggle (light default, explicit dark option)
  const metaScheme = document.querySelector('meta[name="color-scheme"]');

  const getStoredScheme = () => {
    try {
      return localStorage.getItem("color-scheme") === "dark" ? "dark" : "light";
    } catch {
      return "light";
    }
  };

  const applyScheme = (scheme) => {
    if (!metaScheme) return;
    metaScheme.content = scheme === "dark" ? "dark" : "light";
  };

  const setStoredScheme = (scheme) => {
    const next = scheme === "dark" ? "dark" : "light";
    try {
      localStorage.setItem("color-scheme", next);
    } catch {
      // Still apply in-memory even if storage is blocked
    }
    applyScheme(next);
  };

  const headerToggle = document.querySelector("[data-theme-toggle]");
  if (headerToggle) {
    headerToggle.addEventListener("click", () => {
      const current = metaScheme?.content === "dark" ? "dark" : "light";
      setStoredScheme(current === "dark" ? "light" : "dark");
    });
  }

  window.addEventListener("storage", (event) => {
    if (event.key === "color-scheme" || event.key === null) {
      applyScheme(getStoredScheme());
    }
  });

  // 4. Accessible App Workbench Tabs (Modern Web Guidance: tabs)
  const tablists = document.querySelectorAll("[data-tabs]");
  const hasNativeFocusgroup = Object.hasOwn(HTMLElement.prototype, "focusGroup");

  for (const root of tablists) {
    const tablist = root.querySelector(".app-tablist");
    const tabs = Array.from(root.querySelectorAll(".app-tab"));
    const panels = Array.from(root.querySelectorAll('[role="tabpanel"]'));
    if (!tablist || !tabs.length || !panels.length) continue;

    // Provide explicit ARIA roles + roving tabindex fallback when focusgroup is not native
    if (!hasNativeFocusgroup) {
      tablist.setAttribute("role", "tablist");
      tabs.forEach((tab) => {
        tab.setAttribute("role", "tab");
        tab.tabIndex = tab.getAttribute("aria-selected") === "true" ? 0 : -1;
      });
    }

    const selectTab = (selectedTab, { focus = false, scrollTab = true } = {}) => {
      for (const tab of tabs) {
        const isSelected = tab === selectedTab;
        tab.setAttribute("aria-selected", String(isSelected));
        tab.toggleAttribute("focusgroupstart", isSelected);
        if (!hasNativeFocusgroup) {
          tab.tabIndex = isSelected ? 0 : -1;
        }
      }

      for (const panel of panels) {
        const matches = panel.getAttribute("aria-labelledby") === selectedTab.id;
        if (matches) {
          panel.removeAttribute("hidden");
        } else {
          panel.setAttribute("hidden", "until-found");
        }
      }

      if (scrollTab && typeof selectedTab.scrollIntoView === "function") {
        try {
          selectedTab.scrollIntoView({
            block: "nearest",
            inline: "nearest",
            container: "nearest",
          });
        } catch {
          selectedTab.scrollIntoView({ block: "nearest", inline: "nearest" });
        }
      }

      if (focus) {
        selectedTab.focus();
      }
    };

    tabs.forEach((tab, index) => {
      tab.addEventListener("click", () => selectTab(tab));

      // Selection follows focus
      tab.addEventListener("focus", () => {
        if (tab.getAttribute("aria-selected") !== "true") {
          selectTab(tab);
        }
      });

      // Keyboard roving fallback when focusgroup is unsupported
      if (!hasNativeFocusgroup) {
        tab.addEventListener("keydown", (event) => {
          let nextIndex = null;
          if (event.key === "ArrowRight") nextIndex = (index + 1) % tabs.length;
          else if (event.key === "ArrowLeft") nextIndex = (index - 1 + tabs.length) % tabs.length;
          else if (event.key === "Home") nextIndex = 0;
          else if (event.key === "End") nextIndex = tabs.length - 1;

          if (nextIndex !== null) {
            event.preventDefault();
            selectTab(tabs[nextIndex], { focus: true });
          }
        });
      }
    });

    // Keep tabs in sync with browser find-in-page (hidden="until-found")
    for (const panel of panels) {
      panel.addEventListener("beforematch", () => {
        const ownerId = panel.getAttribute("aria-labelledby");
        const ownerTab = tabs.find((t) => t.id === ownerId);
        if (ownerTab) {
          selectTab(ownerTab);
        }
      });
    }

    // Wire ledger "Preview in workbench" buttons to switch tab and scroll smoothly
    document.querySelectorAll("[data-preview-tab]").forEach((trigger) => {
      trigger.addEventListener("click", () => {
        const tabId = trigger.getAttribute("data-preview-tab");
        const targetTab = tabs.find((t) => t.id === tabId);
        if (targetTab) {
          selectTab(targetTab);
          root.scrollIntoView({ block: "center" });
          targetTab.focus({ preventScroll: true });
        }
      });
    });
  }

  // 5. Fallback for header scroll separation when CSS scroll-driven animations are unavailable
  if (header && !CSS.supports("(animation-timeline: scroll()) and (animation-range: 0% 100%)")) {
    const updateScrolled = () => {
      header.classList.toggle("is-scrolled", window.scrollY > 12);
    };
    window.addEventListener("scroll", updateScrolled, { passive: true });
    updateScrolled();
  }

  // 6. Copy-to-clipboard for quick-start code panels
  document.querySelectorAll("[data-copy-target]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const targetId = btn.getAttribute("data-copy-target");
      const codeEl = targetId ? document.getElementById(targetId) : null;
      if (!codeEl || !navigator.clipboard) return;
      try {
        await navigator.clipboard.writeText(codeEl.textContent || "");
        const prev = btn.textContent;
        btn.textContent = "Copied";
        setTimeout(() => {
          btn.textContent = prev;
        }, 1600);
      } catch {
        // Ignore if clipboard is unavailable
      }
    });
  });

  // 7. OS-aware hero desktop download CTA & platform card highlight
  const detectDesktopOS = () => {
    const ua = navigator.userAgent || "";
    const plat = (navigator.userAgentData && navigator.userAgentData.platform) || navigator.platform || "";
    const combined = `${plat} ${ua}`;
    if (/iPhone|iPad|iPod|Android/i.test(combined)) return null;
    if (/Mac|Darwin/i.test(combined)) return "mac";
    if (/Win/i.test(combined)) return "win";
    if (/Linux|X11/i.test(combined)) return "linux";
    return null;
  };

  const detectedOS = detectDesktopOS();
  const osMeta = {
    mac: {
      label: "Download for macOS",
      detail: "Signed & notarized Apple Silicon (.dmg)",
    },
    win: {
      label: "Download for Windows",
      detail: "Signed x64 installer (.exe)",
    },
    linux: {
      label: "Download for Linux",
      detail: "x86_64 AppImage (.deb also available)",
    },
  };

  document.querySelectorAll("[data-os-download]").forEach((btn) => {
    if (!detectedOS || !osMeta[detectedOS]) return;
    const url = btn.getAttribute(`data-${detectedOS}`);
    if (!url) return;

    btn.setAttribute("href", url);
    const labelEl = btn.querySelector("[data-os-label]");
    if (labelEl) {
      labelEl.textContent = osMeta[detectedOS].label;
    }

    const noteEl = btn.closest(".hero-action")?.querySelector("[data-os-note]");
    if (noteEl) {
      const version = btn.getAttribute("data-version");
      const prefix = version ? `${version} · ` : "";
      noteEl.innerHTML = `${prefix}${osMeta[detectedOS].detail} &middot; <a href="#download">All platforms</a>`;
    }
  });

  if (detectedOS) {
    document.querySelectorAll(`[data-platform-card="${detectedOS}"]`).forEach((card) => {
      card.classList.add("is-detected");
      const primaryBtn = card.querySelector(".download-card-actions .btn");
      if (primaryBtn) {
        primaryBtn.classList.remove("btn--secondary");
        primaryBtn.classList.add("btn--primary");
      }
    });
  }
})();
