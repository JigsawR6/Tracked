const { app, BrowserWindow, ipcMain, dialog, shell, safeStorage, net } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { execFile } = require('child_process');
const { pathToFileURL } = require('url');

// Edition. The edition name is checked against an update's <meta name="tracked-edition">
// tag, and each edition keeps its own data folder.
const EDITION = 'public';
const EDITION_NAME = 'Tracked';
const EDITION_ID = 'com.jigsaw.tracked';
const DATA_DIR = 'Tracked-Public';
app.setPath('userData', path.join(app.getPath('appData'), DATA_DIR));

// app.quit() is not instant, so a second copy must also skip opening its window below.
const isPrimary = app.requestSingleInstanceLock();
if (!isPrimary) app.quit();

let win = null;

// The page normally comes from app/index.html. An installed update lives in the
// user data folder and takes priority, so updates work even from an installed copy.
const overrideDir = () => path.join(app.getPath('userData'), 'app-override');
const previousDir = () => path.join(app.getPath('userData'), 'app-previous');
function pagePath() {
  const o = path.join(overrideDir(), 'index.html');
  return fs.existsSync(o) ? o : path.join(__dirname, 'app', 'index.html');
}

function createWindow() {
  win = new BrowserWindow({
    width: 1200,
    height: 880,
    minWidth: 760,
    minHeight: 560,
    backgroundColor: '#0b0b0b',
    title: EDITION_NAME,
    icon: path.join(__dirname, 'build', 'icon.png'),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });
  win.loadFile(pagePath());

  // Links that open a new window go to the normal browser, https only.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  // The app never navigates away from its own page, not even to another local file (a file
  // dropped on the window would otherwise open with the app's bridge). Its own reloads use
  // loadFile, which this event does not block.
  win.webContents.on('will-navigate', (e, url) => {
    e.preventDefault();
    if (/^https:\/\//i.test(url)) shell.openExternal(url);
  });
  win.on('page-title-updated', (e) => e.preventDefault());
}

app.on('second-instance', () => {
  if (win) { if (win.isMinimized()) win.restore(); win.focus(); }
});
app.whenReady().then(() => {
  if (!isPrimary) return;
  app.setAppUserModelId(EDITION_ID);
  createWindow();
});
app.on('window-all-closed', () => app.quit());

// ---- Bridge handlers (only our own local page may call them) ----
function handle(channel, fn) {
  ipcMain.handle(channel, async (event, ...args) => {
    try {
      const url = (event.senderFrame && event.senderFrame.url) || '';
      if (!url.startsWith('file://')) throw Object.assign(new Error('blocked sender'), { code: 'EPERM' });
      return { v: await fn(...args) };
    } catch (e) {
      return { __err: (e.code || 'EIO') + ': ' + e.message };
    }
  });
}

// ---- App updates: install a new page from a folder ----
const ALLOWED_EXT = new Set(['.html', '.css', '.js', '.json', '.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg', '.ico', '.woff', '.woff2', '.ttf', '.otf', '.txt', '.md']);
const MAX_FILES = 500;
const MAX_BYTES = 100 * 1024 * 1024;

function collect(root) {
  const files = [];
  let bytes = 0;
  (function walk(dir, rel) {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (e.isSymbolicLink() || e.name.startsWith('.') || e.name === 'node_modules') continue;
      const full = path.join(dir, e.name);
      const r = rel ? rel + '/' + e.name : e.name;
      if (e.isDirectory()) { walk(full, r); continue; }
      if (!e.isFile() || !ALLOWED_EXT.has(path.extname(e.name).toLowerCase())) continue;
      const size = fs.statSync(full).size;
      bytes += size;
      if (files.length >= MAX_FILES || bytes > MAX_BYTES) throw new Error('EFBIG: that folder is too big to be an update');
      files.push({ full, rel: r, size });
    }
  })(root, '');
  return { files, bytes };
}

