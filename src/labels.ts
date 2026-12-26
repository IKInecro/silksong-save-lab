import type { BenchKind, Lang, MapCategory, MapGroup } from './types';

export const GROUP_LABELS_ID: Record<number, string> = {
  2360: 'Titik Penting',
  2362: 'Koleksi',
  2363: 'Item',
  2364: 'Perlengkapan',
  2366: 'Musuh',
  2367: 'Misi',
  2365: 'Lainnya',
};

export const CATEGORY_LABELS_ID: Record<number, string> = {
  13525: 'Kepompong Plasmium',
  13527: 'NPC',
  13528: 'Titik Menarik',
  13529: 'Massa Kekosongan',
  13533: 'Bangku',
  13534: 'Pedagang',
  13535: 'Stasiun Bellway',
  13539: 'Stasiun Ventrica',
  13544: 'Kutu Tersesat',
  13545: 'Kepingan Masker',
  13548: 'Fragmen Spul',
  13550: 'Jantung Sutra',
  13551: 'Perintah Paduan Suara',
  13552: 'Loket Memori',
  13580: 'Patung Weaver',
  13581: 'Gulungan Tulang',
  13592: 'Harpa Rune',
  13593: 'Telur Arkana',
  13594: 'Silinder Mazmur',
  13595: 'Memento',
  29502: 'Reelbug',
  13547: 'Bundel Pecahan',
  13554: 'Rosario',
  13555: 'Minyak Pucat',
  13559: 'Rangkaian Rosario',
  13560: 'Pecahan Cangkang',
  13561: 'Logam Kerajinan',
  13563: 'Pemakan Sutra',
  13585: 'Peta Wilayah',
  13549: 'Crest',
  13567: 'Perkakas',
  13568: 'Skill Sutra',
  13569: 'Kemampuan',
  13570: 'Peningkatan',
  13523: 'Pertarungan Arena',
  13579: 'Entri Jurnal',
  13587: 'Bos',
  13588: 'Objektif',
  13589: 'Permintaan',
  13590: 'Item Misi',
  13571: 'Lain-lain',
  13572: 'Easter Egg',
  13573: 'Lore',
  13574: 'Pencapaian',
  13576: 'Tuas',
  13577: 'Jalan Pintas',
  13578: 'Dinding Sutra',
  13582: 'Pintu Terkunci',
  13583: 'Pintu Needolin',
  13584: 'Permukaan Bisa Dihancurkan',
};

export const COMPLETION_LABELS_ID: Record<string, string> = {
  'mask-shards': 'Kepingan Masker',
  'spool-fragments': 'Fragmen Spul',
  abilities: 'Kemampuan',
  upgrades: 'Peningkatan',
  tools: 'Perkakas',
  crests: 'Crest',
  'lost-fleas': 'Kutu Tersesat',
  relics: 'Relik',
  keys: 'Kunci',
  'memory-lockets': 'Loket Memori',
  craftmetals: 'Logam Kerajinan',
  mossberries: 'Mossberry',
  'pale-oil': 'Minyak Pucat',
  silkeaters: 'Pemakan Sutra',
  bellhome: 'Bellhome',
  materium: 'Materium',
  mementos: 'Memento',
  'caches-secrets': 'Simpanan & Rahasia',
  'mapping-supplies': 'Perlengkapan Peta',
  bellways: 'Bellway',
  'ventrica-stations': 'Stasiun Ventrica',
  seaswimmer: 'Seaswimmer',
  tasks: 'Tugas',
  reelbugs: 'Reelbug',
  'unique-spawns': 'Musuh Unik',
  bosses: 'Bos',
  'hunter-s-journal': 'Jurnal Pemburu',
};

export const COMPLETION_DESC_ID: Record<string, string> = {
  'mask-shards': 'Setiap Kepingan Masker bernilai 0,25% untuk completion.',
  'spool-fragments': 'Setiap Fragmen Spul bernilai 0,5% untuk completion.',
  abilities: 'Setiap Kemampuan (kecuali kemampuan jubah) bernilai 1% untuk completion.',
  upgrades: 'Setiap Peningkatan bernilai 1% untuk completion.',
  tools: 'Setiap Perkakas (dengan beberapa pengecualian) bernilai 1% untuk completion.',
  crests: 'Setiap Crest (kecuali Crest Pemburu dan Vesticrest) bernilai 1% untuk completion.',
};

