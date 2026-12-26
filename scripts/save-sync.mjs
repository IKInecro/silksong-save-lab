#!/usr/bin/env node
/**
 * Silksong Save Lab — folder sync daemon.
 *
 * No browser/web-app coupling. It only looks at folders:
 *   ~/Downloads/*.edited*.dat  → validated, backed up, written to the real save folder
 *   real save folder/user1.dat → mirrored to ~/Games/Hollow Knight Silksong/SaveLabSync/user1.dat
 *
 * Saves are never written while Silksong is running; a freshly downloaded edit waits
 * until the game exits and the real save file has been quiet for a moment.
 *
 * Usage:
 *   node scripts/save-sync.mjs                 # run the watcher
 *   node scripts/save-sync.mjs --once          # run one sync pass and exit
 *   node scripts/save-sync.mjs --check         # print current sync status and exit
 *   node scripts/save-sync.mjs --apply FILE    # manually apply one .edited.dat (game closed)
 *   node scripts/save-sync.mjs --help
 */
import { createDecipheriv, createHash, randomBytes } from 'node:crypto';
import {
  appendFileSync,
  chmodSync,
  closeSync,
  copyFileSync,
  existsSync,
  fsyncSync,
  mkdirSync,
  openSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { homedir, userInfo } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';

export const SAVE_HEADER = Buffer.from([
  0, 1, 0, 0, 0, 255, 255, 255, 255, 1, 0, 0, 0, 0, 0, 0, 0, 6, 1, 0, 0, 0,
]);
export const SAVE_KEY = Buffer.from('UKu52ePUBwetZ9wNX88o54dnfKRu0T1l', 'utf8');

const DEFAULT_INTERVAL_MS = 1000;
const INITIAL_STALE_INVALID_MS = 5000;
/** Real save must be unchanged this long before applying a queued edited download. */
const DEFAULT_REAL_QUIET_MS = 1200;
const KEEP_BACKUPS = 30;
const KEEP_ARCHIVES = 40;
const MAX_EDIT_BYTES = 8 * 1024 * 1024;
const MAX_LOG_BYTES = 512 * 1024;

export class SaveSyncError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'SaveSyncError';
    this.code = code;
  }
}

export function sha256Hex(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

/**
 * Validate a Silksong .dat file without the browser: header, LEB128 payload length,
 * base64, AES-256-ECB + PKCS7, UTF-8 JSON, and basic save structure.
 */
export function validateSaveBytes(input) {
  const bytes = Buffer.isBuffer(input) ? input : Buffer.from(input);
  try {
    if (bytes.length < SAVE_HEADER.length + 3) {
      throw new SaveSyncError('too-short', 'File terlalu kecil untuk menjadi save Silksong.');
    }
    for (let i = 0; i < SAVE_HEADER.length; i++) {
      if (bytes[i] !== SAVE_HEADER[i]) {
        throw new SaveSyncError('bad-header', 'Header file tidak dikenali.');
      }
    }
    let payloadLength = 0;
    let shift = 0;
    let pos = SAVE_HEADER.length;
    let readByte = false;
    for (let i = 0; i < 5; i++) {
      if (pos >= bytes.length) {
        throw new SaveSyncError('bad-length', 'Panjang payload pada header terpotong.');
      }
      const byte = bytes[pos++];
      payloadLength |= (byte & 0x7f) << shift;
      if ((byte & 0x80) === 0) {
        readByte = true;
        break;
      }
      shift += 7;
    }
    if (!readByte) throw new SaveSyncError('bad-length', 'Panjang payload tidak valid.');
    payloadLength >>>= 0;
    if (pos + payloadLength + 1 !== bytes.length) {
      throw new SaveSyncError('bad-length', 'Panjang payload tidak cocok dengan ukuran file.');
    }
    if (bytes[bytes.length - 1] !== 0x0b) {
      throw new SaveSyncError('bad-length', 'Penanda akhir file (0x0b) tidak ditemukan.');
    }
    const base64 = bytes.subarray(pos, pos + payloadLength).toString('ascii');
    if (!base64 || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64) || base64.length % 4 !== 0) {
      throw new SaveSyncError('bad-base64', 'Payload base64 di dalam file tidak valid.');
    }
    const ciphertext = Buffer.from(base64, 'base64');
    if (!ciphertext.length || ciphertext.length % 16 !== 0) {
      throw new SaveSyncError('bad-cipher', 'Ukuran ciphertext AES tidak valid.');
    }
    let plain;
    try {
      const decipher = createDecipheriv('aes-256-ecb', SAVE_KEY, null);
      decipher.setAutoPadding(true);
      plain = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    } catch {
      throw new SaveSyncError('bad-cipher', 'Gagal mendekripsi payload AES-256-ECB (padding/kunci salah).');
    }
    let text;
    try {
      text = new TextDecoder('utf-8', { fatal: true }).decode(plain);
    } catch {
      throw new SaveSyncError('bad-utf8', 'Hasil dekripsi bukan teks UTF-8 yang valid.');
    }
    if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
    let data;
    try {
      data = JSON.parse(text);
    } catch {
      throw new SaveSyncError('bad-json', 'Isi save yang didekripsi bukan JSON yang valid.');
    }
    if (
      !data ||
      typeof data !== 'object' ||
      Array.isArray(data) ||
      !data.playerData ||
      typeof data.playerData !== 'object' ||
      Array.isArray(data.playerData) ||
      typeof data.playerData.silk !== 'number' ||
      !Number.isFinite(data.playerData.silk)
    ) {
      throw new SaveSyncError('not-save', 'Struktur save Silksong tidak dikenali (playerData.silk tidak ada).');
    }
    return { bytes, data, text, sha256: sha256Hex(bytes) };
  } catch (err) {
    if (err instanceof SaveSyncError) throw err;
    throw new SaveSyncError('invalid', err instanceof Error ? err.message : String(err));
  }
}

