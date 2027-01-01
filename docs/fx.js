/* Материалы приложения: свет и объём. Грузится после заставки.
 *
 * Три уровня, чтобы красота не стоила плавности:
 *   off — без эффектов (настройка «Выкл» или телефон их не тянет);
 *   css — объём на CSS (блики, края): почти бесплатно, у всех;
 *   gl  — поверх ещё один небольшой шейдер: мягкий бегущий свет.
 * Авто оставляет лёгкий слой CSS. Шейдер запускается только по явному
 * выбору «Максимум», чтобы компиляция не попадала на первый жест.
 * Всё, что видно, живёт на атрибутах html: data-fx и data-fx-tone.
 */
(() => {
  "use strict";

  const MODE_KEY = "schedule.fx"; // auto | on | off
  const TIER_KEY = "schedule.fxTier"; // последний уровень — чтобы заставка рисовалась сразу как надо
  const html = document.documentElement;
  const motion = window.matchMedia?.("(prefers-reduced-motion: reduce)");

  const read = (key) => {
    try {
      return localStorage.getItem(key) || "";
    } catch {
      return "";
    }
  };
  const write = (key, value) => {
    try {
      if (value == null) localStorage.removeItem(key);
      else localStorage.setItem(key, value);
    } catch {
      // Без памяти — просто не запомним.
    }
  };

  const FX = {
    mode: read(MODE_KEY) || "auto",
    tier: "off",
    set(mode) {
      FX.mode = ["auto", "on", "off"].includes(mode) ? mode : "auto";
      write(MODE_KEY, FX.mode === "auto" ? null : FX.mode);
      decide();
    },
  };
  window.FX = FX;

  /* ---------- Тон: светлая или тёмная тема ---------- */

  function tone() {
    // The schedule already supplies a resolved light/dark tone. Opening a
    // modal or scrolling must not insert a probe and force another layout.
    const dark = document.body.dataset.tone === "dark";
    if (html.dataset.fxTone === (dark ? "dark" : "light")) return;
    html.dataset.fxTone = dark ? "dark" : "light";
    gl.dark = dark ? 1 : 0;
    gl.kick?.();
  }

  /* ---------- Шейдер: мягкий свет и виньетка ---------- */

  const VERT = "attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}";
  const FRAG = `
    precision mediump float;
    uniform vec2 uRes; uniform vec2 uLight; uniform float uTime; uniform float uTone;
    void main(){
      vec2 uv = gl_FragCoord.xy / uRes; uv.y = 1.0 - uv.y;
      vec2 d = (uv - uLight) * vec2(1.0, 0.8);
      float spot = exp(-dot(d, d) * 3.4);
      float along = dot(uv - uLight, normalize(vec2(0.62, -0.78)));
      float band = max(0.0, 1.0 - abs(along) * 2.4); band *= band;
      float sheen = spot * 0.6 + band * 0.4;
      float vig = smoothstep(0.5, 1.2, length(uv - 0.5) * 1.35);
      float hi = sheen * mix(0.13, 0.075, uTone);
      float lo = vig * mix(0.085, 0.18, uTone);
      gl_FragColor = vec4(vec3(hi), hi + lo);
    }`;

  const gl = { canvas: null, ctx: null, prog: null, u: {}, raf: 0, target: [0.5, 0.2], now: [0.5, 0.2], dark: 0, last: 0, kick: null };

  function glStart() {
    if (gl.canvas) {
      gl.canvas.hidden = false;
      gl.kick();
      return true;
    }
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("webgl", { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: "low-power" });
    if (!ctx) return false;
    const compile = (type, src) => {
      const s = ctx.createShader(type);
      ctx.shaderSource(s, src);
      ctx.compileShader(s);
      return ctx.getShaderParameter(s, ctx.COMPILE_STATUS) ? s : null;
    };
    const v = compile(ctx.VERTEX_SHADER, VERT);
    const f = compile(ctx.FRAGMENT_SHADER, FRAG);
    if (!v || !f) return false;
    const prog = ctx.createProgram();
    ctx.attachShader(prog, v);
    ctx.attachShader(prog, f);
    ctx.linkProgram(prog);
    if (!ctx.getProgramParameter(prog, ctx.LINK_STATUS)) return false;
    ctx.useProgram(prog);
    const buf = ctx.createBuffer();
    ctx.bindBuffer(ctx.ARRAY_BUFFER, buf);
    ctx.bufferData(ctx.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), ctx.STATIC_DRAW);
    const loc = ctx.getAttribLocation(prog, "p");
    ctx.enableVertexAttribArray(loc);
    ctx.vertexAttribPointer(loc, 2, ctx.FLOAT, false, 0, 0);
    for (const name of ["uRes", "uLight", "uTime", "uTone"]) gl.u[name] = ctx.getUniformLocation(prog, name);
    ctx.enable(ctx.BLEND);
    ctx.blendFunc(ctx.ONE, ctx.ONE_MINUS_SRC_ALPHA);
    canvas.className = "fx-canvas";
    canvas.setAttribute("aria-hidden", "true");
    document.body.append(canvas);
    Object.assign(gl, { canvas, ctx, prog });

    const resize = () => {
      // Свет плавный, поэтому считаем вчетверо меньше пикселей (в половину по
      // каждой стороне) и растягиваем: шейдер почти ничего не стоит.
      const w = Math.max(1, Math.round(innerWidth / 2));
      const h = Math.max(1, Math.round(innerHeight / 2));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
        ctx.viewport(0, 0, w, h);
      }
    };
    resize();
    addEventListener("resize", () => {
      resize();
      gl.kick();
    });

    const draw = (time) => {
      ctx.clearColor(0, 0, 0, 0);
      ctx.clear(ctx.COLOR_BUFFER_BIT);
      ctx.uniform2f(gl.u.uRes, canvas.width, canvas.height);
      ctx.uniform2f(gl.u.uLight, gl.now[0], gl.now[1]);
      ctx.uniform1f(gl.u.uTime, time / 1000);
      ctx.uniform1f(gl.u.uTone, gl.dark);
      ctx.drawArrays(ctx.TRIANGLES, 0, 3);
    };

    // Свет догоняет цель плавно; пока он движется — кадры идут, потом покой.
    const frame = (time) => {
      gl.raf = 0;
      if (document.hidden || !gl.canvas || gl.canvas.hidden ||
          document.body.matches(".fm-open,.sheet-open,.lesson-open")) {
        gl.last = 0;
        return;
      }
      // Use actual display refresh. Interpolation is time-based at 60/90/120 Hz.
      const dt = gl.last ? Math.min(60, time - gl.last) : 16;
      gl.last = time;
      const blend = 1 - Math.exp(-dt / 100);
      gl.now[0] += (gl.target[0] - gl.now[0]) * blend;
      gl.now[1] += (gl.target[1] - gl.now[1]) * blend;
      draw(time);
      if (Math.abs(gl.target[0] - gl.now[0]) + Math.abs(gl.target[1] - gl.now[1]) > .002) {
        gl.raf = requestAnimationFrame(frame);
      } else gl.last = 0;
    };
    gl.kick = () => {
      if (!gl.raf && !document.hidden && !gl.canvas.hidden) gl.raf = requestAnimationFrame(frame);
    };

    // Откуда падает свет: от прокрутки, от пальца и (на Android) от наклона.
    addEventListener(
      "scroll",
      (e) => {
        const node = e.target === document ? document.scrollingElement : e.target;
        const max = Math.max(1, (node?.scrollHeight || 1) - (node?.clientHeight || 1));
        const k = Math.min(1, Math.max(0, (node?.scrollTop || 0) / max));
        gl.target = [0.3 + k * 0.4, 0.12 + k * 0.5];
        gl.kick();
      },
      { capture: true, passive: true }
    );
    addEventListener(
      "pointermove",
      (e) => {
        gl.target = [0.25 + (e.clientX / innerWidth) * 0.5, 0.1 + (e.clientY / innerHeight) * 0.6];
        gl.kick();
      },
      { passive: true }
    );
    addEventListener(
      "deviceorientation",
      (e) => {
        if (e.gamma == null) return;
        gl.target = [0.5 + Math.max(-30, Math.min(30, e.gamma)) / 80, 0.35 + Math.max(-30, Math.min(30, (e.beta || 45) - 45)) / 120];
        gl.kick();
      },
      { passive: true }
    );
    document.addEventListener("visibilitychange", () => !document.hidden && gl.kick());
    gl.kick();
    return true;
  }

  function glStop() {
    if (gl.canvas) gl.canvas.hidden = true;
    cancelAnimationFrame(gl.raf);
    gl.raf = gl.last = 0;
  }

  function decide() {
    let tier = FX.mode === "off" ? "off" : "css";
    if (!motion?.matches && FX.mode === "on" && glStart()) tier = "gl";
    if (tier !== "gl") glStop();
    FX.tier = tier;
    html.dataset.fx = tier;
    write(TIER_KEY, tier);
    tone();
  }

  /* ---------- Старт ---------- */

  const start = () => {
    new MutationObserver(tone).observe(document.body, { attributes: true, attributeFilter: ["data-tone"] });
    motion?.addEventListener?.("change", decide);
    decide();
  };
  if (document.body) start();
  else addEventListener("DOMContentLoaded", start);
})();
