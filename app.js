import SevenZip from "https://cdn.jsdelivr.net/npm/7z-wasm@1.2.0/+esm";

const themeToggle = document.getElementById("themeToggle");
const themeLabel = document.getElementById("themeLabel");
const prefersDark = window.matchMedia("(prefers-color-scheme: dark)");

function detectedTheme() {
  return prefersDark.matches ? "dark" : "light";
}

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  themeToggle.checked = theme === "dark";
  themeLabel.textContent = theme === "dark" ? "Dark" : "Light";
  localStorage.setItem("archive-tool-theme", theme);
}

function applyInitialTheme() {
  const savedTheme = localStorage.getItem("archive-tool-theme");
  applyTheme(savedTheme || detectedTheme());
}

themeToggle.addEventListener("change", () => {
  applyTheme(themeToggle.checked ? "dark" : "light");
});

prefersDark.addEventListener("change", () => {
  const savedTheme = localStorage.getItem("archive-tool-theme");
  if (!savedTheme) {
    applyTheme(detectedTheme());
  }
});

applyInitialTheme();

async function registerServiceWorker() {
  if (!("serviceWorker" in navigator)) {
    return;
  }

  try {
    await navigator.serviceWorker.register("./sw.js");
  } catch (error) {
    console.error("Service worker registration failed:", error);
  }
}

void registerServiceWorker();

const sevenZip = await SevenZip();

function removeIfExists(path) {
  try {
    sevenZip.FS.unlink(path);
  } catch {}
}

function mkdirIfMissing(path) {
  try {
    sevenZip.FS.mkdir(path);
  } catch {}
}

function clearDir(path) {
  try {
    for (const name of sevenZip.FS.readdir(path)) {
      if (name === "." || name === "..") continue;

      const childPath = `${path}/${name}`;
      const stat = sevenZip.FS.stat(childPath);

      if (sevenZip.FS.isDir(stat.mode)) {
        clearDir(childPath);
        sevenZip.FS.rmdir(childPath);
      } else {
        sevenZip.FS.unlink(childPath);
      }
    }
  } catch {}
}

function safeFileName(name) {
  return name.replace(/[\/\\]/g, "_");
}

function getExtension(filename) {
  return filename.toLowerCase().split(".").pop();
}

const extractArchive = document.getElementById("extractArchive");
const extractPassword = document.getElementById("extractPassword");
const extractButton = document.getElementById("extractButton");
const extractStatus = document.getElementById("extractStatus");
const extractOutput = document.getElementById("extractOutput");

extractButton.onclick = async () => {
  extractStatus.textContent = "";
  extractOutput.innerHTML = "";

  const file = extractArchive.files[0];
  const password = extractPassword.value;

  if (!file) {
    extractStatus.innerHTML = '<p class="error">Please select a .7z or .zip archive.</p>';
    return;
  }

  const ext = getExtension(file.name);

  if (!["7z", "zip"].includes(ext)) {
    extractStatus.innerHTML = '<p class="error">Only .7z and .zip files are supported.</p>';
    return;
  }

  try {
    mkdirIfMissing("/extracted");
    clearDir("/extracted");

    const archivePath = `/extract.${ext}`;
    removeIfExists(archivePath);

    const buffer = await file.arrayBuffer();

    sevenZip.FS.writeFile(
      archivePath,
      new Uint8Array(buffer)
    );

    extractStatus.textContent = "Extracting...";

    const args = [
      "x",
      archivePath,
      "-o/extracted",
      "-y"
    ];

    if (password) {
      args.push(`-p${password}`);
    }

    const result = sevenZip.callMain(args);

    if (result !== 0) {
      extractStatus.innerHTML =
        '<p class="error">Extraction failed. Wrong password or invalid archive.</p>';
      return;
    }

    const txtFiles = [];

    function walk(dir) {
      for (const name of sevenZip.FS.readdir(dir)) {
        if (name === "." || name === "..") continue;

        const path = `${dir}/${name}`;
        const stat = sevenZip.FS.stat(path);

        if (sevenZip.FS.isDir(stat.mode)) {
          walk(path);
        } else if (name.toLowerCase().endsWith(".txt")) {
          txtFiles.push(path);
        }
      }
    }

    walk("/extracted");

    if (txtFiles.length === 0) {
      extractStatus.textContent = "No TXT files found.";
      return;
    }

    extractStatus.innerHTML =
      `<p class="success">Found ${txtFiles.length} TXT file(s).</p>`;

    for (const path of txtFiles) {
      const bytes = sevenZip.FS.readFile(path);
      const text = new TextDecoder("utf-8").decode(bytes);

      const container = document.createElement("div");
      container.className = "file";

      const title = document.createElement("h3");
      title.textContent = path.replace("/extracted/", "");

      const pre = document.createElement("pre");
      pre.textContent = text;

      container.appendChild(title);
      container.appendChild(pre);

      extractOutput.appendChild(container);
    }
  } catch (err) {
    console.error(err);
    extractStatus.innerHTML = `<p class="error">${err.message}</p>`;
  }
};