export function summarizeSave(data) {
  const p = data?.playerData ?? {};
  const parts = [];
  if (typeof p.respawnScene === 'string') parts.push(`respawn ${p.respawnScene}`);
  if (typeof p.respawnMarkerName === 'string') parts.push(p.respawnMarkerName);
  if (typeof p.geo === 'number') parts.push(`geo ${p.geo}`);
  if (typeof p.completionPercentage === 'number') parts.push(`completion ${p.completionPercentage}%`);
  return parts.join(', ') || 'save valid';
}

/** Filename pattern produced by the Save Lab editor download button. */
export function isEditedSaveName(name) {
  if (!name || name.startsWith('.')) return false;
  if (!/\.dat$/i.test(name)) return false;
  const lower = name.toLowerCase();
  if (lower.endsWith('.crdownload') || lower.endsWith('.part')) return false;
  return lower.includes('.edited');
}

const GAME_NEEDLES = ['hollow knight silksong.exe', 'hollow_knight_silksong.exe'];
const SKIP_COMMS = new Set([
  'bash',
  'sh',
  'dash',
  'zsh',
  'fish',
  'pgrep',
  'pkill',
  'grep',
  'egrep',
  'fgrep',
  'rg',
  'node',
  'python',
  'python3',
]);

/** Detect Silksong (Wine/Proton .exe process) by scanning /proc, without shelling out. */
export function isGameProcessRunning() {
  let entries;
  try {
    entries = readdirSync('/proc');
  } catch {
    return false;
  }
  for (const entry of entries) {
    if (!/^\d+$/.test(entry)) continue;
    if (Number(entry) === process.pid) continue;
    let comm = '';
    try {
      comm = readFileSync(`/proc/${entry}/comm`, 'utf8').trim().toLowerCase();
    } catch {
      continue;
    }
    if (SKIP_COMMS.has(comm)) continue;
    let cmdline = '';
    try {
      cmdline = readFileSync(`/proc/${entry}/cmdline`, 'utf8').toLowerCase();
    } catch {
      continue;
    }
    if (GAME_NEEDLES.some((needle) => cmdline.includes(needle))) return true;
  }
  return false;
}

export function defaultPaths(overrides = {}) {
  const home = homedir();
  const user = process.env.USER || userInfo().username;
  const saveDir =
    overrides.saveDir ??
    process.env.SILKSONG_SAVE_DIR ??
    join(
      home,
      'Games',
      'Hollow Knight Silksong',
      'prefix',
      'drive_c',
      'users',
      user,
      'AppData',
      'LocalLow',
      'Team Cherry',
      'Hollow Knight Silksong',
      '6144',
    );
  const syncDir =
    overrides.syncDir ??
    process.env.SILKSONG_SYNC_DIR ??
    join(home, 'Games', 'Hollow Knight Silksong', 'SaveLabSync');
  return {
    saveDir,
    primaryName: overrides.primaryName ?? 'user1.dat',
    syncDir,
    downloadsDir: overrides.downloadsDir ?? process.env.SILKSONG_DOWNLOADS_DIR ?? join(home, 'Downloads'),
    backupRoot:
      overrides.backupRoot ??
      process.env.SILKSONG_SYNC_BACKUPS ??
      join(home, 'Games', 'Hollow Knight Silksong', 'save-sync-backups'),
    archiveDir:
      overrides.archiveDir ??
      process.env.SILKSONG_SYNC_ARCHIVE ??
      join(home, '.local', 'share', 'silksong-save-sync', 'applied'),
    logFile:
      overrides.logFile ??
      process.env.SILKSONG_SYNC_LOG ??
      join(home, '.local', 'state', 'silksong-save-sync', 'sync.log'),
  };
}

