const { app, BrowserWindow, ipcMain, dialog, shell, safeStorage, net } = require('electron');
const path = require('path');
const fs = require('fs');

// Edition. This is the public Tracked build. The edition name is checked against an update's
// <meta name="tracked-edition"> tag, and each edition keeps its own data folder.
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
  const ed = (head.match(/<meta\s+name="tracked-edition"\s+content="([a-z]+)"/i) || [])[1] || 'pro';
  if (ed !== EDITION) throw Object.assign(new Error('that update is for ' + (ed === 'pro' ? 'Tracked Pro' : 'the public Tracked') + ', not ' + EDITION_NAME), { code: 'EINVAL' });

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


// My profile data (name, ID, typed links, cached account card) is also kept in a file,
// so it survives even if the page's own storage is cleared. Never holds any API key.
const meFile = () => path.join(app.getPath('userData'), 'my-profile.json');
handle('me:get', async () => { try { return fs.existsSync(meFile()) ? fs.readFileSync(meFile(), 'utf8').slice(0, 300000) : ''; } catch (e) { return ''; } });
handle('me:set', async (json) => {
  json = String(json || '');
  if (json.length > 300000) throw new Error('EINVAL: profile data is too large');
  let o; try { o = JSON.parse(json); } catch (e) { throw new Error('EINVAL: profile data is not valid'); }
  if (!o || typeof o !== 'object' || Array.isArray(o)) throw new Error('EINVAL: profile data is not valid');
  fs.writeFileSync(meFile(), JSON.stringify(o));
  return { saved: true };
});

