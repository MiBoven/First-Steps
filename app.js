// ======================================================================
// Offline support (PWA)
// ======================================================================
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/service-worker.js').catch(() => {
      // Offline support just won't be available this session — the app
      // still works fully online without it.
    });
  });
}

// ======================================================================
// Theme (toggled from the menu)
// ======================================================================
const root = document.documentElement;
const themeSwitch = document.getElementById('themeSwitch');
function setTheme(t) {
  root.setAttribute('data-theme', t);
  localStorage.setItem('firststeps-theme', t);
  themeSwitch.classList.toggle('on', t === 'dark');
}
setTheme(localStorage.getItem('firststeps-theme') || 'dark');
document.getElementById('menuThemeToggle').addEventListener('click', () => {
  setTheme(root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark');
});

// ======================================================================
// Fullscreen
// ======================================================================
document.getElementById('fullscreenToggle').addEventListener('click', () => {
  if (document.fullscreenElement) {
    document.exitFullscreen();
  } else {
    document.documentElement.requestFullscreen().catch(() => {});
  }
});

// ======================================================================
// Menu dropdown
// ======================================================================
const menuToggle = document.getElementById('menuToggle');
const menuDropdown = document.getElementById('menuDropdown');
menuToggle.addEventListener('click', (e) => {
  e.stopPropagation();
  menuDropdown.style.display = menuDropdown.style.display === 'block' ? 'none' : 'block';
});
document.addEventListener('click', () => { menuDropdown.style.display = 'none'; });

// ---------- Modals (About, Settings) ----------
function wireModal(modalId, openButtonId) {
  const modal = document.getElementById(modalId);
  document.getElementById(openButtonId).addEventListener('click', () => {
    menuDropdown.style.display = 'none';
    modal.classList.add('open');
  });
  modal.querySelector('[data-close]').addEventListener('click', () => {
    modal.classList.remove('open');
  });
  modal.addEventListener('click', (e) => {
    if (e.target === modal) modal.classList.remove('open');
  });
}
wireModal('modalAbout', 'menuAbout');
wireModal('modalSettings', 'menuSettings');
document.getElementById('resetSettingsBtn').addEventListener('click', () => {
  if (!confirm('Reset theme and saved favicon choices on this device?')) return;
  try {
    Object.keys(localStorage).filter(k => k.startsWith('firststeps-')).forEach(k => localStorage.removeItem(k));
  } catch (e) {}
  location.reload();
});

// ======================================================================
// View routing (home <-> favicon tool)
// ======================================================================
const homeView = document.getElementById('homeView');
const faviconView = document.getElementById('faviconView');
const webCardHouseView = document.getElementById('webCardHouseView');
const shareView = document.getElementById('shareView');
const knowledgeView = document.getElementById('knowledgeView');
const knowledgeDetailView = document.getElementById('knowledgeDetailView');
const brandHome = document.getElementById('brandHome');

function hideAllViews() {
  homeView.hidden = true;
  faviconView.hidden = true;
  webCardHouseView.hidden = true;
  shareView.hidden = true;
  knowledgeView.hidden = true;
  knowledgeDetailView.hidden = true;
}
function showHome() {
  hideAllViews();
  clearSharedFile();
  homeView.hidden = false;
}
function showFavicon() {
  hideAllViews();
  faviconView.hidden = false;
}
function showWebCardHouse() {
  hideAllViews();
  webCardHouseView.hidden = false;
  bkRenderAll();
}
document.getElementById('openFavicon').addEventListener('click', showFavicon);
document.getElementById('backBtn').addEventListener('click', showHome);
document.getElementById('openWebCardHouse').addEventListener('click', showWebCardHouse);
document.getElementById('backBtnWebCardHouse').addEventListener('click', showHome);
document.getElementById('backBtnShare').addEventListener('click', showHome);
brandHome.addEventListener('click', showHome);
brandHome.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); showHome(); }
});

// ======================================================================
// Favicon tool: state
// ======================================================================
const drop = document.getElementById('drop');
const fileInput = document.getElementById('fileInput');
const cropCard = document.getElementById('cropCard');
const cropStage = document.getElementById('cropStage');
const sourceImg = document.getElementById('sourceImg');
const cropBox = document.getElementById('cropBox');
const cropHint = document.getElementById('cropHint');
const optionsCard = document.getElementById('optionsCard');
const generateBtn = document.getElementById('generateBtn');
const sizeWarning = document.getElementById('sizeWarning');
const resultButtons = document.getElementById('resultButtons');
const zipNameRow = document.getElementById('zipNameRow');
const zipNameInput = document.getElementById('zipNameInput');
const resultList = document.getElementById('resultList');
const downloadAllBtn = document.getElementById('downloadAllBtn');
const zipBtn = document.getElementById('zipBtn');

const MIN_RECOMMENDED = 512;
let naturalWidth = 0;
let naturalHeight = 0;
let generatedFiles = []; // { name, blob }
let uploadedFileBaseName = 'favicons';
let isSvgSource = false;

// ---------- Option checkboxes + localStorage ----------
const optionIds = ['opt-ico', 'opt-16', 'opt-32', 'opt-apple', 'opt-192', 'opt-512', 'opt-manifest', 'opt-share'];
const OPTIONS_KEY = 'firststeps-favicon-options';

function loadOptions() {
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(OPTIONS_KEY) || '{}'); } catch (e) { saved = {}; }
  optionIds.forEach(id => {
    if (id in saved) document.getElementById(id).checked = saved[id];
  });
  applyManifestLock();
}
function saveOptions() {
  const state = {};
  optionIds.forEach(id => { state[id] = document.getElementById(id).checked; });
  localStorage.setItem(OPTIONS_KEY, JSON.stringify(state));
}
function applyManifestLock() {
  const manifestChecked = document.getElementById('opt-manifest').checked;
  const opt192 = document.getElementById('opt-192');
  const opt512 = document.getElementById('opt-512');
  if (manifestChecked) {
    opt192.checked = true;
    opt512.checked = true;
  }
  opt192.disabled = manifestChecked;
  opt512.disabled = manifestChecked;
  opt192.closest('.opt-row').classList.toggle('locked', manifestChecked);
  opt512.closest('.opt-row').classList.toggle('locked', manifestChecked);
  // The share-target option only makes sense together with a manifest
  const optShare = document.getElementById('opt-share');
  optShare.disabled = !manifestChecked;
  optShare.closest('.opt-row').classList.toggle('locked', !manifestChecked);
}
optionIds.forEach(id => {
  document.getElementById(id).addEventListener('change', () => {
    applyManifestLock();
    saveOptions();
  });
});
loadOptions();

// ---------- File loading ----------
const sourceToggle = document.getElementById('sourceToggle');
const sourceHint = document.getElementById('sourceHint');
const sourceHints = {
  images: 'Photo picker — fast, but SVGs and other non-photo files may not show up here.',
  files: 'File browser — slower to open, but shows every file type, including SVGs.'
};
sourceToggle.addEventListener('click', (e) => {
  const btn = e.target.closest('.seg-btn');
  if (!btn) return;
  sourceToggle.querySelectorAll('.seg-btn').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  const mode = btn.dataset.mode;
  fileInput.accept = mode === 'files' ? '*/*' : 'image/*';
  sourceHint.textContent = sourceHints[mode];
});

drop.addEventListener('click', () => fileInput.click());
['dragenter', 'dragover'].forEach(ev => drop.addEventListener(ev, e => {
  e.preventDefault(); drop.classList.add('drag');
}));
['dragleave', 'drop'].forEach(ev => drop.addEventListener(ev, e => {
  e.preventDefault(); drop.classList.remove('drag');
}));
drop.addEventListener('drop', e => {
  if (e.dataTransfer.files[0]) loadImageFile(e.dataTransfer.files[0]);
});
fileInput.addEventListener('change', e => {
  if (e.target.files[0]) loadImageFile(e.target.files[0]);
  fileInput.value = '';
});

document.addEventListener('paste', (e) => {
  if (faviconView.hidden) return;
  const items = e.clipboardData && e.clipboardData.items;
  if (!items) return;
  for (const item of items) {
    if (item.type.startsWith('image/')) {
      const file = item.getAsFile();
      if (file) loadImageFile(file);
      e.preventDefault();
      break;
    }
  }
});

function loadImageFile(file) {
  if (!file.type.startsWith('image/')) {
    alert('Please choose an image file.');
    return;
  }
  uploadedFileBaseName = file.name.replace(/\.[^./\\]+$/, '').replace(/[/\\]/g, '') || 'image';
  isSvgSource = file.type === 'image/svg+xml' || /\.svg$/i.test(file.name);
  zipNameInput.value = `favicons--${uploadedFileBaseName}`;
  const url = URL.createObjectURL(file);
  sourceImg.onload = () => {
    naturalWidth = sourceImg.naturalWidth;
    naturalHeight = sourceImg.naturalHeight;
    cropCard.hidden = false;
    optionsCard.hidden = false;
    generateBtn.hidden = false;
    resultButtons.hidden = true;
    resultList.innerHTML = '';
    sizeWarning.hidden = true;
    generatedFiles = [];
    // Give the browser a tick to lay out the stage before measuring it
    requestAnimationFrame(() => {
      sizeImageToStage();
      initCropBox();
    });
  };
  sourceImg.src = url;
}

