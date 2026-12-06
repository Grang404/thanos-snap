(function () {
  "use strict";

  function quantize(rgba, maxColors) {
    const hist = new Uint32Array(32768);
    for (let i = 0; i < rgba.length; i += 4) {
      if (rgba[i + 3] < 128) continue;
      hist[
        ((rgba[i] >> 3) << 10) | ((rgba[i + 1] >> 3) << 5) | (rgba[i + 2] >> 3)
      ]++;
    }

    const entries = [];
    for (let k = 0; k < 32768; k++) {
      if (hist[k])
        entries.push({
          r: k >> 10,
          g: (k >> 5) & 31,
          b: k & 31,
          c: hist[k],
          k,
        });
    }
    if (!entries.length) entries.push({ r: 0, g: 0, b: 0, c: 1, k: 0 });

    const boxStats = (items) => {
      let lo = [31, 31, 31],
        hi = [0, 0, 0],
        count = 0;
      for (const e of items) {
        const v = [e.r, e.g, e.b];
        for (let j = 0; j < 3; j++) {
          if (v[j] < lo[j]) lo[j] = v[j];
          if (v[j] > hi[j]) hi[j] = v[j];
        }
        count += e.c;
      }
      const ranges = [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]];
      const axis = ranges.indexOf(Math.max(...ranges));
      return { items, count, axis, range: ranges[axis] };
    };

    const boxes = [boxStats(entries)];
    while (boxes.length < maxColors) {
      let best = -1,
        score = 0;
      for (let i = 0; i < boxes.length; i++) {
        const s = boxes[i].range * boxes[i].count;
        if (boxes[i].items.length > 1 && s > score) {
          score = s;
          best = i;
        }
      }
      if (best < 0) break;
      const box = boxes[best];
      const key = ["r", "g", "b"][box.axis];
      box.items.sort((a, b) => a[key] - b[key]);
      let acc = 0,
        cut = 1;
      for (let i = 0; i < box.items.length - 1; i++) {
        acc += box.items[i].c;
        if (acc >= box.count / 2) {
          cut = i + 1;
          break;
        }
      }
      boxes.splice(
        best,
        1,
        boxStats(box.items.slice(0, cut)),
        boxStats(box.items.slice(cut)),
      );
    }

    const palette = new Uint8Array(768);
    const lookup = new Uint8Array(32768);
    boxes.forEach((box, idx) => {
      let r = 0,
        g = 0,
        b = 0;
      for (const e of box.items) {
        r += e.r * e.c;
        g += e.g * e.c;
        b += e.b * e.c;
        lookup[e.k] = idx;
      }
      palette[idx * 3] = Math.round((r / box.count) * 8.226);
      palette[idx * 3 + 1] = Math.round((g / box.count) * 8.226);
      palette[idx * 3 + 2] = Math.round((b / box.count) * 8.226);
    });

    const indices = new Uint8Array(rgba.length / 4);
    for (let i = 0, p = 0; i < rgba.length; i += 4, p++) {
      indices[p] =
        rgba[i + 3] < 128
          ? 255
          : lookup[
              ((rgba[i] >> 3) << 10) |
                ((rgba[i + 1] >> 3) << 5) |
                (rgba[i + 2] >> 3)
            ];
    }
    return { palette, indices };
  }

  function lzw(indices) {
    const out = [];
    let cur = 0,
      bits = 0,
      codeSize = 9,
      next = 258;
    let table = new Map();

    const emit = (code) => {
      cur |= code << bits;
      bits += codeSize;
      while (bits >= 8) {
        out.push(cur & 255);
        cur >>>= 8;
        bits -= 8;
      }
    };

    emit(256);
    let prefix = indices[0];
    for (let i = 1; i < indices.length; i++) {
      const k = indices[i];
      const key = (prefix << 8) | k;
      const hit = table.get(key);
      if (hit !== undefined) {
        prefix = hit;
        continue;
      }
      emit(prefix);
      if (next === 4096) {
        emit(256);
        next = 258;
        codeSize = 9;
        table = new Map();
      } else {
        if (next >= 1 << codeSize) codeSize++;
        table.set(key, next++);
      }
      prefix = k;
    }
    emit(prefix);
    emit(257);
    if (bits > 0) out.push(cur & 255);
    return out;
  }

  function encode(frames, width, height) {
    const bytes = [];
    const u16 = (v) => bytes.push(v & 255, (v >> 8) & 255);
    const str = (s) => {
      for (const ch of s) bytes.push(ch.charCodeAt(0));
    };

    str("GIF89a");
    u16(width);
    u16(height);
    bytes.push(0x00, 0, 0);

    bytes.push(0x21, 0xff, 11);
    str("NETSCAPE2.0");
    bytes.push(3, 1);
    u16(0);
    bytes.push(0);

    for (const f of frames) {
      bytes.push(0x21, 0xf9, 4, (2 << 2) | 1);
      u16(Math.max(2, Math.round(f.delay / 10)));
      bytes.push(255, 0);

      bytes.push(0x2c);
      u16(0);
      u16(0);
      u16(width);
      u16(height);
      bytes.push(0x87);
      for (let i = 0; i < 768; i++) bytes.push(f.palette[i]);

      bytes.push(8);
      const data = lzw(f.indices);
      for (let i = 0; i < data.length; i += 255) {
        const chunk = data.slice(i, i + 255);
        bytes.push(chunk.length, ...chunk);
      }
      bytes.push(0);
    }
    bytes.push(0x3b);
    return new Uint8Array(bytes);
  }

  window.GifWriter = { quantize, encode };
})();
