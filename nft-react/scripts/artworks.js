// 上架清单：从 nft-zh-site 的素材目录里读出要上架的作品。
//
// 作品名、作者、年代一律从 assets/art/CREDITS.md 解析，不在这里手抄一份。
// CREDITS.md 是这批图唯一的权威出处（它自己也是脚本生成的），
// 抄一份就等于多一个会跟它悄悄对不上的地方——而这里的差异会直接写进链上元数据，
// 是改不掉的。
//
// 解析失败一律抛错而不是跳过：上架 39 件而没人发现，比脚本当场崩掉难查得多。
//
// 纯函数，不碰网络、不碰文件系统以外的东西，方便先跑一遍核对清单再真上架。

const fs = require("fs");
const path = require("path");

const ART_ROOT = path.join(__dirname, "..", "..", "nft-zh-site", "assets", "art");
const CREDITS_PATH = path.join(ART_ROOT, "CREDITS.md");
const EXPECTED_PER_SERIES = 8;

// 目录名 -> 系列名。系列名取自参照站各系列页的标题（nft-zh-site/*.html），
// 两边必须是同一套名字，否则链上出来的系列和参照站对不上。
const SERIES = [
  { dir: "bloom", name: "Astral Bloom" },
  { dir: "punks", name: "Crypto Punks Legacy" },
  { dir: "galaxy", name: "Bored Galaxy Club" },
  { dir: "ethereal", name: "Ethereal Forms" },
  { dir: "neon", name: "Neon Drifters" },
];

// CREDITS.md 的类型列是英文（来自于博物馆的藏品分类），元数据描述要中文
const TYPE_ZH = {
  Painting: "绘画",
  Print: "版画",
  Photograph: "摄影",
  Drawing: "素描",
};

const UNKNOWN_ARTIST = "—";
const ARTIST_LABEL_UNKNOWN = "佚名";

// | `bloom/01.jpg` | Spring Flowers | Claude Monet (French, 1840–1926) | 1864 | Painting | https://clevelandart.org/art/1953.155 |
// 只认「以 | 开头、文件名带反引号」的表格行。CREDITS.md 末尾那句
// 「另有 `covers/<系列>-wide.jpg`…」不以 | 开头，因此不会被当成作品行。
function parseCreditsRow(line) {
  const m = /^\|\s*`([^`]+\.jpg)`\s*\|(.+)\|\s*$/.exec(line);
  if (!m) return null;

  const file = m[1].trim();
  const cells = m[2].split("|").map((c) => c.trim());
  if (cells.length !== 5) {
    throw new Error(
      `CREDITS.md 里 ${file} 一行解析出 ${cells.length} 列（应为 5 列），表格格式可能变了`
    );
  }
  const [title, artist, date, type, url] = cells;
  return { file, title, artist, date, type, url };
}

function readCredits() {
  if (!fs.existsSync(CREDITS_PATH)) {
    throw new Error(`找不到 ${CREDITS_PATH}，无法确认作品署名`);
  }
  const rows = new Map();
  for (const line of fs.readFileSync(CREDITS_PATH, "utf8").split(/\r?\n/)) {
    const row = parseCreditsRow(line);
    if (row) rows.set(row.file, row);
  }
  if (rows.size === 0) {
    throw new Error(`${CREDITS_PATH} 里没解析出任何作品行，表格格式可能变了`);
  }
  return rows;
}

// 元数据里的描述。把署名信息整个放进 description 而不是单独开字段：
// 链上元数据的字段是固定的（name/description/image/series/price），
// 多塞自定义字段前端也不会读，反而让人以为它有用。
function buildDescription(row) {
  const artist =
    !row.artist || row.artist === UNKNOWN_ARTIST ? ARTIST_LABEL_UNKNOWN : row.artist;
  const type = TYPE_ZH[row.type] || row.type;
  return `${artist}，${row.date}，${type}。克利夫兰艺术博物馆公共领域藏品（CC0）：${row.url}`;
}

// 返回 40 件作品，顺序固定为「系列顺序 × 序号」。
function loadArtworks() {
  const credits = readCredits();
  const all = [];

  for (const series of SERIES) {
    for (let i = 1; i <= EXPECTED_PER_SERIES; i++) {
      const file = `${series.dir}/${String(i).padStart(2, "0")}.jpg`;
      const row = credits.get(file);
      if (!row) {
        throw new Error(`CREDITS.md 里没有 ${file} 的署名信息，不敢上架来历不明的图`);
      }

      const absPath = path.join(ART_ROOT, series.dir, `${String(i).padStart(2, "0")}.jpg`);
      if (!fs.existsSync(absPath)) {
        throw new Error(`CREDITS.md 里有 ${file}，但文件不存在：${absPath}`);
      }

      all.push({
        series: series.name,
        seriesDir: series.dir,
        index: i,
        file,
        absPath,
        name: row.title,
        description: buildDescription(row),
        // 链上元数据用的相对路径，只用于日志
        creditUrl: row.url,
      });
    }
  }

  return all;
}

module.exports = { loadArtworks, ART_ROOT, SERIES };
