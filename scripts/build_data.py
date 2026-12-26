#!/usr/bin/env python3
"""Build the static datasets consumed by the web app.

Sources (all fetched separately, never at runtime):
  * MapGenie / IGN GraphQL marker + region + tile data for Hollow Knight: Silksong (Pharloom)
  * Br3zzly/silksong-completionist (MIT) dictionary for the 100%/107% checklist
  * Silkedit zones.yaml (GPL-3.0) for bench scenes / markers / map zones (facts only)

Usage:
  python3 scripts/build_data.py [--raw /tmp/opencode] [--out src/data]
"""
from __future__ import annotations

import argparse
import json
import re
from pathlib import Path

import yaml

ZONE_NAMES = {
    "mossgrove": "Moss Grotto",
    "marrow": "The Marrow",
    "deepdocks": "Deep Docks",
    "farfields": "Far Fields",
    "greymoor": "Greymoor",
    "bellhart": "Bellhart",
    "shellwood": "Shellwood",
    "memory": "Memory",
    "huntersmarch": "Hunter's March",
    "sinnersroad": "Sinner's Road",
    "blastedsteps": "Blasted Steps",
    "weavenest": "Weavenest Atla",
    "slab": "The Slab",
    "bilewater": "Bilewater",
    "choralchambers": "Choral Chambers",
    "wormways": "Wormways",
    "cradle": "The Cradle",
    "underworks": "Underworks",
    "whiteward": "Whiteward",
    "cogworkcore": "Cogwork Core",
    "whisperingvaults": "Whispering Vaults",
    "mountfay": "Mount Fay",
    "sandsofkarak": "Sands of Karak",
    "wispthicket": "Wisp Thicket",
    "highhalls": "High Halls",
    "memorium": "Memorium",
    "putrifiedducts": "Putrified Ducts",
    "abyss": "The Abyss",
    "verdania": "Verdania",
    "pharloombay": "Pharloom Bay",
}

KIND_ORDER = {"bench": 0, "tollbench": 1, "bellbench": 2, "spawn": 3}


def clean_markdown(text: str | None) -> str:
    if not text:
        return ""
    text = re.sub(r"\[([^\]]+)\]\([^)]*\)", r"\1", text)
    text = text.replace("**", "").replace("__", "")
    text = re.sub(r"\s+", " ", text).strip()
    return text