handle('app:info', async () => {
  const idx = path.join(overrideDir(), 'index.html');
  if (!fs.existsSync(idx)) return { updated: false };
  return { updated: true, installedAt: fs.statSync(idx).mtimeMs };
});

handle('app:update', async () => {
  const pick = await dialog.showOpenDialog(win, { title: 'Choose the update folder', properties: ['openDirectory'] });
  if (pick.canceled || !pick.filePaths[0]) return { canceled: true };
  let root = pick.filePaths[0];
  if (!fs.existsSync(path.join(root, 'index.html')) && fs.existsSync(path.join(root, 'app', 'index.html'))) root = path.join(root, 'app');
  const idx = path.join(root, 'index.html');
  if (!fs.existsSync(idx)) throw Object.assign(new Error('no index.html in that folder'), { code: 'ENOENT' });
  const head = fs.readFileSync(idx, 'utf8').slice(0, 20000);
  if (!/<title>[^<]*Tracked/i.test(head)) throw Object.assign(new Error('that index.html is not a Tracked page'), { code: 'EINVAL' });
  const ed = (head.match(/<meta\s+name="tracked-edition"\s+content="([a-z]+)"/i) || [])[1] || 'dev';
  if (ed !== EDITION) throw Object.assign(new Error('that update is for ' + ({ dev: 'Tracked Dev', 'public': 'Tracked' }[ed] || ed) + ', not ' + EDITION_NAME), { code: 'EINVAL' });

  const { files, bytes } = collect(root);
  const ask = await dialog.showMessageBox(win, {
    type: 'question',
    buttons: ['Install update', 'Cancel'],
    defaultId: 1,
    cancelId: 1,
    title: 'Install this update?',
    message: 'Install the update from this folder?',
    detail: root + '\n\n' + files.length + ' file(s), ' + (bytes / 1024).toFixed(0) + ' KB.\nindex.html last changed ' + fs.statSync(idx).mtime.toLocaleString() +
      '\n\nYour favorites, suspects and API key are kept.\nOnly install updates from Claude or someone you trust: this app can run programs on your PC, so an update can too.'
  });
  if (ask.response !== 0) return { canceled: true };

  const staging = overrideDir() + '.new';
  fs.rmSync(staging, { recursive: true, force: true });
  for (const f of files) {
    const dest = path.join(staging, ...f.rel.split('/'));
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(f.full, dest);
  }
  if (!fs.existsSync(path.join(staging, 'index.html'))) throw new Error('EIO: copy failed');
  if (fs.existsSync(overrideDir())) {
    fs.rmSync(previousDir(), { recursive: true, force: true });
    fs.renameSync(overrideDir(), previousDir());
  }
  fs.renameSync(staging, overrideDir());
  setTimeout(() => { if (win) win.loadFile(pagePath()); }, 400);
  return { ok: true, files: files.length };
});

handle('app:reset', async () => {
  if (!fs.existsSync(overrideDir())) return { reset: false };
  fs.rmSync(previousDir(), { recursive: true, force: true });
  fs.renameSync(overrideDir(), previousDir());
  setTimeout(() => { if (win) win.loadFile(pagePath()); }, 400);
  return { reset: true };
});

// Player lookups go through the stats.cc API (statscc.js).
require('./statscc')({ handle, app, net, fs, path, safeStorage });