function pad(n, width = 2) {
  return String(n).padStart(width, '0');
}

export function formatStamp(ms = Date.now()) {
  const d = new Date(ms);
  return (
    `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-` +
    `${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}-${pad(d.getMilliseconds(), 3)}`
  );
}

function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function safeStat(file) {
  try {
    return statSync(file);
  } catch {
    return null;
  }
}

function atomicWrite(target, bytes, mode = 0o644) {
  mkdirSync(dirname(target), { recursive: true });
  const tmp = join(
    dirname(target),
    `.${basename(target)}.sync-${process.pid}-${randomBytes(4).toString('hex')}.tmp`,
  );
  let fd;
  try {
    fd = openSync(tmp, 'wx', mode);
    writeFileSync(fd, bytes);
    fsyncSync(fd);
    closeSync(fd);
    fd = undefined;
    chmodSync(tmp, mode);
    renameSync(tmp, target);
    try {
      const dfd = openSync(dirname(target), 'r');
      try {
        fsyncSync(dfd);
      } finally {
        closeSync(dfd);
      }
    } catch {
      /* directory fsync is best-effort */
    }
  } catch (err) {
    if (fd !== undefined) {
      try {
        closeSync(fd);
      } catch {
        /* ignore */
      }
    }
    try {
      unlinkSync(tmp);
    } catch {
      /* ignore */
    }
    throw err;
  }
}

function defaultNotify(title, body, urgency = 'normal') {
  if (process.env.SILKSONG_SYNC_NO_NOTIFY) return false;
  try {
    const res = spawnSync(
      'notify-send',
      ['-a', 'Silksong Save Sync', '-u', urgency, '-i', 'folder-games', title, body],
      { timeout: 2500, stdio: 'ignore' },
    );
    return res.status === 0;
  } catch {
    return false;
  }
}

