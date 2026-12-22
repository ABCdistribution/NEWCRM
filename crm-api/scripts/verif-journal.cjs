// Vérification de l'assainissement du journal mobile : `pnpm build && node scripts/verif-journal.cjs`
const assert = require('node:assert');
const u = require('../dist/mobile/journal.utils');
const c = u.assainirContexte({ ok: 1, Password: 'x', a: { 'Auth-Token': 't', n: [{ jeton: 1, v: 2 }], cookie: 'c' }, Authorization: 'b', mot_de_passe: 'p', client_secret: 's' });
assert.deepStrictEqual(c, { ok: 1, a: { n: [{ v: 2 }] } });
assert.strictEqual(u.assainirContexte({ big: 'x'.repeat(5000) })._tronque, true);
assert.strictEqual(u.assainirContexte(null), null);
assert.strictEqual(u.assainirMessage('a'.repeat(2000)).length, 1000);
const m = u.assainirMessage('Bearer abc.def password=secret123 eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.abcdefghijk fin');
assert.ok(!m.includes('secret123') && !m.includes('eyJhbGci') && !m.includes('abc.def'), m);
assert.ok(m.includes('fin'));
const now = new Date('2026-12-22T12:00:00Z');
assert.strictEqual(u.bornerDate('2026-12-01T00:00:00Z', now).getTime(), now.getTime());
assert.strictEqual(u.bornerDate('2027-06-01T00:00:00Z', now).getTime(), now.getTime());
assert.strictEqual(u.bornerDate('2026-12-21T00:00:00Z', now).toISOString(), '2026-12-21T00:00:00.000Z');
console.log('journal.utils : OK');
