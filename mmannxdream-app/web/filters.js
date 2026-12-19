// MXFilter: looks for images and videos. Each filter is a colour grade (canvas filter functions, with a pixel fallback
// for browsers without ctx.filter) plus optional effects: tint, glow, vignette, film grain, scanlines, light leak.
// apply(ctx, source, W, H, id, strength 0-1, time) draws the source into ctx with the look.
(function () {
  // grade: [fn, value at full strength]; neutral is 1 for contrast/saturate/brightness, 0 otherwise
  const F = [
    { id: "none", name: "Original", grade: [] },
    { id: "cinematic", name: "Cinematic", grade: [["contrast", 1.15], ["saturate", 0.88], ["brightness", 0.97]], tint: ["#0b6e8a", "soft-light", 0.32], vignette: 0.45, bars: true },
    { id: "tealorange", name: "Teal & orange", grade: [["contrast", 1.12], ["saturate", 1.2]], split: ["#008c9e", "#ff8a3d", 0.35], vignette: 0.25 },
    { id: "warm", name: "Warm sunset", grade: [["sepia", 0.22], ["saturate", 1.25], ["hue-rotate", -8], ["brightness", 1.04]], tint: ["#ff9a3d", "soft-light", 0.25] },
    { id: "cool", name: "Cool blue", grade: [["saturate", 1.05], ["hue-rotate", 10], ["brightness", 1.02]], tint: ["#3d7bff", "soft-light", 0.3] },
    { id: "vivid", name: "Vivid pop", grade: [["saturate", 1.6], ["contrast", 1.12]] },
    { id: "pastel", name: "Soft pastel", grade: [["saturate", 0.72], ["brightness", 1.1], ["contrast", 0.88]], tint: ["#ffc6e6", "soft-light", 0.35], lift: 0.06 },
    { id: "dreamy", name: "Dreamy glow", grade: [["brightness", 1.07], ["saturate", 1.12]], glow: 0.45, tint: ["#d9b8ff", "soft-light", 0.2] },
    { id: "vintage", name: "Vintage film", grade: [["sepia", 0.45], ["contrast", 0.9], ["brightness", 1.05], ["saturate", 0.8]], vignette: 0.5, grain: 0.18, lift: 0.05 },
    { id: "retro", name: "Retro 70s", grade: [["sepia", 0.3], ["saturate", 1.35], ["hue-rotate", -15], ["contrast", 1.05]], tint: ["#ffb347", "overlay", 0.18], grain: 0.12 },
    { id: "vhs", name: "VHS tape", grade: [["saturate", 1.35], ["contrast", 1.12], ["brightness", 1.03]], ghost: 0.35, scan: 0.22, grain: 0.2 },
    { id: "neon", name: "Neon night", grade: [["contrast", 1.25], ["saturate", 1.55], ["hue-rotate", 12]], tint: ["#b026ff", "soft-light", 0.35], glow: 0.35, vignette: 0.35 },
    { id: "fade", name: "Matte fade", grade: [["contrast", 0.85], ["brightness", 1.08], ["saturate", 0.85]], lift: 0.09 },
    { id: "sepia", name: "Sepia", grade: [["sepia", 0.9], ["contrast", 1.05]], vignette: 0.3 },
    { id: "bw", name: "Black & white", grade: [["grayscale", 1], ["contrast", 1.12]] },
    { id: "noir", name: "Film noir", grade: [["grayscale", 1], ["contrast", 1.55], ["brightness", 0.9]], vignette: 0.7, grain: 0.15 },
    { id: "lightleak", name: "Light leak", grade: [["saturate", 1.1], ["brightness", 1.04]], leak: 0.55 },
    { id: "kids", name: "Bright & cheerful", grade: [["saturate", 1.35], ["brightness", 1.08], ["contrast", 1.05]], tint: ["#fff2a8", "soft-light", 0.2] },
  ];
  const byId = Object.fromEntries(F.map((f) => [f.id, f]));
  const NEUTRAL = { contrast: 1, saturate: 1, brightness: 1, sepia: 0, grayscale: 0, "hue-rotate": 0 };
  const supported = (() => { try { const g = document.createElement("canvas").getContext("2d"); return !!g && "filter" in g && (g.filter = "contrast(1.5)", g.filter === "contrast(1.5)"); } catch (e) { return false; } })();

  function cssOf(id, k = 1) {
    const f = byId[id] || byId.none;
    return f.grade.map(([fn, v]) => { const n = NEUTRAL[fn]; const x = n + (v - n) * k; return fn === "hue-rotate" ? `hue-rotate(${x.toFixed(1)}deg)` : `${fn}(${x.toFixed(3)})`; }).join(" ") || "none";
  }

  // ---- pixel fallback for the colour grade (Filter Effects spec matrices), used when ctx.filter isn't supported ----
  function matrixOf(id, k) {
    let m = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]; // 3x4 (rgb + offset), row-major
    const mul = (a) => { const r = []; for (let i = 0; i < 3; i++) for (let j = 0; j < 4; j++) r.push(a[i * 4] * m[j] + a[i * 4 + 1] * m[4 + j] + a[i * 4 + 2] * m[8 + j] + (j === 3 ? a[i * 4 + 3] : 0)); m = r; };
    for (const [fn, v] of (byId[id] || byId.none).grade) {
      const n = NEUTRAL[fn]; const x = n + (v - n) * k;
      if (fn === "brightness") mul([x, 0, 0, 0, 0, x, 0, 0, 0, 0, x, 0]);
      else if (fn === "contrast") { const o = 0.5 - 0.5 * x; mul([x, 0, 0, o, 0, x, 0, o, 0, 0, x, o]); }
      else if (fn === "saturate") mul([0.213 + 0.787 * x, 0.715 - 0.715 * x, 0.072 - 0.072 * x, 0, 0.213 - 0.213 * x, 0.715 + 0.285 * x, 0.072 - 0.072 * x, 0, 0.213 - 0.213 * x, 0.715 - 0.715 * x, 0.072 + 0.928 * x, 0]);
      else if (fn === "grayscale") { const s = 1 - Math.min(1, x); mul([0.2126 + 0.7874 * s, 0.7152 - 0.7152 * s, 0.0722 - 0.0722 * s, 0, 0.2126 - 0.2126 * s, 0.7152 + 0.2848 * s, 0.0722 - 0.0722 * s, 0, 0.2126 - 0.2126 * s, 0.7152 - 0.7152 * s, 0.0722 + 0.9278 * s, 0]); }
      else if (fn === "sepia") { const s = 1 - Math.min(1, x); mul([0.393 + 0.607 * s, 0.769 - 0.769 * s, 0.189 - 0.189 * s, 0, 0.349 - 0.349 * s, 0.686 + 0.314 * s, 0.168 - 0.168 * s, 0, 0.272 - 0.272 * s, 0.534 - 0.534 * s, 0.131 + 0.869 * s, 0]); }
      else if (fn === "hue-rotate") { const a = x * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
        mul([0.213 + c * 0.787 - s * 0.213, 0.715 - c * 0.715 - s * 0.715, 0.072 - c * 0.072 + s * 0.928, 0, 0.213 - c * 0.213 + s * 0.143, 0.715 + c * 0.285 + s * 0.140, 0.072 - c * 0.072 - s * 0.283, 0, 0.213 - c * 0.213 - s * 0.787, 0.715 - c * 0.715 + s * 0.715, 0.072 + c * 0.928 + s * 0.072, 0]); }
    }
    return m;
  }
  function gradePixels(ctx, W, H, id, k) {
    const m = matrixOf(id, k); const img = ctx.getImageData(0, 0, W, H); const d = img.data;
    for (let i = 0; i < d.length; i += 4) { const r = d[i] / 255, g = d[i + 1] / 255, b = d[i + 2] / 255;
      d[i] = 255 * (m[0] * r + m[1] * g + m[2] * b + m[3]); d[i + 1] = 255 * (m[4] * r + m[5] * g + m[6] * b + m[7]); d[i + 2] = 255 * (m[8] * r + m[9] * g + m[10] * b + m[11]); }
    ctx.putImageData(img, 0, 0);
  }

  let noise = null;
  function noiseTile() { if (noise) return noise; noise = document.createElement("canvas"); noise.width = noise.height = 256; const g = noise.getContext("2d"); const im = g.createImageData(256, 256);
    for (let i = 0; i < im.data.length; i += 4) { const v = Math.random() * 255; im.data[i] = im.data[i + 1] = im.data[i + 2] = v; im.data[i + 3] = 255; } g.putImageData(im, 0, 0); return noise; }

  function apply(ctx, src, W, H, id, k = 1, t = 0, opts = {}) {
    const f = byId[id] || byId.none; k = Math.max(0, Math.min(1, k));
    ctx.save(); ctx.globalCompositeOperation = "source-over"; ctx.globalAlpha = 1;
    if (f.id === "none" || k === 0) { ctx.drawImage(src, 0, 0, W, H); ctx.restore(); return; }
    if (supported) { ctx.filter = cssOf(f.id, k); ctx.drawImage(src, 0, 0, W, H); ctx.filter = "none"; }
    else { ctx.drawImage(src, 0, 0, W, H); if (!opts.fast) gradePixels(ctx, W, H, f.id, k); }
    const u = Math.min(W, H) / 1080;
    if (f.ghost) { ctx.globalCompositeOperation = "screen"; ctx.globalAlpha = f.ghost * k; ctx.drawImage(src, 6 * u, 0, W, H); ctx.globalAlpha = f.ghost * k * 0.6; ctx.drawImage(src, -5 * u, 0, W, H); }
    if (f.glow && supported) { ctx.globalCompositeOperation = "screen"; ctx.globalAlpha = f.glow * k; ctx.filter = `blur(${Math.round(18 * u)}px) brightness(1.1)`; ctx.drawImage(src, 0, 0, W, H); ctx.filter = "none"; }
    if (f.tint) { ctx.globalCompositeOperation = f.tint[1]; ctx.globalAlpha = f.tint[2] * k; ctx.fillStyle = f.tint[0]; ctx.fillRect(0, 0, W, H); }
    if (f.split) { ctx.globalCompositeOperation = "soft-light"; ctx.globalAlpha = f.split[2] * k; const gr = ctx.createLinearGradient(0, H, W, 0); gr.addColorStop(0, f.split[0]); gr.addColorStop(1, f.split[1]); ctx.fillStyle = gr; ctx.fillRect(0, 0, W, H); }
    if (f.lift) { ctx.globalCompositeOperation = "lighten"; ctx.globalAlpha = 1; const v = Math.round(255 * f.lift * k); ctx.fillStyle = `rgb(${v},${v},${v + 4})`; ctx.fillRect(0, 0, W, H); }
    if (f.leak) { ctx.globalCompositeOperation = "screen"; ctx.globalAlpha = f.leak * k * (0.75 + 0.25 * Math.sin(t * 1.3)); const x = W * (0.15 + 0.1 * Math.sin(t * 0.4));
      const gr = ctx.createRadialGradient(x, H * 0.1, 0, x, H * 0.1, Math.max(W, H) * 0.7); gr.addColorStop(0, "rgba(255,150,60,.9)"); gr.addColorStop(0.4, "rgba(255,60,120,.35)"); gr.addColorStop(1, "rgba(255,60,120,0)"); ctx.fillStyle = gr; ctx.fillRect(0, 0, W, H); }
    if (f.vignette) { ctx.globalCompositeOperation = "source-over"; ctx.globalAlpha = 1; const gr = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.hypot(W, H) * 0.6);
      gr.addColorStop(0, "rgba(0,0,0,0)"); gr.addColorStop(1, `rgba(0,0,0,${(f.vignette * k).toFixed(3)})`); ctx.fillStyle = gr; ctx.fillRect(0, 0, W, H); }
    if (f.scan) { ctx.globalCompositeOperation = "multiply"; ctx.globalAlpha = f.scan * k; ctx.fillStyle = "#000"; const step = Math.max(3, Math.round(4 * u)); for (let y = (t * 40) % step; y < H; y += step) ctx.fillRect(0, y, W, Math.max(1, step / 3)); }
    if (f.grain) { ctx.globalCompositeOperation = "overlay"; ctx.globalAlpha = f.grain * k; const n = noiseTile(); const ox = Math.floor(Math.random() * 256), oy = Math.floor(Math.random() * 256);
      ctx.translate(-ox, -oy); for (let y = 0; y < H + 256; y += 256) for (let x = 0; x < W + 256; x += 256) ctx.drawImage(n, x, y); ctx.setTransform(1, 0, 0, 1, 0, 0); }
    if (f.bars && opts.bars !== false && W > H) { ctx.globalCompositeOperation = "source-over"; ctx.globalAlpha = 1; ctx.fillStyle = "#000"; const b = Math.round(H * 0.06 * k); ctx.fillRect(0, 0, W, b); ctx.fillRect(0, H - b, W, b); }
    ctx.restore();
  }

  window.MXFilter = { FILTERS: F, apply, cssOf, supported, byId };
})();
