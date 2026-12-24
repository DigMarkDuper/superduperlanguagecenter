/* Local fallback and optional PHP/Google Drive feed. */
(() => {
  "use strict";

  const gallery = document.querySelector("[data-activity-gallery]");
  const track = gallery?.querySelector("[data-gallery-track]");
  const viewport = gallery?.querySelector(".activity-gallery__viewport");
  const toggle = gallery?.querySelector("[data-gallery-toggle]");
  if (!gallery || !track || !viewport) return;

  let paused = false;
  let originalCards = [...track.children];
  const localImages = originalCards
    .map((card) => card.querySelector("img")?.getAttribute("src"))
    .filter(Boolean);
  let publicFallbackStarted = false;

  function updatePause() {
    gallery.dataset.paused = String(paused || document.hidden);
    if (!toggle) return;
    toggle.setAttribute("aria-pressed", String(paused));
    toggle.querySelector("[data-gallery-toggle-label]").textContent = paused ? "Putar foto" : "Jeda foto";
    toggle.querySelector("[data-gallery-toggle-icon]").textContent = paused ? "▶" : "Ⅱ";
  }

  function buildLoop() {
    if (!originalCards.length) return;
    const group = document.createElement("div");
    group.className = "activity-gallery__group";
    originalCards.forEach((card) => group.append(card));
    const copy = group.cloneNode(true);
    copy.setAttribute("aria-hidden", "true");
    copy.querySelectorAll("img").forEach((img) => {
      img.alt = "";
    });
    track.replaceChildren(group, copy);
    gallery.classList.add("is-ready");
    // A constant speed keeps the loop smooth when the feed length changes.
    const width = group.getBoundingClientRect().width;
    if (width) gallery.style.setProperty("--gallery-duration", Math.max(20, width / 38) + "s");
    updatePause();
  }

  function installFeed(images) {
    const valid = images.filter(
      (image) =>
        image &&
        /^[A-Za-z0-9_-]+$/.test(image.id || "") &&
        /^(image\/jpeg|image\/png|image\/webp|image\/gif)$/.test(image.mimeType || ""),
    );
    if (!valid.length) return;
    const imageEndpoint = new URL("api/activity-image.php", document.baseURI);
    originalCards = valid.map((image, index) => {
      const card = document.createElement("figure");
      card.className = "activity-card";
      const img = document.createElement("img");
      imageEndpoint.searchParams.set("id", image.id);
      img.src = imageEndpoint.href;
      img.alt = image.name ? "Kegiatan Super Duper: " + image.name : "Foto kegiatan Super Duper";
      img.loading = index < 3 ? "eager" : "lazy";
      img.decoding = "async";
      img.addEventListener(
        "error",
        () => {
          if (localImages.length) img.src = localImages[index % localImages.length];
        },
        { once: true },
      );
      card.append(img);
      return card;
    });
    buildLoop();
    return true;
  }

  // Keep the original public Drive thumbnails when available. Local photos
  // remain visible while they load and whenever a thumbnail is unavailable.
  function usePublicFallback() {
    if (publicFallbackStarted || !navigator.onLine) return;
    publicFallbackStarted = true;
    const start = () => {
      const images = [
        ...track.querySelectorAll(".activity-gallery__group:not([aria-hidden]) img[data-drive-id]"),
      ];
      let next = 0;
      function worker() {
        if (next >= images.length) return;
        const img = images[next++];
        const id = img.dataset.driveId;
        if (!/^[A-Za-z0-9_-]+$/.test(id)) {
          worker();
          return;
        }
        const url = "https://drive.google.com/thumbnail?id=" + encodeURIComponent(id) + "&sz=w900";
        const probe = new Image();
        probe.onload = () => {
          if (img.isConnected) {
            img.src = url;
            const copy = [...track.querySelectorAll(".activity-gallery__group[aria-hidden] img")].find(
              (candidate) => candidate.dataset.driveId === id,
            );
            if (copy) copy.src = url;
          }
          worker();
        };
        probe.onerror = worker;
        probe.src = url;
      }
      for (let i = 0; i < 3; i++) worker();
    };
    if ("IntersectionObserver" in window) {
      const observer = new IntersectionObserver(
        (entries) => {
          if (entries.some((entry) => entry.isIntersecting)) {
            observer.disconnect();
            start();
          }
        },
        { rootMargin: "250px" },
      );
      observer.observe(gallery);
    } else start();
  }

  buildLoop();
  if (toggle) toggle.hidden = false;
  toggle?.addEventListener("click", () => {
    paused = !paused;
    updatePause();
  });
  document.addEventListener("visibilitychange", updatePause);

  // On a static host or without credentials, the local photos stay available.
  const endpoint = gallery.dataset.galleryEndpoint;
  if (endpoint && /^https?:$/.test(location.protocol)) {
    fetch(new URL(endpoint, document.baseURI), { headers: { Accept: "application/json" } })
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => {
        if (!Array.isArray(data?.images) || !installFeed(data.images)) usePublicFallback();
      })
      .catch(usePublicFallback);
  } else usePublicFallback();
})();