// Sets the image's rendered box directly in pixels — scaled UP to fill the
// stage for a small source (e.g. a compact SVG with an intrinsic size of
// 100x100), or scaled DOWN to fit for a large one — so clientWidth/
// clientHeight always exactly equal what's actually on screen. Relying on
// CSS auto-sizing here doesn't work: it happily scales large images down,
// but never scales a small image up to fill the space.
// Width always fills the full stage; height just follows from the aspect
// ratio. The height cap only kicks in for a pathologically extreme portrait
// aspect ratio, so a normal image (including a square logo on a wide
// desktop window) always gets the full stage width.
function sizeImageToStage() {
  if (!naturalWidth || !naturalHeight) return;
  const stageW = cropStage.clientWidth;
  const aspect = naturalWidth / naturalHeight;
  let w = stageW;
  let h = w / aspect;
  const maxH = window.innerHeight * 3;
  if (h > maxH) {
    h = maxH;
    w = h * aspect;
  }
  sourceImg.style.width = Math.round(w) + 'px';
  sourceImg.style.height = Math.round(h) + 'px';
}

// ---------- Crop box: init, drag, resize ----------
// The crop box is always bounded against the image's own rendered box
// (getImgRect), not the wider stage — a portrait image can render
// narrower than the stage, leaving empty space on the sides, and the
// box must not be movable into that empty space.
function getImgRect() {
  return {
    left: sourceImg.offsetLeft,
    top: sourceImg.offsetTop,
    width: sourceImg.clientWidth,
    height: sourceImg.clientHeight
  };
}

// Crop position/size as fractions of the image rect, so it can be
// re-applied after the layout changes size (browser zoom, mobile address
// bar show/hide on scroll, orientation change) instead of resetting.
let cropRel = { left: 0.1, top: 0.1, size: 0.8 };

function initCropBox() {
  const r = getImgRect();
  const size = Math.round(Math.min(r.width, r.height) * 0.8);
  const left = Math.round(r.left + (r.width - size) / 2);
  const top = Math.round(r.top + (r.height - size) / 2);
  setCropBox(left, top, size);
}

function clampBoxToImage(left, top, size, r) {
  size = Math.min(size, r.width, r.height);
  left = Math.max(r.left, Math.min(left, r.left + r.width - size));
  top = Math.max(r.top, Math.min(top, r.top + r.height - size));
  return { left, top, size };
}

function setCropBox(left, top, size) {
  const r = getImgRect();
  const c = clampBoxToImage(left, top, size, r);
  cropBox.style.left = c.left + 'px';
  cropBox.style.top = c.top + 'px';
  cropBox.style.width = c.size + 'px';
  cropBox.style.height = c.size + 'px';
  if (r.width > 0) {
    cropRel = {
      left: (c.left - r.left) / r.width,
      top: (c.top - r.top) / r.width,
      size: c.size / r.width
    };
  }
  updateCropHint(r);
}

function reapplyCropFromRel() {
  if (cropCard.hidden) return;
  sizeImageToStage();
  const r = getImgRect();
  if (r.width === 0) return;
  setCropBox(r.left + cropRel.left * r.width, r.top + cropRel.top * r.width, cropRel.size * r.width);
}

function updateCropHint(r) {
  r = r || getImgRect();
  const scale = naturalWidth / r.width;
  const naturalCropSize = Math.round(cropBox.offsetWidth * scale);
  if (isSvgSource) {
    cropHint.textContent = `Selected area ≈ ${naturalCropSize}×${naturalCropSize}px — vector source, so every size is rendered sharp regardless.`;
  } else if (naturalCropSize < MIN_RECOMMENDED) {
    cropHint.textContent = `Selected area ≈ ${naturalCropSize}×${naturalCropSize}px — smaller than the recommended ${MIN_RECOMMENDED}×${MIN_RECOMMENDED}px, larger icons will be upscaled.`;
  } else {
    cropHint.textContent = `Selected area ≈ ${naturalCropSize}×${naturalCropSize}px`;
  }
}

let dragMode = null; // 'move' | 'nw' | 'ne' | 'sw' | 'se'
let dragStartX = 0, dragStartY = 0;
let boxStart = { left: 0, top: 0, size: 0 };
const MIN_BOX = 90;

function onPointerDown(mode) {
  return (e) => {
    dragMode = mode;
    dragStartX = e.clientX;
    dragStartY = e.clientY;
    boxStart = { left: cropBox.offsetLeft, top: cropBox.offsetTop, size: cropBox.offsetWidth };
    e.target.setPointerCapture(e.pointerId);
    e.stopPropagation();
    e.preventDefault();
  };
}
cropBox.addEventListener('pointerdown', onPointerDown('move'));
cropBox.querySelector('.handle-nw').addEventListener('pointerdown', onPointerDown('nw'));
cropBox.querySelector('.handle-ne').addEventListener('pointerdown', onPointerDown('ne'));
cropBox.querySelector('.handle-sw').addEventListener('pointerdown', onPointerDown('sw'));
cropBox.querySelector('.handle-se').addEventListener('pointerdown', onPointerDown('se'));

window.addEventListener('pointermove', (e) => {
  if (!dragMode) return;
  const dx = e.clientX - dragStartX;
  const dy = e.clientY - dragStartY;
  const r = getImgRect();

  if (dragMode === 'move') {
    let left = boxStart.left + dx;
    let top = boxStart.top + dy;
    left = Math.max(r.left, Math.min(left, r.left + r.width - boxStart.size));
    top = Math.max(r.top, Math.min(top, r.top + r.height - boxStart.size));
    setCropBox(left, top, boxStart.size);
    return;
  }

  // Resize: the corner opposite the dragged handle stays fixed in place,
  // and the maximum size is capped by that fixed anchor point plus the
  // image's own edges, so the box can never be dragged out of the image.
  let newSize;
  if (dragMode === 'se') newSize = boxStart.size + Math.max(dx, dy);
  else if (dragMode === 'nw') newSize = boxStart.size - Math.min(dx, dy);
  else if (dragMode === 'ne') newSize = boxStart.size + Math.max(dx, -dy);
  else if (dragMode === 'sw') newSize = boxStart.size + Math.max(-dx, dy);

  let maxSize, left, top;
  if (dragMode === 'nw') {
    const anchorX = boxStart.left + boxStart.size;
    const anchorY = boxStart.top + boxStart.size;
    maxSize = Math.min(anchorX - r.left, anchorY - r.top);
    newSize = Math.min(Math.max(MIN_BOX, newSize), maxSize);
    left = anchorX - newSize;
    top = anchorY - newSize;
  } else if (dragMode === 'ne') {
    const anchorX = boxStart.left;
    const anchorY = boxStart.top + boxStart.size;
    maxSize = Math.min((r.left + r.width) - anchorX, anchorY - r.top);
    newSize = Math.min(Math.max(MIN_BOX, newSize), maxSize);
    left = anchorX;
    top = anchorY - newSize;
  } else if (dragMode === 'sw') {
    const anchorX = boxStart.left + boxStart.size;
    const anchorY = boxStart.top;
    maxSize = Math.min(anchorX - r.left, (r.top + r.height) - anchorY);
    newSize = Math.min(Math.max(MIN_BOX, newSize), maxSize);
    left = anchorX - newSize;
    top = anchorY;
  } else { // se
    const anchorX = boxStart.left;
    const anchorY = boxStart.top;
    maxSize = Math.min((r.left + r.width) - anchorX, (r.top + r.height) - anchorY);
    newSize = Math.min(Math.max(MIN_BOX, newSize), maxSize);
    left = anchorX;
    top = anchorY;
  }

  setCropBox(left, top, newSize);
});
window.addEventListener('pointerup', () => { dragMode = null; });

// Re-apply the crop proportionally instead of resetting it — this is what
// used to make the box jump back to its default position on Ctrl+scroll
// zoom (desktop) or on the mobile address bar hiding/showing while
// scrolling, both of which fire a plain 'resize' event.
window.addEventListener('resize', reapplyCropFromRel);
window.addEventListener('orientationchange', reapplyCropFromRel);

// ---------- Center / Maximize actions ----------
document.getElementById('centerCropBtn').addEventListener('click', () => {
  const r = getImgRect();
  const size = Math.min(cropBox.offsetWidth, r.width, r.height);
  setCropBox(r.left + (r.width - size) / 2, r.top + (r.height - size) / 2, size);
});
document.getElementById('maximizeCropBtn').addEventListener('click', () => {
  const r = getImgRect();
  const size = Math.min(r.width, r.height);
  setCropBox(r.left + (r.width - size) / 2, r.top + (r.height - size) / 2, size);
});

// ======================================================================
// Generating icons
// ======================================================================
function cropToCanvas(size) {
  const r = getImgRect();
  const scale = naturalWidth / r.width;
  const sx = (cropBox.offsetLeft - r.left) * scale;
  const sy = (cropBox.offsetTop - r.top) * scale;
  const sSize = cropBox.offsetWidth * scale;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(sourceImg, sx, sy, sSize, sSize, 0, 0, size, size);
  return canvas;
}

// toDataURL is the older, more battle-tested API for guaranteeing a genuine
// PNG encode — some mobile browsers/webviews have had inconsistent behavior
// with toBlob's requested MIME type, occasionally ignoring it.
function canvasToPngBlob(canvas) {
  return dataUrlToBlob(canvas.toDataURL('image/png'));
}

