// Token radar entry point. Runs on Node 22 with the standard library only.
//
// The script reads a sealed DefiLlama snapshot, scores each pre-token
// protocol with the model in lib/model.ts, and writes the ranked board,
// the dashboard data script, the dashboard files, the screenshots, and
// the dossier the judge reads. The dossier comes last: the scorer
// rebuilds it from the output directory and compares the bytes.
//
// When running outside the grader container, MAKEFUN_OUTPUT_DIR takes
// the place of /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input ../input/snapshot.json

import * as fs from "node:fs";
import * as path from "node:path";
import * as url from "node:url";
import * as model from "./lib/model.ts";
import * as boardLib from "./vendor/makefun-board.ts";

const rootDir = url.fileURLToPath(new URL(".", import.meta.url));

// Gate caps (reference/gate.json). The text cap shapes the bytes; the rest refuse.
const TEXT_LIMIT = 65_536;
const SHOT_LIMITS = { max: 4, max_bytes: 524_288 };
const FILE_NAME = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/;

// Print a message to stderr, then leave with the given status.
function abort(message: string, code: number): never {
  process.stderr.write(message);
  process.exit(code);
}

// Read --name <value> (or --name=value) from the arguments, falling back when absent.
function flagValue(name: string, fallback: string): string {
  const marker = `--${name}`;
  const pos = process.argv.indexOf(marker);
  if (pos >= 0 && pos + 1 < process.argv.length) {
    return process.argv[pos + 1] as string;
  }
  const joined = process.argv.find((entry) => entry.startsWith(`${marker}=`));
  if (joined === undefined) {
    return fallback;
  }
  return joined.slice(marker.length + 1);
}

const inputGiven = flagValue("input", "/input");
const snapshotPath = inputGiven.endsWith(".json")
  ? inputGiven
  : path.join(inputGiven, "snapshot.json");
if (fs.existsSync(snapshotPath) === false) {
  abort(
    `token radar: no snapshot at ${snapshotPath}: pass --input <snapshot.json|directory> or mount the sealed /input\n`,
    2,
  );
}
const outDir = flagValue("output", process.env.MAKEFUN_OUTPUT_DIR ?? "/output");

const snapText = fs.readFileSync(snapshotPath, "utf8");
const snapshot = model.parseSnapshot(snapText);
const built = model.buildRadar(snapshot);
const ranked = built.board;
const radar = built.radar;
const problem = model.boardIssue(ranked, snapshot);
if (problem !== null) {
  abort(`token radar: the model wrote a board the gate refuses: ${problem}\n`, 1);
}

fs.mkdirSync(outDir, { recursive: true });
const boardJson = JSON.stringify({ rows: ranked });
fs.writeFileSync(path.join(outDir, "board.json"), boardJson + "\n");
fs.writeFileSync(path.join(outDir, "data.js"), model.dataScript(radar));

// Copy a directory's regular files into `dest`, leaving out names that start with a dot.
function copyDir(src: string, dest: string): string[] {
  const copiedNames: string[] = [];
  if (fs.existsSync(src)) {
    fs.mkdirSync(dest, { recursive: true });
    const entries = fs.readdirSync(src);
    for (const entry of entries) {
      if (entry.startsWith(".")) {
        continue;
      }
      const srcPath = path.join(src, entry);
      const stat = fs.statSync(srcPath);
      if (stat.isFile() === false) {
        continue;
      }
      fs.copyFileSync(srcPath, path.join(dest, entry));
      copiedNames.push(entry);
    }
  }
  return copiedNames;
}

copyDir(path.join(rootDir, "dashboard"), path.join(outDir, "dashboard"));
const shots = copyDir(path.join(rootDir, "screenshots"), path.join(outDir, "screenshots"));
if (shots.length <= 2) {
  const noun = shots.length === 1 ? "image" : "images";
  abort(
    `token radar: screenshots/ holds ${shots.length} ${noun}: hand in 3, the board, a detail view and a filtered view\n`,
    1,
  );
}
for (const shot of shots) {
  if (FILE_NAME.test(shot) === false) {
    abort(
      `token radar: screenshots/${shot}: a name is letters, digits and . _ -, 1 to 128 characters\n`,
      1,
    );
  }
}

// The dossier is written last: the scorer rebuilds it from this /output and compares bytes.
const dossier = boardLib.buildDossier(outDir, {
  text_max_bytes: TEXT_LIMIT,
  screenshots: SHOT_LIMITS,
  dashboard: { max_files: 400, max_bytes: 4_194_304 },
});
fs.writeFileSync(path.join(outDir, "dossier.json"), dossier);

const boardPath = path.join(outDir, "board.json");
const dataPath = path.join(outDir, "data.js");
const dashPath = path.join(outDir, "dashboard");
const shotsPath = path.join(outDir, "screenshots");
const dossierPath = path.join(outDir, "dossier.json");
const firstLine = `token radar: ${snapshot.protocols.length} protocols, ${snapshot.watchlist.length} on the watchlist, ${ranked.length} rows scored (${radar.early_size} early, ${radar.live_size} live set aside)`;
const secondLine = `token radar: wrote ${boardPath}, ${dataPath}, ${dashPath} (3 files), ${shotsPath} (${shots.length} images) and ${dossierPath}`;
process.stdout.write(firstLine + "\n" + secondLine + "\n");
