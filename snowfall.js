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
    // Keep the cap on the true flat top segment. For full pills, inset by
    // the effective corner radius plus a small safety margin.
    const effectiveRadius = Math.min(radius, height / 2, width / 2);
    const inset = Math.min(
      width * 0.32,
      Math.max(12, effectiveRadius + 1.4)
    );
    const startX = inset;
    const endX = width - inset;
    const flatWidth = Math.max(0, endX - startX);

    // Very short pills have no useful flat shoulder-to-shoulder span.
    if (flatWidth < 24) return { d: "", height: 0 };

    const baseY = Math.min(5.8, Math.max(4.6, height * 0.105));
    const topY = 0.35;

    // The two ends are rounded mounds that finish on the same horizontal
    // baseline. They never travel down the curved pill shoulders.
    const endRound = Math.min(5.6, Math.max(3.6, flatWidth * 0.075));
    let d = `M ${(startX + endRound).toFixed(2)} ${baseY.toFixed(2)}`;
    d += ` C ${(startX + 1.2).toFixed(2)} ${(baseY - 0.15).toFixed(2)}, ${(startX - 0.6).toFixed(2)} ${(baseY - 2.1).toFixed(2)}, ${(startX + 1.9).toFixed(2)} ${(baseY - 3.45).toFixed(2)}`;
    d += ` C ${(startX + 4.1).toFixed(2)} ${(topY - 0.1).toFixed(2)}, ${(startX + 7.0).toFixed(2)} ${(topY + 0.3).toFixed(2)}, ${(startX + endRound + 2.4).toFixed(2)} ${(topY + 0.7).toFixed(2)}`;

    // A soft, puffed top silhouette made from broad cubic curves.
    const puffs = Math.max(2, Math.min(6, Math.round(flatWidth / 62)));
    const puffStart = startX + endRound + 2.4;
    const puffEnd = endX - endRound - 2.4;
    const puffSpan = Math.max(1, puffEnd - puffStart);
    const step = puffSpan / puffs;

    for (let i = 0; i < puffs; i++) {
      const x0 = puffStart + step * i;
      const x1 = x0 + step;
      const lift = 0.12 + (Math.sin(seed * 17 + i * 2.05) + 1) * 0.24;
      const dip = 1.0 + (Math.sin(seed * 9 + i * 1.63) + 1) * 0.35;
      d += ` C ${(x0 + step * 0.18).toFixed(2)} ${(topY - 0.05 - lift).toFixed(2)}, ${(x0 + step * 0.36).toFixed(2)} ${(topY - 0.1 - lift).toFixed(2)}, ${(x0 + step * 0.55).toFixed(2)} ${(topY + 0.12).toFixed(2)}`;
      d += ` C ${(x0 + step * 0.77).toFixed(2)} ${(topY + dip).toFixed(2)}, ${(x1 - step * 0.13).toFixed(2)} ${(topY + dip * 0.42).toFixed(2)}, ${x1.toFixed(2)} ${(topY + 0.55).toFixed(2)}`;
    }

    d += ` C ${(endX - endRound - 0.8).toFixed(2)} ${(topY + 0.45).toFixed(2)}, ${(endX - 3.0).toFixed(2)} ${(topY - 0.1).toFixed(2)}, ${(endX - 1.8).toFixed(2)} ${(baseY - 3.45).toFixed(2)}`;
    d += ` C ${(endX + 0.6).toFixed(2)} ${(baseY - 2.1).toFixed(2)}, ${(endX - 1.2).toFixed(2)} ${(baseY - 0.15).toFixed(2)}, ${(endX - endRound).toFixed(2)} ${baseY.toFixed(2)}`;

    // Rounded U-shaped melting droplets: broad shoulders, curved bottoms,
    // and no pointed tips. Keep them shallow so the label stays clear.
    const dripSpecs = flatWidth > 230
      ? [
          { at: 0.22, width: 5.8, depth: 2.8 },
          { at: 0.49, width: 6.8, depth: 3.7 },
          { at: 0.76, width: 5.6, depth: 2.9 }
        ]
      : flatWidth > 115
        ? [
            { at: 0.34, width: 5.8, depth: 3.0 },
            { at: 0.72, width: 5.4, depth: 2.7 }
          ]
        : [{ at: 0.54, width: 5.2, depth: 2.6 }];

    for (let i = dripSpecs.length - 1; i >= 0; i--) {
      const drip = dripSpecs[i];
      const cx = startX + flatWidth * drip.at;
      const half = drip.width / 2;
      const depth = Math.min(drip.depth, Math.max(1.8, height * 0.085));

      d += ` L ${(cx + half).toFixed(2)} ${baseY.toFixed(2)}`;
      d += ` C ${(cx + half * 0.48).toFixed(2)} ${baseY.toFixed(2)}, ${(cx + half * 0.62).toFixed(2)} ${(baseY + depth * 0.82).toFixed(2)}, ${cx.toFixed(2)} ${(baseY + depth).toFixed(2)}`;
      d += ` C ${(cx - half * 0.62).toFixed(2)} ${(baseY + depth * 0.82).toFixed(2)}, ${(cx - half * 0.48).toFixed(2)} ${baseY.toFixed(2)}, ${(cx - half).toFixed(2)} ${baseY.toFixed(2)}`;
    }

    d += ` L ${(startX + endRound).toFixed(2)} ${baseY.toFixed(2)} Z`;

    return {
      d,
      height: baseY + Math.max(3.7, ...dripSpecs.map(drip => drip.depth)) + 1.1
    };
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
          <stop offset="100%" stop-color="#d0e4fc"/>
        </linearGradient>
        <linearGradient id="${id}-ice" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#d0e4fc" stop-opacity="0.08"/>
          <stop offset="52%" stop-color="#d0e4fc" stop-opacity="0.58"/>
          <stop offset="100%" stop-color="#b8d7fa" stop-opacity="0.94"/>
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
