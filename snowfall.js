(() => {
  "use strict";

  const canvas = document.getElementById("snowfall-canvas");
  if (!canvas || typeof canvas.getContext !== "function") return;

  const context = canvas.getContext("2d", { alpha: true, desynchronized: true });
  if (!context) return;

  // Easy seasonal tuning: adjust these values without changing the animation loop.
  const SETTINGS = Object.freeze({
    enabled: true, // Set to false after Christmas to turn the effect off.
    speedMultiplier: 1, // Increase or decrease all falling speeds.
    sizeMultiplier: 1.08, // Increase or decrease all snowflake sizes.
    densityPerPixel: 9500, // lower = more flakes
    minFlakes: 34,
    maxFlakes: 165,
    mobileMaxFlakes: 72,
    minSize: 0.8,
    maxSize: 2.65,
    minFallSpeed: 16, // CSS pixels per second
    maxFallSpeed: 42,
    minOpacity: 0.32,
    maxOpacity: 0.86,
    minSway: 3,
    maxSway: 10,
    minSwayFrequency: 0.45,
    maxSwayFrequency: 1.15,
    windStrength: 2.2,
    maxDpr: 2
  });

  if (!SETTINGS.enabled) {
    canvas.style.display = "none";
    return;
  }

  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const coarsePointer = window.matchMedia("(pointer: coarse)");
  const smallScreen = window.matchMedia("(max-width: 820px)");

  // Keep the falling-snow canvas desktop-only. The separate snow-cap layers
  // below continue to be attached on both desktop and mobile.
  function syncFallingSnowForDevice() {
    const mobile = coarsePointer.matches || smallScreen.matches;
    canvas.style.display = mobile ? "none" : "block";
    if (mobile) stop();
    else updateMotionPreference();
  }

  let width = 0;
  let height = 0;
  let dpr = 1;
  let flakes = [];
  let frameId = 0;
  let lastTime = 0;
  let elapsed = 0;
  let running = false;

  const randomBetween = (min, max) => min + Math.random() * (max - min);

  function createFlake(randomY = true) {
    return {
      x: randomBetween(-12, width + 12),
      y: randomY ? randomBetween(-12, height + 12) : randomBetween(-24, -4),
      radius: randomBetween(SETTINGS.minSize, SETTINGS.maxSize) * SETTINGS.sizeMultiplier,
      opacity: randomBetween(SETTINGS.minOpacity, SETTINGS.maxOpacity),
      fallSpeed: randomBetween(SETTINGS.minFallSpeed, SETTINGS.maxFallSpeed),
      sway: randomBetween(SETTINGS.minSway, SETTINGS.maxSway),
      swayFrequency: randomBetween(SETTINGS.minSwayFrequency, SETTINGS.maxSwayFrequency),
      phase: randomBetween(0, Math.PI * 2)
    };
  }

  function targetFlakeCount() {
    const calculated = Math.round((width * height) / SETTINGS.densityPerPixel);
    const cap = coarsePointer.matches ? SETTINGS.mobileMaxFlakes : SETTINGS.maxFlakes;
    return Math.min(cap, Math.max(SETTINGS.minFlakes, calculated));
  }

  function resize() {
    const nextWidth = Math.max(1, window.innerWidth);
    const nextHeight = Math.max(1, window.innerHeight);
    dpr = Math.min(window.devicePixelRatio || 1, SETTINGS.maxDpr);

    width = nextWidth;
    height = nextHeight;

    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    context.setTransform(dpr, 0, 0, dpr, 0, 0);

    const desiredCount = targetFlakeCount();
    if (flakes.length < desiredCount) {
      while (flakes.length < desiredCount) flakes.push(createFlake());
    } else if (flakes.length > desiredCount) {
      flakes.length = desiredCount;
    }

  }

  // Seasonal expiry: 31 Dec 2026, 11:00 PM Sri Lanka time (Asia/Colombo, UTC+05:30).
  // Comparing UTC timestamps makes this independent of the visitor's device timezone.
  const SNOW_EXPIRY_AT_UTC = Date.UTC(2026, 11, 31, 17, 30, 0);

  function unwrapSnowDecorations() {
    document.querySelectorAll(".snow-surface-wrap, .snow-button-wrap").forEach(wrapper => {
      const target = wrapper.querySelector(":scope > .snow-surface-target, :scope > .btn");
      if (target && wrapper.parentNode) {
        target.classList.remove("snow-surface-target");
        wrapper.parentNode.insertBefore(target, wrapper);
      }
      wrapper.remove();
    });
    document.getElementById("lm-button-snow-styles")?.remove();
  }

  if (Date.now() >= SNOW_EXPIRY_AT_UTC) {
    unwrapSnowDecorations();
    canvas.remove();
    return;
  }

  // Snow caps are attached to buttons and selected glass UI surfaces only.
  // Fields/contact cards shown in the supplied screenshots are included.
  const snowSurfaceSelector = [
    ".btn",
    ".tagline",
    "#who > span",
    "#inquiry input",
    "#inquiry textarea",
    "#inquiry .gsel-btn",
    ".contact-info a.line.num"
  ].join(", ");

  const snowStyle = document.createElement("style");
  snowStyle.id = "lm-button-snow-styles";
  snowStyle.textContent = `
    .snow-surface-wrap {
      position: relative;
      display: inline-flex;
      width: max-content;
      max-width: 100%;
      min-width: 0;
      flex: 0 0 auto;
      align-items: stretch;
      justify-content: center;
      justify-self: start;
      vertical-align: middle;
      box-sizing: border-box;
      overflow: visible !important;
      isolation: isolate;
    }
    .snow-surface-wrap--wide {
      display: block;
      width: 100%;
      max-width: 100%;
      min-width: 0;
      flex: 0 0 100%;
      justify-self: stretch;
    }
    .snow-surface-wrap--wide > .snow-surface-target {
      width: 100%;
      max-width: 100%;
      box-sizing: border-box;
    }
    .snow-surface-wrap > .snow-surface-target {
      position: relative;
      min-width: 0;
    }
    .snow-surface-wrap > .snow-cap {
      position: absolute;
      top: -15px;
      left: var(--snow-cap-inset, 24px);
      right: var(--snow-cap-inset, 24px);
      height: 36px;
      display: block;
      overflow: visible;
      pointer-events: none;
      user-select: none;
      -webkit-user-select: none;
      z-index: 20;
      filter: drop-shadow(0 4px 5px rgba(0, 0, 0, 0.35));
      transition: transform .45s var(--ease, ease);
      transform-origin: center calc(15px + var(--snow-surface-height, 60px) / 2);
    }
    .snow-surface-wrap > .snow-cap svg {
      width: 100%;
      height: 100%;
      display: block;
      overflow: visible;
      pointer-events: none;
    }
    .snow-surface-wrap:has(> .snow-surface-target:hover) > .snow-cap {
      transform: translateY(-2px);
    }
    .snow-surface-wrap:has(> .snow-surface-target:active) > .snow-cap {
      transform: none;
    }
  `;
  document.head.appendChild(snowStyle);

  // Same illustrated snow cap used on the existing CTA buttons.
  const snowCapMarkup = `
    <svg viewBox="0 0 240 40" preserveAspectRatio="none" aria-hidden="true" focusable="false">
      <path
        d="M4,16 C4,10 16,5 32,6 C48,7 56,11 72,9 C90,6 104,3 124,6 C142,9 156,4 176,5 C194,6 206,10 220,8 C230,7 236,11 236,16 C236,20 228,20 220,20 C215,20 214,32 208,32 C202,32 201,20 196,20 C190,20 189,26 186,26 C183,26 182,20 176,20 C160,20 142,22 128,21 C122,21 121,28 117,28 C113,28 112,21 106,21 C88,21 72,20 58,21 C55,21 54,30 50,30 C46,30 44,21 38,21 C28,21 26,25 22,25 C18,25 16,20 4,18 Z"
        fill="#c6e0fc"
      />
      <path
        d="M4,15 C4,9 16,4 32,5 C48,6 56,10 72,8 C90,5 104,2 124,5 C142,8 156,3 176,4 C194,5 206,9 220,7 C230,6 236,10 236,15 C236,17.5 228,17.5 220,17.5 C215,17.5 213.5,29 208,29 C202.5,29 201,17.5 196,17.5 C190,17.5 189,23 186,23 C183,23 182,17.5 176,17.5 C160,17.5 142,19.5 128,18.5 C122,18.5 120.5,25 117,25 C113.5,25 112,18.5 106,18.5 C88,18.5 72,17.5 58,18.5 C55,18.5 54,27 50,27 C46,27 44,18.5 38,18.5 C28,18.5 26,22 22,22 C18,22 16,18 4,16 Z"
        fill="#ffffff"
      />
      <circle cx="38" cy="11" r="1" fill="#d8eafe" />
      <circle cx="112" cy="9" r="0.9" fill="#d8eafe" />
      <circle cx="172" cy="10" r="1" fill="#d8eafe" />
      <circle cx="210" cy="12" r="0.8" fill="#d8eafe" />
    </svg>
  `;

  function attachSnowSurface(target) {
    if (!(target instanceof HTMLElement)) return;

    // The audience section styles every descendant span via ".who span".
    // Use a div for only those snow caps so they do not inherit the pill's own border,
    // padding, background and radius a second time.
    const isAudiencePill = target.matches("#who > span") || target.dataset.lmSnowAudience === "true";
    if (isAudiencePill) target.dataset.lmSnowAudience = "true";

    let wrapper = target.parentElement?.classList.contains("snow-surface-wrap")
      ? target.parentElement
      : null;

    if (!wrapper) {
      const rect = target.getBoundingClientRect();
      if (rect.width < 48 || rect.height < 28) return;

      const parent = target.parentElement;
      const parentWidth = parent ? parent.clientWidth : 0;
      const computed = window.getComputedStyle(target);
      const borderRadius = parseFloat(computed.borderTopLeftRadius) || 0;
      const isField = target.matches("#inquiry input, #inquiry textarea, #inquiry .gsel-btn");
      const isContactCard = target.matches(".contact-info a.line.num");
      const isPill = target.matches(".btn, .tagline, #who > span");
      const isRoundedSurface = borderRadius >= 8;

      if (!isPill && !isField && !isContactCard) return;
      if (!isField && !isContactCard && !isRoundedSurface) return;

      const fillsParent = isField || isContactCard ||
        (parentWidth > 0 && rect.width >= parentWidth - 2);

      wrapper = document.createElement("div");
      wrapper.className = "snow-surface-wrap";
      if (fillsParent) wrapper.classList.add("snow-surface-wrap--wide");

      target.parentNode.insertBefore(wrapper, target);
      wrapper.appendChild(target);
      target.classList.add("snow-surface-target");
    }

    let snowCap = wrapper.querySelector(":scope > .snow-cap");
    if (!snowCap) {
      snowCap = document.createElement(isAudiencePill ? "div" : "span");
      snowCap.className = "snow-cap";
      snowCap.setAttribute("aria-hidden", "true");
      snowCap.innerHTML = snowCapMarkup;
      wrapper.appendChild(snowCap);
    }

    function sizeSnowCap() {
      const width = target.offsetWidth;
      const height = target.offsetHeight;
      if (!width || !height) return;

      const computed = window.getComputedStyle(target);
      const rawRadius = parseFloat(computed.borderTopLeftRadius) || height / 2;
      const radius = Math.min(rawRadius, height / 2, width / 2);
      const inset = Math.min(width * 0.3, Math.max(13, radius + 1.5));

      wrapper.style.setProperty("--snow-cap-inset", `${inset.toFixed(2)}px`);
      wrapper.style.setProperty("--snow-surface-height", `${height}px`);
    }

    sizeSnowCap();

    if ("ResizeObserver" in window && !wrapper.__lmSnowResizeObserver) {
      const observer = new ResizeObserver(sizeSnowCap);
      observer.observe(target);
      wrapper.__lmSnowResizeObserver = observer;
    }
  }

  function mountSnowSurfaces(root = document) {
    if (root instanceof Element && root.matches(snowSurfaceSelector)) attachSnowSurface(root);
    root.querySelectorAll?.(snowSurfaceSelector).forEach(attachSnowSurface);
  }

  mountSnowSurfaces();

  // Observe dynamic audience pills, custom selects and contact-number cards.
  const snowSurfaceMutationObserver = new MutationObserver(records => {
    for (const record of records) {
      for (const node of record.addedNodes) {
        if (node.nodeType === Node.ELEMENT_NODE) mountSnowSurfaces(node);
      }
    }
  });
  snowSurfaceMutationObserver.observe(document.body, { childList: true, subtree: true });

  let expiryTimer = 0;
  let seasonalSnowDisabled = false;

  function disableSeasonalSnow() {
    if (seasonalSnowDisabled) return;
    seasonalSnowDisabled = true;

    stop();
    if (expiryTimer) window.clearTimeout(expiryTimer);
    snowSurfaceMutationObserver.disconnect();

    document.querySelectorAll(".snow-surface-wrap").forEach(wrapper => {
      wrapper.__lmSnowResizeObserver?.disconnect();
      const target = wrapper.querySelector(":scope > .snow-surface-target");
      if (target && wrapper.parentNode) {
        target.classList.remove("snow-surface-target");
        wrapper.parentNode.insertBefore(target, wrapper);
      }
      wrapper.remove();
    });

    snowStyle.remove();
    canvas.remove();
    window.removeEventListener("resize", resize);
    window.removeEventListener("resize", syncFallingSnowForDevice);
    window.removeEventListener("focus", checkSnowExpiry);
    window.removeEventListener("pageshow", checkSnowExpiry);
    document.removeEventListener("visibilitychange", checkSnowExpiry);
    coarsePointer.removeEventListener?.("change", resize);
    coarsePointer.removeEventListener?.("change", syncFallingSnowForDevice);
    smallScreen.removeEventListener?.("change", syncFallingSnowForDevice);
    reducedMotion.removeEventListener?.("change", updateMotionPreference);
    if (!coarsePointer.removeEventListener) {
      coarsePointer.removeListener(resize);
      coarsePointer.removeListener(syncFallingSnowForDevice);
    }
    if (!reducedMotion.removeEventListener) reducedMotion.removeListener(updateMotionPreference);
  }

  function checkSnowExpiry() {
    if (Date.now() >= SNOW_EXPIRY_AT_UTC) {
      disableSeasonalSnow();
      return;
    }
    if (expiryTimer) window.clearTimeout(expiryTimer);
    expiryTimer = window.setTimeout(
      checkSnowExpiry,
      Math.max(1, SNOW_EXPIRY_AT_UTC - Date.now())
    );
  }

  function draw(now) {
    if (Date.now() >= SNOW_EXPIRY_AT_UTC) {
      disableSeasonalSnow();
      return;
    }
    if (!running || document.hidden || reducedMotion.matches) {
      stop();
      return;
    }

    const delta = lastTime ? Math.min((now - lastTime) / 1000, 0.05) : 0;
    lastTime = now;
    elapsed += delta;

    context.clearRect(0, 0, width, height);
    context.fillStyle = "#f4f8ff";
    context.shadowColor = "rgba(215, 232, 255, 0.22)";
    context.shadowBlur = 3;

    const wind = Math.sin(elapsed * 0.18) * SETTINGS.windStrength;

    for (const flake of flakes) {
      const sway = Math.sin(elapsed * flake.swayFrequency + flake.phase) * flake.sway;
      flake.x += (wind + sway) * delta;
      flake.y += flake.fallSpeed * SETTINGS.speedMultiplier * delta;

      if (flake.y - flake.radius > height) {
        flake.y = -flake.radius - randomBetween(2, 36);
        flake.x = randomBetween(-12, width + 12);
      }
      if (flake.x < -18) flake.x = width + 12;
      else if (flake.x > width + 18) flake.x = -12;

      context.globalAlpha = flake.opacity;
      context.beginPath();
      context.arc(flake.x, flake.y, flake.radius, 0, Math.PI * 2);
      context.fill();
    }

    context.globalAlpha = 1;
    context.shadowBlur = 0;


    frameId = window.requestAnimationFrame(draw);
  }

  function start() {
    if (running || reducedMotion.matches || document.hidden) return;
    running = true;
    lastTime = 0;
    frameId = window.requestAnimationFrame(draw);
  }

  function stop() {
    running = false;
    if (frameId) window.cancelAnimationFrame(frameId);
    frameId = 0;
    lastTime = 0;
    context.clearRect(0, 0, width, height);

  }

  function updateMotionPreference() {
    if (Date.now() >= SNOW_EXPIRY_AT_UTC) {
      disableSeasonalSnow();
      return;
    }
    if (coarsePointer.matches || smallScreen.matches || reducedMotion.matches) stop();
    else start();
  }

  resize();
  syncFallingSnowForDevice();
  checkSnowExpiry();

  window.addEventListener("resize", resize, { passive: true });
  window.addEventListener("resize", syncFallingSnowForDevice, { passive: true });
  coarsePointer.addEventListener?.("change", resize);
  coarsePointer.addEventListener?.("change", syncFallingSnowForDevice);
  smallScreen.addEventListener?.("change", syncFallingSnowForDevice);
  document.addEventListener("visibilitychange", updateMotionPreference);
  document.addEventListener("visibilitychange", checkSnowExpiry);
  window.addEventListener("focus", checkSnowExpiry);
  window.addEventListener("pageshow", checkSnowExpiry);
  reducedMotion.addEventListener?.("change", updateMotionPreference);

  // Older Safari versions use the legacy MediaQueryList listener API.
  if (!coarsePointer.addEventListener) coarsePointer.addListener(resize);
  if (!reducedMotion.addEventListener) reducedMotion.addListener(updateMotionPreference);
})();
