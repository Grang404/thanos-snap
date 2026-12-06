(function () {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const form = $("controls");
  const fileInput = $("file");
  const drop = $("drop");
  const goBtn = $("go");
  const stats = $("stats");
  const DISCORD_LIMIT = 256 * 1024;

  let sourceImage = null;
  let sourceName = "image";
  let lastUrl = null;

  const FIELDS = [
    "direction",
    "size",
    "particles",
    "speed",
    "drag",
    "jitter",
    "darken",
    "fps",
    "hold",
    "seed",
  ];

  function fillDefaults() {
    for (const name of FIELDS) {
      const value = Snap.DEFAULTS[name];
      form.elements[name].value = value === null ? "" : value;
    }
    syncOutputs();
  }

  function syncOutputs() {
    for (const input of form.querySelectorAll("input[type=range]")) {
      input.parentElement.querySelector("output").textContent = Number(
        input.value,
      ).toFixed(2);
    }
  }

  function readOptions() {
    const opts = {};
    for (const name of FIELDS) {
      const raw = form.elements[name].value;
      if (name === "direction") opts[name] = raw;
      else if (name === "particles") opts[name] = raw ? Number(raw) : null;
      else opts[name] = Number(raw);
    }
    return opts;
  }

  function loadFile(file) {
    if (!file || !file.type.startsWith("image/")) return;
    sourceName = file.name.replace(/\.[^.]+$/, "") || "image";
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      sourceImage = img;
      $("inputPreview").src = url;
      $("inputPreview").hidden = false;
      $("dropHint").hidden = true;
      run();
    };
    img.src = url;
  }

  function formatBytes(n) {
    return n < 1024 * 1024
      ? `${(n / 1024).toFixed(0)} kB`
      : `${(n / 1024 / 1024).toFixed(2)} MB`;
  }

  function run() {
    clearTimeout(pending);
    if (!sourceImage) return;
    setTimeout(() => {
      try {
        const result = Snap.generate(sourceImage, readOptions());
        if (lastUrl) URL.revokeObjectURL(lastUrl);
        lastUrl = URL.createObjectURL(result.blob);

        $("outputPreview").src = lastUrl;
        $("outputPreview").hidden = false;
        $("outputHint").hidden = true;

        goBtn.disabled = false;
        form.elements.particles.placeholder = `max ${result.maxParticles.toLocaleString()}`;

        const fits = result.bytes <= DISCORD_LIMIT;
        stats.innerHTML =
          `${result.width}x${result.height}, ${result.frames} frames, ` +
          `${result.particles.toLocaleString()} of ${result.maxParticles.toLocaleString()} particles<br>` +
          `<span class="${fits ? "ok" : "warn"}">${formatBytes(result.bytes)}` +
          `${fits ? ", fits a Discord emote" : ", too big for a Discord emote"}</span>`;
      } catch (err) {
        stats.textContent = `Error: ${err.message}`;
      }
    }, 20);
  }

  function downloadGif() {
    if (!lastUrl) return;
    const a = document.createElement("a");
    a.href = lastUrl;
    a.download = `${sourceName}-snap.gif`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  fileInput.addEventListener("change", () => loadFile(fileInput.files[0]));

  drop.addEventListener("dragover", (e) => {
    e.preventDefault();
    drop.classList.add("over");
  });
  drop.addEventListener("dragleave", () => drop.classList.remove("over"));
  drop.addEventListener("drop", (e) => {
    e.preventDefault();
    drop.classList.remove("over");
    loadFile(e.dataTransfer.files[0]);
  });

  window.addEventListener("paste", (e) => {
    const item = [...e.clipboardData.items].find((i) =>
      i.type.startsWith("image/"),
    );
    if (item) loadFile(item.getAsFile());
  });

  let pending = null;
  function scheduleRun() {
    clearTimeout(pending);
    const size = Number(form.elements.size.value) || 128;
    pending = setTimeout(run, size > 256 ? 700 : 250);
  }

  form.addEventListener("input", () => {
    syncOutputs();
    scheduleRun();
  });
  form.addEventListener("change", scheduleRun);
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    downloadGif();
  });
  $("reset").addEventListener("click", () => {
    fillDefaults();
    run();
  });

  fillDefaults();
})();