// Pro tools (the report builder) unlock with an activation. Dev is always unlocked.
// For now, typing the trial word in "Activate Pro" starts a 7-day trial, once per install.
const PRO_TRIAL_WORD = 'pro', PRO_TRIAL_DAYS = 7;
const licFile = () => path.join(app.getPath('userData'), 'pro-license.json');
function readLicense() {
  try { const o = JSON.parse(fs.readFileSync(licFile(), 'utf8')); return o && typeof o === 'object' ? o : {}; } catch (e) { return {}; }
}
function proState() {
  if (EDITION === 'dev') return { edition: EDITION, active: true, mode: 'dev' };
  const start = Number(readLicense().trialStart) || 0;
  if (!start) return { edition: EDITION, active: false, used: false };
  const end = start + PRO_TRIAL_DAYS * 864e5, now = Date.now();
  return { edition: EDITION, active: now >= start && now < end, mode: 'trial', used: true, started: start, ends: end, daysLeft: Math.max(0, Math.ceil((end - now) / 864e5)) };
}
handle('pro:status', async () => proState());
handle('pro:activate', async (code) => {
  if (EDITION === 'dev') return proState();
  if (String(code || '').trim().toLowerCase() !== PRO_TRIAL_WORD) throw Object.assign(new Error('that code isn’t valid'), { code: 'EINVAL' });
  const cur = proState();
  if (cur.used) {
    if (cur.active) return cur;
    throw Object.assign(new Error('the Pro trial on this PC has ended'), { code: 'EINVAL' });
  }
  fs.writeFileSync(licFile(), JSON.stringify({ trialStart: Date.now() }));
  return proState();
});