function dataUrlToBlob(dataUrl) {
  const commaIndex = dataUrl.indexOf(',');
  const header = dataUrl.slice(0, commaIndex);
  const base64 = dataUrl.slice(commaIndex + 1);
  const mimeMatch = header.match(/data:([^;]+)/);
  const mime = mimeMatch ? mimeMatch[1] : 'image/png';
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

const PNG_SIGNATURE = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A];
function isPngBytes(bytes) {
  if (bytes.length < 8) return false;
  for (let i = 0; i < 8; i++) {
    if (bytes[i] !== PNG_SIGNATURE[i]) return false;
  }
  return true;
}

function blobToUint8Array(blob) {
  return blob.arrayBuffer().then(buf => new Uint8Array(buf));
}

// Build a modern (PNG-in-ICO) favicon.ico from a list of {size, bytes}
function buildIco(entries) {
  entries.forEach(e => {
    if (!isPngBytes(e.bytes)) {
      throw new Error(`Icon data for size ${e.size} was not valid PNG — refusing to build a broken favicon.ico.`);
    }
  });
  const count = entries.length;
  const headerSize = 6 + 16 * count;
  let dataSize = 0;
  entries.forEach(e => { dataSize += e.bytes.length; });
  const buf = new Uint8Array(headerSize + dataSize);
  const view = new DataView(buf.buffer);

  view.setUint16(0, 0, true);  // reserved
  view.setUint16(2, 1, true);  // type: icon
  view.setUint16(4, count, true);

  let offset = headerSize;
  entries.forEach((e, i) => {
    const entryOffset = 6 + i * 16;
    const dim = e.size >= 256 ? 0 : e.size; // 0 means 256px
    buf[entryOffset] = dim;       // width
    buf[entryOffset + 1] = dim;   // height
    buf[entryOffset + 2] = 0;     // color palette
    buf[entryOffset + 3] = 0;     // reserved
    view.setUint16(entryOffset + 4, 1, true);   // color planes
    view.setUint16(entryOffset + 6, 32, true);  // bits per pixel
    view.setUint32(entryOffset + 8, e.bytes.length, true);
    view.setUint32(entryOffset + 12, offset, true);
    buf.set(e.bytes, offset);
    offset += e.bytes.length;
  });
  return new Blob([buf], { type: 'image/x-icon' });
}

function buildManifest(includeShare) {
  // Placeholder names are intentional: adjust name, short_name and description per site.
  const manifest = {
    name: 'My App',
    short_name: 'My App',
    description: 'My App description',
    id: '/',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    theme_color: '#131313',
    background_color: '#131313',
    icons: [
      { src: '/android-chrome-192x192.png', sizes: '192x192', type: 'image/png' },
      { src: '/android-chrome-512x512.png', sizes: '512x512', type: 'image/png' }
    ]
  };
  if (includeShare) {
    // Lets the installed app appear in the OS share sheet. The site's service
    // worker must handle the POST to /share-target/ (see this app's README).
    manifest.share_target = {
      action: '/share-target/',
      method: 'POST',
      enctype: 'multipart/form-data',
      params: {
        files: [{ name: 'file', accept: ['image/*'] }]
      }
    };
  }
  return new Blob([JSON.stringify(manifest, null, 2)], { type: 'application/manifest+json' });
}

generateBtn.addEventListener('click', async () => {
  generateBtn.disabled = true;
  try {
    await generateAll();
  } catch (err) {
    alert('Something went wrong generating the icons. If you used an SVG that references external images or fonts, try a self-contained SVG (or a raster image) instead.');
  } finally {
    generateBtn.disabled = false;
  }
});

async function generateAll() {
  generatedFiles = [];
  resultList.innerHTML = '';

  const r = getImgRect();
  const scale = naturalWidth / r.width;
  const naturalCropSize = Math.round(cropBox.offsetWidth * scale);
  if (!isSvgSource && naturalCropSize < MIN_RECOMMENDED) {
    sizeWarning.hidden = false;
    sizeWarning.textContent = `Your selected crop is about ${naturalCropSize}×${naturalCropSize}px, below the recommended ${MIN_RECOMMENDED}×${MIN_RECOMMENDED}px. Larger icons below have been upscaled and may look soft.`;
  } else {
    sizeWarning.hidden = true;
  }

  const wantIco = document.getElementById('opt-ico').checked;
  const want16 = document.getElementById('opt-16').checked;
  const want32 = document.getElementById('opt-32').checked;
  const wantApple = document.getElementById('opt-apple').checked;
  const want192 = document.getElementById('opt-192').checked;
  const want512 = document.getElementById('opt-512').checked;
  const wantManifest = document.getElementById('opt-manifest').checked;

  // Render every size we might need once, reuse for both individual files and the .ico
  const sizesNeeded = new Set();
  if (wantIco) { sizesNeeded.add(16); sizesNeeded.add(32); sizesNeeded.add(48); }
  if (want16) sizesNeeded.add(16);
  if (want32) sizesNeeded.add(32);
  if (wantApple) sizesNeeded.add(180);
  if (want192 || wantManifest) sizesNeeded.add(192);
  if (want512 || wantManifest) sizesNeeded.add(512);

  const pngBySize = {};
  for (const size of sizesNeeded) {
    const canvas = cropToCanvas(size);
    const blob = await canvasToPngBlob(canvas);
    pngBySize[size] = blob;
  }

  if (want16) generatedFiles.push({ name: 'favicon-16x16.png', blob: pngBySize[16] });
  if (want32) generatedFiles.push({ name: 'favicon-32x32.png', blob: pngBySize[32] });
  if (wantApple) generatedFiles.push({ name: 'apple-touch-icon.png', blob: pngBySize[180] });
  if (want192) generatedFiles.push({ name: 'android-chrome-192x192.png', blob: pngBySize[192] });
  if (want512) generatedFiles.push({ name: 'android-chrome-512x512.png', blob: pngBySize[512] });

  if (wantIco) {
    const entries = await Promise.all([16, 32, 48].map(async (size) => ({
      size, bytes: await blobToUint8Array(pngBySize[size])
    })));
    generatedFiles.push({ name: 'favicon.ico', blob: buildIco(entries) });
  }

  if (wantManifest) {
    generatedFiles.push({ name: 'site.webmanifest', blob: buildManifest(document.getElementById('opt-share').checked) });
  }

  renderResults();
}

function renderResults() {
  resultList.innerHTML = '';
  generatedFiles.forEach(f => {
    const url = URL.createObjectURL(f.blob);
    const row = document.createElement('div');
    row.className = 'item';

    const thumb = document.createElement('img');
    thumb.src = f.name.endsWith('.ico') ? url : url; // browsers preview both fine as <img>
    thumb.alt = '';

    const info = document.createElement('div');
    info.className = 'info';
    const nameEl = document.createElement('div');
    nameEl.className = 'name';
    nameEl.textContent = f.name;
    const sizeEl = document.createElement('div');
    sizeEl.className = 'sizes';
    sizeEl.textContent = formatSize(f.blob.size);
    info.appendChild(nameEl);
    info.appendChild(sizeEl);

    const dl = document.createElement('a');
    dl.className = 'dl';
    dl.href = url;
    dl.download = f.name;
    dl.textContent = 'Save';

    row.appendChild(thumb);
    row.appendChild(info);
    row.appendChild(dl);
    resultList.appendChild(row);
  });
  resultButtons.hidden = generatedFiles.length === 0;
  zipNameRow.hidden = generatedFiles.length === 0;
}

function formatSize(bytes) {
  if (bytes < 1024) return bytes + ' B';
  return (bytes / 1024).toFixed(1) + ' KB';
}

downloadAllBtn.addEventListener('click', () => {
  if (generatedFiles.length === 0) return;
  generatedFiles.forEach((f, i) => {
    setTimeout(() => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(f.blob);
      a.download = f.name;
      a.click();
    }, i * 150);
  });
});

// ======================================================================
// Minimal ZIP writer (STORE method, no compression) — no external library
// needed for a handful of small icon files.
// ======================================================================
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes) {
  let crc = 0xFFFFFFFF;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC_TABLE[(crc ^ bytes[i]) & 0xFF] ^ (crc >>> 8);
  }
  return (crc ^ 0xFFFFFFFF) >>> 0;
}

function dosDateTime(date) {
  const time = ((date.getHours() & 0x1F) << 11) | ((date.getMinutes() & 0x3F) << 5) | ((date.getSeconds() >> 1) & 0x1F);
  const day = (((date.getFullYear() - 1980) & 0x7F) << 9) | (((date.getMonth() + 1) & 0xF) << 5) | (date.getDate() & 0x1F);
  return { time, day };
}

function writeString(bytes, offset, str) {
  for (let i = 0; i < str.length; i++) bytes[offset + i] = str.charCodeAt(i) & 0xFF;
}

