import assert from 'node:assert/strict';
import { createRenderFfbbDataSource } from '../worker/ffbbRender.ts';

const club = { id: '42', code: 'ABC001', nom: 'Club de test', engagements: [{ idPoule: { id: '91' } }] };
const fixture = { ffbbMatchId: '123', pouleId: '91', dateISO: '2027-01-02', isHome: false, team: 'Club de test', opponent: 'Club B', scoreEquipe1: 70, scoreEquipe2: 80 };
const response = (body: any) => Response.json(body);
function client(rows: any[], identity = club) {
  return createRenderFfbbDataSource('https://relay.example', async (input) => {
    const url = new URL(String(input));
    if (url.pathname === '/api/v1/club/42') return response(identity);
    if (url.pathname === '/api/v1/club/42/matches') return response({ organisme_id: '42', total: rows.length, matches: rows });
    if (url.pathname === '/api/v1/club/42/teams') return response({ organisme_id: '42', teams: [] });
    if (url.pathname === '/api/v1/poule/91') return response({ id: '91', rencontres: [{ id: '123', numero: '999', resultatEquipe1: 70, resultatEquipe2: 80 }, { id: 'sc_99' }] });
    if (url.pathname === '/api/v1/search') return response([{ index_uid: 'ffbbserver_organismes', hits: [] }]);
    return new Response(null, { status: 404 });
  }, { code: 'ABC001', id: '42' });
}
const api = client([fixture, { ...fixture, ffbbMatchId: 'sc_12' }, { ...fixture, ffbbMatchId: '124', pouleId: '92' }]);
assert.equal(await api.resolveClub('ABC001'), '42');
assert.equal(await api.resolveClub('OTHER'), null);
const data = await api.get('/api/v1/club/42/matches?limit=500&offset=0');
assert.equal(data.matches.length, 1);
assert.equal(data.matches[0].ffbbMatchId, '123');
assert.equal(data.matches[0].scoreEquipe1, 70);
assert.equal(data.matches[0].scoreEquipe2, 80);
assert.equal(data.degraded, true);
assert.equal(data.source, 'ffbb_render');
const p = await api.get('/api/v1/poule/91');
assert.equal(p.rencontres.length, 1);
assert.equal(p.rencontres[0].numero, undefined);
await assert.rejects(api.inspectMembership('42', ['123']), /non vérifiable/);
await assert.rejects(client([{ ...fixture, ffbbMatchId: 'sc_12' }]).get('/api/v1/club/42/matches'), /aucun match/);
assert.equal(await client([], { ...club, code: 'OTHER' }).resolveClub('ABC001'), null);
assert.throws(() => createRenderFfbbDataSource('http://relay.example'), /invalide/);
console.log('Tests relais FFBB : OK (identité, données partielles, identifiants, sécurité des scores).');
