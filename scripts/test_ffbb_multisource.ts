import assert from 'node:assert/strict';
import { createRenderFfbbDataSource } from '../worker/ffbbRender.ts';

const record = { id: 42, code: 'TEST', nom: 'Club de test', engagements: [{idPoule:{id:91}}] };
const base = { dateISO:'2027-01-02', isHome:true, team:'Club de test',opponent:'Club B',time:'00:00' };
const checks = { directus:'disabled', meilisearch:{status:'data',rows:1}, sportsregions:{92:{status:'empty_or_unavailable',rows:0}}, scorenco_poules:{92:{status:'data',rows:1}}, sqlite:{92:{status:'empty_or_unavailable',rows:0}} };
const rows = [{...base,ffbbMatchId:'100',pouleId:'91'},{...base,ffbbMatchId:'101',pouleId:'92'},{...base,ffbbMatchId:'102',pouleId:'93'}];
let teamsCalls = 0;
const client = createRenderFfbbDataSource('https://relay.example', async (input) => {
  const path = new URL(String(input)).pathname;
  if (path === '/api/v1/club/42') return Response.json(record);
  if (path === '/api/v1/club/42/teams') {
    teamsCalls++;
    return Response.json({organisme_id:42,teams:[{poule_id:'92'}]});
  }
  if (path === '/api/v1/club/42/matches') return Response.json({organisme_id:42,total:rows.length,matches:rows,source_checks:checks,poules_checked:['91','92','invalid']});
  return new Response(null,{status:404});
});
const result = await client.get('/api/v1/club/42/matches');
assert.deepEqual(result.matches.map((m: any)=>m.ffbbMatchId),['100','101']);
assert.equal(teamsCalls,1);
assert.deepEqual(result.sourceChecks,checks);
assert.deepEqual(result.poulesChecked,['91','92']);
assert.equal(result.completeCalendar,false);
console.log('Tests phases vérifiées et diagnostics multisource : OK');