const createFiles = document.getElementById("createFiles");
const createPassword = document.getElementById("createPassword");
const archiveType = document.getElementById("archiveType");
const archiveName = document.getElementById("archiveName");
const createButton = document.getElementById("createButton");
const createStatus = document.getElementById("createStatus");
const selectedFiles = document.getElementById("selectedFiles");

archiveType.onchange = () => {
  const type = archiveType.value;
  const current = archiveName.value.trim();

  if (!current || current === "archive.7z" || current === "archive.zip") {
    archiveName.value = `archive.${type}`;
    return;
  }

  archiveName.value = current.replace(/\.(7z|zip)$/i, `.${type}`);
};

createFiles.onchange = () => {
  selectedFiles.innerHTML = "";

  for (const file of createFiles.files) {
    const li = document.createElement("li");
    li.textContent = `${file.name} (${file.size} bytes)`;
    selectedFiles.appendChild(li);
  }
};

createButton.onclick = async () => {
  createStatus.textContent = "";

  const files = createFiles.files;
  const password = createPassword.value;
  const type = archiveType.value;

  let name = archiveName.value.trim() || `archive.${type}`;
  name = name.replace(/\.(7z|zip)$/i, "");
  name = `${name}.${type}`;

  if (files.length === 0) {
    createStatus.innerHTML = '<p class="error">Please select files.</p>';
    return;
  }

  try {
    mkdirIfMissing("/input");
    mkdirIfMissing("/output");

    clearDir("/input");
    clearDir("/output");

    for (const file of files) {
      const buffer = await file.arrayBuffer();

      sevenZip.FS.writeFile(
        `/input/${safeFileName(file.name)}`,
        new Uint8Array(buffer)
      );
    }

    createStatus.textContent = "Creating archive...";

    const archivePath = `/output/${name}`;

    const args = [
      "a",
      archivePath,
      "/input/*",
      "-y"
    ];

    if (password) {
      args.push(`-p${password}`);

      if (type === "7z") {
        args.push("-mhe=on");
      }

      if (type === "zip") {
        args.push("-mem=AES256");
      }
    }

    const result = sevenZip.callMain(args);

    if (result !== 0) {
      createStatus.innerHTML = '<p class="error">Failed to create archive.</p>';
      return;
    }

    const archiveData = sevenZip.FS.readFile(archivePath);

    const mimeType =
      type === "zip"
        ? "application/zip"
        : "application/x-7z-compressed";

    const blob = new Blob(
      [archiveData],
      { type: mimeType }
    );

    const url = URL.createObjectURL(blob);

    const link = document.createElement("a");
    link.href = url;
    link.download = name;
    link.textContent = `Download ${name}`;
    link.className = "download-link";

    createStatus.innerHTML = "";

    const p = document.createElement("p");
    p.className = "success";
    p.textContent = "Archive created successfully.";

    createStatus.appendChild(p);
    createStatus.appendChild(link);
  } catch (err) {
    console.error(err);
    createStatus.innerHTML = `<p class="error">${err.message}</p>`;
  }
};
