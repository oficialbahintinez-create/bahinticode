// Bahinticode Windows ilovasi: o'z oynasida umumiy serverni ochadi.
const {app, BrowserWindow, shell, session, Menu} = require('electron');
const http = require('node:http'), {randomBytes, createHash} = require('node:crypto');
const path = require('node:path'), fs = require('node:fs'), {pathToFileURL} = require('node:url');
const cfgFile = [path.join(path.dirname(process.execPath), 'bahinticode.json'), path.join(__dirname, 'bahinticode.json')].find(f => fs.existsSync(f));
let server = process.env.BAHINTICODE_SERVER || (cfgFile && JSON.parse(fs.readFileSync(cfgFile, 'utf8')).server) || '';
if (!app.requestSingleInstanceLock()) app.quit();
let win;
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
app.on('window-all-closed', () => app.quit());
app.whenReady().then(async () => {
  if (!server) { // server manzili berilmagan: shu kompyuterda ishga tushiramiz
    const env = path.join(app.getPath('userData'), '.env'); if (fs.existsSync(env)) process.loadEnvFile(env);
    process.env.DATA_DIR ||= path.join(app.getPath('userData'), 'data'); process.env.PORT = process.env.BAHINTICODE_PORT || '3777';
    const m = await import(pathToFileURL(path.join(__dirname, '..', 'server', 'index.js')).href);
    if (!m.server.listening) await new Promise((ok, bad) => { m.server.once('listening', ok); m.server.once('error', bad); });
    server = `http://localhost:${m.server.address().port}`;
  }
  const origin = new URL(server).origin; Menu.setApplicationMenu(null);
  session.defaultSession.setPermissionRequestHandler((wc, perm, cb, d) => cb(new URL(d.requestingUrl || wc.getURL()).origin === origin && ['media', 'fullscreen', 'pointerLock', 'clipboard-sanitized-write'].includes(perm)));
  win = new BrowserWindow({width: 1360, height: 860, minWidth: 980, minHeight: 640, title: 'Bahinticode', backgroundColor: '#0b0e17', icon: path.join(__dirname, 'icon.png'), webPreferences: {contextIsolation: true, nodeIntegration: false, sandbox: true}});
  win.webContents.setWindowOpenHandler(({url}) => { if (/^https:/.test(url)) shell.openExternal(url); return {action: 'deny'}; });
  win.webContents.on('will-navigate', (e, url) => { const u = new URL(url); if (u.origin !== origin) e.preventDefault(); else if (u.pathname === '/auth/google') { e.preventDefault(); googleLogin(u.searchParams.get('link') === '1').catch(err => console.error(err)); } });
  // Google ilova ichidagi oynani rad etadi: kirish oddiy brauzerda bo'ladi, javob shu kompyuterdagi vaqtinchalik portga qaytadi
  let waiting;
  async function googleLogin (link) {
    waiting?.close(); const verifier = randomBytes(32).toString('base64url'), srv = waiting = http.createServer();
    await new Promise((ok, bad) => srv.once('error', bad).listen(0, '127.0.0.1', ok)); const timer = setTimeout(() => srv.close(), 6e5); srv.on('close', () => clearTimeout(timer));
    srv.on('request', async (req, res) => {
      const q = new URL(req.url, 'http://127.0.0.1').searchParams, ticket = q.get('ticket'); if (!ticket && !q.get('error')) { res.writeHead(404); return res.end(); }
      let to = '/login?e=google', good = false;
      if (ticket) try {
        const r = await session.defaultSession.fetch(origin + '/api/google/finish', {method: 'POST', credentials: 'include', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({ticket, verifier})});
        if (r.ok) { to = (await r.json()).to; good = true; } else if (r.status === 409) to = '/login?e=linked'; else if (r.status === 403) to = '/login?e=banned'; else return void res.writeHead(400).end();
      } catch (err) { console.error(err); }
      res.writeHead(200, {'Content-Type': 'text/html; charset=utf-8', Connection: 'close'});
      res.end('<!doctype html><title>Bahinticode</title><body style="margin:0;height:100vh;display:grid;place-items:center;background:#0e1f4d;color:#fff;font:18px Segoe UI;text-align:center"><div><h1>' + (good ? '✓ Bahinticode' : 'Bahinticode') + '</h1><p>' + (good ? 'Tayyor, ilovaga qayting.<br>Готово, вернитесь в приложение.<br>Done, go back to the app.' : 'Kirib bo\'lmadi, ilovada qayta urinib ko\'ring.<br>Не удалось войти, попробуйте ещё раз.<br>Sign-in failed, try again in the app.') + '</p></div>');
      srv.close(); win.loadURL(origin + to).catch(() => {}); if (win.isMinimized()) win.restore(); win.show(); win.focus();
    });
    await shell.openExternal(origin + '/auth/google?' + new URLSearchParams({port: srv.address().port, challenge: createHash('sha256').update(verifier).digest('base64url'), ...(link ? {link: '1'} : {})}));
  }
  win.webContents.on('will-prevent-unload', e => e.preventDefault());
  win.webContents.on('before-input-event', (e, i) => { if (i.type === 'keyDown' && i.key === 'F11') win.setFullScreen(!win.isFullScreen()); if (i.type === 'keyDown' && i.key === 'F5') win.webContents.reload(); });
  const retry = () => win.loadURL(origin).catch(() => {});
  win.webContents.on('did-fail-load', (e, code, d, url, main) => { if (main && code !== -3) { win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent('<body style="margin:0;height:100vh;display:grid;place-items:center;background:#0e1f4d;color:#fff;font:18px Segoe UI;text-align:center"><div><h1>Internet yo\'q</h1><p>Qayta ulanmoqda...<br>Нет интернета, подключаемся...<br>No internet, reconnecting...</p></div>')); setTimeout(retry, 4000); } });
  retry();
}).catch(e => { console.error(e); require('electron').dialog.showErrorBox('Bahinticode ochilmadi', e.code === 'EADDRINUSE' ? '3777-port band. Boshqa Bahinticode oynasini yoping.' : e.message); app.quit(); });