async function buildZip(files) {
  const now = new Date();
  const { time, day } = dosDateTime(now);
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const file of files) {
    const nameBytes = new TextEncoder().encode(file.name);
    const data = new Uint8Array(await file.blob.arrayBuffer());
    const crc = crc32(data);

    const local = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);       // version needed
    lv.setUint16(6, 0, true);        // flags
    lv.setUint16(8, 0, true);        // compression: store
    lv.setUint16(10, time, true);
    lv.setUint16(12, day, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, data.length, true); // compressed size
    lv.setUint32(22, data.length, true); // uncompressed size
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);       // extra field length
    local.set(nameBytes, 30);

    localParts.push(local, data);

    const central = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);       // version made by
    cv.setUint16(6, 20, true);       // version needed
    cv.setUint16(8, 0, true);        // flags
    cv.setUint16(10, 0, true);       // compression: store
    cv.setUint16(12, time, true);
    cv.setUint16(14, day, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, data.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);       // extra field length
    cv.setUint16(32, 0, true);       // comment length
    cv.setUint16(34, 0, true);       // disk number
    cv.setUint16(36, 0, true);       // internal attrs
    cv.setUint32(38, 0, true);       // external attrs
    cv.setUint32(42, offset, true);  // local header offset
    central.set(nameBytes, 46);

    centralParts.push(central);
    offset += local.length + data.length;
  }

  const centralStart = offset;
  let centralSize = 0;
  centralParts.forEach(p => { centralSize += p.length; });

  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, centralStart, true);
  ev.setUint16(20, 0, true);

  return new Blob([...localParts, ...centralParts, end], { type: 'application/zip' });
}

