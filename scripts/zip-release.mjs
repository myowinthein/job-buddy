import { execFileSync, spawnSync } from 'node:child_process';

const pnpmCli = process.env.npm_execpath;
if (!pnpmCli) {
  console.error('Run this command with pnpm zip:release.');
  process.exit(1);
}

let clientId;
try {
  clientId = execFileSync('gh', [
    'variable', 'get', 'VITE_GOOGLE_DRIVE_CLIENT_ID',
    '--repo', 'myowinthein/job-buddy',
    '--env', 'production',
    '--json', 'value', '--jq', '.value',
  ], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }).trim();
} catch {
  console.error('Could not read the release Drive client ID. Sign in with gh and check repository access.');
  process.exit(1);
}

if (!/^[a-z0-9-]+\.apps\.googleusercontent\.com$/i.test(clientId)) {
  console.error('Set a valid VITE_GOOGLE_DRIVE_CLIENT_ID in the GitHub production environment.');
  process.exit(1);
}

const build = spawnSync(process.execPath, [pnpmCli, 'zip'], {
  env: { ...process.env, VITE_GOOGLE_DRIVE_CLIENT_ID: clientId },
  stdio: 'inherit',
});
if (build.error) console.error(build.error.message);
process.exitCode = build.status ?? 1;
