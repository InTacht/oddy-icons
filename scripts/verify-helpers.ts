/**
 * Shared parts of `verify-treeshake.ts` and `verify-rsc.ts`: packing the React
 * package, installing it in a copy of a fixture outside this repo, and finding
 * icon artwork inside built files.
 */
import { existsSync } from "node:fs";
import { cp, mkdtemp, readdir, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { parseIconDatasetBytes } from "../packages/icons/src/engine";
import { SOURCE_PATH } from "./strip-data";

export const ROOT = resolve(import.meta.dir, "..");
const REACT_PACKAGE = join(ROOT, "packages/react");
const FIXTURES = join(import.meta.dir, "fixtures");

/* -------------------------------------------------------------------------- */
/* Options, checks and commands                                               */
/* -------------------------------------------------------------------------- */

export interface Options {
  /** Validate the fixture and stop, without needing the React package. */
  checkSetup: boolean;
  /** Test this tarball in place of a fresh pack of `packages/react`. */
  reactTarball?: string;
  /** Leave the temporary app on disk, to look at a failure. */
  keep: boolean;
  /** Fail, rather than skip the browser checks, when there is no Chrome. */
  requireBrowser: boolean;
}

export function readOptions(): Options {
  const { values } = parseArgs({
    options: {
      "check-setup": { type: "boolean", default: false },
      "react-tarball": { type: "string" },
      keep: { type: "boolean", default: false },
      "require-browser": { type: "boolean", default: false },
    },
  });
  return {
    checkSetup: values["check-setup"],
    reactTarball: values["react-tarball"] && resolve(values["react-tarball"]),
    keep: values.keep,
    requireBrowser: values["require-browser"],
  };
}

/** Collects results, so one run reports every failure and not only the first. */
export class Checks {
  private failed = 0;
  private readonly started = performance.now();

  /** Prints one result. `problems` empty means the check passed. */
  report(what: string, problems: string[]): void {
    console.log(`${problems.length === 0 ? "ok  " : "FAIL"}  ${what}`);
    for (const problem of problems.slice(0, 12)) console.log(`        ${problem}`);
    if (problems.length > 12) console.log(`        and ${problems.length - 12} more`);
    if (problems.length > 0) this.failed++;
  }

  finish(): void {
    const seconds = ((performance.now() - this.started) / 1000).toFixed(1);
    console.log(this.failed === 0 ? `All checks passed in ${seconds} s` : `${this.failed} checks failed in ${seconds} s`);
    if (this.failed > 0) process.exitCode = 1;
  }
}

/** Ends the script with a message and no stack trace. For setup problems a person has to fix. */
export function stop(message: string): never {
  console.error(message);
  process.exit(1);
}

export const TOOL_ENV = {
  ...process.env,
  NEXT_TELEMETRY_DISABLED: "1",
  npm_config_update_notifier: "false",
};

export async function run(
  command: string[],
  cwd: string,
  env: Record<string, string> = {},
): Promise<{ ok: boolean; output: string }> {
  const child = Bun.spawn(command, { cwd, env: { ...TOOL_ENV, ...env }, stdout: "pipe", stderr: "pipe" });
  const [out, err, code] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ]);
  return { ok: code === 0, output: `${out}\n${err}`.trim() };
}

async function mustRun(command: string[], cwd: string): Promise<string> {
  const { ok, output } = await run(command, cwd);
  if (!ok) throw new Error(`${command.join(" ")} failed in ${cwd}\n${output}`);
  return output;
}

/* -------------------------------------------------------------------------- */
/* Fixtures                                                                   */
/* -------------------------------------------------------------------------- */

/** Problems with a fixture's files and versions. Reads nothing outside the repo. */
export async function fixtureProblems(name: string, files: string[]): Promise<string[]> {
  const dir = join(FIXTURES, name);
  const missing = ["package.json", "package-lock.json", ...files].filter((file) => !existsSync(join(dir, file)));
  if (missing.length > 0) return missing.map((file) => `${name}/${file} is missing`);

  const problems: string[] = [];
  const manifest = await Bun.file(join(dir, "package.json")).json();
  const lock = await Bun.file(join(dir, "package-lock.json")).json();
  const wanted: Record<string, string> = { ...manifest.dependencies, ...manifest.devDependencies };
  const locked: Record<string, string> = {
    ...lock.packages[""].dependencies,
    ...lock.packages[""].devDependencies,
  };
  for (const [dependency, version] of Object.entries(wanted)) {
    if (!/^\d+\.\d+\.\d+$/.test(version)) problems.push(`${name}: ${dependency} "${version}" is not an exact version`);
    if (locked[dependency] !== version) problems.push(`${name}: ${dependency} differs between package.json and the lockfile`);
  }
  if ("@oddy-ink/react" in wanted) problems.push(`${name}: @oddy-ink/react is installed by the script, not listed`);
  return problems;
}

