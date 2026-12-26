# Silksong Save Lab

A local-first, static web app for **Hollow Knight: Silksong** save files: decrypt `.dat` saves in the browser, inspect progress, explore a MapGenie-based map of Pharloom with save-driven status, check a community 107% completion checklist, and safely edit + re-encrypt saves.

**Live app:** https://ikinecro.github.io/silksong-save-lab/

> Unofficial fan project. Not affiliated with or endorsed by Team Cherry, MapGenie, or the authors of the community datasets listed below.

## Ringkasan (Bahasa Indonesia)

- **100% lokal di browser** — save tidak pernah diunggah ke server mana pun. Dekripsi, edit, dan enkripsi ulang berjalan di browser; draft disimpan sementara di `localStorage` agar tidak hilang saat refresh (bisa dihapus kapan saja dari tab Impor).
- **Impor & dekripsi** file `user1.dat` / `*.dat` Silksong, atau coba save demo yang sudah disanitasi.
- **Dasbor progres**: skor completion model komunitas (maks 107%) sekaligus nilai `completionPercentage` mentah dari save, waktu bermain, rosario, pecahan cangkang, kemampuan, crest, perkakas, dan info file (SHA-256).
- **Peta Pharloom**: 2.253 penanda MapGenie (tile z8–z14 dibundel), filter kategori & wilayah, pencarian, serta status selesai/belum dari save.
- **Checklist 107%**: 27 kategori (6 kategori berbobot % + 21 kategori ekstra), pencarian, filter status, tautan MapGenie.
- **Editor save**: pilih ulang bangku/titik respawn, edit cepat angka & flag, edit JSON mentah dengan validasi, lihat diff terhadap save asli, unduh backup asli, lalu enkripsi ulang `.dat` (dengan verifikasi round-trip otomatis sebelum diunduh).
- **Folder sync lokal (opsional)**: daemon kecil (`scripts/save-sync.mjs`) yang memantau folder download dan folder save asli. File `*.edited.dat` hasil unduhan Save Lab otomatis divalidasi, dibackup, lalu ditulis ke save asli setelah game ditutup; save asli otomatis dicerminkan ke folder `SaveLabSync/user1.dat` untuk diimpor di Save Lab. Web app tetap statis dan tidak terhubung ke daemon.
- **Dua bahasa**: Indonesia (default) dan English.

**Peringatan:** selalu unduh backup asli dan tutup game sebelum menimpa file save.

## Features

- **Import / decrypt** — drop a `.dat` file or pick one; the format is parsed entirely client-side. Clear error messages for bad header, bad payload length, bad base64/cipher/padding, and invalid JSON.
- **Dashboard** — completion score from the 107% model with a six-category weighted breakdown, raw `completionPercentage` field with mismatch explanation, key stats, current respawn location, abilities, unlocked tools/crests, and file metadata.
- **Pharloom map** — Leaflet map using bundled MapGenie tiles (zoom 8–14, overzoom to 15), 2,253 markers rendered with the MapGenie icon atlas, search across all categories, region filter with polygon highlight, group/category toggles, status filter, completion check marks, and a detail panel with linked checklist items + "Open on MapGenie" links.
- **107% checklist** — every item in the community completion model evaluated from the save, grouped by section, with weights, completion state, search, status filter, and optional "only weighted categories" filter.
- **Save editor** —
  - **Bench & Respawn**: picker with 174 respawn points/benches across 30 regions (bench, toll bench, Bellshrine bench, spawn), search + kind filter. Applies `respawnScene`, `respawnMarkerName`, `mapZone`, `respawnType`, `extraRestZone`, and `atBench`.
  - **Quick Edit**: `geo`, `ShellShards`, `silk`, `silkMax`, `health`, `maxHealth`, `playTime`, `completionPercentage`, respawn fields, permadeath mode, and boolean ability/act flags.
  - **Raw JSON**: full save JSON editor with live parse + structural validation, format, copy, reload, apply, and stale-draft warning.
  - **Safety**: change summary vs. the original save, validation panel (errors block export; suspicious values are warnings), game-closed confirmation checkbox, original backup download, reset, and automatic round-trip verification before the edited `.dat` is downloaded.
- **Optional folder sync daemon** (`scripts/save-sync.mjs`, no browser integration) — watches `~/Downloads/*.edited*.dat` and the real save folder. Valid downloads are decrypted/validated, backed up under `save-sync-backups/<timestamp>/`, then written to `user1.dat` (and mirror `user1_*.dat` files) only while Silksong is closed and the real save has been stable for a moment; downloads arriving while the game runs are queued until it exits. Pre-existing `*.edited.dat` files at startup are ignored; `--apply FILE` applies one manually. The real save is continuously mirrored to `SaveLabSync/user1.dat` so Save Lab always imports a fresh copy. Applied downloads are moved to an archive, and desktop notifications report the result.
- **Bilingual UI** — Indonesian default, English toggle; preference persists in `localStorage`.

