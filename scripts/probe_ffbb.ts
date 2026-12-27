// Essai réel, en lecture seule, de l'API FFBB. N'affiche que des compteurs sportifs publics, jamais de jeton.
import { createFfbbDataSource } from '../src/utils/ffbbMobileApi';

const traced: typeof fetch = async (input, init) => {
  const u = new URL(String(input));
  const response = await fetch(input, init);
  console.log('  HTTP', response.status, u.hostname + u.pathname, [...u.searchParams.keys()].join(' '),
    (new Headers(init?.headers).get('User-Agent') || '').slice(0, 10),
    response.ok ? '' : (response.headers.get('server') || '') + ' ' + (await response.clone().text()).replace(/\s+/g, ' ').slice(0, 200));
  return response;
};
const api = createFfbbDataSource(traced);
const name = process.env.PROBE_CLUB || 'Clayette';
const clubs = await api.search(name).catch(async (error: Error) => {
  console.log('Recherche approchée refusée :', error.message);
  const id = await api.resolveClub('LA CLAYETTE').catch(() => null);
  return id ? [{ id, code: '?', nom: 'LA CLAYETTE' }] : [];
});
console.log('Clubs trouvés :', clubs.map((c: any) => `${c.code} ${c.nom} (id ${c.id})`));
if (!clubs.length) throw new Error('Aucun club trouvé');
const org = String(clubs[0].id);
const teams = await api.get(`/api/v1/club/${org}/teams`);
console.log('Équipes engagées :', teams.teams.length);
const calendar = await api.get(`/api/v1/club/${org}/matches`);
console.log('Rencontres :', calendar.matches.length, '| avec score :', calendar.matches.filter((m: any) => m.scoreEquipe1 !== undefined).length, '| partiel :', calendar.degraded);
const poule = teams.teams.find((t: any) => t.poule_id)?.poule_id;
if (poule) {
  const config: any = await (await fetch('https://api.ffbb.com/items/configuration', { headers: { 'User-Agent': 'FFBB/2.4.1 (Linux; U; Android 14; com.ffbb.ffbb; Build/2412)' } })).json();
  const response = await fetch(`https://api.ffbb.com/items/ffbbserver_poules/${poule}?fields=id,classements.id&deep[classements][_limit]=100`, {
    headers: { Authorization: `Bearer ${config.data.key_dh}`, 'User-Agent': 'FFBB/2.4.1 (Linux; U; Android 14; com.ffbb.ffbb; Build/2412)' },
  });
  const body: any = await response.json();
  console.log('Classement : HTTP', response.status, '| lignes :', body.data?.classements?.length ?? 0);
}