export function createSyncer(options = {}) {
  const paths = defaultPaths(options);
  const config = {
    ...paths,
    intervalMs: options.intervalMs ?? DEFAULT_INTERVAL_MS,
    realQuietMs: options.realQuietMs ?? DEFAULT_REAL_QUIET_MS,
    initialStaleInvalidMs: options.initialStaleInvalidMs ?? INITIAL_STALE_INVALID_MS,
    isGameRunning: options.isGameRunning ?? isGameProcessRunning,
    notify: options.notify ?? defaultNotify,
    onLog: options.onLog ?? null,
    now: options.now ?? (() => Date.now()),
    watchDirs: options.watchDirs ?? [...new Set([paths.downloadsDir, paths.syncDir])],
  };

  const primaryPath = join(config.saveDir, config.primaryName);
  const syncCopyPath = join(config.syncDir, config.primaryName);
  const primaryStem = config.primaryName.replace(/\.dat$/i, '');
  const mirrorNameRe = new RegExp(`^${escapeRegExp(primaryStem)}_.*\\.dat$`, 'i');

  const pending = new Map(); // signature -> candidate
  const ignoredInitial = new Set(); // signatures present before this daemon started
  const processed = new Set(); // signatures already handled / rejected
  const invalidSeen = new Map(); // signature -> { firstAt, logged }
  const notifiedWaiting = new Set(); // signatures we already alerted about

  let lastRealStatKey = null;
  let realChangedAt = 0;
  let lastMirrorErrorSha = null;
  let lastSyncedRealSha = null;
  let lastMirrorWriteAt = null;

  mkdirSync(config.syncDir, { recursive: true });
  mkdirSync(config.backupRoot, { recursive: true });
  mkdirSync(config.archiveDir, { recursive: true });
  mkdirSync(dirname(config.logFile), { recursive: true });

  const syncReadmePath = join(config.syncDir, 'README.txt');
  if (!existsSync(syncReadmePath)) {
    try {
      writeFileSync(
        syncReadmePath,
        [
          'Silksong Save Lab — folder kerja',
          '',
          'user1.dat di folder ini adalah salinan otomatis dari save asli Silksong.',
          'Jangan diedit/ditimpa manual di sini; file ini akan dikembalikan mengikuti save asli.',
          '',
          'Cara pakai:',
          '1. Di Silksong Save Lab, impor user1.dat dari folder ini.',
          '2. Edit seperti biasa, lalu klik Enkripsi & unduh .dat.',
          '3. File *.edited.dat yang masuk ke ~/Downloads otomatis divalidasi,',
          '   dibackup, lalu ditulis ke save asli begitu Silksong tidak sedang berjalan.',
          '',
          'Jangan menyalin folder ini ke dalam prefix game.',
          '',
        ].join('\n'),
      );
    } catch {
      /* non-fatal */
    }
  }

  function log(message) {
    const line = `[${new Date(config.now()).toISOString()}] ${message}`;
    if (config.onLog) {
      config.onLog(line);
      return;
    }
    console.log(line);
    try {
      const st = safeStat(config.logFile);
      if (st && st.size > MAX_LOG_BYTES) {
        try {
          renameSync(config.logFile, `${config.logFile}.1`);
        } catch {
          /* ignore */
        }
      }
      appendFileSync(config.logFile, `${line}\n`);
    } catch {
      /* logging must never crash the sync */
    }
  }

  function notify(title, body, urgency = 'normal') {
    try {
      config.notify(title, body, urgency);
    } catch {
      /* notifications are best-effort */
    }
  }

  function fileSignature(path, st) {
    return `${resolve(path)}|${st.size}|${st.mtimeMs}`;
  }

  function listMirrorPaths() {
    let names;
    try {
      names = readdirSync(config.saveDir);
    } catch {
      return [];
    }
    return names
      .filter((name) => name !== config.primaryName && !name.startsWith('.') && mirrorNameRe.test(name))
      .map((name) => join(config.saveDir, name))
      .filter((path) => {
        const st = safeStat(path);
        return st?.isFile();
      });
  }

  function scanEditedFiles() {
    const out = [];
    const seen = new Set();
    for (const dir of config.watchDirs) {
      let names;
      try {
        names = readdirSync(dir);
      } catch {
        continue;
      }
      for (const name of names) {
        if (!isEditedSaveName(name)) continue;
        const path = join(dir, name);
        if (seen.has(path)) continue;
        const st = safeStat(path);
        if (!st?.isFile()) continue;
        seen.add(path);
        out.push({ path, name, size: st.size, mtimeMs: st.mtimeMs, sig: fileSignature(path, st) });
      }
    }
    return out;
  }

  // Anything already sitting in Downloads when the daemon starts is left alone;
  // only new downloads (or files that appear after startup) are auto-applied.
  const existingEdited = scanEditedFiles();
  for (const file of existingEdited) ignoredInitial.add(file.sig);
  if (existingEdited.length > 0) {
    log(
      `Mengabaikan ${existingEdited.length} file *.edited*.dat lama: ` +
        existingEdited.map((f) => f.name).join(', ') +
        ' (tidak diterapkan otomatis; pakai --apply kalau memang mau).',
    );
    try {
      config.notify(
        'File .edited.dat lama ditemukan',
        'Tidak diterapkan otomatis saat sync mulai. Unduh ulang dari Save Lab atau pakai --apply.',
        'low',
      );
    } catch {
      /* notifications are best-effort */
    }
  }

  function rotateDir(dir, keep, dirsOnly = false) {
    let entries;
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    const items = entries
      .filter((e) => (dirsOnly ? e.isDirectory() : e.isFile()))
      .map((e) => {
        const full = join(dir, e.name);
        const st = safeStat(full);
        return st ? { full, name: e.name, mtimeMs: st.mtimeMs } : null;
      })
      .filter(Boolean)
      .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    const excess = items.length - keep;
    for (let i = 0; i < excess; i++) {
      try {
        rmSync(items[i].full, { recursive: true, force: true });
      } catch {
        /* ignore rotation errors */
      }
    }
  }

  function uniqueDestination(dir, name) {
    let dest = join(dir, name);
    if (!existsSync(dest)) return dest;
    const ext = name.toLowerCase().endsWith('.dat') ? name.slice(-4) : '';
    const stem = ext ? name.slice(0, -ext.length) : name;
    for (let i = 1; i < 1000; i++) {
      dest = join(dir, `${stem}-${i}${ext}`);
      if (!existsSync(dest)) return dest;
    }
    return join(dir, `${stem}-${randomBytes(3).toString('hex')}${ext}`);
  }

  function archiveFile(path) {
    if (!existsSync(path)) return null;
    const dest = uniqueDestination(config.archiveDir, `${formatStamp(config.now())}-${basename(path)}`);
    try {
      renameSync(path, dest);
      rotateDir(config.archiveDir, KEEP_ARCHIVES, false);
      return dest;
    } catch (err) {
      if (err && err.code === 'EXDEV') {
        try {
          copyFileSync(path, dest);
          unlinkSync(path);
          rotateDir(config.archiveDir, KEEP_ARCHIVES, false);
          return dest;
        } catch {
          /* fall through */
        }
      }
      log(`Gagal memindahkan ${basename(path)} ke arsip: ${err?.message ?? err}`);
      return null;
    }
  }

  function createBackup({ reason, sourceName, newSha, newBytes, realBytes, realMode, mirrors }) {
    let stamp = formatStamp(config.now());
    let dir = join(config.backupRoot, stamp);
    for (let i = 1; existsSync(dir) && i < 1000; i++) dir = join(config.backupRoot, `${stamp}-${i}`);
    mkdirSync(dir, { recursive: true });
    const files = [];
    const save = (name, bytes) => {
      writeFileSync(join(dir, name), bytes);
      files.push({ name, size: bytes.length, sha256: sha256Hex(bytes) });
    };
    if (realBytes) save(config.primaryName, realBytes);
    for (const mirror of mirrors) save(basename(mirror.path), mirror.bytes);
    const metadata = {
      createdAt: new Date(config.now()).toISOString(),
      reason,
      sourceFile: sourceName,
      saveDir: config.saveDir,
      primary: config.primaryName,
      applied: { size: newBytes.length, sha256: newSha },
      files,
    };
    writeFileSync(join(dir, 'metadata.json'), `${JSON.stringify(metadata, null, 2)}\n`);
    rotateDir(config.backupRoot, KEEP_BACKUPS, true);
    return dir;
  }

  function writeVerified(target, bytes, mode, oldBytes) {
    atomicWrite(target, bytes, mode);
    let check;
    try {
      check = readFileSync(target);
    } catch (err) {
      check = null;
      if (oldBytes) {
        try {
          atomicWrite(target, oldBytes, mode);
        } catch {
          /* ignore rollback error */
        }
      }
      throw new SaveSyncError('write-failed', `Gagal membaca ulang ${target}: ${err?.message ?? err}`);
    }
    if (!check || !check.equals(bytes)) {
      if (oldBytes) {
        try {
          atomicWrite(target, oldBytes, mode);
        } catch {
          /* ignore rollback error */
        }
      }
      throw new SaveSyncError('write-failed', `Verifikasi tulis gagal untuk ${target}; file lama dikembalikan.`);
    }
  }

  function writeSyncCopy(bytes) {
    try {
      atomicWrite(syncCopyPath, bytes, 0o644);
      lastMirrorWriteAt = config.now();
      return true;
    } catch (err) {
      log(`Gagal menulis salinan SaveLabSync: ${err?.message ?? err}`);
      return false;
    }
  }

  function applyEditedBytes(editedBytes, sourceName) {
    const realStat = safeStat(primaryPath);
    if (!realStat || !realStat.isFile()) {
      throw new SaveSyncError('no-save', `Save asli tidak ditemukan: ${primaryPath}`);
    }
    const realBytes = readFileSync(primaryPath);
    const editedSha = sha256Hex(editedBytes);
    if (realBytes.equals(editedBytes)) {
      writeSyncCopy(editedBytes);
      log(`${sourceName}: isinya sudah sama dengan save asli; tidak ada yang ditulis.`);
      return { applied: false, reason: 'identical', backupDir: null, sha256: editedSha, mirrors: [] };
    }

    const mirrors = [];
    for (const path of listMirrorPaths()) {
      try {
        const st = statSync(path);
        mirrors.push({ path, bytes: readFileSync(path), mode: st.mode & 0o777 });
      } catch {
        /* skip unreadable mirror */
      }
    }
    const realMode = realStat.mode & 0o777;
    const backupDir = createBackup({
      reason: 'apply-edited-download',
      sourceName,
      newSha: editedSha,
      newBytes: editedBytes,
      realBytes,
      realMode,
      mirrors,
    });

    try {
      writeVerified(primaryPath, editedBytes, realMode, realBytes);
      const updatedMirrors = [];
      for (const mirror of mirrors) {
        try {
          writeVerified(mirror.path, editedBytes, mirror.mode, mirror.bytes);
          updatedMirrors.push(basename(mirror.path));
        } catch (err) {
          log(`Gagal menulis mirror ${basename(mirror.path)}: ${err?.message ?? err}`);
        }
      }
      if (!writeSyncCopy(editedBytes)) {
        log('Salinan SaveLabSync akan dicoba lagi pada siklus berikutnya.');
      }
      const st = safeStat(primaryPath);
      if (st) {
        lastRealStatKey = `${st.size}:${st.mtimeMs}`;
        realChangedAt = config.now();
      }
      lastSyncedRealSha = editedSha;
      return { applied: true, reason: 'applied', backupDir, sha256: editedSha, mirrors: updatedMirrors };
    } catch (err) {
      log(`Gagal menerapkan ${sourceName}: ${err?.message ?? err}. Backup lama ada di ${backupDir}`);
      throw err;
    }
  }

  function detectEdited(now) {
    const files = scanEditedFiles();
    const present = new Set();
    for (const file of files) {
      present.add(file.sig);
      if (ignoredInitial.has(file.sig) || processed.has(file.sig)) continue;
      if (pending.has(file.sig)) {
        const prev = pending.get(file.sig);
        prev.mtimeMs = file.mtimeMs;
        continue;
      }
      let bytes;
      try {
        bytes = readFileSync(file.path);
      } catch {
        continue;
      }
      try {
        validateSaveBytes(bytes);
        pending.set(file.sig, { ...file, discoveredAt: now });
        invalidSeen.delete(file.sig);
        log(`Terdeteksi edit baru: ${file.name} (${bytes.length} B).`);
      } catch (err) {
        const seen = invalidSeen.get(file.sig) ?? { firstAt: now, logged: false };
        if (!seen.logged) {
          seen.logged = true;
          log(`File ${file.name} belum valid (${err.code ?? err.message}); menunggu file selesai ditulis…`);
        }
        invalidSeen.set(file.sig, seen);
        if (now - seen.firstAt >= config.initialStaleInvalidMs) {
          processed.add(file.sig);
          invalidSeen.delete(file.sig);
          log(`File ${file.name} tetap tidak valid setelah ${config.initialStaleInvalidMs} ms; diabaikan (tidak dihapus).`);
          notify(
            'File .edited.dat tidak valid',
            `${file.name} diabaikan dan dibiarkan di tempatnya. Cek file atau unduh ulang dari Save Lab.`,
            'critical',
          );
        }
      }
    }
    // Drop pending entries whose files vanished (e.g. removed by the user).
    for (const [sig, cand] of [...pending.entries()]) {
      if (!present.has(sig) && !existsSync(cand.path)) {
        pending.delete(sig);
        notifiedWaiting.delete(sig);
      }
    }
    // Drop old invalid records for files that disappeared.
    for (const sig of [...invalidSeen.keys()]) {
      if (!present.has(sig)) invalidSeen.delete(sig);
    }
  }

  function mirrorRealToSync() {
    const realStat = safeStat(primaryPath);
    if (!realStat?.isFile()) return false;
    let realBytes;
    try {
      realBytes = readFileSync(primaryPath);
    } catch {
      return false;
    }
    const realSha = sha256Hex(realBytes);
    const syncStat = safeStat(syncCopyPath);
    if (syncStat) {
      try {
        const syncBytes = readFileSync(syncCopyPath);
        if (syncBytes.equals(realBytes)) {
          if (lastSyncedRealSha === null) {
            lastSyncedRealSha = realSha;
          }
          return false;
        }
      } catch {
        /* rewrite below */
      }
    }
    let info;
    try {
      info = validateSaveBytes(realBytes);
    } catch (err) {
      if (lastMirrorErrorSha !== `${realSha}:${err.code ?? err.message}`) {
        lastMirrorErrorSha = `${realSha}:${err.code ?? err.message}`;
        log(`Save asli belum bisa dibaca (${err.code ?? err.message}); mirror SaveLabSync ditunda.`);
      }
      return false;
    }
    lastMirrorErrorSha = null;
    const ok = writeSyncCopy(realBytes);
    if (ok) {
      lastSyncedRealSha = realSha;
      log(
        `Mirror SaveLabSync diperbarui: ${realStat.size} B, sha ${realSha.slice(0, 12)}… (${summarizeSave(info.data)}).`,
      );
    }
    return ok;
  }

  function tick() {
    const now = config.now();
    const st = safeStat(primaryPath);
    if (st?.isFile()) {
      const key = `${st.size}:${st.mtimeMs}`;
      if (lastRealStatKey !== null && key !== lastRealStatKey) realChangedAt = now;
      lastRealStatKey = key;
    } else {
      lastRealStatKey = null;
      realChangedAt = 0;
    }

    detectEdited(now);

    // Remove stale pending entries, then pick the newest queued edit.
    const candidates = [...pending.values()].sort((a, b) => b.mtimeMs - a.mtimeMs);
    if (candidates.length > 0) {
      const newest = candidates[0];
      let gameRunning = false;
      try {
        gameRunning = !!config.isGameRunning();
      } catch {
        gameRunning = true;
      }
      if (gameRunning) {
        if (!notifiedWaiting.has(newest.sig)) {
          notifiedWaiting.add(newest.sig);
          log(`${newest.name} siap diterapkan, tapi Silksong masih berjalan; menunggu game ditutup.`);
          notify(
            'Edit save menunggu',
            `${newest.name} akan diterapkan otomatis setelah Hollow Knight: Silksong ditutup.`,
            'normal',
          );
        }
      } else if (now - realChangedAt >= config.realQuietMs) {
        let bytes;
        try {
          bytes = readFileSync(newest.path);
          validateSaveBytes(bytes);
        } catch (err) {
          log(`Gagal membaca ulang ${newest.name} sebelum diterapkan: ${err?.message ?? err}`);
          bytes = null;
        }
        if (bytes) {
          try {
            const result = applyEditedBytes(bytes, newest.name);
            pending.delete(newest.sig);
            notifiedWaiting.delete(newest.sig);
            processed.add(newest.sig);
            // Supersede any older queued edits; they are now obsolete.
            for (const cand of candidates.slice(1)) {
              pending.delete(cand.sig);
              notifiedWaiting.delete(cand.sig);
              processed.add(cand.sig);
              if (existsSync(cand.path)) {
                archiveFile(cand.path);
                log(`Melewati ${cand.name} (kalah baru dari ${newest.name}).`);
              }
            }
            const archived = archiveFile(newest.path);
            const info = validateSaveBytes(bytes);
            const summary = summarizeSave(info.data);
            if (result.applied) {
              log(
                `Diterapkan: ${newest.name} → ${config.primaryName}` +
                  (result.mirrors.length ? ` + ${result.mirrors.join(', ')}` : '') +
                  `. ${summary}. Backup: ${result.backupDir}` +
                  (archived ? `. Dipindah ke arsip: ${archived}` : ''),
              );
              notify(
                'Save Silksong diperbarui',
                `${newest.name} → ${config.primaryName} (${summary}). Backup: ${basename(result.backupDir)}`,
                'normal',
              );
            } else {
              log(`${newest.name} identik dengan save asli; file diarsipkan.`);
            }
          } catch (err) {
            log(`Penulisan save gagal: ${err?.message ?? err}. File edit dibiarkan di tempatnya untuk dicoba lagi.`);
            // Avoid hot-looping the same failure; wait a bit.
            realChangedAt = now;
          }
        }
      } else if (!notifiedWaiting.has(`quiet:${newest.sig}`)) {
        notifiedWaiting.add(`quiet:${newest.sig}`);
        log(`Menunggu save asli stabil sebentar sebelum menerapkan ${newest.name}…`);
      }
    }

    mirrorRealToSync();
    return {
      pending: pending.size,
      ignoredInitial: ignoredInitial.size,
      lastSyncedRealSha,
      lastMirrorWriteAt,
    };
  }

  function manualApply(filePath) {
    const resolved = resolve(filePath);
    if (!existsSync(resolved)) throw new SaveSyncError('no-file', `File tidak ada: ${resolved}`);
    const st = statSync(resolved);
    if (!st.isFile()) throw new SaveSyncError('no-file', `Bukan file: ${resolved}`);
    const bytes = readFileSync(resolved);
    if (bytes.length > MAX_EDIT_BYTES) throw new SaveSyncError('too-large', 'File terlalu besar.');
    validateSaveBytes(bytes);
    let running = false;
    try {
      running = !!config.isGameRunning();
    } catch {
      running = true;
    }
    if (running) {
      throw new SaveSyncError('game-running', 'Silksong masih berjalan. Tutup game dulu sebelum menerapkan save.');
    }
    const result = applyEditedBytes(bytes, basename(resolved));
    if (resolved.startsWith(config.downloadsDir + '/') || resolved.startsWith(config.syncDir + '/')) {
      archiveFile(resolved);
    }
    log(
      `${result.applied ? 'Diterapkan manual' : 'Identik, tidak ditulis'}: ${resolved}` +
        (result.backupDir ? ` (backup ${result.backupDir})` : ''),
    );
    return result;
  }

  function status() {
    const realStat = safeStat(primaryPath);
    const syncStat = safeStat(syncCopyPath);
    let realSha = null;
    let syncSha = null;
    try {
      if (realStat?.isFile()) realSha = sha256Hex(readFileSync(primaryPath));
    } catch {
      /* ignore */
    }
    try {
      if (syncStat?.isFile()) syncSha = sha256Hex(readFileSync(syncCopyPath));
    } catch {
      /* ignore */
    }
    let gameRunning = false;
    try {
      gameRunning = !!config.isGameRunning();
    } catch {
      gameRunning = true;
    }
    return {
      primaryPath,
      syncCopyPath,
      downloadDirs: config.watchDirs,
      backupRoot: config.backupRoot,
      archiveDir: config.archiveDir,
      logFile: config.logFile,
      real: realStat?.isFile()
        ? { exists: true, size: realStat.size, mtimeMs: realStat.mtimeMs, sha256: realSha }
        : { exists: false },
      syncCopy: syncStat?.isFile()
        ? { exists: true, size: syncStat.size, mtimeMs: syncStat.mtimeMs, sha256: syncSha }
        : { exists: false },
      mirrors: listMirrorPaths().map((p) => {
        const s = safeStat(p);
        return { path: p, size: s?.size ?? null, mtimeMs: s?.mtimeMs ?? null };
      }),
      gameRunning,
      pending: [...pending.values()].map((c) => ({ name: c.name, path: c.path })),
      mirrorsMatch: !!(realSha && syncSha && realSha === syncSha),
    };
  }

  async function run({ signal } = {}) {
    log(
      `Save sync aktif. Save asli: ${primaryPath} | Folder kerja: ${syncCopyPath} | ` +
        `Pantau edit: ${config.watchDirs.join(', ')} | Backup: ${config.backupRoot}`,
    );
    while (!signal?.aborted) {
      try {
        tick();
      } catch (err) {
        log(`Kesalahan siklus sync: ${err?.stack ?? err}`);
      }
      try {
        await sleep(config.intervalMs, undefined, { signal });
      } catch {
        if (signal?.aborted) break;
      }
    }
    log('Save sync berhenti.');
  }

  return { tick, run, manualApply, status, paths: config, primaryPath, syncCopyPath };
}

