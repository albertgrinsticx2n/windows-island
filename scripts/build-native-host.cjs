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
const exePath = path.join(outDir, 'LiquidWinHost.exe');
const hashPath = path.join(outDir, 'LiquidWinHost.sha1');

if (!fs.existsSync(csPath)) {
  process.exit(0);
}

const hash = crypto.createHash('sha1').update(fs.readFileSync(csPath)).digest('hex');
if (fs.existsSync(exePath) && fs.existsSync(hashPath) && fs.readFileSync(hashPath, 'utf8').trim() === hash) {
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
fs.writeFileSync(hashPath, hash, 'utf8');
console.log('[LiquidWinHost] Built native Win32 GUI host:', exePath);
