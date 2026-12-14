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

    measureSnowCaps(performance.now(), true);
  }

  // Small, slowly building snow caps on selected UI surfaces from the supplied references.
  // These are drawn on the existing transparent canvas, so no page elements are moved or restyled.
  const snowCapSelectors = [
    ".tagline",
    ".nav-cta",
    ".ctas .btn",
    ".member .tilt",
    ".member .chip",
    ".contact-info .num-list > a",
    ".contact-info #mail-line",
    ".f-links a",
    ".socials a"
  ];

  let snowCaps = [];
  let lastSnowCapMeasure = 0;

  function measureSnowCaps(now = performance.now(), force = false) {
    if (!force && now - lastSnowCapMeasure < 700) return;
    lastSnowCapMeasure = now;

    const previous = new Map(snowCaps.map(cap => [cap.element, cap]));
    const elements = new Set();
    for (const selector of snowCapSelectors) {
      document.querySelectorAll(selector).forEach(element => elements.add(element));
    }

    snowCaps = [];
    for (const element of elements) {
      const rect = element.getBoundingClientRect();
      if (rect.width < 18 || rect.height < 12) continue;
      if (rect.bottom < -8 || rect.top > height + 8 || rect.right < 0 || rect.left > width) continue;

      const oldCap = previous.get(element);
      const isCard = element.matches(".member .tilt");
      const isSmall = element.matches(".member .chip, .f-links a, .socials a, .nav-cta");
      const radiusValue = parseFloat(getComputedStyle(element).borderTopLeftRadius) || (isCard ? 14 : 8);

      snowCaps.push({
        element,
        x: rect.left,
        y: rect.top,
        width: rect.width,
        height: rect.height,
        radius: Math.min(radiusValue, rect.height * 0.22, rect.width * 0.18),
        targetHeight: isCard ? 4.4 : isSmall ? 2.5 : 3.5,
        build: oldCap ? oldCap.build : 0,
        seed: oldCap ? oldCap.seed : Math.sin((snowCaps.length + 1) * 91.73) * 10000
      });
    }
  }

  function drawSnowCaps(delta) {
    if (!snowCaps.length) return;

    for (const cap of snowCaps) {
      if (cap.y + cap.height < 0 || cap.y > height || cap.x + cap.width < 0 || cap.x > width) continue;

      // Let the snow gather gradually rather than appearing as a hard white border.
      cap.build = Math.min(1, cap.build + delta * 0.12);
      const capHeight = cap.targetHeight * cap.build;
      if (capHeight < 0.65) continue;

      const x = cap.x;
      const y = cap.y + 0.25;
      const w = cap.width;
      const r = Math.min(cap.radius, w * 0.12);
      const edgeInset = Math.min(2.5, w * 0.012);

      context.save();

      // Clip the snow to the actual rounded surface, keeping it away from labels and icons.
      context.beginPath();
      context.moveTo(x + r, y);
      context.lineTo(x + w - r, y);
      context.quadraticCurveTo(x + w, y, x + w, y + r);
      context.lineTo(x + w, y + cap.height - r);
      context.quadraticCurveTo(x + w, y + cap.height, x + w - r, y + cap.height);
      context.lineTo(x + r, y + cap.height);
      context.quadraticCurveTo(x, y + cap.height, x, y + cap.height - r);
      context.lineTo(x, y + r);
      context.quadraticCurveTo(x, y, x + r, y);
      context.closePath();
      context.clip();

      const gradient = context.createLinearGradient(0, y, 0, y + capHeight + 1.5);
      gradient.addColorStop(0, "rgba(255,255,255,0.94)");
      gradient.addColorStop(0.45, "rgba(239,246,255,0.82)");
      gradient.addColorStop(1, "rgba(209,225,242,0.18)");

      context.globalAlpha = 0.88;
      context.fillStyle = gradient;
      context.shadowColor = "rgba(222,236,255,0.24)";
      context.shadowBlur = 2;

      const segments = Math.max(5, Math.min(22, Math.round(w / 22)));
      const startX = x + Math.max(r, edgeInset);
      const endX = x + w - Math.max(r, edgeInset);
      const span = Math.max(1, endX - startX);

      context.beginPath();
      context.moveTo(startX, y + capHeight * 0.66);

      for (let i = 1; i <= segments; i++) {
        const px = startX + (span * i) / segments;
        const wave = Math.sin(cap.seed * 0.013 + i * 2.17) * 0.34
          + Math.sin(cap.seed * 0.007 + i * 4.1) * 0.16;
        const py = y + capHeight * (0.4 + wave);
        const previousX = startX + (span * (i - 0.5)) / segments;
        context.quadraticCurveTo(previousX, py - capHeight * 0.18, px, py);
      }

      context.lineTo(endX, y + capHeight + 1.2);
      context.lineTo(startX, y + capHeight + 1.2);
      context.closePath();
      context.fill();

      // A few tiny crystalline flecks make the edge feel soft, not like a solid white stripe.
      context.shadowBlur = 0;
      context.fillStyle = "rgba(255,255,255,0.82)";
      for (let i = 0; i < 3; i++) {
        const amount = (Math.sin(cap.seed + i * 12.31) * 0.5 + 0.5);
        const gx = startX + span * amount;
        const gy = y + 0.35 + (Math.sin(cap.seed * 0.3 + i * 8.2) * 0.5 + 0.5) * Math.max(0.4, capHeight * 0.25);
        context.beginPath();
        context.arc(gx, gy, 0.35 + (i % 2) * 0.2, 0, Math.PI * 2);
        context.fill();
      }

      context.restore();
    }
    context.globalAlpha = 1;
    context.shadowBlur = 0;
  }

  function draw(now) {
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

    measureSnowCaps(now);
    drawSnowCaps(delta);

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
    snowCaps.forEach(cap => { cap.build = 0; });
  }

  function updateMotionPreference() {
    if (reducedMotion.matches) stop();
    else start();
  }

  resize();
  updateMotionPreference();

  window.addEventListener("resize", resize, { passive: true });
  window.addEventListener("scroll", () => measureSnowCaps(performance.now(), true), { passive: true });
  coarsePointer.addEventListener?.("change", resize);
  document.addEventListener("visibilitychange", updateMotionPreference);
  reducedMotion.addEventListener?.("change", updateMotionPreference);

  // Older Safari versions use the legacy MediaQueryList listener API.
  if (!coarsePointer.addEventListener) coarsePointer.addListener(resize);
  if (!reducedMotion.addEventListener) reducedMotion.addListener(updateMotionPreference);
})();
