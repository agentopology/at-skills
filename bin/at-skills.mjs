#!/usr/bin/env node
// at-skills — install Claude Code skills from the AgenTopology Skills registry.
//
// Usage:
//   at-skills install <slug> [--dir <path>] [--force]
//
// By default skills are installed to ~/.claude/skills/<slug>/.
// Override with --dir. Override the registry with AT_SKILLS_REGISTRY.

import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join, dirname, isAbsolute } from "node:path";

const REGISTRY = process.env.AT_SKILLS_REGISTRY ?? "https://agentopology.com";

const isColor = !process.env.NO_COLOR && process.stdout.isTTY;
const c = {
  red:    (s) => isColor ? `\x1b[31m${s}\x1b[0m` : s,
  green:  (s) => isColor ? `\x1b[32m${s}\x1b[0m` : s,
  cyan:   (s) => isColor ? `\x1b[36m${s}\x1b[0m` : s,
  bold:   (s) => isColor ? `\x1b[1m${s}\x1b[0m`  : s,
  dim:    (s) => isColor ? `\x1b[2m${s}\x1b[0m`  : s,
};

function die(msg) {
  console.error(c.red(`Error: ${msg}`));
  process.exit(1);
}

function usage() {
  console.log(`
${c.bold("at-skills")} — install Claude Code skills from ${REGISTRY}

${c.bold("Usage:")}
  at-skills install <slug> [--dir <path>] [--force]
  at-skills --help

${c.bold("Examples:")}
  at-skills install progressive-disclosure-rules
  at-skills install progressive-disclosure-rules --force
  at-skills install my-skill --dir ./project/.claude/skills

${c.bold("Notes:")}
  Skills are installed to ~/.claude/skills/<slug>/ by default.
  Set AT_SKILLS_REGISTRY to point at a custom registry.

${c.bold("Browse available skills:")}
  ${c.cyan("https://agentopology.com/skills")}
`);
}

function parseArgs(argv) {
  const out = { command: undefined, slug: undefined, dir: undefined, force: false, help: false };
  const args = argv.slice(2);
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "--help" || a === "-h") { out.help = true; continue; }
    if (a === "--force")              { out.force = true; continue; }
    if (a === "--dir" && args[i + 1]) { out.dir = args[++i]; continue; }
    if (!out.command)                  { out.command = a; continue; }
    if (!out.slug)                     { out.slug = a; continue; }
  }
  return out;
}

function defaultSkillsDir() {
  const home = process.env.HOME || process.env.USERPROFILE;
  if (!home) die("Cannot determine home directory (HOME / USERPROFILE not set)");
  return join(home, ".claude", "skills");
}

async function install(slug, dir, force) {
  if (!slug) die("install requires a <slug>. e.g. at-skills install progressive-disclosure-rules");
  if (!/^[a-z0-9][a-z0-9-]*$/.test(slug)) die(`"${slug}" is not a valid skill slug.`);

  const url = `${REGISTRY}/api/skills/${encodeURIComponent(slug)}/bundle`;
  console.log(c.dim(`Fetching ${url}…`));

  let res;
  try {
    res = await fetch(url);
  } catch (e) {
    die(`Network error: ${e.message}`);
  }
  if (res.status === 404) die(`Skill "${slug}" not found at ${REGISTRY}`);
  if (!res.ok)            die(`Registry returned HTTP ${res.status}`);

  const payload = await res.json();
  const files = payload?.bundle?.files;
  if (!Array.isArray(files) || files.length === 0) die("Bundle has no files");

  const baseDir = dir ?? defaultSkillsDir();
  const skillDir = join(baseDir, payload.slug);
  if (existsSync(skillDir) && !force) {
    die(`${skillDir} already exists. Use --force to overwrite.`);
  }

  for (const f of files) {
    if (typeof f.path !== "string" || typeof f.content !== "string") {
      die("Bundle file is malformed");
    }
    if (f.path.includes("..") || isAbsolute(f.path)) {
      die(`Bundle contains unsafe path: ${f.path}`);
    }
    const full = join(skillDir, f.path);
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, f.content, "utf-8");
  }

  console.log("");
  console.log(c.green(`Installed ${c.bold(payload.name)} v${payload.version}`));
  console.log(`  ${c.dim("→")} ${skillDir}`);
  console.log("");
  console.log(`  ${files.length} file${files.length === 1 ? "" : "s"} written:`);
  for (const f of files) console.log(`    ${c.dim("+")} ${f.path}`);
  if (payload.description) {
    console.log("");
    console.log(`  ${c.dim(payload.description)}`);
  }
  console.log("");
  console.log(c.dim(`  Restart Claude Code to load the new skill.`));
  console.log("");
}

async function main() {
  const args = parseArgs(process.argv);
  if (args.help || !args.command) {
    usage();
    process.exit(args.help ? 0 : 1);
  }
  switch (args.command) {
    case "install":
      await install(args.slug, args.dir, args.force);
      break;
    default:
      console.error(c.red(`Unknown command: "${args.command}"`));
      usage();
      process.exit(1);
  }
}

main().catch((e) => {
  console.error(c.red(`Error: ${e instanceof Error ? e.message : String(e)}`));
  process.exit(1);
});