def build_map(raw: Path, out: Path) -> None:
    data = json.loads((raw / "mg-data.json").read_text())
    page = json.loads((raw / "mg-mapData.json").read_text())
    manifest = json.loads((raw / "mg-iconManifest.json").read_text())

    categories_meta = page["categories"]
    groups = [{"id": g["id"], "title": g["title"], "order": g.get("order") or 0} for g in page["groups"]]

    palettes = ["#e0565b", "#e8c47a", "#6fb3d2", "#8fd18a", "#c58be0", "#e09a5f", "#5fc7b8", "#d97aa8"]
    categories = []
    for idx, (cid, c) in enumerate(sorted(categories_meta.items(), key=lambda kv: ((kv[1].get("order") or 0), int(kv[0])))):
        mkey = manifest.get("categories", {}).get(str(cid), {}).get("marker") or manifest["fallback"]["marker"]
        sprite = manifest["markers"].get(mkey) or manifest["markers"][manifest["fallback"]["marker"]]
        categories.append(
            {
                "id": int(cid),
                "groupId": c["group_id"],
                "title": c["title"],
                "icon": c["icon"],
                "order": c.get("order") or 0,
                "sprite": {
                    "x": sprite["x"],
                    "y": sprite["y"],
                    "w": sprite["w"],
                    "h": sprite["h"],
                    "ratio": sprite.get("ratio", 2),
                },
                "color": palettes[idx % len(palettes)],
            }
        )

    marker_counts: dict[int, int] = {}
    markers = []
    for loc in data["locations"]:
        cid = loc["category_id"]
        marker_counts[cid] = marker_counts.get(cid, 0) + 1
        desc = clean_markdown(loc.get("description"))
        if len(desc) > 1100:
            desc = desc[:1097].rstrip() + "…"
        markers.append(
            {
                "id": loc["id"],
                "cat": cid,
                "reg": loc.get("region_id"),
                "title": loc["title"],
                "desc": desc,
                "lat": round(float(loc["latitude"]), 6),
                "lng": round(float(loc["longitude"]), 6),
            }
        )
    markers.sort(key=lambda m: (m["cat"], m["title"].lower()))
    for c in categories:
        c["count"] = marker_counts.get(c["id"], 0)
    categories = [c for c in categories if c["count"] > 0]

    regions = []
    for r in data["regions"]:
        polys = []
        for feat in r.get("features") or []:
            geom = feat.get("geometry") or {}
            if geom.get("type") == "Polygon":
                for ring in geom["coordinates"]:
                    polys.append([[round(p[0], 5), round(p[1], 5)] for p in ring])
            elif geom.get("type") == "MultiPolygon":
                for poly in geom["coordinates"]:
                    for ring in poly:
                        polys.append([[round(p[0], 5), round(p[1], 5)] for p in ring])
        regions.append({"id": r["id"], "title": r["title"], "polygons": polys})

    cfg = page["mapConfig"]
    tiles = page["mapConfig"]["tile_sets"][0]
    # Only the tiles that were actually bundled are listed, so the client can
    # skip requests for MapGenie's missing edge tiles (they would 404).
    tiles_dir = out.parent.parent / "public" / "tiles"
    available_tiles: list[str] = []
    if tiles_dir.is_dir():
        for zdir in tiles_dir.iterdir():
            if not zdir.is_dir() or not zdir.name.isdigit():
                continue
            for ydir in zdir.iterdir():
                if not ydir.is_dir() or not ydir.name.isdigit():
                    continue
                for f in ydir.iterdir():
                    if f.suffix == ".jpg" and f.stem.isdigit():
                        available_tiles.append(f"{zdir.name}/{ydir.name}/{f.stem}")
    available_tiles.sort(key=lambda s: tuple(int(p) for p in s.split("/")))
    tmap = {
        "source": "MapGenie (mapgenie.io/hollow-knight-silksong/maps/pharloom) — marker, region, tile & icon data",
        "attribution": {
            "label": "MapGenie",
            "url": "https://mapgenie.io/hollow-knight-silksong/maps/pharloom",
        },
        "initialView": {"lat": cfg["start_lat"], "lng": cfg["start_lng"], "zoom": cfg["initial_zoom"]},
        "tiles": {
            "minZoom": 8,
            "maxZoom": 14,
            "pattern": "tiles/{z}/{y}/{x}.jpg",
            "available": available_tiles,
        },
        "groups": groups,
        "categories": categories,
        "regions": regions,
        "markers": markers,
    }
    (out / "map.json").write_text(json.dumps(tmap, ensure_ascii=False, separators=(",", ":")))
    print(
        "map.json:",
        len(markers),
        "markers,", len(categories), "categories,", len(regions), "regions,",
        round((out / "map.json").stat().st_size / 1024), "KB",
        "| tile pattern:", tiles["pattern"],
    )


def slugify(name: str) -> str:
    s = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")
    return s or "item"


