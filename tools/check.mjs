// Everything the publish workflow checks, in its order: the type check, unit tests, the minified build, then the
// end-to-end tests on that build (what visitors get). Stops at the first step that fails.
// npm run check [-- name filter]
import { execFileSync } from 'node:child_process';

const filter = process.argv.slice(2);
const started = Date.now();
const step = (label, args, env = {}) => {
  console.log(`\n== ${label}`);
  execFileSync(process.execPath, args, { stdio: 'inherit', env: { ...process.env, ...env } });
};
try {
  step('type check', ['tools/typecheck.mjs']);
  step('unit tests', ['--test', 'tests/*.test.cjs']);
  step('build', ['tools/build.mjs']);
  step('end-to-end, on the built site', ['tests/e2e/run.mjs', ...filter], { SITE_DIR: '_site' });
  console.log(`\nAll checks passed — ${Math.round((Date.now() - started) / 1000)}s`);
} catch {
  process.exit(1);
}
