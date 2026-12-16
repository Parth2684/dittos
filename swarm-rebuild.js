/**
 * DITTOS swarm rebuild: 16 clean SVG cursors swarm from navbar to footer,
 * banking into curved flights, tracing box perimeters, assembling schematic nodes
 * and typing lines in parallel while smoothly auto-scrolling down the page.
 *
 * Click safety (nothing here can ever block a click or a scroll):
 *  - every animation node lives in one overlay (.swarm-layer) with pointer-events: none
 *  - real content is hidden with opacity/clip-path only, never display/visibility/pointer-events
 *  - no scroll lock, no preventDefault, no capture listeners
 *  - user wheel/touch stops auto-scroll immediately; anchor click, Tab, tab hidden, or pagehide resolves everything instantly
 *  - every unit has a watchdog: nothing can stay half-built
 */
(() => {
  "use strict";

  const root = document.documentElement;
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (
    !root.classList.contains("has-build-anim") ||
    reduced ||
    !("IntersectionObserver" in window) ||
    typeof Element.prototype.animate !== "function"
  ) {
    root.classList.remove("has-build-anim");
    return;
  }
  window.__swarmStarted = true;

  if (!window.location.hash) {
    if ("scrollRestoration" in history) history.scrollRestoration = "manual";
    window.scrollTo(0, 0);
  }

  // Keep in sync with the hiding rule in styles.css.
  const UNIT_SELECTOR = [
    ".site-header .brand",
    ".site-header .primary-nav",
    ".site-header .menu-open",
    ".hero .eyebrow",
    ".hero h1",
    ".hero-text",
    ".hero-actions",
    ".hero .status",
    ".hero .schematic",
    ".hero-figure figcaption",
    ".hero-strip",
    ".section-head",
    ".section .eyebrow",
    ".section h2",
    ".section .lede",
    ".build-unit",
    ".contact-copy",
    ".contact .form",
    ".site-footer .footer-grid",
    ".site-footer .footer-statement",
    ".site-footer .footer-bottom",
  ].join(", ");

  const COLORS = [
    "#b7f36b", "#1abcfe", "#f24e1e", "#a259ff",
    "#0acf83", "#ffd24a", "#ff6b81", "#e3e5eb",
    "#b8c6ff", "#f0ad8b", "#7be0a8", "#b48cff",
    "#ff7262", "#ffc700", "#e8467c", "#9747ff",
  ];
  const MAX_PARALLEL = 6;
  const CHARS_PER_SEC = 64;
  const MAX_LINE_MS = 480;
  const UNIT_TIMEOUT = 7000;

  const SVG_NS = "http://www.w3.org/2000/svg";
  const ARROW_PATH = "M3 2 L3 19.5 L7.6 15.2 L10.9 21.5 L13.4 20.2 L10.1 13.9 L16.6 13.4 Z";

  const clamp = (min, max, v) => Math.min(max, Math.max(min, v));
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const cubic = (a, b, c, d, t) => {
    const u = 1 - t;
    return u * u * u * a + 3 * u * u * t * b + 3 * u * t * t * c + t * t * t * d;
  };
  const cubicDeriv = (a, b, c, d, t) => {
    const u = 1 - t;
    return 3 * u * u * (b - a) + 6 * u * t * (c - b) + 3 * t * t * (d - c);
  };
  const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const T = (x, y, deg = 0) =>
    deg
      ? `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) rotate(${deg.toFixed(1)}deg)`
      : `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;

  let layer = null;
  let observer = null;
  let cursors = [];
  let units = [];
  let finished = false;
  let autoScroll = true;
  let lastAutoScrollAt = 0;
  let lastScoutAt = 0;
  let autoScrollTimer = null;

  const mk = (cls, parent) => {
    const node = document.createElement("span");
    node.className = cls;
    (parent || layer).appendChild(node);
    return node;
  };

  const makeCursorEl = (color) => {
    const wrap = mk("unit-cursor");
    const svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    const path = document.createElementNS(SVG_NS, "path");
    path.setAttribute("d", ARROW_PATH);
    path.setAttribute("fill", color);
    path.setAttribute("stroke", "#ffffff");
    path.setAttribute("stroke-width", "1.45");
    path.setAttribute("stroke-linejoin", "round");
    svg.appendChild(path);
    wrap.appendChild(svg);
    return wrap;
  };

  /* ---------- units ---------- */

  const collectUnits = () => {
    const matched = Array.from(document.querySelectorAll(UNIT_SELECTOR));
    const set = new Set(matched);
    const top = matched.filter((el) => {
      for (let p = el.parentElement; p; p = p.parentElement) if (set.has(p)) return false;
      return true;
    });
    return top.map((el) => ({
      el,
      state: "pending", // pending | queued | building | built
      anims: [],
      helpers: [],
      extraCursors: [],
      nested: matched.filter((n) => n !== el && el.contains(n)),
    }));
  };

  const isLeafText = (el) =>
    el.matches("h1, h2, p, .eyebrow, .lede, .hero-text, .status, figcaption, .footer-statement");

  const targetsOf = (el) => {
    if (isLeafText(el)) return [el];
    if (el.matches("svg, .hero-actions, .menu-open")) return [];
    if (el.matches(".site-header .brand, .site-header .primary-nav, .footer-bottom")) {
      return Array.from(el.children);
    }
    if (el.matches(".hero-strip")) {
      return Array.from(el.querySelectorAll(".strip-grid > div > span, .strip-grid > div > p"));
    }
    if (el.matches(".contact-copy")) {
      const list = [];
      for (const child of el.children) {
        if (child.classList.contains("contact-meta")) list.push(...child.querySelectorAll("dt, dd"));
        else list.push(child);
      }
      return list;
    }
    if (el.matches(".form")) return Array.from(el.querySelectorAll(".field, .form-note, .btn"));
    if (el.matches(".footer-grid")) return Array.from(el.querySelectorAll(".footer-brand p, .footer-label, li"));
    const list = [];
    for (const child of el.children) {
      if (child.classList.contains("bracket")) continue;
      if (child.tagName === "UL" || child.classList.contains("step-body")) list.push(...child.children);
      else list.push(child);
    }
    return list;
  };

  const isBoxLike = (el) =>
    el.matches(".service-top, .step-index, .btn, .field, .brand-mark") ||
    Boolean(el.closest(".stack-group > ul"));

  /** Rendered lines of an element, in page coordinates. */
  const segmentsOf = (el, sx, sy) => {
    const er = el.getBoundingClientRect();
    if (er.width < 1 || er.height < 1) return [];
    const elBox = { left: er.left + sx, top: er.top + sy, width: er.width, height: er.height };
    const chars = Math.max(4, (el.textContent || "").trim().length);

    if (isBoxLike(el)) {
      return [{ el, elBox, left: elBox.left, right: elBox.left + er.width, top: elBox.top, bottom: elBox.top + er.height, chars: Math.max(8, chars), box: true }];
    }

    const range = document.createRange();
    range.selectNodeContents(el);
    const lines = [];
    for (const r of range.getClientRects()) {
      if (r.width < 2 || r.height < 2) continue;
      const cy = r.top + r.height / 2;
      const last = lines[lines.length - 1];
      if (last && Math.abs(cy - (last.top + last.bottom) / 2) < 8) {
        last.left = Math.min(last.left, r.left);
        last.right = Math.max(last.right, r.right);
        last.top = Math.min(last.top, r.top);
        last.bottom = Math.max(last.bottom, r.bottom);
      } else {
        lines.push({ left: r.left, right: r.right, top: r.top, bottom: r.bottom });
      }
    }
    if (!lines.length) lines.push({ left: er.left, right: er.right, top: er.top, bottom: er.bottom });
    const totalW = lines.reduce((a, l) => a + Math.max(10, l.right - l.left), 0);
    return lines.map((l) => ({
      el,
      elBox,
      left: l.left + sx,
      right: l.right + sx,
      top: l.top + sy,
      bottom: l.bottom + sy,
      chars: Math.max(3, Math.round(chars * (Math.max(10, l.right - l.left) / totalW))),
      box: false,
    }));
  };

  /* ---------- animation helpers ---------- */

  const play = (u, node, frames, opts) => {
    const safeOpts = {
      fill: "both",
      ...opts,
      duration: Number.isFinite(opts?.duration) ? Math.max(1, opts.duration) : 120,
      delay: Number.isFinite(opts?.delay) ? Math.max(0, opts.delay) : 0,
    };
    const a = node.animate(frames, safeOpts);
    u.anims.push(a);
    return a.finished.then(() => {}, () => {});
  };

  const setCursor = (c, x, y, deg = 0) => {
    if (c.anim) {
      c.anim.cancel();
      c.anim = null;
    }
    c.x = x;
    c.y = y;
    c.el.style.transform = T(x, y, deg);
    c.el.style.opacity = "1";
  };

  const moveCursor = (u, c, x, y, ms, curved) => {
    const fx = c.x;
    const fy = c.y;
    const dx = x - fx;
    const dy = y - fy;
    const dist = Math.hypot(dx, dy) || 1;
    let frames;
    if (curved && dist > 18) {
      const bow = clamp(14, 56, dist * 0.22);
      const px = (-dy / dist) * bow;
      const py = (dx / dist) * bow * 0.55;
      const p1x = fx + dx * 0.3 + px;
      const p1y = fy + dy * 0.3 + py;
      const p2x = fx + dx * 0.72 - px * 0.4;
      const p2y = fy + dy * 0.72 - py * 0.4;
      frames = [];
      for (let i = 0; i <= 14; i++) {
        const t = ease(i / 14);
        const vx = cubicDeriv(fx, p1x, p2x, x, t);
        const vy = cubicDeriv(fy, p1y, p2y, y, t);
        const rawAngle = (Math.atan2(vy, vx) * 180) / Math.PI + 115;
        const wrapped = ((rawAngle + 540) % 360) - 180;
        const deg = clamp(-44, 44, wrapped * 0.42) * Math.sin((i / 14) * Math.PI);
        frames.push({
          transform: T(cubic(fx, p1x, p2x, x, t), cubic(fy, p1y, p2y, y, t), deg),
        });
      }
    } else {
      const bank = clamp(-20, 20, dx * 0.08);
      frames = [
        { transform: T(fx, fy, 0) },
        { transform: T(fx + dx * 0.5, fy + dy * 0.5, bank), offset: 0.5 },
        { transform: T(x, y, 0) },
      ];
    }
    const a = c.el.animate(frames, {
      duration: ms,
      easing: curved && dist > 18 ? "linear" : "cubic-bezier(0.22, 1, 0.36, 1)",
      fill: "forwards",
    });
    c.anim = a;
    c.x = x;
    c.y = y;
    return a.finished.then(
      () => setCursor(c, x, y, 0),
      () => {}
    );
  };

  const tracePerimeter = (u, c, box, endX, endY, dragMs) => {
    const trX = clamp(8, endX, box.x + box.w);
    const trY = box.y;
    const midX = (box.x + trX) * 0.5;
    const frames = [
      { transform: T(box.x, box.y, 0), offset: 0 },
      { transform: T(midX, trY, 22), offset: 0.25 },
      { transform: T(trX, trY, 14), offset: 0.5 },
      { transform: T(endX, (trY + endY) * 0.5, -18), offset: 0.78 },
      { transform: T(endX, endY, 0), offset: 1 },
    ];
    const a = c.el.animate(frames, { duration: dragMs, easing: "cubic-bezier(0.22, 1, 0.36, 1)", fill: "forwards" });
    c.anim = a;
    c.x = endX;
    c.y = endY;
    return a.finished.then(
      () => setCursor(c, endX, endY, 0),
      () => {}
    );
  };

  const flashCross = (x, y) => {
    if (!layer) return;
    const cross = mk("swarm-crosshair");
    const a = cross.animate(
      [{ transform: `${T(x, y)} scale(0.6)`, opacity: 1 }, { transform: `${T(x, y)} scale(1.3)`, opacity: 0 }],
      { duration: 200, easing: "ease-out", fill: "forwards" }
    );
    a.onfinish = a.oncancel = () => cross.remove();
  };

  const flashGhost = (u, r, sx, sy, delay) => {
    const g = mk("swarm-ghost");
    g.style.cssText = `left:${r.left + sx - 4}px;top:${r.top + sy - 2}px;width:${r.width + 8}px;height:${r.height + 4}px`;
    u.helpers.push(g);
    play(
      u,
      g,
      [
        { opacity: 0, transform: "translate3d(-10px, 0, 0) scale(0.94)" },
        { opacity: 0.95, transform: "translate3d(0, 0, 0) scale(1)", offset: 0.35 },
        { opacity: 0, transform: "translate3d(0, 0, 0) scale(1)" },
      ],
      { duration: 240, delay, easing: "ease-out" }
    );
  };

  /* ---------- collaborative schematic builder ---------- */

  const buildSchematic = async (u, lead, skel, sx, sy, vw, docH) => {
    const svg = u.el;
    const parts = Array.from(
      svg.querySelectorAll(".corner, .k, .live-dot, .node, .flow, .port, .t, .s, .plane, .term, .term-line")
    );

    const preLocks = parts.map((p) =>
      p.animate([{ opacity: 0 }, { opacity: 0 }], { duration: 1, fill: "both" })
    );
    u.anims.push(...preLocks);
    svg.classList.add("is-building");
    play(u, skel, [{ opacity: 0.85 }, { opacity: 0 }], { duration: 900, easing: "ease-out" });

    const team = [lead];
    const svgRect = svg.getBoundingClientRect();
    for (let k = 0; k < 3; k++) {
      const helper = pickCursor(svgRect.left + sx + k * 80, svgRect.top + sy + k * 60);
      if (!helper) break;
      helper.busy = true;
      u.extraCursors.push(helper);
      team.push(helper);
    }

    const groups = [
      Array.from(svg.querySelectorAll(".corner, .live-dot, :scope > text.k")),
      Array.from(svg.querySelectorAll(".node, .t, .s")),
      Array.from(svg.querySelectorAll(".flow, .port")),
      Array.from(svg.querySelectorAll(".plane, .term, .term-line, .plane + text.k")),
    ];

    await Promise.all(
      groups.map(async (items, gi) => {
        const cur = team[gi % team.length];
        for (let i = 0; i < items.length; i++) {
          if (u.state === "built") return;
          const item = items[i];
          const ir = item.getBoundingClientRect();
          if (ir.width < 1 && ir.height < 1) continue;
          const tx = clamp(8, sx + vw - 22, ir.left + sx + ir.width * 0.5);
          const ty = clamp(8, docH - 22, ir.top + sy + ir.height * 0.5);
          await moveCursor(u, cur, tx, ty, 155, true);
          if (u.state === "built") return;
          if (item.matches(".node, .plane, .term")) {
            flashGhost(u, ir, sx, sy, 0);
          }
          play(u, item, [{ opacity: 0 }, { opacity: 1 }], { duration: 260, easing: "ease-out" });
        }
      })
    );

    if (u.state !== "built") flashCross(lead.x, lead.y);
  };

  /* ---------- building one unit ---------- */

  const finalize = (u, c) => {
    if (u.state === "built") return;
    u.state = "built";
    if (observer) observer.unobserve(u.el);
    for (const a of u.anims) a.cancel();
    u.anims.length = 0;
    for (const h of u.helpers) h.remove();
    u.helpers.length = 0;
    u.el.classList.remove("is-building");
    u.el.classList.add("is-built");
    for (const n of u.nested) n.classList.add("is-built");
    for (const hc of u.extraCursors) {
      if (hc.anim) setCursor(hc, hc.x, hc.y, 0);
      hc.busy = false;
    }
    u.extraCursors.length = 0;
    if (c) {
      if (c.anim) setCursor(c, c.x, c.y, 0);
      c.busy = false;
    }
    pump();
  };

  const build = async (u, c) => {
    const el = u.el;
    const sx = window.scrollX;
    const sy = window.scrollY;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return;
    const box = { x: r.left + sx, y: r.top + sy, w: r.width, h: r.height };
    const docH = document.documentElement.scrollHeight;
    layer.style.height = `${docH}px`;

    if (c.y < sy - 180 || c.y > sy + vh + 180) setCursor(c, sx + vw - 60, sy + 70, 0);

    const dist = Math.hypot(box.x - c.x, box.y - c.y);
    const diag = Math.hypot(box.w, box.h);
    const moveMs = Math.round(clamp(145, 280, 120 + dist * 0.14));
    const dragMs = Math.round(clamp(320, 860, 260 + diag * 0.56));

    await moveCursor(u, c, box.x, box.y, moveMs, true);
    if (u.state === "built") return;

    const byEl = new Map();
    const segs = [];
    if (!el.matches("svg.schematic")) {
      for (const t of targetsOf(el)) {
        const s = segmentsOf(t, sx, sy);
        if (s.length) {
          byEl.set(t, s);
          segs.push(...s);
        }
      }
    }

    const guideH = mk("swarm-guide is-h");
    guideH.style.top = `${box.y}px`;
    const guideV = mk("swarm-guide is-v");
    guideV.style.cssText = `left:${box.x}px;top:${Math.max(0, sy - 40)}px;height:${vh + 80}px`;
    u.helpers.push(guideH, guideV);
    play(u, guideH, [{ opacity: 0 }, { opacity: 0.9, offset: 0.2 }, { opacity: 0 }], { duration: dragMs + 180, easing: "ease-out" });
    play(u, guideV, [{ opacity: 0 }, { opacity: 0.9, offset: 0.2 }, { opacity: 0 }], { duration: dragMs + 180, easing: "ease-out" });

    const skel = mk("swarm-skeleton");
    skel.style.cssText = `left:${box.x}px;top:${box.y}px;width:${box.w}px;height:${box.h}px`;
    for (const pos of ["tl", "tr", "bl", "br"]) mk(`swarm-handle ${pos}`, skel);
    const badge = mk("swarm-badge", skel);
    badge.textContent = `${Math.round(box.w)} × ${Math.round(box.h)}`;
    if (box.y + box.h + 28 > docH) badge.classList.add("is-inside");
    u.helpers.push(skel);

    const endX = clamp(8, sx + vw - 22, box.x + box.w);
    const endY = clamp(8, docH - 22, box.y + box.h);
    const isBigBox = box.w > 320 || box.h > 200;

    let typer = null;
    if (isBigBox && segs.length) {
      typer = pickCursor(segs[0].left, segs[0].top);
      if (typer) {
        typer.busy = true;
        u.extraCursors.push(typer);
      }
    }

    const dragPromise = Promise.all([
      isBigBox ? tracePerimeter(u, c, box, endX, endY, dragMs) : moveCursor(u, c, endX, endY, dragMs, false),
      play(u, skel, [{ clipPath: "inset(-10px 100% 100% -10px)" }, { clipPath: "inset(-10px -10px -34px -10px)" }], {
        duration: dragMs,
        easing: "cubic-bezier(0.22, 1, 0.36, 1)",
      }),
    ]);

    if (typer) {
      await wait(Math.round(dragMs * 0.52));
    } else {
      await dragPromise;
    }
    if (u.state === "built") return;

    if (el.matches("svg.schematic")) {
      await buildSchematic(u, c, skel, sx, sy, vw, docH);
      return;
    }

    el.classList.add("is-building");
    for (const n of u.nested) n.classList.add("is-built");

    if (!segs.length) {
      const interactive = el.matches(".hero-actions, .menu-open");
      await Promise.all([
        play(u, el, interactive ? [{ opacity: 0 }, { opacity: 1 }] : [{ clipPath: "inset(0 100% 0 0)" }, { clipPath: "inset(0 0 0 0)" }], {
          duration: 420,
          easing: "cubic-bezier(0.22, 1, 0.36, 1)",
        }),
        play(u, skel, [{ opacity: 1 }, { opacity: 0 }], { duration: 360, easing: "ease-out" }),
      ]);
      if (u.state === "built") return;
      flashCross(c.x, c.y);
      return;
    }

    const chipNodes = [];
    const primarySegs = [];
    for (const s of segs) {
      if (s.el.matches(".caps > li, .stack-group > ul > li")) {
        chipNodes.push(s);
      } else {
        primarySegs.push(s);
      }
    }
    const helper = chipNodes.length >= 2 ? pickCursor(chipNodes[0].left, chipNodes[0].top) : null;
    if (helper) {
      helper.busy = true;
      u.extraCursors.push(helper);
    }
    const activeSegs = helper && primarySegs.length ? primarySegs : segs;

    let t = 0;
    for (const s of activeSegs) {
      const ms = clamp(95, MAX_LINE_MS, (s.chars / CHARS_PER_SEC) * 1000);
      s.t0 = t;
      t += ms;
      s.t1 = t;
    }
    const unitTypingCap = clamp(980, 2250, activeSegs.length * 200);
    const k = t > unitTypingCap ? unitTypingCap / t : 1;
    for (const s of activeSegs) {
      s.t0 *= k;
      s.t1 *= k;
    }
    const total = Math.max(200, t * k);

    for (const [node, list] of byEl) {
      if (helper && node.matches(".caps > li, .stack-group > ul > li")) continue;
      const eb = list[0].elBox;
      const start = list[0].t0;
      const dur = Math.max(85, list[list.length - 1].t1 - start);
      if (list.length === 1) {
        const s = list[0];
        if (s.box || node.matches("a, .btn, .field, button")) {
          if (s.box) flashGhost(u, s.elBox, 0, 0, start);
          play(u, node, [{ opacity: 0 }, { opacity: 1 }], { duration: dur, delay: start, easing: "ease-out" });
        } else {
          const hideR = Math.ceil(eb.width - (s.left - eb.left) + 4);
          const showR = Math.floor(eb.width - (s.right - eb.left) - 8);
          play(u, node, [{ clipPath: `inset(-6px ${hideR}px -6px -6px)` }, { clipPath: `inset(-6px ${showR}px -6px -6px)` }], {
            duration: dur,
            delay: start,
            easing: "linear",
          });
        }
      } else {
        const W = Math.ceil(eb.width + 10);
        const H = Math.ceil(eb.height + 10);
        const frames = [];
        list.forEach((s, j) => {
          const split = j === 0 ? -6 : Math.round((list[j - 1].bottom - eb.top + (s.top - eb.top)) / 2);
          const bottom = j === list.length - 1 ? H : Math.round(s.bottom - eb.top + 5);
          const x0 = Math.max(-6, Math.round(s.left - eb.left - 4));
          const x1 = Math.min(W, Math.round(s.right - eb.left + 8));
          const poly = (x) => `polygon(-6px -6px, ${W}px -6px, ${W}px ${split}px, ${x}px ${split}px, ${x}px ${bottom}px, -6px ${bottom}px)`;
          frames.push({ clipPath: poly(x0), offset: clamp(0, 1, (s.t0 - start) / dur) });
          frames.push({ clipPath: poly(x1), offset: clamp(0, 1, (s.t1 - start) / dur) });
        });
        play(u, node, frames, { duration: dur, delay: start, easing: "linear" });
      }
    }

    let chipWork = Promise.resolve();
    if (helper && chipNodes.length) {
      for (const cn of chipNodes) {
        u.anims.push(cn.el.animate([{ opacity: 0 }, { opacity: 0 }], { duration: 1, fill: "both" }));
      }
      chipWork = (async () => {
        for (let i = 0; i < chipNodes.length; i++) {
          if (u.state === "built") return;
          const cn = chipNodes[i];
          const cx = clamp(8, sx + vw - 22, cn.right);
          const cy = clamp(8, docH - 22, cn.bottom);
          await moveCursor(u, helper, cx, cy, 120, true);
          if (u.state === "built") return;
          flashGhost(u, cn.elBox, 0, 0, 0);
          play(u, cn.el, [{ opacity: 0 }, { opacity: 1 }], { duration: 190, easing: "ease-out" });
        }
        flashCross(helper.x, helper.y);
      })();
    }

    const typingCursor = typer || c;
    const followStartX = typer ? typer.x : endX;
    const followStartY = typer ? typer.y : endY;
    const follow = [{ transform: T(followStartX, followStartY, 0), offset: 0 }];
    for (const s of activeSegs) {
      const mid = s.top + (s.bottom - s.top) / 2;
      const line = mk("swarm-line");
      const beam = mk("swarm-ibeam");
      u.helpers.push(line, beam);
      const w = Math.max(12, s.right - s.left + 8);
      line.style.cssText = `left:${s.left - 4}px;top:${s.top - 2}px;width:${w}px;height:${Math.max(14, s.bottom - s.top + 4)}px`;
      const dur = Math.max(75, s.t1 - s.t0);
      play(u, line, [{ opacity: 0, transform: "scaleX(0)" }, { opacity: 1, transform: "scaleX(0.04)", offset: 0.04 }, { opacity: 1, transform: "scaleX(1)", offset: 0.85 }, { opacity: 0, transform: "scaleX(1)" }], {
        duration: dur + 100,
        delay: s.t0,
        easing: "linear",
      });
      play(u, beam, [{ opacity: 0, transform: T(s.left - 4, mid - 9) }, { opacity: 1, transform: T(s.left - 4, mid - 9), offset: 0.05 }, { opacity: 1, transform: T(s.right - 2, mid - 9), offset: 0.85 }, { opacity: 0, transform: T(s.right - 2, mid - 9) }], {
        duration: dur + 100,
        delay: s.t0,
        easing: "linear",
      });
      follow.push({
        transform: T(clamp(8, sx + vw - 22, s.right + 10), clamp(8, docH - 22, mid + 10), -12),
        offset: clamp(0.001, 1, s.t1 / total),
      });
    }
    const last = follow[follow.length - 1];
    last.offset = 1;
    const m = /translate3d\(([-\d.]+)px, ([-\d.]+)px/.exec(last.transform);
    typingCursor.anim = typingCursor.el.animate(follow, { duration: total, easing: "ease-out", fill: "forwards" });
    typingCursor.x = Number(m[1]);
    typingCursor.y = Number(m[2]);
    play(u, skel, [{ opacity: 0.8 }, { opacity: 0 }], { duration: total, easing: "ease-out" });

    await Promise.all([dragPromise, wait(total + 70), chipWork]);
    if (u.state === "built") return;
    flashCross(typingCursor.x, typingCursor.y);
  };

  const run = (u, c) => {
    u.state = "building";
    c.busy = true;
    Promise.race([build(u, c), wait(UNIT_TIMEOUT)])
      .catch((err) => console.error("[swarm]", err))
      .finally(() => finalize(u, c));
  };

  /* ---------- scheduling, scouting & continuous auto-scroll ---------- */

  const pickCursor = (x, y) => {
    let best = null;
    let bestD = Infinity;
    for (const c of cursors) {
      if (c.busy) continue;
      const d = Math.hypot(c.x - x, c.y - y);
      if (d < bestD) {
        bestD = d;
        best = c;
      }
    }
    return best;
  };

  const scoutUpcomingTargets = (upcomingUnits) => {
    if (finished || !upcomingUnits.length) return;
    const now = performance.now();
    if (now - lastScoutAt < 460) return;
    lastScoutAt = now;

    const sx = window.scrollX;
    const sy = window.scrollY;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    let slot = 0;

    for (const c of cursors) {
      if (c.busy) continue;
      const targetUnit = upcomingUnits[slot % upcomingUnits.length];
      const r = targetUnit.el.getBoundingClientRect();
      slot += 1;
      if (r.width < 2 || r.height < 2) continue;

      const tx = sx + clamp(16, vw - 28, r.left + ((slot * 0.37) % 0.85) * r.width);
      const ty = clamp(16, document.documentElement.scrollHeight - 28, sy + clamp(32, vh - 40, r.top + ((slot * 0.29) % 0.75) * r.height));
      if (Math.hypot(tx - c.x, ty - c.y) < 40) continue;

      const bank = clamp(-26, 26, (tx - c.x) * 0.08);
      if (c.anim) c.anim.cancel();
      const a = c.el.animate(
        [
          { transform: T(c.x, c.y, 0) },
          { transform: T((c.x + tx) * 0.5, (c.y + ty) * 0.5 - 12, bank), offset: 0.5 },
          { transform: T(tx, ty, 0) },
        ],
        { duration: 460, easing: "cubic-bezier(0.22, 1, 0.36, 1)", fill: "forwards" }
      );
      c.anim = a;
      c.x = tx;
      c.y = ty;
    }
  };

  const teardown = (instant) => {
    if (finished) return;
    finished = true;
    autoScroll = false;
    clearTimeout(autoScrollTimer);
    if (observer) observer.disconnect();
    if (!units.length) units = collectUnits();
    for (const u of units) finalize(u, null);
    root.classList.add("swarm-done");
    root.classList.remove("has-build-anim");
    const done = () => layer && layer.remove();
    if (instant) {
      done();
    } else {
      const cx = window.scrollX + window.innerWidth * 0.5;
      const cy = window.scrollY + window.innerHeight * 0.5;
      const sweeps = cursors.map((c) => {
        if (c.anim) c.anim.cancel();
        const tx = c.x + (cx - c.x) * 0.35;
        const ty = c.y + (cy - c.y) * 0.25 - 24;
        return c.el.animate(
          [
            { transform: T(c.x, c.y, 0), opacity: 1 },
            { transform: T(tx, ty, 16), opacity: 0 },
          ],
          { duration: 520, easing: "ease-out", fill: "forwards" }
        ).finished.catch(() => {});
      });
      Promise.all(sweeps).then(done);
    }
  };

  const maybeAutoScroll = (nextUnit, activeCount) => {
    if (finished || !autoScroll || !nextUnit) return;
    const r = nextUnit.el.getBoundingClientRect();
    const vh = window.innerHeight;
    const maxScroll = Math.max(0, document.documentElement.scrollHeight - vh);
    if (window.scrollY >= maxScroll - 4) return;
    if (r.top <= vh * 0.62 || activeCount > 4) return;

    const now = performance.now();
    if (now - lastAutoScrollAt < 450) {
      clearTimeout(autoScrollTimer);
      autoScrollTimer = setTimeout(pump, 470 - (now - lastAutoScrollAt));
      return;
    }

    lastAutoScrollAt = now;
    const stepTarget = Math.round(r.top + window.scrollY - vh * 0.24);
    const targetY = clamp(0, maxScroll, Math.min(stepTarget, window.scrollY + Math.round(vh * 0.45)));
    if (targetY > window.scrollY + 12) {
      window.scrollTo({ top: targetY, behavior: "smooth" });
      clearTimeout(autoScrollTimer);
      autoScrollTimer = setTimeout(() => {
        if (!finished && autoScroll) {
          for (const u of units) {
            if (u.state !== "pending") continue;
            const ur = u.el.getBoundingClientRect();
            if (ur.top < window.innerHeight + 90) {
              if (observer) observer.unobserve(u.el);
              u.state = "queued";
            }
          }
          pump();
        }
      }, 340);
    }
  };

  function pump() {
    if (finished) return;
    let active = units.filter((u) => u.state === "building").length;
    let firstPending = null;
    const scoutPool = [];
    const headerPending = units.some((u) => u.state !== "built" && u.el.closest(".site-header"));

    for (const u of units) {
      if (u.state === "built") continue;
      if (u.state === "building") {
        scoutPool.push(u);
        continue;
      }
      if (headerPending && !u.el.closest(".site-header")) {
        if (!firstPending) firstPending = u;
        continue;
      }
      const r = u.el.getBoundingClientRect();
      if (r.width < 1 || r.height < 1 || r.bottom < -40) {
        finalize(u, null);
        continue;
      }
      if (u.state === "pending" && r.top <= window.innerHeight + 90) {
        if (observer) observer.unobserve(u.el);
        u.state = "queued";
      }
      if (u.state === "pending") {
        if (!firstPending) firstPending = u;
        continue;
      }
      if (active >= MAX_PARALLEL) {
        scoutPool.push(u);
        continue;
      }
      if (r.top > window.innerHeight + 110) {
        u.state = "pending";
        if (observer) observer.observe(u.el);
        if (!firstPending) firstPending = u;
        continue;
      }
      const c = pickCursor(r.left + window.scrollX, r.top + window.scrollY);
      if (!c) break;
      active += 1;
      run(u, c);
    }

    if (firstPending && autoScroll) {
      maybeAutoScroll(firstPending, active);
    }
    if (!scoutPool.length && firstPending) scoutPool.push(firstPending);
    scoutUpcomingTargets(scoutPool);

    if (units.every((u) => u.state === "built")) teardown(false);
  }

  /* ---------- start ---------- */

  const start = () => {
    if (!window.location.hash && window.scrollY > 0) {
      window.scrollTo(0, 0);
    }
    units = collectUnits();
    if (!units.length) {
      root.classList.remove("has-build-anim");
      return;
    }

    layer = document.createElement("div");
    layer.className = "swarm-layer";
    layer.setAttribute("aria-hidden", "true");
    layer.style.height = `${document.documentElement.scrollHeight}px`;
    mk("swarm-ruler-top");
    mk("swarm-ruler-left");
    document.body.appendChild(layer);

    const sx = window.scrollX;
    const sy = window.scrollY;
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    cursors = COLORS.map((color, i) => {
      const el = makeCursorEl(color);
      const laneX = sx + clamp(24, vw - 44, vw * (0.08 + ((i * 0.19) % 0.86)));
      const laneY = sy + (i % 3) * 28 - 18;
      el.style.transform = T(laneX, laneY, -16);
      return { el, x: laneX, y: laneY, busy: false, anim: null };
    });

    const spawn = cursors.map((c, i) => {
      const tx = sx + clamp(24, vw - 44, vw * (0.06 + ((i * 0.17) % 0.88)));
      const ty = sy + clamp(16, vh - 80, 18 + (i % 4) * 34);
      const a = c.el.animate(
        [
          { transform: T(c.x, c.y, -18), opacity: 0 },
          { transform: T(tx, ty, 0), opacity: 1 },
        ],
        { duration: 280, delay: i * 14, easing: "cubic-bezier(0.22, 1, 0.36, 1)", fill: "both" }
      );
      c.x = tx;
      c.y = ty;
      return a.finished.then(
        () => setCursor(c, tx, ty, 0),
        () => {}
      );
    });

    observer = new IntersectionObserver(
      (entries) => {
        let any = false;
        for (const e of entries) {
          const u = units.find((x) => x.el === e.target);
          if (!u || u.state !== "pending" || !e.isIntersecting) continue;
          observer.unobserve(u.el);
          u.state = "queued";
          any = true;
        }
        if (any) pump();
      },
      { threshold: 0, rootMargin: "140px 0px 100px 0px" }
    );

    for (const u of units) {
      const r = u.el.getBoundingClientRect();
      if (r.width < 1 || r.height < 1 || r.bottom < 0) finalize(u, null);
      else if (r.top < window.innerHeight + 90) u.state = "queued";
      else {
        u.state = "pending";
        observer.observe(u.el);
      }
    }

    Promise.all(spawn).then(pump);
  };

  /* ---------- safety nets ---------- */

  const stopAutoScroll = () => {
    autoScroll = false;
    clearTimeout(autoScrollTimer);
  };

  const finishNow = () => teardown(true);

  window.addEventListener("wheel", stopAutoScroll, { passive: true });
  window.addEventListener("touchstart", stopAutoScroll, { passive: true });

  document.addEventListener("click", (e) => {
    if (finished) return;
    const link = e.target instanceof Element ? e.target.closest('a[href^="#"]') : null;
    if (link) finishNow();
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Tab") finishNow();
    else if (["PageDown", "PageUp", "ArrowDown", "ArrowUp", "Home", "End", " "].includes(e.key)) {
      stopAutoScroll();
    }
  });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") finishNow();
  });
  window.addEventListener("pagehide", finishNow);

  const boot = () => {
    if (finished) return;
    try {
      start();
    } catch (err) {
      console.error("[swarm]", err);
      finished = true;
      if (layer) layer.remove();
      root.classList.remove("has-build-anim");
    }
  };

  const fonts = document.fonts && document.fonts.ready ? document.fonts.ready : Promise.resolve();
  Promise.race([fonts, wait(80)]).then(boot);
})();
