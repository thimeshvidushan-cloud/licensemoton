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

  // Static 3D snow caps on visual CTA buttons only.
  // Their screen position is re-read every frame, so each cap stays attached
  // to its button during scrolling, resizing and hover transforms.
  const buttonSnowSelector = ".btn";
  const buttonSnowCache = new WeakMap();

  function isButtonVisible(element) {
    if (!element.isConnected) return false;
    if (element.closest("[hidden], [aria-hidden=\"true\"]")) return false;

    for (let node = element; node && node !== document.documentElement; node = node.parentElement) {
      const style = window.getComputedStyle(node);
      if (style.display === "none" || style.visibility === "hidden" || Number(style.opacity) < 0.035) {
        return false;
      }
    }
    return true;
  }

  function makeButtonSnowProfile(element, width, height, radius) {
    const cached = buttonSnowCache.get(element);
    if (cached && Math.abs(cached.width - width) < 1.5 && Math.abs(cached.height - height) < 1.5) {
      return cached;
    }

    const seed = ((width * 17 + height * 31 + radius * 13) % 997) / 997;
    const profile = {
      width,
      height,
      radius,
      seed,
      // Match the cap to the button's real height; keep the snow above the label area.
      overhang: Math.min(3.2, Math.max(2.1, height * 0.055)),
      bodyDepth: Math.min(7.6, Math.max(5.2, height * 0.145)),
      dripDepth: Math.min(10.5, Math.max(7.2, height * 0.205))
    };
    buttonSnowCache.set(element, profile);
    return profile;
  }

  function traceButtonSnow(ctx, x, top, width, profile, lower = false) {
    const { overhang, bodyDepth, dripDepth, radius, seed } = profile;
    const left = x - 2.4;
    const right = x + width + 2.4;
    const edgeY = top + 0.8;
    const endRadius = Math.min(Math.max(5, radius * 0.48), width * 0.16);
    const depthScale = lower ? 0.72 : 1;
    const moundDepth = overhang * 1.6 * depthScale;
    const body = bodyDepth * depthScale;
    const drip = dripDepth * depthScale;

    ctx.beginPath();
    ctx.moveTo(left + endRadius, edgeY - overhang * 0.28);

    // Soft, uneven snow mounds across the top edge.
    const moundCount = Math.max(4, Math.min(10, Math.round(width / 42)));
    const span = (right - left - endRadius * 2) / moundCount;
    for (let i = 0; i < moundCount; i++) {
      const x0 = left + endRadius + span * i;
      const x1 = x0 + span;
      const variation = Math.sin(seed * 19 + i * 2.37);
      const peak = edgeY - moundDepth * (0.72 + 0.22 * variation);
      ctx.bezierCurveTo(
        x0 + span * 0.16, peak - overhang * 0.18,
        x0 + span * 0.63, peak + overhang * 0.22,
        x1, edgeY - overhang * (0.18 + 0.1 * Math.sin(i * 1.8 + seed))
      );
    }

    // Soft overhanging lip at the right corner.
    ctx.quadraticCurveTo(right + 1.8, edgeY - 0.1, right + 1.4, edgeY + body * 0.45);

    // A few rounded icicle-like drips under the lip, scaled to button width.
    const dripFractions = width > 270 ? [0.82, 0.58, 0.29] : width > 135 ? [0.72, 0.32] : [0.56];
    for (const fraction of dripFractions) {
      const cx = x + width * fraction;
      const d = drip * (0.72 + 0.13 * Math.sin(seed * 11 + fraction * 17));
      ctx.quadraticCurveTo(cx + 4.4, edgeY + body * 0.35, cx + 2.2, edgeY + body * 0.68);
      ctx.bezierCurveTo(cx + 1.0, edgeY + d * 0.55, cx + 1.3, edgeY + d * 0.94, cx, edgeY + d);
      ctx.bezierCurveTo(cx - 1.8, edgeY + d * 0.94, cx - 1.2, edgeY + body * 0.76, cx - 3.0, edgeY + body * 0.48);
    }

    ctx.quadraticCurveTo(left - 1.8, edgeY + body * 0.52, left - 1.7, edgeY + body * 0.08);
    ctx.quadraticCurveTo(left - 1.2, edgeY - 0.8, left + endRadius, edgeY - overhang * 0.28);
    ctx.closePath();
  }

  function drawButtonSnowCaps() {
    const buttons = document.querySelectorAll(buttonSnowSelector);
    for (const button of buttons) {
      if (!isButtonVisible(button)) continue;

      const rect = button.getBoundingClientRect();
      if (rect.width < 34 || rect.height < 30) continue;
      if (rect.bottom < -14 || rect.top > height + 14 || rect.right < -8 || rect.left > width + 8) continue;

      const computed = window.getComputedStyle(button);
      const parsedRadius = parseFloat(computed.borderTopLeftRadius) || rect.height * 0.5;
      const profile = makeButtonSnowProfile(button, rect.width, rect.height, parsedRadius);
      const x = rect.left;
      const top = rect.top;

      context.save();

      // Cool shaded underside gives the snow a small raised, 3D edge.
      context.shadowColor = "rgba(167, 194, 226, 0.34)";
      context.shadowBlur = 3;
      context.shadowOffsetY = 1.4;
      traceButtonSnow(context, x, top + 0.8, rect.width, profile, true);
      const underside = context.createLinearGradient(0, top, 0, top + profile.dripDepth + 2);
      underside.addColorStop(0, "rgba(226, 238, 252, 0.96)");
      underside.addColorStop(0.72, "rgba(185, 208, 235, 0.9)");
      underside.addColorStop(1, "rgba(143, 174, 211, 0.34)");
      context.fillStyle = underside;
      context.fill();

      // Clean white upper surface with a cool blue shaded lower edge.
      context.shadowColor = "rgba(226, 239, 255, 0.28)";
      context.shadowBlur = 2.2;
      context.shadowOffsetY = 0;
      traceButtonSnow(context, x, top, rect.width, profile, false);
      const snowFill = context.createLinearGradient(0, top - profile.overhang, 0, top + profile.dripDepth + 1);
      snowFill.addColorStop(0, "#ffffff");
      snowFill.addColorStop(0.38, "#f7fbff");
      snowFill.addColorStop(0.76, "#e5effb");
      snowFill.addColorStop(1, "#c9daee");
      context.fillStyle = snowFill;
      context.fill();

      // Fine icy highlight along the front edge; no flakes are drawn over button text.
      context.shadowBlur = 0;
      context.strokeStyle = "rgba(255, 255, 255, 0.72)";
      context.lineWidth = 0.65;
      traceButtonSnow(context, x, top - 0.35, rect.width, profile, false);
      context.stroke();

      context.restore();
    }

    context.globalAlpha = 1;
    context.shadowBlur = 0;
    context.shadowOffsetY = 0;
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

    drawButtonSnowCaps();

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
    if (reducedMotion.matches) stop();
    else start();
  }

  resize();
  updateMotionPreference();

  window.addEventListener("resize", resize, { passive: true });
  coarsePointer.addEventListener?.("change", resize);
  document.addEventListener("visibilitychange", updateMotionPreference);
  reducedMotion.addEventListener?.("change", updateMotionPreference);

  // Older Safari versions use the legacy MediaQueryList listener API.
  if (!coarsePointer.addEventListener) coarsePointer.addListener(resize);
  if (!reducedMotion.addEventListener) reducedMotion.addListener(updateMotionPreference);
})();