function sanitizeFileName(name) {
  return name.replace(/[/\\:*?"<>|]/g, '').trim();
}

zipBtn.addEventListener('click', async () => {
  if (generatedFiles.length === 0) return;
  zipBtn.disabled = true;
  zipBtn.textContent = 'Zipping…';
  try {
    const zipBlob = await buildZip(generatedFiles);
    const url = URL.createObjectURL(zipBlob);
    const a = document.createElement('a');
    a.href = url;
    const chosenName = sanitizeFileName(zipNameInput.value) || `favicons--${uploadedFileBaseName}`;
    a.download = `${chosenName}.zip`;
    a.click();
  } finally {
    zipBtn.disabled = false;
    zipBtn.textContent = 'Download all as ZIP';
  }
});

// ======================================================================
// Web Card House (beta): freely combinable header/main/footer blocks
// ======================================================================
const bkTabs = document.getElementById('bkTabs');
const bkBlockList = document.getElementById('bkBlockList');
const bkPreview = document.getElementById('bkPreview');
const bkHtmlOut = document.getElementById('bkHtmlOut');
const bkCssOut = document.getElementById('bkCssOut');

const bkState = {
  activeSection: 'header',
  idCounter: 0,
  sections: { header: [], main: [], footer: [] }
};

const BK_TYPE_LABELS = { logo: 'Logo', nav: 'Nav', text: 'Text', image: 'Image', button: 'Button' };

// Deliberately colorless: only structure/spacing, so the snippet drops into
// any existing site's palette without fighting it. `currentColor` on the
// button border means it inherits whatever text color the target page uses.
const BK_CSS = `header, footer {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 16px;
  padding: 16px;
}

main {
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding: 16px;
}

.fs-logo {
  display: flex;
  align-items: center;
  gap: 10px;
}

.fs-logo img {
  height: 40px;
  width: auto;
}

.fs-logo span {
  font-weight: 600;
  font-size: 1.1rem;
}

.fs-nav {
  display: flex;
  flex-wrap: wrap;
  gap: 16px;
}

.fs-nav a {
  text-decoration: none;
}

.fs-text {
  margin: 0;
}

.fs-image {
  max-width: 100%;
  height: auto;
  display: block;
}

.fs-button {
  display: inline-block;
  padding: 10px 20px;
  border: 1px solid currentColor;
  border-radius: 6px;
  text-decoration: none;
}
`;

function escHtml(str) {
  return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
function escAttr(str) {
  return escHtml(str).replace(/"/g, '&quot;');
}

function bkDefaultData(type) {
  switch (type) {
    case 'logo': return { imageSrc: 'logo.png', alt: 'Logo', text: 'Site Name' };
    case 'nav': return { links: [{ label: 'Home', href: '#' }, { label: 'About', href: '#' }] };
    case 'text': return { tag: 'h1', content: 'Heading text' };
    case 'image': return { src: 'image.jpg', alt: 'Description' };
    case 'button': return { label: 'Click me', href: '#' };
    default: return {};
  }
}

function bkBlockHTML(block) {
  const d = block.data;
  switch (block.type) {
    case 'logo': {
      const img = `<img src="${escAttr(d.imageSrc)}" alt="${escAttr(d.alt)}">`;
      const label = d.text ? `<span>${escHtml(d.text)}</span>` : '';
      return `<div class="fs-logo">${img}${label}</div>`;
    }
    case 'nav': {
      const links = d.links.map(l => `<a href="${escAttr(l.href)}">${escHtml(l.label)}</a>`).join('\n    ');
      return `<nav class="fs-nav">\n    ${links}\n  </nav>`;
    }
    case 'text':
      return `<${d.tag} class="fs-text">${escHtml(d.content)}</${d.tag}>`;
    case 'image':
      return `<img class="fs-image" src="${escAttr(d.src)}" alt="${escAttr(d.alt)}">`;
    case 'button':
      return `<a class="fs-button" href="${escAttr(d.href)}">${escHtml(d.label)}</a>`;
    default:
      return '';
  }
}

function bkSectionHTML(tag, blocks) {
  if (blocks.length === 0) return '';
  const inner = blocks.map(b => '  ' + bkBlockHTML(b)).join('\n');
  return `<${tag}>\n${inner}\n</${tag}>`;
}

function bkGenerateHTML() {
  return [
    bkSectionHTML('header', bkState.sections.header),
    bkSectionHTML('main', bkState.sections.main),
    bkSectionHTML('footer', bkState.sections.footer)
  ].filter(Boolean).join('\n\n');
}

function bkUpdatePreview() {
  const html = bkGenerateHTML();
  const body = html || '<p style="padding:16px;color:#888;font-family:sans-serif;">Add some blocks to see a preview.</p>';
  const doc = `<!DOCTYPE html><html><head><meta charset="UTF-8"><style>
body { margin:0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color:#1a1a1a; background:#fff; }
${BK_CSS}
</style></head><body>${body}</body></html>`;
  bkPreview.srcdoc = doc;
}

function bkRefreshOutputs() {
  const html = bkGenerateHTML();
  bkHtmlOut.textContent = html || '<!-- Add some blocks above to generate HTML -->';
  bkCssOut.textContent = BK_CSS.trim();
  bkUpdatePreview();
}

// ---------- Field builders (plain DOM, not innerHTML — so typing never
// fights a re-render and values never need attribute-escaping) ----------
function bkField(labelText, inputEl) {
  const wrap = document.createElement('div');
  wrap.className = 'bk-field';
  const label = document.createElement('label');
  label.textContent = labelText;
  wrap.appendChild(label);
  wrap.appendChild(inputEl);
  return wrap;
}
function bkTextInput(value, onInput) {
  const input = document.createElement('input');
  input.type = 'text';
  input.value = value;
  input.addEventListener('input', () => onInput(input.value));
  return input;
}
function bkTextarea(value, onInput) {
  const ta = document.createElement('textarea');
  ta.value = value;
  ta.addEventListener('input', () => onInput(ta.value));
  return ta;
}
function bkSelect(options, value, onChange) {
  const sel = document.createElement('select');
  options.forEach(opt => {
    const o = document.createElement('option');
    o.value = opt.value;
    o.textContent = opt.label;
    if (opt.value === value) o.selected = true;
    sel.appendChild(o);
  });
  sel.addEventListener('change', () => onChange(sel.value));
  return sel;
}

function bkBuildFields(block, fieldsWrap) {
  const d = block.data;
  if (block.type === 'logo') {
    fieldsWrap.appendChild(bkField('Image path', bkTextInput(d.imageSrc, v => { d.imageSrc = v; bkRefreshOutputs(); })));
    fieldsWrap.appendChild(bkField('Alt text', bkTextInput(d.alt, v => { d.alt = v; bkRefreshOutputs(); })));
    fieldsWrap.appendChild(bkField('Brand text (optional)', bkTextInput(d.text, v => { d.text = v; bkRefreshOutputs(); })));
  } else if (block.type === 'nav') {
    const listWrap = document.createElement('div');
    d.links.forEach((link, i) => {
      const row = document.createElement('div');
      row.className = 'bk-link-row';
      const labelInput = bkTextInput(link.label, v => { link.label = v; bkRefreshOutputs(); });
      labelInput.placeholder = 'Label';
      const hrefInput = bkTextInput(link.href, v => { link.href = v; bkRefreshOutputs(); });
      hrefInput.placeholder = 'Link (href)';
      const removeBtn = document.createElement('button');
      removeBtn.type = 'button';
      removeBtn.className = 'bk-icon-sm';
      removeBtn.textContent = '×';
      removeBtn.title = 'Remove link';
      removeBtn.addEventListener('click', () => {
        d.links.splice(i, 1);
        bkRenderBlockList();
        bkRefreshOutputs();
      });
      row.appendChild(labelInput);
      row.appendChild(hrefInput);
      row.appendChild(removeBtn);
      listWrap.appendChild(row);
    });
    fieldsWrap.appendChild(listWrap);
    const addLinkBtn = document.createElement('button');
    addLinkBtn.type = 'button';
    addLinkBtn.className = 'bk-add-link';
    addLinkBtn.textContent = '+ Add link';
    addLinkBtn.addEventListener('click', () => {
      d.links.push({ label: 'New link', href: '#' });
      bkRenderBlockList();
      bkRefreshOutputs();
    });
    fieldsWrap.appendChild(addLinkBtn);
  } else if (block.type === 'text') {
    fieldsWrap.appendChild(bkField('Style', bkSelect([
      { value: 'h1', label: 'Heading (h1)' },
      { value: 'h2', label: 'Heading (h2)' },
      { value: 'h3', label: 'Heading (h3)' },
      { value: 'p', label: 'Paragraph' }
    ], d.tag, v => { d.tag = v; bkRefreshOutputs(); })));
    fieldsWrap.appendChild(bkField('Content', bkTextarea(d.content, v => { d.content = v; bkRefreshOutputs(); })));
  } else if (block.type === 'image') {
    fieldsWrap.appendChild(bkField('Image path', bkTextInput(d.src, v => { d.src = v; bkRefreshOutputs(); })));
    fieldsWrap.appendChild(bkField('Alt text', bkTextInput(d.alt, v => { d.alt = v; bkRefreshOutputs(); })));
  } else if (block.type === 'button') {
    fieldsWrap.appendChild(bkField('Label', bkTextInput(d.label, v => { d.label = v; bkRefreshOutputs(); })));
    fieldsWrap.appendChild(bkField('Link (href)', bkTextInput(d.href, v => { d.href = v; bkRefreshOutputs(); })));
  }
}

function bkCreateBlockCard(block, index, total) {
  const card = document.createElement('div');
  card.className = 'bk-block';

  const head = document.createElement('div');
  head.className = 'bk-block-head';
  const typeLabel = document.createElement('span');
  typeLabel.className = 'bk-block-type';
  typeLabel.textContent = BK_TYPE_LABELS[block.type] || block.type;

  const actions = document.createElement('div');
  actions.className = 'bk-block-actions';

  const upBtn = document.createElement('button');
  upBtn.type = 'button'; upBtn.className = 'bk-icon-sm'; upBtn.textContent = '↑'; upBtn.title = 'Move up';
  upBtn.disabled = index === 0;
  upBtn.addEventListener('click', () => bkMoveBlock(block.id, -1));

  const downBtn = document.createElement('button');
  downBtn.type = 'button'; downBtn.className = 'bk-icon-sm'; downBtn.textContent = '↓'; downBtn.title = 'Move down';
  downBtn.disabled = index === total - 1;
  downBtn.addEventListener('click', () => bkMoveBlock(block.id, 1));

  const removeBtn = document.createElement('button');
  removeBtn.type = 'button'; removeBtn.className = 'bk-icon-sm'; removeBtn.textContent = '×'; removeBtn.title = 'Remove block';
  removeBtn.addEventListener('click', () => bkRemoveBlock(block.id));

  actions.appendChild(upBtn);
  actions.appendChild(downBtn);
  actions.appendChild(removeBtn);
  head.appendChild(typeLabel);
  head.appendChild(actions);

  const fields = document.createElement('div');
  bkBuildFields(block, fields);

  card.appendChild(head);
  card.appendChild(fields);
  return card;
}

function bkRenderBlockList() {
  const blocks = bkState.sections[bkState.activeSection];
  bkBlockList.innerHTML = '';
  if (blocks.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'bk-empty';
    empty.textContent = 'No blocks in this section yet — add one above.';
    bkBlockList.appendChild(empty);
    return;
  }
  blocks.forEach((block, i) => {
    bkBlockList.appendChild(bkCreateBlockCard(block, i, blocks.length));
  });
}

function bkMoveBlock(id, dir) {
  const blocks = bkState.sections[bkState.activeSection];
  const i = blocks.findIndex(b => b.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= blocks.length) return;
  [blocks[i], blocks[j]] = [blocks[j], blocks[i]];
  bkRenderBlockList();
  bkRefreshOutputs();
}

function bkRemoveBlock(id) {
  bkState.sections[bkState.activeSection] = bkState.sections[bkState.activeSection].filter(b => b.id !== id);
  bkRenderBlockList();
  bkRefreshOutputs();
}

function bkAddBlock(type) {
  bkState.idCounter += 1;
  bkState.sections[bkState.activeSection].push({ id: bkState.idCounter, type, data: bkDefaultData(type) });
  bkRenderBlockList();
  bkRefreshOutputs();
}

function bkRenderAll() {
  bkRenderBlockList();
  bkRefreshOutputs();
}

bkTabs.querySelectorAll('.bk-tab').forEach(tab => {
  tab.addEventListener('click', () => {
    bkTabs.querySelectorAll('.bk-tab').forEach(t => t.classList.remove('active'));
    tab.classList.add('active');
    bkState.activeSection = tab.dataset.section;
    bkRenderBlockList();
  });
});

document.querySelectorAll('.bk-add-btn').forEach(btn => {
  btn.addEventListener('click', () => bkAddBlock(btn.dataset.type));
});

document.querySelectorAll('.bk-copy-btn').forEach(btn => {
  btn.addEventListener('click', async () => {
    const targetId = btn.dataset.copy === 'html' ? 'bkHtmlOut' : 'bkCssOut';
    const text = document.getElementById(targetId).textContent;
    try {
      await navigator.clipboard.writeText(text);
      const original = btn.textContent;
      btn.textContent = 'Copied!';
      btn.classList.add('copied');
      setTimeout(() => { btn.textContent = original; btn.classList.remove('copied'); }, 1500);
    } catch (err) {
      alert('Could not copy automatically — please select and copy the text manually.');
    }
  });
});

// ======================================================================
// Knowledge Base: internet basics, short list + detail pages
// ======================================================================
const KNOWLEDGE = [
 {
  "cat": "Addresses & names",
  "terms": [
   {
    "id": "url",
    "t": "URL",
    "d": "The full address of a page or file on the internet.",
    "l": "A URL (Uniform Resource Locator) is the complete address that tells your browser where something lives and how to get it. It is built from several parts: the scheme (https://), the domain, an optional port, a path, and optional query and fragment parts. Every image, page and file on the web has its own URL.",
    "e": "https://first-steps.michels.world/index.html?lang=en#top",
    "s": [
     "domain",
     "scheme",
     "path",
     "query",
     "fragment"
    ]
   },
   {
    "id": "domain",
    "t": "Domain",
    "d": "The readable name of a website, like michels.world.",
    "l": "A domain is the name people type instead of a number. You do not own it forever; you rent it yearly from a registrar. One domain can host many sites through subdomains, and it only becomes useful once DNS points it at a server.",
    "e": "michels.world",
    "s": [
     "subdomain",
     "tld",
     "dns",
     "registrar"
    ]
   },
   {
    "id": "subdomain",
    "t": "Subdomain",
    "d": "A prefix in front of a domain, like first-steps in first-steps.michels.world.",
    "l": "A subdomain lets one domain serve many separate sites or services. You create it yourself in the DNS settings at no extra cost, and each one can point to a different server. This is how a suite of small apps can live under one domain.",
    "e": "first-steps.michels.world and qr.michels.world are two sites on one domain",
    "s": [
     "domain",
     "dns",
     "dns-record"
    ]
   },
   {
    "id": "www",
    "t": "www",
    "d": "Short for World Wide Web. Just a common subdomain with no special power.",
    "l": "In the early web, www marked the server that handled the website. Today it is only a habit: www.example.com and example.com can show the same site or different ones, depending on the DNS settings. Many sites redirect one to the other so there is a single official address.",
    "e": "www.example.com",
    "s": [
     "subdomain",
     "domain"
    ]
   },
   {
    "id": "tld",
    "t": "TLD (.com, .net, .org)",
    "d": "The last part of a domain, such as .com, .net or .org.",
    "l": "TLD stands for top-level domain. Originally .com meant commercial, .net networks and .org organizations, but today anyone can register them. There are also newer ones like .world, .app or .dev. The TLD has no effect on how the site works, only on how the name looks and what it costs.",
    "e": "example.org, michels.world",
    "s": [
     "country-tld",
     "domain"
    ]
   },
   {
    "id": "country-tld",
    "t": "Country TLD (.de, .at, .ch)",
    "d": "A TLD tied to a country, like .de for Germany.",
    "l": "Country-code TLDs have two letters and belong to a country or territory. Some have rules, for instance that you live in the country, others are open to everyone. Some small countries earn money by selling their TLD for other uses, like .io or .tv.",
    "e": "spiegel.de, orf.at",
    "s": [
     "tld",
     "domain"
    ]
   },
   {
    "id": "ip",
    "t": "IP address",
    "d": "The numeric address of a computer on the internet.",
    "l": "Every device that is online has an IP address so that data knows where to go. Classic IPv4 addresses look like 192.0.2.1; the newer IPv6 ones are longer, like 2001:db8::1, because the old ones were running out. Humans use domain names instead, and DNS translates them into these numbers.",
    "e": "192.0.2.1",
    "s": [
     "dns",
     "domain",
     "localhost"
    ]
   },
   {
    "id": "dns",
    "t": "DNS",
    "d": "The internet's phone book: it turns a domain name into an IP address.",
    "l": "When you type a domain, your device first asks a DNS server which IP address belongs to it, and only then contacts that server. The answers are cached for a while, which is why changes to DNS settings can take minutes to hours to show up everywhere. Without DNS you would have to remember numbers.",
    "e": "first-steps.michels.world → 192.0.2.10",
    "s": [
     "dns-record",
     "ip",
     "domain",
     "registrar"
    ]
   },
   {
    "id": "registrar",
    "t": "Registrar",
    "d": "A company where you register and renew a domain name.",
    "l": "A registrar sells you the right to use a domain for a period, usually per year, and lets you manage its DNS records. The registrar and the hosting company can be different companies; you then point the domain to the host through DNS.",
    "e": "Namecheap, Cloudflare Registrar",
    "s": [
     "domain",
     "dns",
     "hosting"
    ]
   },
   {
    "id": "dns-record",
    "t": "DNS record (A, CNAME)",
    "d": "An entry in the DNS phone book.",
    "l": "DNS records are single lines in your domain's DNS settings. An A record points a name to an IP address, a CNAME record points a name to another name, and an MX record says where emails go. When you connect a subdomain to a hosting service, you normally add one CNAME record.",
    "e": "first-steps  CNAME  my-site.netlify.app",
    "s": [
     "dns",
     "subdomain",
     "hosting"
    ]
   },
   {
    "id": "localhost",
    "t": "localhost",
    "d": "Your own computer. A site on localhost is only visible to you.",
    "l": "localhost (IP 127.0.0.1) always means the device you are using. Developers run a test version of their site there before publishing it. Nobody else can open that address, because for them it points to their own computer.",
    "e": "http://localhost:8080",
    "s": [
     "ip",
     "port",
     "deploy"
    ]
   }
  ]
 },
 {
  "cat": "Reading the address bar",
  "terms": [
   {
    "id": "scheme",
    "t": "https:// (scheme)",
    "d": "The start of a URL: it says how to talk to the server.",
    "l": "The scheme is the part before the colon. https means the connection is encrypted, http is the old unencrypted version, and others exist for files (file://) or email links (mailto:). Browsers warn you about plain http on pages where you enter data.",
    "e": "https://",
    "s": [
     "https",
     "url"
    ]
   },
   {
    "id": "path",
    "t": "/ (path)",
    "d": "Says which page or file you want on the site.",
    "l": "After the domain, each slash goes one folder deeper. The path tells the server which page or file you want, such as /about or /images/logo.png. A lone slash means the home page of the site.",
    "e": "/images/logo.png",
    "s": [
     "url",
     "query"
    ]
   },
   {
    "id": "query",
    "t": "? (query)",
    "d": "Starts extra settings sent to a page.",
    "l": "Everything after a question mark is the query string: pairs like name=value that tell the page how to behave, for instance a search word or a language. Several pairs are joined with &. The server or the page's script can read them, and they are visible and shareable in the address.",
    "e": "/search?q=cats&lang=en",
    "s": [
     "ampersand",
     "path",
     "url"
    ]
   },
   {
    "id": "ampersand",
    "t": "& (ampersand)",
    "d": "Separates several query settings.",
    "l": "The ampersand joins multiple name=value pairs in the query. It has nothing to do with the word 'and' in the page itself, only with how the address is structured. In HTML code you will also see &amp;, which is how the symbol is written safely.",
    "e": "?a=1&b=2&c=3",
    "s": [
     "query"
    ]
   },
   {
    "id": "fragment",
    "t": "# (fragment)",
    "d": "Jumps to a spot on the page. It is never sent to the server.",
    "l": "A hash followed by a name makes the browser scroll to the element with that id, like a bookmark inside the page. Because it is handled only in the browser, the server never sees it. Small web apps also use it to remember which view is open.",
    "e": "/guide.html#installation",
    "s": [
     "url",
     "path",
     "html"
    ]
   },
   {
    "id": "port",
    "t": "Port (:8080)",
    "d": "A door number on the server.",
    "l": "One server can run many services, and the port tells which one you want. Websites use 80 for http and 443 for https; the browser adds them silently, so you rarely see them. Test servers often use numbers like 3000 or 8080.",
    "e": "http://localhost:8080",
    "s": [
     "localhost",
     "http",
     "https"
    ]
   }
  ]
 },
 {
  "cat": "How a page reaches you",
  "terms": [
   {
    "id": "browser",
    "t": "Browser / client",
    "d": "The program on your device that asks for pages and shows them.",
    "l": "A browser such as Chrome, Safari or Firefox sends requests, receives the files and turns HTML, CSS and JavaScript into what you see. In the client-server model the browser is the client: it asks, the server answers. Everything that runs inside the browser is called client-side.",
    "e": "Chrome, Safari, Firefox, Edge",
    "s": [
     "server",
     "request",
     "javascript"
    ]
   },
   {
    "id": "server",
    "t": "Server",
    "d": "A computer that is always on and answers requests.",
    "l": "A server is a computer, often in a data center, that stores files or runs programs and responds when a browser asks. It can be a big machine or a small slice of one. It has an IP address, and DNS leads you to it.",
    "e": "The machine that hands out this app's files",
    "s": [
     "browser",
     "hosting",
     "ip"
    ]
   },
   {
    "id": "http",
    "t": "HTTP / HTTPS",
    "d": "The language browsers and servers use to talk.",
    "l": "HTTP defines how a request is written and how the answer comes back. HTTPS is the same conversation, but encrypted, so that others on the network cannot read or change it. Today almost every site uses HTTPS, and browsers mark the rest as not secure.",
    "e": "https://michels.world",
    "s": [
     "https",
     "request",
     "tls",
     "encryption"
    ]
   },
   {
    "id": "https",
    "t": "HTTPS (the padlock)",
    "d": "HTTP with encryption, shown as a padlock in the address bar.",
    "l": "HTTPS protects the connection between your browser and the server. Nobody in between, like a public Wi-Fi owner, can read your passwords or alter the page. It does not prove that a site is trustworthy, only that you are really talking to the site named in the address.",
    "e": "Padlock icon next to the address",
    "s": [
     "http",
     "tls",
     "encryption",
     "phishing"
    ]
   },
   {
    "id": "request",
    "t": "Request & response",
    "d": "The browser asks, the server answers.",
    "l": "Every page load is a conversation: the browser sends a request for a URL, the server sends back a response with a status code and the content. One page usually needs many of these, for the HTML, the CSS, the scripts and each image.",
    "e": "GET /index.html → 200 OK",
    "s": [
     "http",
     "status",
     "browser",
     "server"
    ]
   },
   {
    "id": "status",
    "t": "Status code",
    "d": "A number in the response that says how it went.",
    "l": "Status codes are grouped by their first digit: 2xx means success, 3xx redirects somewhere else, 4xx means your request was wrong, and 5xx means the server had a problem. You mostly meet 404 (page not found), but 200 (OK) happens behind every working page.",
    "e": "200 OK, 301 Moved, 404 Not Found, 500 Server Error",
    "s": [
     "request",
     "http"
    ]
   },
   {
    "id": "tls",
    "t": "SSL / TLS certificate",
    "d": "A digital ID that proves a site is who it claims to be.",
    "l": "A certificate is issued for a domain by a trusted authority. It lets the browser check the server's identity and set up the encryption for HTTPS. TLS is the modern name; SSL is the older one that people still say. Certificates expire and must be renewed, which hosting services often do automatically.",
    "e": "Issued for first-steps.michels.world",
    "s": [
     "https",
     "encryption",
     "domain"
    ]
   },
   {
    "id": "hosting",
    "t": "Hosting",
    "d": "Renting space on a server so your site is online all the time.",
    "l": "A host stores your site's files on a server that is always reachable. For simple static sites there are free or cheap services that publish straight from a Git repository. You then connect your own domain via DNS.",
    "e": "Netlify, GitHub Pages",
    "s": [
     "server",
     "deploy",
     "static",
     "dns-record"
    ]
   },
   {
    "id": "cdn",
    "t": "CDN",
    "d": "Servers around the world that deliver files close to the visitor.",
    "l": "A content delivery network keeps copies of your files in many locations. A visitor in Berlin gets them from a nearby server instead of one across the ocean, which is faster and takes load off the origin server. Many hosting services include one.",
    "e": "Netlify's global network",
    "s": [
     "hosting",
     "cache",
     "server"
    ]
   },
   {
    "id": "frontend",
    "t": "Frontend",
    "d": "The part of a website you see and click in the browser.",
    "l": "The frontend is everything that runs in the browser: the layout, the colors, buttons and the code that reacts to your clicks. It is built with HTML, CSS and JavaScript. Apps that need nothing else, like this one, are pure frontend.",
    "e": "This app: all of it is frontend",
    "s": [
     "backend",
     "html",
     "css",
     "javascript"
    ]
   },
   {
    "id": "backend",
    "t": "Backend",
    "d": "The part that runs on the server.",
    "l": "The backend handles what must not happen in the visitor's browser: user accounts, payments, databases, sending emails. The frontend talks to it through an API. Sites without a backend are called static.",
    "e": "Login, shop checkout",
    "s": [
     "frontend",
     "database",
     "api",
     "static"
    ]
   },
   {
    "id": "database",
    "t": "Database",
    "d": "Organized storage for data, like accounts or posts.",
    "l": "A database stores information in a structured way so it can be searched, sorted and updated quickly. Dynamic sites ask the database for content each time a page is built. Small apps can instead keep data on the user's own device.",
    "e": "A list of user accounts",
    "s": [
     "backend",
     "static",
     "localstorage"
    ]
   },
   {
    "id": "static",
    "t": "Static vs. dynamic site",
    "d": "Same files for everyone, or pages built per visitor.",
    "l": "A static site is a bundle of ready-made files that the server just hands out. It is fast, cheap and secure. A dynamic site builds the page on the server for each visitor, for example with their name or shopping cart, and needs a backend and usually a database.",
    "e": "Static: this app. Dynamic: an online shop",
    "s": [
     "backend",
     "hosting",
     "database"
    ]
   },
   {
    "id": "deploy",
    "t": "Deploy",
    "d": "Publishing a new version so visitors can see it.",
    "l": "Deploying means moving your finished files to the server. With modern hosts this can be automatic: you push changes to a Git repository and the host publishes them within a minute. Until then, changes exist only on your computer.",
    "e": "Push to GitHub → Netlify publishes",
    "s": [
     "git",
     "github",
     "hosting"
    ]
   },
   {
    "id": "git",
    "t": "Git",
    "d": "A tool that saves every version of your code.",
    "l": "Git records each change as a commit with a short message, so you can see the history, undo mistakes and work with others without overwriting each other's work. It runs on your computer and does not need the internet.",
    "e": "git commit -m \"Add glossary\"",
    "s": [
     "github",
     "deploy"
    ]
   },
   {
    "id": "github",
    "t": "GitHub / repository",
    "d": "A website for storing Git projects; a repository is one project folder with its history.",
    "l": "GitHub hosts repositories (repos) online, so your code is backed up and can be shared. Many hosting services connect to a repo and publish it automatically when it changes. A repo can be public for everyone or private.",
    "e": "github.com/yourname/first-steps",
    "s": [
     "git",
     "deploy",
     "hosting"
    ]
   }
  ]
 },
 {
  "cat": "Building a website",
  "terms": [
   {
    "id": "html",
    "t": "HTML",
    "d": "The structure of a page.",
    "l": "HTML (HyperText Markup Language) describes what is on a page: headings, paragraphs, lists, images, links, buttons. It uses tags in angle brackets to mark each part. Without CSS it looks plain, without JavaScript it does not react, but HTML alone is already a working page.",
    "e": "<h1>Hello</h1><p>Welcome!</p>",
    "s": [
     "css",
     "javascript",
     "element",
     "dom"
    ]
   },
   {
    "id": "css",
    "t": "CSS",
    "d": "The look of a page.",
    "l": "CSS (Cascading Style Sheets) sets colors, fonts, spacing and layout, and decides how the page changes on small screens. Rules select elements and give them properties. 'Cascading' means that several rules can apply and the more specific or later one wins.",
    "e": "h1 { color: #4f8cff; }",
    "s": [
     "html",
     "javascript",
     "responsive"
    ]
   },
   {
    "id": "javascript",
    "t": "JavaScript (JS)",
    "d": "The behavior of a page.",
    "l": "JavaScript is the programming language of the browser. It reacts to clicks, changes the page, stores settings and talks to servers. It has nothing to do with Java despite the name. Code that runs in your browser works even offline, once loaded.",
    "e": "button.addEventListener('click', …)",
    "s": [
     "html",
     "css",
     "dom",
     "vanilla"
    ]
   },
   {
    "id": "element",
    "t": "Tag, element, attribute",
    "d": "How HTML is written.",
    "l": "A tag like <p> or </p> marks the start and end of something. The tags plus their content form an element. Attributes sit in the opening tag and add details, such as href for the target of a link or alt for an image description.",
    "e": "<a href=\"/about\">About</a>",
    "s": [
     "html",
     "dom"
    ]
   },
   {
    "id": "dom",
    "t": "DOM",
    "d": "The live tree of all elements on a page.",
    "l": "When the browser reads HTML it builds the Document Object Model: a tree of every element. JavaScript can read and change this tree, and the page updates instantly. Changing the DOM does not change the file on the server.",
    "e": "document.getElementById('menu')",
    "s": [
     "html",
     "javascript",
     "element"
    ]
   },
   {
    "id": "json",
    "t": "JSON",
    "d": "A simple text format for data.",
    "l": "JSON writes data as named values in curly braces and lists in square brackets. It is easy for people to read and for programs to process, so it is used for settings, manifests and for exchanging data with APIs.",
    "e": "{ \"name\": \"First Steps\", \"version\": \"0.2.0\" }",
    "s": [
     "api",
     "manifest"
    ]
   },
   {
    "id": "api",
    "t": "API",
    "d": "A defined way for programs to talk to each other.",
    "l": "An API (Application Programming Interface) is a menu of requests that one program offers to another, with fixed names and answers. A weather service, for example, may let your app ask for the forecast of a city and get the data back as JSON. Browsers also have built-in APIs, such as the one for storing settings.",
    "e": "GET /weather?city=Berlin",
    "s": [
     "json",
     "backend",
     "request"
    ]
   },
   {
    "id": "library",
    "t": "Framework / library",
    "d": "Ready-made code to build faster.",
    "l": "A library offers single tools you can pick from, a framework sets the structure of the whole project. They save time but add size, updates and things to learn. For small apps they are often not needed.",
    "e": "React, Vue (frameworks); jQuery (library)",
    "s": [
     "vanilla",
     "javascript"
    ]
   },
   {
    "id": "vanilla",
    "t": "Vanilla JS",
    "d": "Plain JavaScript without any framework or library.",
    "l": "Vanilla means using only what the browser already offers. Pages stay small, load fast, and keep working for years without update chores. All the apps in this suite are made this way.",
    "e": "The apps on this site",
    "s": [
     "library",
     "javascript"
    ]
   },
   {
    "id": "responsive",
    "t": "Responsive design",
    "d": "A layout that adapts to any screen size.",
    "l": "A responsive page rearranges itself for phones, tablets and wide monitors, using flexible widths and CSS rules that apply only at certain screen sizes. Without it, you would have to pinch and scroll sideways on a phone.",
    "e": "Two columns on desktop, one on phone",
    "s": [
     "css",
     "html"
    ]
   },
   {
    "id": "meta",
    "t": "Meta tags",
    "d": "Hidden info in a page's head.",
    "l": "Meta tags are lines in the page's head that visitors never see but browsers and other programs read: the title, the description, the character set, the screen scaling for phones and the theme color. Search engines and link previews rely on them.",
    "e": "<meta name=\"description\" content=\"…\">",
    "s": [
     "opengraph",
     "seo",
     "html"
    ]
   },
   {
    "id": "opengraph",
    "t": "Open Graph",
    "d": "Decides how a shared link looks in chat apps.",
    "l": "Open Graph meta tags give a page a title, a description and a preview image. Messengers and social networks read them to build the preview card when you paste a link. If they are missing, the link shows up as plain text or with a random picture.",
    "e": "<meta property=\"og:image\" content=\"og-image.png\">",
    "s": [
     "meta",
     "seo"
    ]
   },
   {
    "id": "seo",
    "t": "SEO",
    "d": "Making a site easier to find in search engines.",
    "l": "Search engine optimization means writing clear titles and descriptions, using proper headings, making pages fast and mobile friendly, and getting other sites to link to yours. There are no tricks that replace good, useful content.",
    "e": "A clear <title> and meta description",
    "s": [
     "meta",
     "responsive"
    ]
   },
   {
    "id": "favicon",
    "t": "Favicon",
    "d": "The tiny icon in the browser tab.",
    "l": "A favicon makes your site recognizable in tabs, bookmarks and history. Browsers ask for /favicon.ico by default, while phones use larger PNGs like the apple-touch-icon for the home screen. A complete set contains several sizes of the same picture, which is exactly what the Favicons tool creates.",
    "e": "favicon.ico, favicon-32x32.png",
    "s": [
     "image-formats",
     "manifest",
     "pwa"
    ]
   },
   {
    "id": "image-formats",
    "t": "PNG, JPG, WebP, SVG",
    "d": "Common image formats and what each is good for.",
    "l": "PNG is sharp and supports transparency, ideal for logos and icons. JPG compresses photos to small files but loses some quality. WebP is a modern format that is smaller than both. SVG is made of shapes rather than pixels, so it stays crisp at any size.",
    "e": "logo.png, photo.jpg, banner.webp, logo.svg",
    "s": [
     "favicon"
    ]
   },
   {
    "id": "manifest",
    "t": "Web manifest",
    "d": "A small JSON file with name, icons and colors for installing a site.",
    "l": "The site.webmanifest file tells the phone or desktop what to call the app, which icon to show and how it should open once installed. With a share target entry, the installed app can also appear in the system's share menu.",
    "e": "{ \"name\": \"My App\", \"display\": \"standalone\" }",
    "s": [
     "pwa",
     "json",
     "share-target",
     "favicon"
    ]
   },
   {
    "id": "pwa",
    "t": "PWA",
    "d": "A website that can be installed and work offline.",
    "l": "A progressive web app is a normal website with a manifest and a service worker. You can add it to your home screen, it opens in its own window without browser bars, and it keeps working without a connection. Nothing needs to be downloaded from an app store.",
    "e": "This app, once installed",
    "s": [
     "manifest",
     "service-worker",
     "cache"
    ]
   },
   {
    "id": "service-worker",
    "t": "Service worker",
    "d": "A background script that can cache files for offline use.",
    "l": "A service worker sits between the page and the network. It can answer requests from a saved copy, so the app opens instantly and even offline, and it can handle things like incoming shared files. It runs separately from the page and updates in the background.",
    "e": "service-worker.js",
    "s": [
     "pwa",
     "cache",
     "share-target"
    ]
   },
   {
    "id": "share-target",
    "t": "Share target",
    "d": "Lets an installed web app receive shared files.",
    "l": "With a share target in the manifest, the installed app appears in the phone's share menu. When you pick it, the file is handed to the app's service worker, which passes it on to the page. This is how a photo from your gallery can go straight into a tool.",
    "e": "Gallery → Share → First Steps",
    "s": [
     "manifest",
     "service-worker",
     "pwa"
    ]
   }
  ]
 },
 {
  "cat": "Remembering things",
  "terms": [
   {
    "id": "cache",
    "t": "Cache",
    "d": "A saved copy of files so they load faster next time.",
    "l": "Browsers, service workers and CDNs keep copies of files they already fetched. That saves time and data, but it can also show you an old version of a page. If a site looks outdated, a hard refresh or clearing the cache usually helps.",
    "e": "Hard refresh: Ctrl+Shift+R",
    "s": [
     "service-worker",
     "cdn"
    ]
   },
   {
    "id": "cookie",
    "t": "Cookie",
    "d": "A small note a site stores in your browser.",
    "l": "Cookies keep you logged in, remember a language or a shopping cart, and are sent along with every request to that site. Some are also used to track you across sites, which is why many sites ask for your consent. Apps that run only locally often need none.",
    "e": "session=abc123",
    "s": [
     "localstorage",
     "request",
     "privacy"
    ]
   },
   {
    "id": "localstorage",
    "t": "localStorage",
    "d": "A place in your browser where a site saves settings on your device.",
    "l": "localStorage keeps small pieces of text, such as your theme or your last choices, even after you close the browser. It stays on your device and is never sent to a server. It is bound to the site's address and is removed if you clear the site data.",
    "e": "firststeps-theme = dark",
    "s": [
     "cookie",
     "cache"
    ]
   }
  ]
 },
 {
  "cat": "Staying safe",
  "terms": [
   {
    "id": "encryption",
    "t": "Encryption",
    "d": "Scrambling data so only the right receiver can read it.",
    "l": "Encrypted data looks like random noise to anyone without the key. HTTPS uses it for the connection to a site; messengers and devices use it for messages and stored files. It protects the content, but not what you choose to do with it.",
    "e": "HTTPS, end-to-end encrypted chats",
    "s": [
     "https",
     "tls",
     "vpn"
    ]
   },
   {
    "id": "phishing",
    "t": "Phishing",
    "d": "Fake emails or sites that trick you into giving up data.",
    "l": "Phishing messages pretend to come from your bank, a delivery service or a colleague, and lead to a look-alike page that collects passwords. Check the real domain in the address bar, be wary of urgency, and open important sites by typing the address yourself.",
    "e": "paypa1-login.example instead of paypal.com",
    "s": [
     "domain",
     "https",
     "twofa"
    ]
   },
   {
    "id": "vpn",
    "t": "VPN",
    "d": "A private tunnel for your connection.",
    "l": "A virtual private network sends your traffic encrypted through another server first. The local network, such as a hotel Wi-Fi, cannot see what you do, but the VPN provider can. It does not make you anonymous and does not replace HTTPS.",
    "e": "Company VPN, public Wi-Fi protection",
    "s": [
     "encryption",
     "ip",
     "https"
    ]
   },
   {
    "id": "twofa",
    "t": "2FA",
    "d": "A second proof besides your password.",
    "l": "Two-factor authentication asks for something you have in addition to something you know, for example a code from an app or a security key. Even if someone steals your password, they cannot log in without the second factor.",
    "e": "Password + code from an authenticator app",
    "s": [
     "phishing",
     "encryption"
    ]
   },
   {
    "id": "privacy",
    "t": "Privacy: how this site treats you",
    "d": "Nothing you load here is uploaded.",
    "l": "First Steps does everything inside your browser. Images you choose are processed on your device and are never sent anywhere. The only things stored are your theme and your last favicon choices, in localStorage on your device.",
    "e": "Your image never leaves your device",
    "s": [
     "localstorage",
     "cookie"
    ]
   }
  ]
 }
];

const kbById = {};
KNOWLEDGE.forEach(g => g.terms.forEach(x => { kbById[x.id] = x; }));

const kbList = document.getElementById('kbList');
const kbSearch = document.getElementById('kbSearch');
const kbDetail = document.getElementById('kbDetail');
let kbScroll = 0;

function renderKbList(filter) {
  const q = (filter || '').trim().toLowerCase();
  kbList.textContent = '';
  let count = 0;
  KNOWLEDGE.forEach(group => {
    const items = group.terms.filter(x => !q || x.t.toLowerCase().includes(q) || x.d.toLowerCase().includes(q) || x.l.toLowerCase().includes(q));
    if (!items.length) return;
    const h = document.createElement('div');
    h.className = 'kb-cat';
    h.textContent = group.cat;
    kbList.appendChild(h);
    items.forEach(x => {
      const row = document.createElement('button');
      row.type = 'button';
      row.className = 'kb-item';
      const t = document.createElement('span');
      t.className = 'kb-term';
      t.textContent = x.t;
      const d = document.createElement('span');
      d.className = 'kb-desc';
      d.textContent = x.d;
      row.append(t, d);
      row.addEventListener('click', () => showKbDetail(x.id));
      kbList.appendChild(row);
      count++;
    });
  });
  if (!count) {
    const e = document.createElement('p');
    e.className = 'kb-empty';
    e.textContent = 'No matching terms.';
    kbList.appendChild(e);
  }
}
kbSearch.addEventListener('input', () => renderKbList(kbSearch.value));
renderKbList('');

function showKbDetail(id) {
  const x = kbById[id];
  if (!x) return;
  if (!knowledgeView.hidden) kbScroll = window.scrollY;
  kbDetail.textContent = '';
  const h = document.createElement('h2');
  h.className = 'kb-detail-title';
  h.textContent = x.t;
  const short = document.createElement('p');
  short.className = 'kb-detail-short';
  short.textContent = x.d;
  const long = document.createElement('p');
  long.textContent = x.l;
  kbDetail.append(h, short, long);
  if (x.e) {
    const ex = document.createElement('div');
    ex.className = 'kb-example';
    const lab = document.createElement('span');
    lab.className = 'kb-example-label';
    lab.textContent = 'Example';
    const code = document.createElement('code');
    code.textContent = x.e;
    ex.append(lab, code);
    kbDetail.appendChild(ex);
  }
  if (x.s && x.s.length) {
    const lab = document.createElement('p');
    lab.className = 'kb-see-label';
    lab.textContent = 'See also';
    const chips = document.createElement('div');
    chips.className = 'kb-chips';
    x.s.forEach(sid => {
      const o = kbById[sid];
      if (!o) return;
      const c = document.createElement('button');
      c.type = 'button';
      c.className = 'kb-chip';
      c.textContent = o.t;
      c.addEventListener('click', () => showKbDetail(sid));
      chips.appendChild(c);
    });
    kbDetail.append(lab, chips);
  }
  hideAllViews();
  knowledgeDetailView.hidden = false;
  window.scrollTo(0, 0);
}
function showKnowledge() {
  hideAllViews();
  knowledgeView.hidden = false;
  window.scrollTo(0, kbScroll);
}
document.getElementById('openKnowledge').addEventListener('click', () => { kbScroll = 0; showKnowledge(); });
document.getElementById('backBtnKnowledge').addEventListener('click', showHome);
document.getElementById('backBtnKbDetail').addEventListener('click', showKnowledge);

// ======================================================================
// Share target: chooser shown when a file was shared to the installed app
// ======================================================================
const SHARE_CACHE = 'first-steps-share';
const SHARE_KEY = '/shared-file';
let sharedFile = null;
let sharePreviewUrl = null;

function clearSharedFile() {
  sharedFile = null;
  if (sharePreviewUrl) { URL.revokeObjectURL(sharePreviewUrl); sharePreviewUrl = null; }
  if ('caches' in window) caches.open(SHARE_CACHE).then(c => c.delete(SHARE_KEY)).catch(() => {});
}

function formatBytes(n) {
  if (n < 1024) return n + ' B';
  if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
  return (n / 1024 / 1024).toFixed(2) + ' MB';
}

async function handleSharedFile() {
  const params = new URLSearchParams(location.search);
  if (!params.has('shared') || !('caches' in window)) return;
  history.replaceState(null, '', location.pathname);
  try {
    const cache = await caches.open(SHARE_CACHE);
    const res = await cache.match(SHARE_KEY);
    if (!res) return;
    const blob = await res.blob();
    let name = 'shared-file';
    try { name = decodeURIComponent(res.headers.get('X-File-Name') || name); } catch (e) {}
    sharedFile = new File([blob], name, { type: blob.type });
  } catch (e) { return; }

  const isImage = sharedFile.type.startsWith('image/');
  const preview = document.getElementById('sharePreview');
  document.getElementById('shareName').textContent = sharedFile.name;
  document.getElementById('shareSize').textContent = formatBytes(sharedFile.size);
  if (isImage) {
    sharePreviewUrl = URL.createObjectURL(sharedFile);
    preview.src = sharePreviewUrl;
    preview.hidden = false;
  } else {
    preview.hidden = true;
  }
  const openBtn = document.getElementById('shareOpenFavicon');
  openBtn.disabled = !isImage;
  openBtn.classList.toggle('disabled', !isImage);
  document.getElementById('shareHint').textContent = isImage
    ? ''
    : 'This file is not an image, so no tool can open it right now.';
  hideAllViews();
  shareView.hidden = false;
}

document.getElementById('shareOpenFavicon').addEventListener('click', () => {
  if (!sharedFile) return;
  const file = sharedFile;
  showFavicon();
  loadImageFile(file);
  clearSharedFile();
});
handleSharedFile();