// Clip tool (Pro). The video engine (ffmpeg) comes from the @ffmpeg-installer/ffmpeg package.
// The page never passes a file path: the file is chosen in a dialog here, and only that file is cut.
// ffmpeg is started with an argument list and no shell, so file names can't run commands.
let clipSrc = null, clipOut = null;
function ffmpegPath() {
  try { return require('@ffmpeg-installer/ffmpeg').path.replace(/app\.asar([\\/])/, 'app.asar.unpacked$1'); } catch (e) { return null; }
}
function needPro() { if (!proState().active) throw Object.assign(new Error('the clip tool is part of Pro'), { code: 'EINVAL' }); }
handle('clip:pick', async () => {
  needPro();
  const r = await dialog.showOpenDialog(win, { title: 'Choose a video', properties: ['openFile'], filters: [{ name: 'Video', extensions: ['mp4', 'mov', 'mkv', 'webm', 'avi', 'm4v'] }] });
  if (r.canceled || !r.filePaths[0]) return null;
  clipSrc = r.filePaths[0];
  let size = 0; try { size = fs.statSync(clipSrc).size; } catch (e) {}
  return { name: path.basename(clipSrc), size, url: pathToFileURL(clipSrc).href };
});
// A finished mp4 has a 'moov' block. If ffmpeg is stopped early the file has none and players call it corrupt.
function mp4Complete(file) {
  let fd; try {
    fd = fs.openSync(file, 'r'); const size = fs.fstatSync(fd).size; const b = Buffer.alloc(16); let o = 0, moov = false;
    while (o + 8 <= size) {
      fs.readSync(fd, b, 0, 16, o); let len = b.readUInt32BE(0); const t = b.toString('latin1', 4, 8);
      if (len === 1) len = Number(b.readBigUInt64BE(8)); else if (len === 0) len = size - o;
      if (t === 'moov') moov = true;
      if (len < 8) return false; o += len;
    }
    return moov && o === size;
  } catch (e) { return false; } finally { if (fd !== undefined) try { fs.closeSync(fd); } catch (e) {} }
}
const VIDEXT = ['.mp4', '.mov', '.mkv', '.webm', '.avi', '.m4v'];
handle('clip:load', async (p) => {
  needPro();
  p = String(p || '');
  if (!path.isAbsolute(p) || !VIDEXT.includes(path.extname(p).toLowerCase())) throw Object.assign(new Error('that is not a video file'), { code: 'EINVAL' });
  let st; try { st = fs.statSync(p); } catch (e) {}
  if (!st || !st.isFile()) throw Object.assign(new Error('that file can not be found'), { code: 'EINVAL' });
  clipSrc = p;
  return { name: path.basename(p), size: st.size, url: pathToFileURL(p).href };
});
handle('clip:cut', async (o) => {
  needPro();
  if (!clipSrc) throw Object.assign(new Error('choose a video first'), { code: 'EINVAL' });
  const start = Number(o && o.start), end = Number(o && o.end), exact = !!(o && o.exact);
  const mute = !!(o && o.mute);
  const fit = Number(o && o.fit) > 0 ? Math.min(1000, Number(o.fit)) : 0;
  if (!(start >= 0) || !(end > start)) throw Object.assign(new Error('the end time must be after the start time'), { code: 'EINVAL' });
  if (end - start > 3600) throw Object.assign(new Error('clips can be at most one hour'), { code: 'EINVAL' });
  const bin = ffmpegPath();
  if (!bin || !fs.existsSync(bin)) throw Object.assign(new Error('the video engine is missing. Run the installer again.'), { code: 'EINVAL' });
  let vk = 0;
  if (fit) {
    const kbps = fit * 1048576 * 8 * 0.93 / (end - start) / 1000;
    vk = Math.floor(kbps - (mute ? 0 : 128));
    if (vk < 150) throw Object.assign(new Error('this clip is too long to fit in ' + fit + ' MB. Make it shorter.'), { code: 'EINVAL' });
  }
  const ext = (exact || fit) ? '.mp4' : (path.extname(clipSrc) || '.mp4');
  const base = path.basename(clipSrc, path.extname(clipSrc));
  let nm = String((o && o.name) || '').replace(/\.(mp4|mov|mkv|webm|avi|m4v)$/i, '').replace(/[\\/:*?"<>|\x00-\x1f]/g, '').trim().replace(/[. ]+$/, '').slice(0, 100);
  if (!nm) nm = base + '-clip';
  const sv = await dialog.showSaveDialog(win, { title: 'Save the clip', defaultPath: path.join(path.dirname(clipSrc), nm + ext), filters: [{ name: 'Video', extensions: [ext.slice(1)] }] });
  if (sv.canceled || !sv.filePath) return null;
  if (path.resolve(sv.filePath).toLowerCase() === path.resolve(clipSrc).toLowerCase()) throw Object.assign(new Error('pick a different file name so the original is kept'), { code: 'EINVAL' });
  const run = (a) => new Promise((resolve, reject) => {
    execFile(bin, a, { windowsHide: true, timeout: 600000, maxBuffer: 8 * 1024 * 1024 }, (err, so, se) => {
      if (err) { const tail = String(se || err.message || '').trim().split('\n').slice(-2).join(' '); return reject(Object.assign(new Error('the cut failed. ' + tail.slice(0, 200)), { code: 'EINVAL' })); }
      resolve();
    });
  });
  if (fit) {
    const base2 = ['-hide_banner', '-loglevel', 'error', '-nostdin', '-y', '-ss', String(start), '-i', clipSrc, '-t', String(end - start), '-map', '0:v:0'];
    const vf = vk < 1000 ? "scale=-2:'min(480,ih)'" : vk < 2500 ? "scale=-2:'min(720,ih)'" : null;
    const venc = ['-c:v', 'libx264', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', '-profile:v', 'high', '-x264-params', 'mbtree=0', '-b:v', vk + 'k', '-maxrate', Math.round(vk * 1.5) + 'k', '-bufsize', vk * 2 + 'k'].concat(vf ? ['-vf', vf] : []);
    const logf = path.join(os.tmpdir(), 'tracked-clip-' + Date.now());
    const cleanup = () => { try { for (const f of fs.readdirSync(os.tmpdir())) if (f.startsWith(path.basename(logf))) fs.unlinkSync(path.join(os.tmpdir(), f)); } catch (e) {} };
    const aud = mute ? ['-an'] : ['-map', '0:a:0?', '-c:a', 'aac', '-ac', '2', '-b:a', '128k'];
    try {
     try {
      await run(base2.concat(venc, ['-pass', '1', '-passlogfile', logf, '-an', '-f', 'null', process.platform === 'win32' ? 'NUL' : '/dev/null']));
      await run(base2.concat(venc, ['-pass', '2', '-passlogfile', logf].concat(mute ? ['-an'] : ['-map', '0:a:0?', '-c:a', 'aac', '-ac', '2', '-b:a', '128k'], ['-movflags', '+faststart', sv.filePath])));
     } catch (e2) {
      // If the two-pass encode fails for any reason, fall back to a single pass that still stays under the size.
      try { fs.unlinkSync(sv.filePath); } catch (e) {}
      const one = ['-c:v', 'libx264', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', '-profile:v', 'high', '-b:v', Math.floor(vk * 0.9) + 'k', '-maxrate', vk + 'k', '-bufsize', vk * 2 + 'k'].concat(vf ? ['-vf', vf] : []);
      await run(base2.concat(one, aud, ['-movflags', '+faststart', sv.filePath]));
     }
    } finally { cleanup(); }
    if (!mp4Complete(sv.filePath)) { try { fs.unlinkSync(sv.filePath); } catch (e) {} throw Object.assign(new Error('the clip did not finish writing, so it was removed. Keep Tracked open until it says Clip saved, then try again.'), { code: 'EINVAL' }); }
    clipOut = sv.filePath;
    let osz = 0; try { osz = fs.statSync(sv.filePath).size; } catch (e) {}
    return { file: path.basename(sv.filePath), path: sv.filePath, size: osz };
  }
  const args = ['-hide_banner', '-loglevel', 'error', '-nostdin', '-y', '-ss', String(start), '-i', clipSrc, '-t', String(end - start)];
  if (exact) args.push('-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p', '-profile:v', 'high', '-map', '0:v:0', ...(mute ? ['-an'] : ['-map', '0:a:0?', '-c:a', 'aac', '-ac', '2']), '-movflags', '+faststart');
  else args.push('-c', 'copy', '-avoid_negative_ts', 'make_zero', ...(mute ? ['-an'] : []));
  args.push(sv.filePath);
  await new Promise((resolve, reject) => {
    execFile(bin, args, { windowsHide: true, timeout: 600000, maxBuffer: 8 * 1024 * 1024 }, (err, so, se) => {
      if (err) { const tail = String(se || err.message || '').trim().split('\n').slice(-2).join(' '); return reject(Object.assign(new Error('the cut failed. ' + tail.slice(0, 200)), { code: 'EINVAL' })); }
      resolve();
    });
  });
  if (/\.(mp4|mov|m4v)$/i.test(sv.filePath) && !mp4Complete(sv.filePath)) { try { fs.unlinkSync(sv.filePath); } catch (e) {} throw Object.assign(new Error('the clip did not finish writing, so it was removed. Keep Tracked open until it says Clip saved, then try again.'), { code: 'EINVAL' }); }
  clipOut = sv.filePath;
  return { file: path.basename(sv.filePath), path: sv.filePath };
});
handle('clip:reveal', async (p) => {
  // Opens the folder with the saved clip selected. Only an existing video file path is accepted.
  const ok = typeof p === 'string' && path.isAbsolute(p) && /\.(mp4|mov|mkv|webm|avi|m4v)$/i.test(p) && fs.existsSync(p);
  const target = ok ? p : clipOut;
  if (target && fs.existsSync(target)) { shell.showItemInFolder(target); return true; }
  return false;
});

// My profile data (name, ID, typed links, cached account card) is also kept in a file,
// so it survives even if the page's own storage is cleared. Never holds any API key.
const meFile = () => path.join(app.getPath('userData'), 'my-profile.json');
handle('me:get', async () => { try { return fs.existsSync(meFile()) ? fs.readFileSync(meFile(), 'utf8').slice(0, 300000) : ''; } catch (e) { return ''; } });
handle('me:set', async (json) => {
  json = String(json || '');
  if (json.length > 300000) throw Object.assign(new Error('profile data is too large'), { code: 'EINVAL' });
  let o; try { o = JSON.parse(json); } catch (e) { throw Object.assign(new Error('profile data is not valid'), { code: 'EINVAL' }); }
  if (!o || typeof o !== 'object' || Array.isArray(o)) throw Object.assign(new Error('profile data is not valid'), { code: 'EINVAL' });
  fs.writeFileSync(meFile(), JSON.stringify(o));
  return { saved: true };
});

