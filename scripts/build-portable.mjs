#!/usr/bin/env node
import { readFileSync, writeFileSync, mkdirSync, rmSync, cpSync, existsSync, readdirSync } from 'node:fs';
import { join, resolve, dirname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { argv, exit } from 'node:process';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const NAME_RE = /^[a-z0-9-]{1,64}$/;
const MAX_DESCRIPTION = 1024;

export function splitFrontmatter(src) {
  const match = src.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!match) return { fields: {}, body: src };
  return { fields: parseYamlSubset(match[1]), body: match[2] };
}

function parseYamlSubset(yaml) {
  const fields = {};
  const lines = yaml.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/^([A-Za-z][\w-]*):\s*(.*)$/);
    if (!m) continue;
    const [, key, raw] = m;
    if (/^[>|][-+]?$/.test(raw)) {
      const block = [];
      while (i + 1 < lines.length && (/^\s+\S/.test(lines[i + 1]) || lines[i + 1].trim() === '')) block.push(lines[++i].trim());
      fields[key] = block.filter(Boolean).join(' ');
    } else {
      fields[key] = raw.replace(/^(['"])(.*)\1$/, '$2').trim();
    }
  }
  return fields;
}

export function validateSkill(name, description) {
  const problems = [];
  if (!NAME_RE.test(name)) problems.push(`name "${name}" must match ${NAME_RE}`);
  if (/anthropic|claude/.test(name)) problems.push(`name "${name}" may not contain reserved words`);
  if (!description) problems.push('description is empty');
  if (description.length > MAX_DESCRIPTION) problems.push(`description is ${description.length} chars (max ${MAX_DESCRIPTION})`);
  if (/[<>]/.test(description)) problems.push('description may not contain < or >');
  return problems;
}

export function renderSkill({ name, description, body, notice }) {
  const head = `---\nname: ${name}\ndescription: ${JSON.stringify(description)}\n---\n\n`;
  return `${head}${notice}\n\n${body.trim()}\n`;
}

function loadManifest() {
  return JSON.parse(readFileSync(join(ROOT, 'portable', 'manifest.json'), 'utf8'));
}

function copySkill(name, dest, notice) {
  const srcDir = join(ROOT, 'skills', name);
  const { fields, body } = splitFrontmatter(readFileSync(join(srcDir, 'SKILL.md'), 'utf8'));
  const outDir = join(dest, name);
  mkdirSync(outDir, { recursive: true });
  for (const entry of readdirSync(srcDir, { withFileTypes: true })) {
    if (entry.name === 'SKILL.md' || entry.name === 'scripts' || entry.name === 'README.md') continue;
    cpSync(join(srcDir, entry.name), join(outDir, entry.name), { recursive: true });
  }
  return { name, description: fields.description ?? '', dir: outDir, content: renderSkill({ name, description: fields.description ?? '', body, notice }) };
}

function agentAsSkill(name, dest, notice) {
  const { fields, body } = splitFrontmatter(readFileSync(join(ROOT, 'agents', `${name}.md`), 'utf8'));
  const description = `${fields.description} Persona from the bench plugin, used directly in this conversation.`;
  const outDir = join(dest, name);
  mkdirSync(outDir, { recursive: true });
  return { name, description, dir: outDir, content: renderSkill({ name, description, body, notice }) };
}

function rulesSkill(rules, dest, notice) {
  const ruleFiles = readdirSync(join(ROOT, 'rules'))
    .filter((f) => f.endsWith('.md') && !rules.exclude.includes(basename(f, '.md')))
    .sort();
  const outDir = join(dest, rules.skillName);
  mkdirSync(join(outDir, 'references'), { recursive: true });
  const index = [];
  const sections = [];
  for (const file of ruleFiles) {
    const key = basename(file, '.md');
    const { fields, body } = splitFrontmatter(readFileSync(join(ROOT, 'rules', file), 'utf8'));
    writeFileSync(join(outDir, 'references', file), `${body.trim()}\n`);
    index.push(`- **${key}** — ${(fields.description ?? '').replace(/\.?\s*$/, '.')} See \`references/${file}\`.`);
    sections.push(`## ${key}\n\n${body.trim()}\n`);
  }
  const body = `# bench conventions\n\nApply these by default. Read the reference file for a rule before acting on the area it covers.\n\n${index.join('\n')}\n`;
  return {
    skill: { name: rules.skillName, description: rules.description, dir: outDir, content: renderSkill({ name: rules.skillName, description: rules.description, body, notice }) },
    instructions: `# bench conventions\n\nGenerated from josephi/claude-tools \`rules/\`. Paste into a Claude Project's instructions.\n\n${sections.join('\n')}`,
  };
}

function zip(cwd, target, entries) {
  rmSync(target, { force: true });
  const result = spawnSync('zip', ['-qr', '-X', target, ...entries, '-x', '*.DS_Store'], { cwd, encoding: 'utf8' });
  if (result.error || result.status !== 0) throw new Error(`zip failed for ${target}: ${result.error?.message ?? result.stderr}`);
}

export function build(outRoot = join(ROOT, 'dist')) {
  const manifest = loadManifest();
  const pkg = JSON.parse(readFileSync(join(ROOT, '.claude-plugin', 'plugin.json'), 'utf8'));
  rmSync(outRoot, { recursive: true, force: true });

  const pluginDir = join(outRoot, 'cowork', manifest.pluginName);
  const skillsDir = join(pluginDir, 'skills');
  mkdirSync(join(pluginDir, '.claude-plugin'), { recursive: true });

  const notice = manifest.portableNotice;
  const rules = rulesSkill(manifest.rules, skillsDir, notice);
  const skills = [
    rules.skill,
    ...manifest.skills.map((n) => copySkill(n, skillsDir, notice)),
    ...manifest.agentsAsSkills.map((n) => agentAsSkill(n, skillsDir, notice)),
  ];

  const names = new Set();
  const problems = [];
  for (const s of skills) {
    if (names.has(s.name)) problems.push(`${s.name}: duplicate skill name`);
    names.add(s.name);
    for (const p of validateSkill(s.name, s.description)) problems.push(`${s.name}: ${p}`);
    writeFileSync(join(s.dir, 'SKILL.md'), s.content);
  }
  if (problems.length) throw new Error(`portable build invalid:\n  ${problems.join('\n  ')}`);

  writeFileSync(join(pluginDir, '.claude-plugin', 'plugin.json'), `${JSON.stringify({
    name: manifest.pluginName,
    version: pkg.version,
    description: manifest.description,
    author: pkg.author,
    homepage: pkg.homepage,
  }, null, 2)}\n`);
  cpSync(join(ROOT, 'portable', 'README.md'), join(pluginDir, 'README.md'));

  const pluginFile = join(outRoot, `${manifest.pluginName}.plugin`);
  zip(pluginDir, pluginFile, ['.']);

  const chatDir = join(outRoot, 'claude-ai');
  mkdirSync(join(chatDir, 'skills'), { recursive: true });
  for (const s of skills) zip(skillsDir, join(chatDir, 'skills', `${s.name}.zip`), [s.name]);
  writeFileSync(join(chatDir, 'project-instructions.md'), rules.instructions);

  return { pluginFile, chatDir, skills: skills.map((s) => s.name), version: pkg.version };
}

if (resolve(argv[1] ?? '') === fileURLToPath(import.meta.url)) {
  const outFlag = argv.indexOf('--out');
  try {
    const out = build(outFlag > -1 ? resolve(argv[outFlag + 1]) : undefined);
    console.log(`bench-portable ${out.version}: ${out.skills.length} skills`);
    console.log(`  Cowork plugin: ${out.pluginFile}`);
    console.log(`  Claude chat:   ${out.chatDir}/skills/*.zip + project-instructions.md`);
  } catch (e) {
    console.error(e.message);
    exit(1);
  }
}
