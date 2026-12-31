// 배포 파일 만들기: node build/pack.mjs <electron-win32-x64 푼 폴더> <koffi.node> <나갈 폴더>
import fs from 'node:fs'; import path from 'node:path'; import zlib from 'node:zlib'; import crypto from 'node:crypto'; import { createPackage } from '@electron/asar'; import { flipFuses, FuseV1Options, FuseVersion } from '@electron/fuses'; import * as R from 'resedit';
const [el, koffi, out] = process.argv.slice(2).map((p) => path.resolve(p)), root = path.resolve(import.meta.dirname, '..'), V = JSON.parse(fs.readFileSync(path.join(root, 'app/package.json'))).version, win = path.join(out, 'win'); fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(win, { recursive: true });
const KOFFI = '9b218f4be2565231164c16f4d9b06d36f55b70ba05d4cbffad9e1c17226f7142'; const sha = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');

if (sha(koffi) !== KOFFI) throw new Error('koffi 파일이 다릅니다'); fs.cpSync(el, win, { recursive: true }); fs.rmSync(path.join(win, 'resources/default_app.asar'), { force: true });
for (const f of fs.readdirSync(path.join(win, 'locales'))) if (!['ko.pak', 'en-US.pak'].includes(f)) fs.rmSync(path.join(win, 'locales', f)); // 다른 나라 말은 뺀다
const exe = path.join(win, 'TarkovNavi.exe'); fs.renameSync(path.join(win, 'electron.exe'), exe);
await flipFuses(exe, { version: FuseVersion.V1, [FuseV1Options.RunAsNode]: false, [FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false, [FuseV1Options.EnableNodeCliInspectArguments]: false });
// 아이콘과 파일 정보
const pe = R.NtExecutable.from(fs.readFileSync(exe), { ignoreCert: true }), res = R.NtExecutableResource.from(pe), ico = R.Data.IconFile.from(fs.readFileSync(path.join(root, 'build/icon.ico'))); const G = R.Resource.IconGroupEntry.fromEntries(res.entries); for (const g of G) R.Resource.IconGroupEntry.replaceIconsForResource(res.entries, g.id, g.lang, ico.icons.map((i) => i.data));
const vi = R.Resource.VersionInfo.fromEntries(res.entries)[0], [a, b, c] = V.split('.').map(Number); vi.setFileVersion(a, b, c, 0, 1033); vi.setProductVersion(a, b, c, 0, 1033); for (const l of vi.getAllLanguagesForStringValues()) vi.setStringValues(l, { ProductName: '타르코프 내비', FileDescription: '타르코프 내비', CompanyName: 'pjwwww-ai', LegalCopyright: '', InternalName: 'TarkovNavi', OriginalFilename: 'TarkovNavi.exe', FileVersion: V, ProductVersion: V }); vi.outputToResourceEntries(res.entries); res.outputResource(pe); fs.writeFileSync(exe, Buffer.from(pe.generate()));

fs.mkdirSync(path.join(win, 'resources/app'), { recursive: true }); for (const f of ['boot.js', 'package.json']) fs.copyFileSync(path.join(root, 'runtime', f), path.join(win, 'resources/app', f));
fs.mkdirSync(path.join(win, 'resources/native')); fs.copyFileSync(koffi, path.join(win, 'resources/native/koffi.node')); fs.mkdirSync(path.join(win, 'versions'));
const asar = path.join(win, 'versions', `${V}.asar`); await createPackage(path.join(root, 'app'), asar); const gz = path.join(out, `app-${V}.asar.gz`); fs.writeFileSync(gz, zlib.gzipSync(fs.readFileSync(asar), { level: 9 }));
fs.writeFileSync(path.join(out, 'info.json'), JSON.stringify({ version: V, app: { size: fs.statSync(gz).size, sha256: sha(gz) } })); fs.writeFileSync(path.join(out, 'version.nsh'), `!define VERSION "${V}"\n`); console.log(V, 'app', fs.statSync(gz).size);