def build_completion(raw: Path, out: Path) -> None:
    raw_cats = json.loads((raw / "completion.json").read_text())
    cats = []
    total = 0.0
    for cat in raw_cats:
        if cat["name"] == "Stats":
            continue
        items = []
        for section in cat["sections"]:
            for it in section["items"]:
                info = it["parsingInfo"]
                entry = {
                    "name": it["name"],
                    "section": section["name"],
                    "act": it.get("whichAct") or 0,
                    "percent": it.get("completionPercent") or 0,
                    "parsing": info,
                }
                link = it.get("mapLink") or ""
                m = re.search(r"locationIds=(\d+)", link)
                if m:
                    entry["loc"] = int(m.group(1))
                if it.get("onlyFoundInClassicMode"):
                    entry["classicOnly"] = True
                if it.get("onlyFoundInSteelSoulMode"):
                    entry["steelOnly"] = True
                items.append(entry)
        cat_pct = round(sum(i["percent"] for i in items), 4)
        total += cat_pct
        cats.append(
            {
                "id": slugify(cat["name"]),
                "name": cat["name"],
                "description": cat.get("description") or "",
                "percent": cat_pct,
                "items": items,
            }
        )
    payload = {
        "source": "Br3zzly/silksong-completionist (MIT License) — weights, flags & MapGenie location links",
        "totalPercent": round(total, 4),
        "categories": cats,
    }
    (out / "completion.json").write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")))
    print(
        "completion.json:",
        len(cats), "categories,",
        sum(len(c["items"]) for c in cats), "items, total", round(total, 2), "%,",
        round((out / "completion.json").stat().st_size / 1024), "KB",
    )


def build_benches(raw: Path, out: Path) -> None:
    zones = yaml.safe_load((raw / "silkedit/lib/silkedit/config/silksong/zones.yaml").read_text())
    zonedata = zones["zonedata"]
    region_list = []
    map_zones: dict[str, str] = {}
    total = 0
    for zone_key, kinds in zonedata.items():
        entries = []
        for kind, items in kinds.items():
            for key, e in items.items():
                pd = (e.get("data") or {}).get("playerData") or {}
                sd = e.get("data") or {}
                scene = pd.get("respawnScene")
                if not scene:
                    continue
                flags = []
                soft = e.get("soft_reqs") or {}
                hard = e.get("hard_reqs") or {}
                soft_pd = soft.get("playerData") or {}
                hard_pd = hard.get("playerData") or {}
                if any(k.startswith("MapperLeft") for k in soft_pd):
                    flags.append("temporary")
                if "CaravanTroupeLocation" in hard_pd or "CaravanTroupeLocation" in soft_pd:
                    flags.append("flea-camp")
                if (e.get("dlc") or "base_game") != "base_game":
                    flags.append("dlc")
                entries.append(
                    {
                        "id": f"{zone_key}.{kind}.{key}",
                        "kind": kind,
                        "scene": scene,
                        "marker": pd.get("respawnMarkerName") or "RestBench",
                        "mapZone": pd.get("mapZone"),
                        "act": pd.get("act"),
                        "atBench": bool(pd.get("atBench")),
                        "respawnType": pd.get("respawnType", 1),
                        "extraRestZone": pd.get("extraRestZone", 0),
                        "acts": e.get("acts") or [],
                        "flags": flags,
                    }
                )
                if pd.get("mapZone") is not None:
                    map_zones[str(pd["mapZone"])] = zone_key
                total += 1
        entries.sort(key=lambda x: (KIND_ORDER.get(x["kind"], 9), x["scene"], x["marker"]))
        region_list.append({"id": zone_key, "name": ZONE_NAMES.get(zone_key, zone_key.replace("_", " ").title()), "entries": entries})
    order = {k: i for i, k in enumerate(ZONE_NAMES)}
    region_list.sort(key=lambda r: order.get(r["id"], 999))
    payload = {
        "source": "Silkedit zones.yaml (GPL-3.0) — scene, marker, map-zone facts only",
        "regions": region_list,
        "mapZones": map_zones,
    }
    (out / "benches.json").write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")))
    print("benches.json:", total, "entries,", len(region_list), "regions,", round((out / "benches.json").stat().st_size / 1024), "KB")


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--raw", default="/tmp/opencode")
    ap.add_argument("--out", default=str(Path(__file__).resolve().parent.parent / "src" / "data"))
    args = ap.parse_args()
    raw = Path(args.raw)
    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    build_map(raw, out)
    build_completion(raw, out)
    build_benches(raw, out)


if __name__ == "__main__":
    main()
