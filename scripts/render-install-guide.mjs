#!/usr/bin/env node
/**
 * Renders one deterministic project-skill installer guide from bounded public
 * inputs. Bootstrap agents reconstruct this output from an immutable GitHub
 * revision before executing any installer received from slop.cash.
 */

import { createInstallCommand } from "../src/lib/install-command.ts";

const CLIENTS = new Set(["claude-code", "codex", "cursor", "hermes", "manual"]);
const CLIENT_CONFIG = {
  "claude-code": {
    skillsRoot: `\${CLAUDE_CONFIG_DIR:-\${HOME}/.claude}/skills`,
    clientName: "Claude Code",
  },
  codex: {
    skillsRoot: `\${HOME}/.agents/skills`,
    clientName: "Codex",
  },
  cursor: {
    skillsRoot: `\${HOME}/.cursor/skills`,
    clientName: "Cursor",
  },
  hermes: {
    skillsRoot: `\${HERMES_HOME:-\${HOME}/.hermes}/skills`,
    clientName: "Hermes Agent",
  },
  manual: {
    skillsRoot: `\${HOME}/.agents/skills`,
    clientName: "any agent",
  },
};
const ORIGIN_PATTERN = /^https:\/\/slop\.cash\/projects\/[a-z0-9-]+$/u;
const SKILL_PATTERN = /^[a-z0-9][a-z0-9-]{0,63}$/u;

function fail(message) {
  throw new TypeError(message);
}

export function renderInstallGuide({
  artifactOrigin,
  client,
  skillName,
  skillRepositoryPath,
}) {
  if (!CLIENTS.has(client)) {
    fail("client must be codex, claude-code, cursor, hermes, or manual");
  }
  if (typeof skillName !== "string" || !SKILL_PATTERN.test(skillName))
    fail("skill name is invalid");
  // A generated project skill names its canonical template; the installer
  // command below validates that pairing.
  if (
    typeof skillRepositoryPath !== "string" ||
    (skillRepositoryPath !== `skills/${skillName}` &&
      !/^skills\/project-(contributor|reviewer)-template$/u.test(
        skillRepositoryPath,
      ))
  ) {
    fail("skill source path must match its name");
  }
  if (typeof artifactOrigin !== "string" || !ORIGIN_PATTERN.test(artifactOrigin)) {
    fail("artifact origin must be a canonical slop.cash project URL");
  }
  const { skillsRoot, clientName } = CLIENT_CONFIG[client];
  return `# Install ${skillName} for ${clientName}

Install or update the complete skill archive. The authenticated installer
accepts any committed template revision from the canonical repository.
The installer independently compares packaged bytes with immutable GitHub source before atomic activation.
Installed skills with offline support verify local provenance and file hashes
without a live GitHub or registry authorization call. Existing installs need
one verified update; historical templates retain their original behavior.
Project clearance still gates installation, updates and explicit rollback.
Ordinary updates cannot decrease the approved project revision.
Verification uses GitHub's anonymous API budget, which is shared by every
process behind your public IP. Export \`GH_TOKEN\` or \`GITHUB_TOKEN\` to use
your own authenticated budget instead; the token is sent only to
\`api.github.com\` and is never stored.

\`\`\`bash
${createInstallCommand(artifactOrigin, skillsRoot, {
  skillName,
  skillRepositoryPath,
})}
\`\`\`

Run the command again when you want to update. It is a no-op at the current
verified revision and retains the prior version for an explicit rollback.
Inspect \`PROVENANCE.json\` and \`SKILL.md\` before first use. Never enter a wallet seed phrase, private key, or unrelated credential.
`;
}

function parseArguments(args) {
  const values = new Map();
  for (let index = 0; index < args.length; index += 2) {
    const name = args[index];
    const value = args[index + 1];
    if (
      !["--artifact-origin", "--client", "--skill", "--source"].includes(
        name,
      ) ||
      !value ||
      values.has(name)
    ) {
      fail(
        "usage: render-install-guide.mjs --artifact-origin <url> --client <codex|claude-code|cursor|hermes|manual> --skill <name> --source <skills/name>",
      );
    }
    values.set(name, value);
  }
  if (values.size !== 4) fail("all installer guide arguments are required");
  return {
    artifactOrigin: values.get("--artifact-origin"),
    client: values.get("--client"),
    skillName: values.get("--skill"),
    skillRepositoryPath: values.get("--source"),
  };
}

if (import.meta.main) {
  try {
    process.stdout.write(
      renderInstallGuide(parseArguments(process.argv.slice(2))),
    );
  } catch (error) {
    // error-policy:J1 The CLI boundary exposes a deterministic failure.
    process.stderr.write(
      `[Slop] installer guide refused: ${error instanceof Error ? error.message : String(error)}\n`,
    );
    process.exitCode = 1;
  }
}
