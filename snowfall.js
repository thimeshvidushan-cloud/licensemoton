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

  }

  // Inline SVG snow caps attached directly to each pill button.
  // The SVG is regenerated from the button's measured dimensions, so the cap
  // follows rounded shoulders and remains attached during scroll/hover/resize.
  const buttonSnowSelector = ".btn";
  const buttonSnowNamespace = "http://www.w3.org/2000/svg";
  const buttonSnowObservers = new WeakMap();
  let snowGradientId = 0;

  function svgNode(name, attributes = {}) {
    const node = document.createElementNS(buttonSnowNamespace, name);
    for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, String(value));
    return node;
  }

  function buttonSnowPath(width, height, radius, seed) {
    const inset = Math.min(1.25, width * 0.012);
    const r = Math.max(3, Math.min(radius, height / 2, width / 2));
    const shoulderY = (x) => {
      const dx = Math.max(0, r - x);
      return r - Math.sqrt(Math.max(0, r * r - dx * dx));
    };

    const leftY = shoulderY(inset) + 0.45;
    const rightY = shoulderY(inset) + 0.45;
    const flatLeft = r;
    const flatRight = width - r;
    const flatWidth = Math.max(1, flatRight - flatLeft);
    const baseY = Math.min(6.8, Math.max(5.1, height * 0.115));
    const availableHeight = Math.max(1, height - baseY);
    const dripDepths = flatWidth > 190
      ? [6.2, 5.0, 5.4, 6.8]
      : flatWidth > 105
        ? [5.5, 6.6]
        : [5.8];
    const dripFractions = dripDepths.length === 4
      ? [0.14, 0.37, 0.65, 0.88]
      : dripDepths.length === 2
        ? [0.34, 0.73]
        : [0.56];

    let d = `M ${inset.toFixed(2)} ${leftY.toFixed(2)}`;
    d += ` C ${(inset + 4).toFixed(2)} ${(leftY - 1.0).toFixed(2)}, ${(flatLeft - 9).toFixed(2)} 1.7, ${flatLeft.toFixed(2)} 1.35`;

    // Soft puffy top edge. The curve count adapts to the actual flat part of the pill.
    const puffs = Math.max(2, Math.min(7, Math.round(flatWidth / 58)));
    const step = flatWidth / puffs;
    for (let i = 0; i < puffs; i++) {
      const x0 = flatLeft + step * i;
      const x1 = x0 + step;
      const peakY = 0.25 + (Math.sin(seed * 17 + i * 2.1) + 1) * 0.32;
      const valleyY = 1.0 + (Math.sin(seed * 9 + i * 1.7) + 1) * 0.48;
      d += ` C ${(x0 + step * 0.2).toFixed(2)} ${(peakY + 0.35).toFixed(2)}, ${(x0 + step * 0.32).toFixed(2)} ${peakY.toFixed(2)}, ${(x0 + step * 0.52).toFixed(2)} ${(peakY + 0.18).toFixed(2)}`;
      d += ` C ${(x0 + step * 0.72).toFixed(2)} ${(valleyY + 0.8).toFixed(2)}, ${(x1 - step * 0.12).toFixed(2)} ${(valleyY - 0.2).toFixed(2)}, ${x1.toFixed(2)} 1.35`;
    }

    d += ` C ${(flatRight + 9).toFixed(2)} 1.7, ${(width - inset - 4).toFixed(2)} ${(rightY - 1.0).toFixed(2)}, ${(width - inset).toFixed(2)} ${rightY.toFixed(2)}`;

    // Follow the right pill shoulder down, then form a softly scalloped underside.
    d += ` C ${(width - inset + 0.2).toFixed(2)} ${(rightY + 2.5).toFixed(2)}, ${(flatRight + 8).toFixed(2)} ${(baseY - 0.15).toFixed(2)}, ${(flatRight - 1).toFixed(2)} ${baseY.toFixed(2)}`;

    for (let i = dripFractions.length - 1; i >= 0; i--) {
      const cx = flatLeft + flatWidth * dripFractions[i];
      const depth = Math.min(dripDepths[i], availableHeight * 0.29);
      const spread = Math.min(5.6, Math.max(3.8, flatWidth * 0.022));
      d += ` L ${(cx + spread).toFixed(2)} ${baseY.toFixed(2)}`;
      d += ` C ${(cx + spread * 0.55).toFixed(2)} ${baseY.toFixed(2)}, ${(cx + 1.9).toFixed(2)} ${(baseY + 1.2).toFixed(2)}, ${(cx + 1.25).toFixed(2)} ${(baseY + depth * 0.68).toFixed(2)}`;
      d += ` C ${(cx + 0.8).toFixed(2)} ${(baseY + depth + 0.8).toFixed(2)}, ${(cx - 0.9).toFixed(2)} ${(baseY + depth + 0.8).toFixed(2)}, ${(cx - 1.45).toFixed(2)} ${(baseY + depth * 0.68).toFixed(2)}`;
      d += ` C ${(cx - 2.0).toFixed(2)} ${(baseY + 1.1).toFixed(2)}, ${(cx - spread * 0.5).toFixed(2)} ${baseY.toFixed(2)}, ${(cx - spread).toFixed(2)} ${baseY.toFixed(2)}`;
    }

    d += ` L ${(flatLeft + 1).toFixed(2)} ${baseY.toFixed(2)}`;
    d += ` C ${(flatLeft - 8).toFixed(2)} ${(baseY - 0.15).toFixed(2)}, ${(inset - 0.2).toFixed(2)} ${(leftY + 2.5).toFixed(2)}, ${inset.toFixed(2)} ${leftY.toFixed(2)} Z`;

    return { d, height: Math.max(leftY, rightY, baseY + Math.max(...dripDepths)) + 1.5 };
  }

  function updateButtonSnow(button, svg) {
    if (!button.isConnected) return;

    const rect = button.getBoundingClientRect();
    if (rect.width < 36 || rect.height < 30) {
      svg.style.display = "none";
      return;
    }

    const computed = window.getComputedStyle(button);
    const rawRadius = parseFloat(computed.borderTopLeftRadius) || rect.height / 2;
    const radius = Math.min(rawRadius, rect.height / 2, rect.width / 2);
    const seed = (rect.width * 0.017 + rect.height * 0.031 + radius * 0.013) % 1;
    const shape = buttonSnowPath(rect.width, rect.height, radius, seed);
    const id = `lm-snow-${++snowGradientId}`;

    svg.setAttribute("viewBox", `0 0 ${rect.width.toFixed(2)} ${shape.height.toFixed(2)}`);
    svg.setAttribute("width", rect.width.toFixed(2));
    svg.setAttribute("height", shape.height.toFixed(2));
    svg.style.height = `${shape.height.toFixed(2)}px`;
    svg.style.display = "";

    // Each cap has its own inline gradients; no external SVG or CSS assets are needed.
    svg.innerHTML = `
      <defs>
        <linearGradient id="${id}-snow" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#ffffff"/>
          <stop offset="42%" stop-color="#fbfdff"/>
          <stop offset="76%" stop-color="#e7f1ff"/>
          <stop offset="100%" stop-color="#d7e9ff"/>
        </linearGradient>
        <linearGradient id="${id}-ice" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#d7e9ff" stop-opacity="0.08"/>
          <stop offset="52%" stop-color="#d7e9ff" stop-opacity="0.58"/>
          <stop offset="100%" stop-color="#a9c9ef" stop-opacity="0.94"/>
        </linearGradient>
        <linearGradient id="${id}-shine" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#ffffff" stop-opacity="0.96"/>
          <stop offset="100%" stop-color="#ffffff" stop-opacity="0"/>
        </linearGradient>
      </defs>
      <path d="${shape.d}" transform="translate(0 1.15)" fill="#a9c9ef" opacity="0.72"/>
      <path d="${shape.d}" fill="url(#${id}-snow)" stroke="#eaf4ff" stroke-width="0.55" stroke-linejoin="round"/>
      <path d="${shape.d}" fill="url(#${id}-ice)" opacity="0.56"/>
      <path d="${shape.d}" fill="none" stroke="url(#${id}-shine)" stroke-width="1.05" stroke-linecap="round" opacity="0.9"/>
      <g fill="#ffffff" opacity="0.72">
        <circle cx="${(rect.width * 0.17).toFixed(2)}" cy="1.8" r="0.62"/>
        <circle cx="${(rect.width * 0.31).toFixed(2)}" cy="1.15" r="0.42"/>
        <circle cx="${(rect.width * 0.57).toFixed(2)}" cy="1.75" r="0.5"/>
        <circle cx="${(rect.width * 0.79).toFixed(2)}" cy="1.3" r="0.44"/>
        <circle cx="${(rect.width * 0.9).toFixed(2)}" cy="2.0" r="0.58"/>
      </g>
    `;

    // Keep the cap entirely inside the pill's horizontal contour.
    svg.style.left = "0";
    svg.style.top = "0";
  }

  function attachButtonSnow(button) {
    if (!(button instanceof HTMLElement) || button.querySelector(":scope > svg[data-lm-snow-cap]")) return;

    const style = window.getComputedStyle(button);
    if (style.position === "static") button.style.position = "relative";

    const svg = svgNode("svg", {
      "data-lm-snow-cap": "true",
      "aria-hidden": "true",
      "focusable": "false",
      "preserveAspectRatio": "none"
    });
    svg.style.cssText = [
      "position:absolute",
      "left:0",
      "top:0",
      "width:100%",
      "height:18px",
      "display:block",
      "overflow:visible",
      "pointer-events:none",
      "user-select:none",
      "-webkit-user-select:none",
      "z-index:2",
      "filter:drop-shadow(0 1.5px 1.35px rgba(22,42,68,.27))"
    ].join(";");

    // Insert before label/icon nodes. The snow occupies only the upper button edge.
    button.insertBefore(svg, button.firstChild);
    updateButtonSnow(button, svg);

    if ("ResizeObserver" in window) {
      const observer = new ResizeObserver(() => updateButtonSnow(button, svg));
      observer.observe(button);
      buttonSnowObservers.set(button, observer);
    }
  }

  function mountButtonSnowCaps(root = document) {
    if (root instanceof Element && root.matches(buttonSnowSelector)) attachButtonSnow(root);
    root.querySelectorAll?.(buttonSnowSelector).forEach(attachButtonSnow);
  }

  mountButtonSnowCaps();

  // Catch buttons created later by the site's existing dynamic UI.
  const buttonSnowMutationObserver = new MutationObserver((records) => {
    for (const record of records) {
      for (const node of record.addedNodes) {
        if (node.nodeType === Node.ELEMENT_NODE) mountButtonSnowCaps(node);
      }
    }
  });
  buttonSnowMutationObserver.observe(document.body, { childList: true, subtree: true });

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