export const SECTION_LABELS_ID: Record<string, string> = {
  default: 'Umum',
  'Mask Shards': 'Kepingan Masker',
  'Spool Fragments': 'Fragmen Spul',
  'Silk Skills': 'Skill Sutra',
  'Silk Hearts': 'Jantung Sutra',
  'Cloak Abilities': 'Kemampuan Jubah (tanpa bobot)',
  'Ancestral Arts': 'Seni Leluhur',
  'Other Abilities': 'Kemampuan Lain',
  'Needle Upgrades': 'Peningkatan Jarum',
  'Tool Pouch Upgrades': 'Peningkatan Kantong Perkakas',
  'Crafting Kit Upgrades': 'Peningkatan Kit Kerajinan',
  'Red (Attack) Tools': 'Perkakas Merah (Serang)',
  'Blue (Defense) Tools': 'Perkakas Biru (Bertahan)',
  'Yellow (Exploration) Tools': 'Perkakas Kuning (Eksplorasi)',
  'Bone Scrolls': 'Gulungan Tulang',
  'Weaver Effigies': 'Patung Weaver',
  'Choral Commandments': 'Perintah Paduan Suara',
  'Rune Harps': 'Harpa Rune',
  'Psalm Cylinders': 'Silinder Mazmur',
  'Arcane Egg': 'Telur Arkana',
  'Simple Keys': 'Kunci Sederhana',
  'Keys of The Slab': 'Kunci The Slab',
  'Other Keys': 'Kunci Lain',
  Main: 'Utama',
  'Furnishings & Decor': 'Perabot & Dekorasi',
  'Devices & Fixtures': 'Perangkat & Perlengkapan',
  'Rosary Caches': 'Simpanan Rosario',
  'Shell Shard Caches': 'Simpanan Pecahan Cangkang',
  'Breakable Walls': 'Dinding Bisa Dihancurkan',
  Quills: 'Bulu Pena',
  'Map Pins': 'Pin Peta',
  Maps: 'Peta',
  Stops: 'Perhentian',
  'Main Objectives': 'Objektif Utama',
  'Fishing Equipment': 'Perlengkapan Memancing',
  'Linecaster Lure': 'Umpan Linecaster',
  'Lava Lure': 'Umpan Lava',
  'Lifeblood Lure': 'Umpan Lifeblood',
  'Sea of Sorrow': 'Sea of Sorrow',
  'Void Masses': 'Massa Kekosongan',
};

const BENCH_KIND_LABELS: Record<BenchKind, { id: string; en: string }> = {
  bench: { id: 'Bangku', en: 'Bench' },
  tollbench: { id: 'Toll bench', en: 'Toll bench' },
  bellbench: { id: 'Bellshrine bench', en: 'Bellshrine bench' },
  spawn: { id: 'Titik respawn', en: 'Respawn point' },
};

export function categoryLabel(cat: Pick<MapCategory, 'id' | 'title'>, lang: Lang): string {
  return lang === 'id' ? (CATEGORY_LABELS_ID[cat.id] ?? cat.title) : cat.title;
}

export function groupLabel(group: Pick<MapGroup, 'id' | 'title'>, lang: Lang): string {
  return lang === 'id' ? (GROUP_LABELS_ID[group.id] ?? group.title) : group.title;
}

export function completionCategoryLabel(id: string, fallback: string, lang: Lang): string {
  return lang === 'id' ? (COMPLETION_LABELS_ID[id] ?? fallback) : fallback;
}

export function sectionLabel(section: string, lang: Lang): string {
  return lang === 'id' ? (SECTION_LABELS_ID[section] ?? section) : section === 'default' ? 'General' : section;
}

export function benchKindLabel(kind: BenchKind, lang: Lang): string {
  return BENCH_KIND_LABELS[kind][lang];
}
