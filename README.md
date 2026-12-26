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
- **Bilingual UI** — Indonesian default, English toggle; preference persists in `localStorage`.

Saves are never sent to any server. The working draft and language preference are stored in browser `localStorage`, and you can remove the save at any time from the Import tab.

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

Save folder locations:

- **Windows:** `%LOCALAPPDATA%Low\Team Cherry\Hollow Knight Silksong\<Steam ID>\`
- **Linux / Steam Deck (Proton):** `.../steamapps/compatdata/<App ID>/pfx/drive_c/users/steamuser/AppData/LocalLow/Team Cherry/Hollow Knight Silksong/<Steam ID>/`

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
src/
  lib/codec.ts              AES-256-ECB + file framing codec
  lib/save.ts               structural validation + stats
  lib/completion.ts         107% completion evaluator
  lib/diff.ts               JSON diff for the editor
  data.ts / data/*.json     bundled datasets (map, completion, benches)
  components/               Import, Dashboard, Map, Checklist, Editor views
  i18n.tsx / labels.ts      Indonesian & English strings and dataset labels
tests/core.test.ts          codec, validation, completion and dataset tests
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
