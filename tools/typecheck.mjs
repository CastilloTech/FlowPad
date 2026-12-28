// Type checks the plain JS with TypeScript (tsconfig.json; nothing emitted): npm run typecheck.
// The scripts are untyped, so most of what tsc infers is guesswork; this fails only on the kinds of
// error that are bugs whatever the types: a name that doesn't exist (a helper used outside the file
// or closure it lives in), a const assigned to, something called that isn't a function, a call with
// the wrong number of arguments, a name used before it's declared. TYPECHECK_ALL=1 lists everything.
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';

const BUGS = {
  TS2304: 'no such name', TS2552: 'no such name', TS2588: 'assigned to a const', TS2349: 'not a function',
  TS2554: 'wrong number of arguments', TS2555: 'too few arguments', TS2448: 'used before it’s declared', TS2454: 'used before it’s assigned',
  TS2451: 'declared twice', TS2300: 'declared twice', TS2393: 'declared twice',
};
let tsc;
try { tsc = createRequire(import.meta.url).resolve('typescript/bin/tsc'); } catch {
  console.error('TypeScript isn’t installed — run npm install');
  process.exit(1);
}
const r = spawnSync(process.execPath, [tsc, '-p', '.', '--pretty', 'false'], { encoding: 'utf8' });
const lines = (r.stdout || '').split('\n').filter((l) => /error TS\d+/.test(l));
const bugs = lines.filter((l) => BUGS[l.match(/error (TS\d+)/)[1]]);
if (process.env.TYPECHECK_ALL) lines.forEach((l) => console.log(l));
for (const l of bugs) console.log(`${l.replace(/: error (TS\d+):/, (m, c) => `: ${BUGS[c]} (${c}):`)}`);
console.log(bugs.length ? `\n${bugs.length} type check error${bugs.length === 1 ? '' : 's'}` : `Type check: no bugs found (${lines.length} looser notes, TYPECHECK_ALL=1 to see them)`);
process.exit(bugs.length ? 1 : 0);
