(function () {
  "use strict";

  const DEFAULTS = {
    size: 128,
    block: 1,
    particles: null,
    frames: 45,
    fps: 25,
    speed: 1.0,
    life: 0.35,
    hold: 500,
    seed: 0,
    direction: "btt",
    drag: 0.9,
    jitter: 0.6,
    darken: 0.75,
  };

  function makeRng(seed) {
    let s = seed >>> 0;
    const random = () => {
      s = (s + 0x6d2b79f5) >>> 0;
      let t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const normal = (mean, sd) => {
      const u = 1 - random(),
        v = random();
      return (
        mean + sd * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v)
      );
    };
    const uniform = (lo, hi) => lo + (hi - lo) * random();
    return { random, normal, uniform };
  }

  function prepareCanvas(img, size) {
    const nw = img.naturalWidth || img.width;
    const nh = img.naturalHeight || img.height;
    const scale = size / Math.max(nw, nh);
    const iw = Math.max(1, Math.round(nw * scale));
    const ih = Math.max(1, Math.round(nh * scale));
    const pad = Math.floor(iw / 2);
    const canvas = document.createElement("canvas");
    canvas.width = iw + pad;
    canvas.height = ih + pad;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    ctx.imageSmoothingEnabled = scale < 1;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, Math.floor(pad / 4), pad, iw, ih);
    return ctx.getImageData(0, 0, canvas.width, canvas.height);
  }

  function build_particles(image, block, rng, direction) {
    const { width: w, height: h, data: src } = image;
    const cols = Math.ceil(w / block);
    const tileToPid = new Map();
    const px = [],
      py = [],
      rgba = [],
      pid = [];
    const tileX = [],
      tileY = [];

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        if (src[i + 3] < 10) continue;
        const tile = Math.floor(y / block) * cols + Math.floor(x / block);
        let id = tileToPid.get(tile);
        if (id === undefined) {
          id = tileToPid.size;
          tileToPid.set(tile, id);
          tileX.push((tile % cols) * block + block / 2);
          tileY.push(Math.floor(tile / cols) * block + block / 2);
        }
        px.push(x);
        py.push(y);
        pid.push(id);
        rgba.push(src[i], src[i + 1], src[i + 2], src[i + 3]);
      }
    }

    const n = tileToPid.size;
    const delay = new Float32Array(n);
    const vx = new Float32Array(n);
    const vy = new Float32Array(n);
    const life = new Float32Array(n);
    for (let p = 0; p < n; p++) {
      const progress = {
        ltr: tileX[p] / w,
        rtl: 1 - tileX[p] / w,
        ttb: tileY[p] / h,
        btt: 1 - tileY[p] / h,
      }[direction];
      delay[p] = progress * 0.55 + rng.random() * 0.2;
      const angle = rng.normal(-Math.PI / 2 + 0.35, 0.45);
      const mag = rng.uniform(0.6, 1.4);
      vx[p] = Math.cos(angle) * mag;
      vy[p] = Math.sin(angle) * mag;
      life[p] = rng.uniform(0.7, 1.3);
    }

    const thresh = new Float32Array(px.length);
    for (let i = 0; i < thresh.length; i++) thresh[i] = rng.random();

    return {
      n,
      count: px.length,
      pid: Int32Array.from(pid),
      px: Float32Array.from(px),
      py: Float32Array.from(py),
      rgba: Uint8Array.from(rgba),
      delay,
      vx,
      vy,
      life,
      thresh,
    };
  }

  function motion_profile(frames, accel, drag) {
    const disp = new Float32Array(frames + 1);
    for (let k = 1; k <= frames; k++) {
      const j = k - 1;
      const speed =
        j < accel ? (j / accel) ** 2 : drag ** Math.max(j - accel, 0);
      disp[k] = disp[k - 1] + speed;
    }
    return disp;
  }

  function interp(disp, age) {
    const last = disp.length - 1;
    if (age >= last) return disp[last];
    const i = Math.floor(age);
    return disp[i] + (disp[i + 1] - disp[i]) * (age - i);
  }

  function render(w, h, data, t, opts, disp, walk) {
    const { frames, speed, life, darken } = opts;
    const accelFrames = life * frames * 0.5;
    const steps = frames + 1;

    const dx = new Float32Array(data.n);
    const dy = new Float32Array(data.n);
    const alpha = new Float32Array(data.n);
    const tint = new Float32Array(data.n);

    for (let p = 0; p < data.n; p++) {
      const age = t - data.delay[p] * frames;
      if (age > 0) {
        const d = interp(disp, age) * speed * 7.0;
        const k = Math.min(Math.floor(age), steps - 1);
        const wi = (p * steps + k) * 2;
        dx[p] = data.vx[p] * d + walk[wi];
        dy[p] = data.vy[p] * d + walk[wi + 1];
      }
      const fadeStart = accelFrames * 1.0;
      const fadeLen = life * frames * 0.6 * data.life[p];
      alpha[p] = Math.min(1, Math.max(0, 1 - (age - fadeStart) / fadeLen));
      tint[p] =
        Math.min(1, Math.max(0, age / (accelFrames * 0.6 + 1e-6))) * darken;
    }

    const out = new Uint8ClampedArray(w * h * 4);
    let drawn = 0;
    for (let i = 0; i < data.count; i++) {
      const p = data.pid[i];
      if (!(alpha[p] > data.thresh[i])) continue;
      if (data.rgba[i * 4 + 3] < 128) continue;
      const x = Math.round(data.px[i] + dx[p]);
      const y = Math.round(data.py[i] + dy[p]);
      if (x < 0 || x >= w || y < 0 || y >= h) continue;
      const tp = tint[p];
      const o = (y * w + x) * 4;
      out[o] = data.rgba[i * 4] * (1 - tp) + 70 * tp;
      out[o + 1] = data.rgba[i * 4 + 1] * (1 - tp) + 45 * tp;
      out[o + 2] = data.rgba[i * 4 + 2] * (1 - tp) + 25 * tp;
      out[o + 3] = 255;
      drawn++;
    }
    return { pixels: out, drawn };
  }

  function generate(img, userOpts) {
    const opts = Object.assign({}, DEFAULTS, userOpts);
    const rng = makeRng(opts.seed);
    const image = prepareCanvas(img, opts.size);
    const { width: w, height: h } = image;

    let block = opts.block;
    if (opts.particles) {
      let opaque = 0;
      for (let i = 3; i < image.data.length; i += 4)
        if (image.data[i] >= 10) opaque++;
      block = Math.max(1, Math.round(Math.sqrt(opaque / opts.particles)));
    }

    const data = build_particles(image, block, rng, opts.direction);
    const accel = Math.max(1, opts.life * opts.frames * 0.5);
    const disp = motion_profile(opts.frames, accel, opts.drag);

    const steps = opts.frames + 1;
    const walk = new Float32Array(data.n * steps * 2);
    for (let p = 0; p < data.n; p++) {
      let ax = 0,
        ay = 0;
      for (let k = 0; k < steps; k++) {
        ax += rng.normal(0, opts.jitter);
        ay += rng.normal(0, opts.jitter);
        walk[(p * steps + k) * 2] = ax;
        walk[(p * steps + k) * 2 + 1] = ay;
      }
    }

    const frameDelay = 1000 / opts.fps;
    const frames = [];
    const push = (pixels, delay) => {
      const q = GifWriter.quantize(pixels, 255);
      frames.push({ palette: q.palette, indices: q.indices, delay });
    };

    push(image.data, opts.hold);
    const maxT = opts.frames * 4;
    for (let t = 1; t <= maxT; t++) {
      const { pixels, drawn } = render(w, h, data, t, opts, disp, walk);
      if (!drawn) break;
      push(pixels, frameDelay);
    }
    push(new Uint8ClampedArray(w * h * 4), frameDelay);

    const bytes = GifWriter.encode(frames, w, h);
    return {
      blob: new Blob([bytes], { type: "image/gif" }),
      bytes: bytes.length,
      frames: frames.length,
      particles: data.n,
      maxParticles: data.count,
      block,
      width: w,
      height: h,
    };
  }

  window.Snap = { generate, DEFAULTS };
})();
