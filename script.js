/* Progressive enhancements for the Super Duper landing page. */
(() => {
  "use strict";

  const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const header = document.querySelector(".site-header");
  const navigation = document.querySelector("#main-navigation");
  const menuButton = document.querySelector(".navbar-toggler");

  function closeMenu(returnFocus = false) {
    if (!navigation?.classList.contains("show") || !window.bootstrap) return;
    bootstrap.Collapse.getOrCreateInstance(navigation, { toggle: false }).hide();
    if (returnFocus) menuButton?.focus();
  }

  navigation?.querySelectorAll("a").forEach((link) => {
    link.addEventListener("click", () => {
      if (window.innerWidth < 992) closeMenu();
    });
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeMenu(true);
  });
  document.addEventListener("click", (event) => {
    if (header && !header.contains(event.target)) closeMenu();
  });

  const sections = [
    "hero",
    "mengapa",
    "experience",
    "program",
    "admission",
    "kurikulum",
    "camp",
    "tour",
    "social-proof",
    "faq",
    "daftar",
  ]
    .map((id) => document.getElementById(id))
    .filter(Boolean);
  const navLinks = [...(navigation?.querySelectorAll(".nav-link") || [])];
  let active = -1;
  let frame = 0;

  function updateNavigation() {
    frame = 0;
    header?.classList.toggle("is-scrolled", window.scrollY > 8);
    const line = window.innerHeight * 0.38;
    let current = 0;
    sections.forEach((section, index) => {
      if (section.getBoundingClientRect().top <= line) current = index;
    });
    if (current === active) return;
    active = current;
    navLinks.forEach((link) => {
      const selected = link.hash === "#" + sections[current]?.id;
      link.classList.toggle("active", selected);
      if (selected) link.setAttribute("aria-current", "location");
      else link.removeAttribute("aria-current");
    });
  }
  function scheduleNavigation() {
    if (!frame) frame = requestAnimationFrame(updateNavigation);
  }
  window.addEventListener("scroll", scheduleNavigation, { passive: true });
  window.addEventListener("resize", scheduleNavigation, { passive: true });
  updateNavigation();

  const whatsapp = document.querySelector("[data-whatsapp-number]");
  if (whatsapp) {
    const number = whatsapp.dataset.whatsappNumber.trim();
    const links = document.querySelectorAll("[data-whatsapp-link]");
    if (/^62[1-9]\d{7,12}$/.test(number)) {
      const message = "Halo Super Duper, saya ingin bertanya tentang program English Camp.";
      const url = `https://wa.me/${number}?text=${encodeURIComponent(message)}`;
      links.forEach((link) => {
        link.href = url;
        link.removeAttribute("aria-disabled");
      });
      whatsapp.hidden = false;
      document.body.classList.add("has-whatsapp");
    } else {
      links.forEach((link) => {
        link.removeAttribute("href");
        link.setAttribute("aria-disabled", "true");
      });
      whatsapp.hidden = true;
    }
  }

  // Content remains visible without JavaScript or without Web Animations support.
  const animations = new Set();
  if ("IntersectionObserver" in window && Element.prototype.animate) {
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          observer.unobserve(entry.target);
          if (motion.matches || entry.target.contains(document.activeElement)) return;
          const group = entry.target.closest(".category-grid, .program-grid, .journey, .camp-grid");
          const index = group ? [...group.querySelectorAll(".reveal")].indexOf(entry.target) : 0;
          const animation = entry.target.animate(
            [
              { opacity: 0, transform: "translateY(12px)" },
              { opacity: 1, transform: "none" },
            ],
            {
              duration: 440,
              delay: Math.min(Math.max(index, 0), 3) * 55,
              easing: "cubic-bezier(.22,1,.36,1)",
              fill: "backwards",
            },
          );
          animations.add(animation);
          animation.finished.catch(() => {}).finally(() => animations.delete(animation));
        });
      },
      { threshold: 0.12, rootMargin: "0px 0px -4% 0px" },
    );
    document.querySelectorAll(".reveal").forEach((element) => observer.observe(element));
    motion.addEventListener("change", () => {
      if (motion.matches) animations.forEach((animation) => animation.cancel());
    });
  }

  const video = document.querySelector(".tour__media");
  const videoButton = document.querySelector("[data-tour-toggle]");
  if (video && videoButton) {
    video.controls = false;
    videoButton.hidden = false;
    video.muted = true;
    let inView = false;
    let userPaused = false;
    function syncVideo() {
      const playing = !video.paused;
      videoButton.setAttribute("aria-pressed", String(playing));
      const label = videoButton.querySelector(".tour-toggle__label");
      if (label) label.textContent = playing ? "JEDA" : "PUTAR";
      videoButton.setAttribute("aria-label", playing ? "Jeda video" : "Putar video");
    }
    function playVideo() {
      const result = video.play();
      syncVideo();
      if (result) result.then(syncVideo, syncVideo);
    }
    function updatePlayback() {
      if (!inView || document.hidden || motion.matches || userPaused) video.pause();
      else playVideo();
    }
    video.addEventListener("play", syncVideo);
    video.addEventListener("pause", syncVideo);
    videoButton.addEventListener("click", () => {
      if (video.paused) {
        userPaused = false;
        playVideo();
      } else {
        userPaused = true;
        video.pause();
        syncVideo();
      }
    });
    if ("IntersectionObserver" in window) {
      const observer = new IntersectionObserver(
        (entries) => {
          inView = entries[0].isIntersecting;
          updatePlayback();
        },
        { threshold: 0.35 },
      );
      observer.observe(video);
    } else {
      inView = true;
      updatePlayback();
    }
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) video.pause();
      else if (inView && !userPaused && !motion.matches) playVideo();
    });
    motion.addEventListener("change", updatePlayback);
    syncVideo();
  }

  const year = document.getElementById("year");
  if (year) year.textContent = String(new Date().getFullYear());
})();
