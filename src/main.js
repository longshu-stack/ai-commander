const { app, BrowserWindow, ipcMain, shell, safeStorage } = require('electron');
const path = require('path');
const fs = require('fs');

let win;
const storeFile = () => path.join(app.getPath('userData'), 'ai-commander-store.json');

function readStore() {
  try { return JSON.parse(fs.readFileSync(storeFile(), 'utf8')); } catch { return {}; }
}
function writeStore(data) {
  fs.mkdirSync(path.dirname(storeFile()), { recursive: true });
  fs.writeFileSync(storeFile(), JSON.stringify(data, null, 2), 'utf8');
}

function createWindow() {
  win = new BrowserWindow({
    width: 1180, height: 800, minWidth: 900, minHeight: 620,
    title: '智能体指挥部',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false }
  });
  win.setMenuBarVisibility(false);
  win.loadFile(path.join(__dirname, 'index.html'));
}

app.whenReady().then(createWindow);
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });

// 保存设置：API 密钥用系统加密存储，其余明文存本地
ipcMain.handle('store:save', (_e, data) => {
  const out = { ...data, keys: {} };
  for (const [id, key] of Object.entries(data.keys || {})) {
    if (!key) continue;
    out.keys[id] = safeStorage.isEncryptionAvailable()
      ? 'enc:' + safeStorage.encryptString(key).toString('base64')
      : 'plain:' + key;
  }
  writeStore(out);
  return true;
});

ipcMain.handle('store:load', () => {
  const data = readStore();
  const keys = {};
  for (const [id, v] of Object.entries(data.keys || {})) {
    try {
      keys[id] = v.startsWith('enc:')
        ? safeStorage.decryptString(Buffer.from(v.slice(4), 'base64'))
        : v.replace(/^plain:/, '');
    } catch { keys[id] = ''; }
  }
  return { ...data, keys };
});

ipcMain.handle('open:url', (_e, url) => shell.openExternal(url));

// 调用 OpenAI 兼容接口（四家都兼容）
ipcMain.handle('chat:call', async (_e, { baseUrl, apiKey, model, messages }) => {
  const started = Date.now();
  let res;
  try {
    res = await fetch(baseUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({ model, messages, stream: false })
    });
  } catch (err) {
    return { ok: false, status: 0, error: '网络请求失败：' + err.message };
  }
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* 非 JSON 响应 */ }
  if (!res.ok) {
    const msg = json?.error?.message || json?.message || text.slice(0, 300);
    return { ok: false, status: res.status, error: msg };
  }
  const content = json?.choices?.[0]?.message?.content || '';
  const usage = json?.usage || {};
  return {
    ok: true, content,
    usage: { prompt: usage.prompt_tokens || 0, completion: usage.completion_tokens || 0, total: usage.total_tokens || 0 },
    ms: Date.now() - started
  };
});
