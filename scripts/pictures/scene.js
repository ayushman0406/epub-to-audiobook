// Draws the picture at the top of the pages: an open book whose two pages are hills, with the sun (or the moon) in the fold.
// It runs in the browser scripts/make-pictures.mjs opens. drawScene(options) returns a canvas that is see-through below the
// pages' edge, where the site's own page colour shows. Lengths are CSS pixels of the finished picture; `scale` is its density.
(() => {
  const TAU = Math.PI * 2;
  const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const ease = (t) => t * t * (3 - 2 * t);
  const step = (a, b, v) => ease(clamp((v - a) / (b - a)));
  const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const css = ([r, g, b], a = 1) => `rgb(${r | 0} ${g | 0} ${b | 0} / ${a})`;
  const mix = (a, b, t) => a.map((v, i) => lerp(v, b[i], t));

  function rng(seed) {
    let a = seed | 0;
    return () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function noise(seed) {
    const r = rng(seed);
    const p = [...Array(256).keys()];
    for (let i = 255; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; }
    const P = new Uint8Array(512).map((_, i) => p[i & 255]);
    const V = new Float32Array(256).map(() => r());
    const h = (a, b) => V[P[P[a & 255] + (b & 255)]];
    return (x, y) => {
      const xi = Math.floor(x), yi = Math.floor(y), u = ease(x - xi), v = ease(y - yi);
      return lerp(lerp(h(xi, yi), h(xi + 1, yi), u), lerp(h(xi, yi + 1), h(xi + 1, yi + 1), u), v);
    };
  }

  // edge: how thick and how strong the line along the pages is. stars: the share of the scene's stars that is out, how far down
  // the sky they come, and how far from the sun the first ones stand. flock: what the letters turn into.
  const THEMES = {
    day: {
      inks: ['#1b3c9c', '#254cb8', '#3f73d4', '#7ba8e8', '#c3d9f3', '#fbeab9', '#ffd768', '#ffc845'],
      at: [0, 0.2, 0.37, 0.52, 0.64, 0.74, 0.85, 0.94],
      disc: '#ffab24', discEdge: '#fff4d0', cloud: '#fbfaf7', cloudShade: '#a9c8f0',
      ink: '#152452', page: '#fbfaf7', speck: '#eef3fb', mark: '#152452', flock: '#152452',
      edge: [3.1, 1], birds: true,
    },
    sunset: {
      inks: ['#3a1c5c', '#57297a', '#8c3581', '#c9486f', '#ee6b50', '#fb964a', '#ffc05c', '#ffdc92'],
      at: [0, 0.19, 0.35, 0.49, 0.62, 0.74, 0.86, 0.95],
      disc: '#ee4423', discEdge: '#ffe3ab', cloud: '#ffb497', cloudShade: '#b9527f',
      ink: '#1c0828', page: '#32143c', speck: '#ffd3bd', mark: '#f3bfb0', flock: '#2a1040',
      edge: [1.5, 0.9], birds: true, stars: { share: 0.22, down: 0.62, aside: 0.55 },
    },
    night: {
      inks: ['#0a1230', '#101b45', '#182a63', '#233b82', '#3451a3', '#5a77c4', '#b9c6e6', '#f0e6c4'],
      at: [0, 0.22, 0.4, 0.56, 0.7, 0.82, 0.92, 0.985],
      disc: '#f7ebc3', discEdge: '#fdf8e6', cloud: '#2b4288', cloudShade: '#182a63',
      ink: '#070d22', page: '#0e1530', speck: '#6d86c8', mark: '#a9b9e6', flock: '#f7ebc3',
      edge: [1.5, 0.9], moonlight: '#f0e6c4', stars: { share: 1, down: 1, aside: 0 },
    },
  };

  window.drawScene = function drawScene(options) {
    const { width: W, height: H, scale: K, theme, gutter: gx, base, rise, pageWidth, reach, figure, clouds, flock, text, seed = 7, discRadius = 44, discLift = 58, fontPx = 13 } = options;
    const T = THEMES[theme];
    const w = Math.round(W * K), h = Math.round(H * K);
    const make = () => Object.assign(document.createElement('canvas'), { width: w, height: h });

    // The tops of the two pages: steep at the fold, highest a third of the way out, then easing down.
    const shape = (t) => (1 - Math.exp(-t * 9)) * (1 - 0.42 * Math.pow(clamp(t, 0, 1.6), 1.6));
    const pageTop = (x, flat = 1) => base - rise * flat * shape(Math.abs(x - gx) / pageWidth);

    const sun = { x: gx, y: base - discLift };
    const SINK = options.sinkRings ?? 0.5;
    const out = make();
    const ctx = out.getContext('2d');

    // 1. The sky, in flat inks parted by strokes that follow rings around the fold.
    const inks = T.inks.map(hex);
    const cloudInk = hex(T.cloud), cloudShade = hex(T.cloudShade), speck = hex(T.speck), disc = hex(T.disc), discEdge = hex(T.discEdge);
    const nA = noise(seed), nB = noise(seed + 1), nC = noise(seed + 2), nD = noise(seed + 3), nE = noise(seed + 4);
    const image = ctx.createImageData(w, h);
    const data = image.data;
    const inkAt = (v) => {
      let i = 0;
      while (i < inks.length - 1 && v > T.at[i + 1]) i++;
      if (i === inks.length - 1) return inks[i];
      const soft = 0.012;
      const t = step(T.at[i + 1] - soft, T.at[i + 1], v);
      return t === 0 ? inks[i] : mix(inks[i], inks[i + 1], t);
    };
    for (let py = 0; py < h; py++) {
      for (let px = 0; px < w; px++) {
        const x = px / K, y = py / K;
        // Hand-cut edges wobble a little.
        const wob = (nD(x / 5, y / 5) - 0.5) * 1.6;
        const edge = pageTop(x) + wob * 0.7;
        const alpha = clamp((edge - y) * K + 0.5);
        if (alpha <= 0) continue;
        const dx = x - sun.x, dy = y - sun.y;
        const near = Math.hypot(dx, dy);
        const sinkBy = SINK * step(discRadius * 0.7, discRadius * 3.2, near);
        const q = 1 - sinkBy * sinkBy;
        const r = (-sinkBy * dy + Math.sqrt(sinkBy * sinkBy * dy * dy + q * near * near)) / q;
        const a = Math.atan2(dx, r * sinkBy - dy);
        const light = Math.pow(clamp(1 - (r - discRadius) / reach), 1.5);
        // Strokes: thin across the ring, long around it.
        const s1 = nA(r / 3.1, a * 10 + 40), s2 = nB(r / 6.5, a * 6 + 90), s3 = nC(r / 1.9, a * 22 + 10);
        const strokes = (s1 - 0.5) * 0.2 + (s2 - 0.5) * 0.17 + (s3 - 0.5) * 0.07;
        // Fewer strokes at the very top, where the header's words go.
        const calm = lerp(0.35, 1, step(20, 130, y));
        let c = inkAt(clamp(light + strokes * calm * lerp(0.55, 1, step(0, 0.25, light))));
        // The disc
        const edgeR = discRadius + (nE(Math.atan2(dx, -dy) * 9 + 30, 3) - 0.5) * discRadius * 0.06;
        const inRim = clamp((edgeR + discRadius * 0.13 - near) * K + 0.5);
        if (inRim > 0) c = mix(c, discEdge, inRim);
        const inDisc = clamp((edgeR - near) * K + 0.5);
        if (inDisc > 0) {
          const cut = nA(y / 2.6, x / 26 + 7);
          const face = cut > 0.8 ? mix(disc, discEdge, 0.9) : disc;
          c = mix(c, face, inDisc);
        }
        // Clouds: lobes on a flat base, shaded with level strokes.
        for (const cloud of clouds) {
          const u = (x - cloud.x) / cloud.size, v = (y - cloud.y) / cloud.size;
          if (u < -1.7 || u > 1.7 || v < -1 || v > 0.3) continue;
          let f = -1;
          for (const [lx, ly, lr] of cloud.lobes) f = Math.max(f, lr - Math.hypot(u - lx, (v - ly) * 1.1));
          f = Math.min(f, 0.06 - v + (nA(x / 14, 60) - 0.5) * 0.07);
          f += (nD(x / 4, y / 4) - 0.5) * 0.035;
          const m = clamp(f * cloud.size * K + 0.5);
          if (m <= 0) continue;
          const low = step(-0.42, 0.06, v);
          const cut = nB(y / 2.7 + (x - cloud.x) * (x - cloud.x) / (cloud.size * 60), x / 30);
          const shade = clamp((low * 0.95 - cut) * 9);
          c = mix(c, mix(cloudInk, cloudShade, shade), m);
        }
        // Ink that didn't take: fine specks of paper, and a little unevenness.
        const grain = nC(x * 1.15, y * 1.15) * 0.62 + nD(x * 2.3, y * 2.3) * 0.38;
        const patch = nE(x / 70, y / 40);
        const bare = clamp((grain - lerp(0.86, 0.79, patch)) * 16) * lerp(0.35, 0.75, patch) * lerp(0.4, 1, step(10, 110, y));
        c = mix(c, speck, bare);
        const i = (py * w + px) * 4;
        data[i] = c[0]; data[i + 1] = c[1]; data[i + 2] = c[2]; data[i + 3] = alpha * 255;
      }
    }
    ctx.putImageData(image, 0, 0);

    const layer = make();
    const g = layer.getContext('2d');
    g.scale(K, K);
    g.lineCap = 'round'; g.lineJoin = 'round';
    const rand = rng(seed * 31 + 5);

    // 2. The top edge of the pages, an inked line that swells and thins.
    const inkLine = (from, to, offset, weight, alpha) => {
      g.fillStyle = css(hex(T.ink), alpha);
      g.beginPath();
      const pts = [];
      for (let x = from; x <= to; x += 2) pts.push([x, pageTop(x) + offset, weight * (0.55 + 0.75 * nA(x / 46, offset + 3))]);
      pts.forEach(([x, y, t], i) => (i ? g.lineTo(x, y - t / 2) : g.moveTo(x, y - t / 2)));
      pts.reverse().forEach(([x, y, t]) => g.lineTo(x, y + t / 2));
      g.closePath();
      g.fill();
    };
    inkLine(-4, W + 4, 0, ...T.edge);
    if (T.moonlight) {
      // Moonlight along the edges.
      for (const side of [-1, 1]) {
        for (let d = 6; d < pageWidth; d += 9 + rand() * 12) {
          const x = gx + side * d, len = 5 + rand() * 16;
          g.strokeStyle = css(hex(T.moonlight), 0.75 * Math.pow(1 - d / pageWidth, 1.6));
          g.lineWidth = 1.3;
          g.beginPath(); g.moveTo(x, pageTop(x) - 0.6); g.lineTo(x + side * len, pageTop(x + side * len) - 0.6); g.stroke();
        }
      }
    }

    // 3. Lines of print that follow the pages, flattening and fading towards the reader.
    const words = make();
    const p = words.getContext('2d');
    p.scale(K, K);
    if (text) {
      for (const [side, story] of [[-1, text.left], [1, text.right]]) {
        const inner = gx + side * options.margin.inner, outer = gx + side * options.margin.outer;
        const x0 = Math.min(inner, outer), x1 = Math.max(inner, outer), measure = x1 - x0;
        const rows = [];
        if (story.heading) rows.push({ row: story.heading, head: true });
        p.font = `450 ${fontPx}px Literata`;
        let row = '';
        for (const word of story.body.split(' ')) {
          if (row && p.measureText(`${row} ${word}`).width > measure) { rows.push({ row }); row = word; } else row = row ? `${row} ${word}` : word;
        }
        rows.slice(0, options.fade.length).forEach(({ row, head }, n) => {
          const flat = Math.pow(0.78, n + 1);
          const down = options.firstLine + n * fontPx * 1.6;
          p.font = head ? `650 ${fontPx * 1.12}px Literata` : `450 ${fontPx}px Literata`;
          p.fillStyle = css(hex(T.mark), options.fade[n]);
          const natural = p.measureText(row).width;
          const gap = head ? 0 : (measure - natural) / Math.max(1, row.split(' ').length - 1);
          let x = head ? x0 + (measure - natural) / 2 : x0;
          for (const ch of row) {
            const cw = p.measureText(ch).width;
            const y = pageTop(x + cw / 2, flat) + down - rise * (1 - flat) * 0.6;
            const slope = (pageTop(x + cw + 1, flat) - pageTop(x - 1, flat)) / (cw + 2);
            p.save(); p.translate(x, y); p.rotate(Math.atan(slope)); p.fillText(ch, 0, 0); p.restore();
            x += cw + (ch === ' ' ? gap : 0);
          }
        });
      }
    }

    // 4. A word leaves the book letter by letter, and the letters turn into birds (or, at night, stars).
    if (flock) {
      const [a, b, c, d] = flock.path;
      const bez = (t) => { const q = 1 - t; return [0, 1].map((i) => q * q * q * a[i] + 3 * q * q * t * b[i] + 3 * q * t * t * c[i] + t * t * t * d[i]); };
      const colour = css(hex(T.flock));
      const letters = [...flock.word].reverse();
      letters.forEach((ch, i) => {
        const t = lerp(flock.from, flock.turn, letters.length > 1 ? i / (letters.length - 1) : 0);
        const [x, y] = bez(t);
        g.save(); g.translate(x, y + (i % 2 ? -1 : 1) * flock.sway); g.rotate(((i * 0.618) % 1 - 0.5) * (i === letters.length - 1 ? 0.1 : 0.6));
        g.fillStyle = colour; g.textAlign = 'center';
        g.font = `650 ${lerp(1, 1.35, i / letters.length) * flock.px}px Literata`;
        g.fillText(ch, 0, 0);
        g.restore();
      });
      const placed = [];
      for (let i = 0, tries = 0; i < flock.count && tries < 4000; tries++) {
        const t = lerp(flock.turn + 0.1, 1, rand());
        const [bx, by] = bez(t);
        const x = bx + (rand() - 0.5) * flock.spread * 1.2, y = by + (rand() - 0.5) * flock.spread * lerp(0.6, 1.2, t);
        if (placed.some(([px, py]) => Math.hypot(px - x, (py - y) * 1.5) < flock.apart)) continue;
        placed.push([x, y]); i++;
        g.save(); g.translate(x, y); g.fillStyle = colour;
        if (!T.birds) star(g, lerp(3.2, 6, rand()) * flock.size);
        else {
          // A bird: two wing strokes, thick at the body.
          const size = lerp(7.5, 12.5, rand()) * flock.size, lift = lerp(0.3, 0.9, rand());
          g.rotate((rand() - 0.5) * 0.5 - 0.1);
          g.beginPath();
          g.moveTo(-size, -size * lift);
          g.quadraticCurveTo(-size * 0.45, -size * lift * 1.05, 0, 0);
          g.quadraticCurveTo(size * 0.5, -size * lift * 1.15, size * 1.05, -size * lift * 0.75);
          g.quadraticCurveTo(size * 0.5, -size * lift * 0.62, size * 0.06, size * 0.26);
          g.quadraticCurveTo(-size * 0.4, -size * lift * 0.5, -size, -size * lift);
          g.fill();
        }
        g.restore();
      }
    }
    if (T.stars) {
      const { share, down, aside } = T.stars;
      for (let i = 0; i < options.stars * share; i++) {
        const x = rand() * W, y = Math.pow(rand(), 1.25) * (base - rise - 24) * down;
        if (Math.abs(x - gx) < reach * aside) { i -= 0.5; continue; }
        if (Math.hypot(x - sun.x, y - sun.y) < discRadius * 2.6) { i -= 0.5; continue; }
        const near = clouds.some((c) => Math.abs(x - c.x) < c.size * 1.45 && y > c.y - c.size * 0.95 && y < c.y + c.size * 0.2);
        if (near) { i -= 0.5; continue; }
        g.save(); g.translate(x, y); g.fillStyle = css(hex('#e9eefc'), lerp(0.35, 0.95, rand()));
        if (rand() < 0.16) star(g, lerp(2.4, 4.4, rand())); else { g.beginPath(); g.arc(0, 0, lerp(0.5, 1.25, rand()), 0, TAU); g.fill(); }
        g.restore();
      }
    }

    // 5. The listener, lying on the page.
    if (figure) {
      const x = figure.x, slope = Math.atan((pageTop(x + 70) - pageTop(x - 70)) / 140);
      g.save();
      g.translate(x, pageTop(x) + figure.sink);
      g.rotate(slope * 0.92);
      g.scale(figure.scale, figure.scale);
      window.drawListener(g, theme);
      g.restore();
    }

    // Nudge the drawn shapes about, as if they had been cut by hand, and let the paper show through a little.
    const src = g.getImageData(0, 0, w, h), dst = g.createImageData(w, h);
    const nX = noise(seed + 11), nY = noise(seed + 12), nG = noise(seed + 13);
    for (let py = 0; py < h; py++) for (let px = 0; px < w; px++) {
      const x = px / K, y = py / K;
      const ox = (nX(x / 3.2, y / 3.2) - 0.5) * options.wobble * K, oy = (nY(x / 3.2, y / 3.2) - 0.5) * options.wobble * K;
      const sx = clamp(px + ox, 0, w - 1.001), sy = clamp(py + oy, 0, h - 1.001);
      const x0 = sx | 0, y0 = sy | 0, fx = sx - x0, fy = sy - y0;
      const i00 = (y0 * w + x0) * 4, i10 = i00 + 4, i01 = i00 + w * 4, i11 = i01 + 4;
      const w00 = (1 - fx) * (1 - fy), w10 = fx * (1 - fy), w01 = (1 - fx) * fy, w11 = fx * fy;
      const s = src.data, A = s[i00 + 3] * w00 + s[i10 + 3] * w10 + s[i01 + 3] * w01 + s[i11 + 3] * w11;
      if (A < 1) continue;
      const o = (py * w + px) * 4;
      for (let ch = 0; ch < 3; ch++) dst.data[o + ch] = (s[i00 + ch] * s[i00 + 3] * w00 + s[i10 + ch] * s[i10 + 3] * w10 + s[i01 + ch] * s[i01 + 3] * w01 + s[i11 + ch] * s[i11 + 3] * w11) / A;
      const bare = clamp((nG(x * 1.3, y * 1.3) - 0.86) * 14) * 0.45;
      dst.data[o + 3] = A * (1 - bare);
    }
    g.putImageData(dst, 0, 0);
    ctx.drawImage(words, 0, 0);
    ctx.drawImage(layer, 0, 0);
    return out;
  };

  function star(g, r) {
    g.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i * TAU) / 8 - TAU / 4, q = i % 2 ? r * 0.26 : r;
      g[i ? 'lineTo' : 'moveTo'](Math.cos(a) * q, Math.sin(a) * q);
    }
    g.closePath(); g.fill();
  }
})();