Saves are never sent to any server. The working draft and language preference are stored in browser `localStorage`, and you can remove the save at any time from the Import tab. The optional sync daemon only touches local folders and runs outside the browser.

## Save file format

A Silksong `.dat` save is a C# `BinaryWriter` file containing a base64-wrapped AES-256-ECB payload:

```
[22-byte header] [LEB128 varint: base64 payload length] [base64(AES-256-ECB ciphertext, PKCS7 padded)] [0x0b]
```

- Header bytes: `00 01 00 00 00 FF FF FF FF 01 00 00 00 00 00 00 00 06 01 00 00 00`
- AES-256 key: `UKu52ePUBwetZ9wNX88o54dnfKRu0T1l` (public community-known key, also used by Hollow Knight saves)
- Encryption is deterministic: re-encrypting the same compact JSON reproduces byte-identical files. The app verifies decryption round-trips before offering an edited download.

## Typical workflow for editing a save

1. Close **Hollow Knight: Silksong** completely.
2. Back up your save folder.
3. Load your `.dat` file in the app and open **Editor**.
4. Change the bench/values/JSON, review the diff and validation panel.
5. Download the original backup, tick the confirmation, then **Encrypt & download .dat**.
6. Rename the downloaded `*.edited.dat` back to your original file name (e.g. `user1.dat`) and overwrite the save in the game's save folder.
7. Keep the backup until you have verified the save loads correctly in-game.