/** Copies a fixture to a temporary folder and installs it with the React tarball. */
export async function installFixture(name: string, options: Options): Promise<{ app: string; remove: () => Promise<void> }> {
  if (options.reactTarball && !existsSync(options.reactTarball)) stop(`No such file: ${options.reactTarball}`);
  if (!options.reactTarball && !existsSync(join(REACT_PACKAGE, "dist/index.js"))) {
    stop(
      "packages/react/dist/index.js does not exist, so there is no React package to check.\n" +
        "Run `bun run build` first, or pass --react-tarball=<path>. --check-setup only checks the fixture.",
    );
  }

  const temp = await realpath(await mkdtemp(join(tmpdir(), "oddy-verify-")));
  const remove = async (): Promise<void> => {
    if (options.keep) console.log(`Kept ${temp}`);
    else await rm(temp, { recursive: true, force: true });
  };
  try {
    const app = join(temp, name);
    await cp(join(FIXTURES, name), app, {
      recursive: true,
      filter: (path) => !/\/(node_modules|dist|\.next)$/.test(path),
    });
    let tarball = options.reactTarball;
    if (!tarball) {
      await mustRun(["npm", "pack", "--ignore-scripts", "--pack-destination", temp], REACT_PACKAGE);
      const packed = (await readdir(temp)).find((file) => file.endsWith(".tgz"));
      if (!packed) throw new Error("npm pack wrote no tarball");
      tarball = join(temp, packed);
    }
    const flags = ["--ignore-scripts", "--no-audit", "--no-fund"];
    await mustRun(["npm", "ci", ...flags], app);
    await mustRun(["npm", "install", "--no-save", ...flags, tarball], app);
    const { version } = await Bun.file(join(app, "node_modules/@oddy-ink/react/package.json")).json();
    console.log(`Installed @oddy-ink/react@${version} from ${options.reactTarball ?? "a fresh pack of packages/react"}`);
    return { app, remove };
  } catch (error) {
    await remove();
    throw error;
  }
}

/* -------------------------------------------------------------------------- */
/* Finding icon artwork in built files                                        */
/* -------------------------------------------------------------------------- */

/** Shorter pieces, such as `M0 0h24`, say too little about which icon they are. */
const MIN_LENGTH = 8;

/**
 * Pieces of SVG path data in any text, one per absolute move. Splitting there
 * finds the same pieces whether paths are stored one by one or joined.
 */
function pathPieces(text: string): Set<string> {
  const pieces = new Set<string>();
  for (const [data] of text.matchAll(/[Mm][-+.\d\s,MmLlHhVvCcSsQqTtAaZz]*/g)) {
    for (const piece of data.split(/(?=M)/)) {
      const trimmed = piece.trim();
      if (trimmed.length >= MIN_LENGTH) pieces.add(trimmed);
    }
  }
  return pieces;
}

/**
 * Knows which icons every piece of artwork belongs to, from the source data.
 *
 * It looks for artwork and not for names or file paths, so it does not depend on
 * how the React package lays out its modules. If the package ever stores path
 * data in another form, no icon is found at all and the "expected icons are
 * there" half of each check fails.
 */
export class Artwork {
  private constructor(private readonly owners: Map<string, Set<string>>) {}

  static async load(): Promise<Artwork> {
    const library = await parseIconDatasetBytes(await Bun.file(SOURCE_PATH).bytes());
    const owners = new Map<string, Set<string>>();
    for (let i = 0; i < library.totalBase; i++) {
      const record = library.getRecord(i);
      for (const piece of pathPieces(JSON.stringify(record))) {
        const names = owners.get(piece) ?? new Set();
        owners.set(piece, names.add(record.name));
      }
    }
    return new Artwork(owners);
  }

  /**
   * How well a search for these icons can work. `unseen`: expected icons that
   * share all their artwork with the other expected ones, so finding them proves
   * nothing. `hidden`: other icons drawn only from pieces of the expected ones,
   * which would go unnoticed in a bundle.
   */
  limits(expected: string[]): { unseen: string[]; hidden: string[] } {
    const all = new Set<string>();
    const seen = new Set<string>();
    for (const owners of this.owners.values()) {
      const wanted = expected.filter((name) => owners.has(name));
      if (wanted.length === 1) seen.add(wanted[0]!);
      for (const name of owners) {
        all.add(name);
        if (wanted.length === 0) seen.add(name);
      }
    }
    const missed = [...all].filter((name) => !seen.has(name));
    return {
      unseen: expected.filter((name) => !seen.has(name)),
      hidden: missed.filter((name) => !expected.includes(name)),
    };
  }

  /**
   * `found`: expected icons with a piece in the text that no other expected icon
   * has. `foreign`: other icons, for pieces no expected icon could have brought in.
   */
  search(text: string, expected: string[]): { found: Set<string>; foreign: Set<string> } {
    const found = new Set<string>();
    const foreign = new Set<string>();
    const shared: string[][] = [];
    for (const piece of pathPieces(text)) {
      const owners = this.owners.get(piece);
      if (!owners) continue;
      const wanted = expected.filter((name) => owners.has(name));
      if (wanted.length === 1) found.add(wanted[0]!);
      if (wanted.length > 0) continue;
      if (owners.size === 1) for (const name of owners) foreign.add(name);
      else shared.push([...owners]);
    }
    // Pieces several icons share count only when no icon named so far explains them.
    for (const owners of shared) {
      if (!owners.some((name) => foreign.has(name))) foreign.add(`${owners[0]} (or ${owners.length - 1} with the same shape)`);
    }
    return { found, foreign };
  }
}

export function gzipSize(text: string): number {
  return Bun.gzipSync(new TextEncoder().encode(text), { level: 9 }).byteLength;
}