function printHelp() {
  console.log(
    [
      'Silksong Save Lab — folder sync daemon',
      '',
      'Pemakaian:',
      '  node scripts/save-sync.mjs                 jalankan watcher (default)',
      '  node scripts/save-sync.mjs --once          satu siklus sync lalu keluar',
      '  node scripts/save-sync.mjs --check         tampilkan status sinkronisasi',
      '  node scripts/save-sync.mjs --apply FILE    terapkan satu file .edited.dat manual',
      '',
      'Opsi path (default dihitung dari HOME):',
      '  --save-dir DIR        folder save asli (berisi user1.dat)',
      '  --sync-dir DIR        folder kerja Save Lab (mirror user1.dat)',
      '  --downloads DIR       folder download browser (default ~/Downloads)',
      '  --backups DIR         folder backup otomatis',
      '  --archive DIR         folder arsip file *.edited.dat yang sudah diterapkan',
      '  --log FILE            file log',
      '  --interval MS         interval polling (default 1000)',
      '',
      'Alur: edit di Save Lab → unduh *.edited.dat → otomatis ditulis ke user1.dat',
      'setelah Silksong ditutup; save asli juga dicerminkan ke folder kerja.',
    ].join('\n'),
  );
}

export function parseArgs(argv) {
  const out = { _: [] };
  const valueFlags = new Set([
    '--save-dir',
    '--sync-dir',
    '--downloads',
    '--backups',
    '--archive',
    '--log',
    '--interval',
  ]);
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') out.help = true;
    else if (arg === '--once') out.once = true;
    else if (arg === '--check') out.check = true;
    else if (arg === '--apply') {
      const next = argv[++i];
      if (!next) throw new Error('--apply butuh path file');
      out.apply = next;
    } else if (valueFlags.has(arg)) {
      const next = argv[++i];
      if (!next) throw new Error(`${arg} butuh nilai`);
      const key = arg.slice(2).replace(/-([a-z])/g, (_, c) => c.toUpperCase());
      out[key] = next;
    } else if (arg.startsWith('--')) {
      throw new Error(`Opsi tidak dikenal: ${arg}`);
    } else {
      out._.push(arg);
    }
  }
  return out;
}