If the optional **folder sync daemon** is running, steps 5–7 happen automatically for downloads from `~/Downloads`: the `.edited.dat` is validated, backed up, and applied to the real save once the game is closed, and `SaveLabSync/user1.dat` is kept in sync for the next import. See [Optional local folder sync](#optional-local-folder-sync-no-webbrowser-hook).

Save folder locations:

- **Windows:** `%LOCALAPPDATA%Low\Team Cherry\Hollow Knight Silksong\<Steam ID>\`
- **Linux / Steam Deck (Proton):** `.../steamapps/compatdata/<App ID>/pfx/drive_c/users/steamuser/AppData/LocalLow/Team Cherry/Hollow Knight Silksong/<Steam ID>/`

## Optional local folder sync (no web/browser hook)

The static web app stays exactly as deployed: edit in Save Lab, click **Encrypt & download .dat**, and the browser saves `user1.edited.dat` (or `user1.edited (1).dat` on duplicate names) to `~/Downloads`. A local Node daemon handles the folders:

```
~/Downloads/*.edited*.dat  ──validate → backup → write──▶  real save folder/user1.dat (+ user1_*.dat mirror)
real save folder/user1.dat ──mirror──▶  ~/Games/Hollow Knight Silksong/SaveLabSync/user1.dat
```

1. Import `SaveLabSync/user1.dat` in Save Lab (the folder is mirrored automatically from the real save).
2. Edit and download as usual.
3. The daemon detects the new `.edited.dat`, validates it (header, framing, AES decrypt, JSON/structure), waits for Silksong to be closed and the real save to settle, backs up the current save, writes `user1.dat` plus any `user1_*.dat` mirror atomically (with read-back verification), updates `SaveLabSync/user1.dat`, and moves the download to `~/.local/share/silksong-save-sync/applied/`.
4. If the game is running, the edit is queued and applied automatically after it exits; a desktop notification tells you when it is applied or if the file is invalid.

```bash
pnpm sync                      # run the watcher in the foreground
pnpm sync --check              # JSON status: hashes, mirrors, game running, pending
pnpm sync --once               # one sync pass (e.g. refresh the mirror)
pnpm sync --apply FILE         # manually apply one .edited.dat (game must be closed)
```

Default paths: real save folder `~/Games/Hollow Knight Silksong/prefix/drive_c/users/$USER/AppData/LocalLow/Team Cherry/Hollow Knight Silksong/6144/`, workspace `~/Games/Hollow Knight Silksong/SaveLabSync/`, backups `~/Games/Hollow Knight Silksong/save-sync-backups/<timestamp>/` (rotated, keep 30), archive `~/.local/share/silksong-save-sync/applied/`, log `~/.local/state/silksong-save-sync/sync.log`. Override with `--save-dir`, `--sync-dir`, `--downloads`, `--backups`, `--archive`, `--log`, or `SILKSONG_*` env vars. Files that already exist in Downloads when the daemon starts are deliberately ignored; only newly appearing downloads are auto-applied.

Run it as a systemd user service (starts at login):

```bash
mkdir -p ~/.config/systemd/user
cp scripts/silksong-save-sync.service ~/.config/systemd/user/
systemctl --user daemon-reload
systemctl --user enable --now silksong-save-sync.service
systemctl --user status silksong-save-sync.service --no-pager
journalctl --user -u silksong-save-sync.service -f
```

The syncer never writes while Silksong is running. It refuses invalid/corrupted files (leaving them in Downloads and notifying), always keeps a backup before replacing, and preserves the save file's permissions.

## Development

Requirements: Node 24+ and pnpm 12 (the project was built with Node 26.15.1 and pnpm 12.29.0).

```bash
pnpm install
pnpm dev       # local dev server
pnpm test      # vitest (codec, validation, completion model, datasets)
pnpm build     # type-check + production build to dist/
pnpm preview   # preview the production build
```

Headless smoke test (needs Google Chrome and a running preview at `http://localhost:4173/`):

```bash
pnpm preview --port 4173 --strictPort &
pnpm smoke
```

Base path: `/` locally; `/silksong-save-lab/` when `GITHUB_ACTIONS` is set (or override with `BASE_PATH`).

Deployment is automatic via `.github/workflows/deploy.yml` on every push to `main` (GitHub Pages).

### Project layout

```
public/
  demo/demo-save.dat        sanitized demo save fixture
  mapgenie/atlas.png        MapGenie marker icon atlas
  tiles/{z}/{y}/{x}.jpg     MapGenie Pharloom tiles, zoom 8–14
scripts/
  build_data.py             builds src/data/*.json from fetched reference data
  make_demo.py              regenerates public/demo/demo-save.dat from a decrypted save
  save-sync.mjs             optional folder sync daemon (Downloads edits <-> real save, SaveLabSync mirror)
  silksong-save-sync.service  systemd user unit template for the daemon
  smoke.mjs                 headless Playwright smoke test for the built site
src/
  lib/codec.ts              AES-256-ECB + file framing codec
  lib/save.ts               structural validation + stats
  lib/completion.ts         107% completion evaluator
  lib/diff.ts               JSON diff for the editor
  data.ts / data/*.json     bundled datasets (map, completion, benches)
  components/               Import, Dashboard, Map, Checklist, Editor views
  i18n.tsx / labels.ts      Indonesian & English strings and dataset labels
tests/core.test.ts          codec, validation, completion and dataset tests
tests/save-sync.test.mjs    folder sync daemon tests (apply, queue while game runs, backup, mirror)
```

The bundled demo save is a sanitized snapshot (profile ID reset, date changed, several stats altered); no real player save is committed to this repository.

## Data sources & attribution

- **Map & marker data, icons, and tiles** — [MapGenie: Hollow Knight: Silksong — Pharloom](https://mapgenie.io/hollow-knight-silksong/maps/pharloom). © MapGenie. Marker data, region shapes, category icons, and map tiles are used for this non-commercial fan project with attribution; all rights remain with MapGenie. The app links back to MapGenie for each marker.
- **Completion model (107% checklist)** — [Br3zzly/silksong-completionist](https://github.com/Br3zzly/silksong-completionist), MIT License, Copyright (c) 2025 Br3zzly, Sai Kishore Komanduri. Item definitions, parsing rules, weights, and MapGenie location IDs are derived from that project and re-implemented in TypeScript.
- **Bench / respawn points** — factual scene, marker, map-zone, and respawn-type fields derived from [Silkedit](https://github.com/silkedit/silkedit) (`zones.yaml`, GPL-3.0). No Silkedit code or descriptions are copied; only factual game data (scene names, marker names, map zone numbers, and respawn fields).
- **Hollow Knight: Silksong** — © Team Cherry. All game names, item names, and related marks belong to Team Cherry.
- **Libraries & fonts** — React, Vite, Leaflet (BSD-2-Clause), Lucide icons (ISC), aes-js (MIT), Cinzel & Manrope via Fontsource (SIL Open Font License 1.1).

The community completion model can lag behind game patches and may disagree with the raw `completionPercentage` value stored in a save (especially for edited or modded saves). The dashboard shows both values and explains the difference rather than hiding it.

## License

The application source in this repository is provided for personal, non-commercial use. Third-party data and assets remain subject to their respective owners' terms as described above.
