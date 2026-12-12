const { execFileSync } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

if (process.platform !== 'win32') {
  process.exit(0);
}

const root = path.resolve(__dirname, '..');
const csPath = path.join(root, 'electron', 'LiquidWinHost.cs');
const outDir = path.join(root, 'electron', 'bin');

if (!fs.existsSync(csPath)) {
  process.exit(0);
}

const hash = crypto.createHash('sha1').update(fs.readFileSync(csPath)).digest('hex').slice(0, 12);
const exePath = path.join(outDir, `LiquidWinHost-${hash}.exe`);

if (fs.existsSync(exePath)) {
  process.exit(0);
}

const windir = process.env.WINDIR || 'C:\\Windows';
const cscBin = [
  path.join(windir, 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe'),
  path.join(windir, 'Microsoft.NET', 'Framework', 'v4.0.30319', 'csc.exe'),
].find((p) => fs.existsSync(p));

if (!cscBin) {
  console.warn('[LiquidWinHost] csc.exe not found; skipping native host prebuild.');
  process.exit(0);
}

fs.mkdirSync(outDir, { recursive: true });
execFileSync(
  cscBin,
  [
    '/nologo',
    '/target:winexe',
    '/optimize+',
    '/r:System.Drawing.dll',
    '/r:System.Windows.Forms.dll',
    '/r:System.Web.Extensions.dll',
    '/r:System.Data.dll',
    `/out:${exePath}`,
    csPath,
  ],
  { windowsHide: true, stdio: 'inherit', timeout: 15000 }
);

// Best-effort cleanup of older unlocked host binaries
try {
  for (const f of fs.readdirSync(outDir)) {
    if (f.startsWith('LiquidWinHost') && f.endsWith('.exe') && f !== path.basename(exePath)) {
      try { fs.unlinkSync(path.join(outDir, f)); } catch {}
    }
  }
} catch {}

console.log('[LiquidWinHost] Built native Win32 GUI host:', exePath);