async function main() {
  let args;
  try {
    args = parseArgs(process.argv.slice(2));
  } catch (err) {
    console.error(err.message);
    process.exitCode = 2;
    return;
  }
  if (args.help) {
    printHelp();
    return;
  }
  const overrides = {};
  if (args.saveDir) overrides.saveDir = resolve(args.saveDir);
  if (args.syncDir) overrides.syncDir = resolve(args.syncDir);
  if (args.downloads) overrides.downloadsDir = resolve(args.downloads);
  if (args.backups) overrides.backupRoot = resolve(args.backups);
  if (args.archive) overrides.archiveDir = resolve(args.archive);
  if (args.log) overrides.logFile = resolve(args.log);

  const syncer = createSyncer({
    ...overrides,
    ...(args.interval ? { intervalMs: Number(args.interval) } : {}),
  });

  if (args.check) {
    const st = syncer.status();
    console.log(JSON.stringify(st, null, 2));
    return;
  }
  if (args.once) {
    syncer.tick();
    console.log(JSON.stringify(syncer.status(), null, 2));
    return;
  }
  if (args.apply) {
    try {
      const result = syncer.manualApply(args.apply);
      console.log(JSON.stringify({ ok: true, ...result }, null, 2));
    } catch (err) {
      console.error(err instanceof SaveSyncError ? `${err.code}: ${err.message}` : err?.message ?? err);
      process.exitCode = 1;
    }
    return;
  }

  const controller = new AbortController();
  const stop = () => controller.abort();
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);
  await syncer.run({ signal: controller.signal });
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  main().catch((err) => {
    console.error(err?.stack ?? err);
    process.exitCode = 1;
  });
}
