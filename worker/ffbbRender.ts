/** Optional server-side FFBB REST relay. Community IDs are internal keys, not official IDs. */
type Row = Record<string, any>;
type ClubHint = { code?: string; id?: string };
export function createRenderFfbbDataSource(base: string, fetcher: typeof fetch = fetch, hint: ClubHint = {}, apiKey?: string) {
  const numberId = (value: unknown) => /^\d+$/.test(String(value ?? ''));
  const key = (value: unknown) => String(value ?? '').trim().toUpperCase();
  const communityId = (v: unknown) => /^sc_[a-z0-9_-]+$/i.test(String(v ?? ''));
  // Full encoded tuple avoids hash collisions; time and scores are deliberately excluded.
  const fallbackId = (clubId: string, m: Row) => `sc_local_${Array.from(new TextEncoder().encode(JSON.stringify([clubId, String(m.pouleId ?? ''), key(m.team), key(m.opponent), m.isHome, m.dateISO])), b => b.toString(16).padStart(2, '0')).join('')}`;
  const score = (v: unknown) => (typeof v === 'number' || typeof v === 'string' && /^\d+$/.test(v.trim())) && Number.isSafeInteger(Number(v)) && Number(v) >= 0;
  const origin = new URL(base);
  if (origin.protocol !== 'https:' || origin.username || origin.password || origin.search || origin.hash || origin.pathname !== '/') {
    throw new Error('Adresse du relais FFBB invalide.');
  }
  const cache = new Map<string, Promise<any>>();
  function read(path: string): Promise<any> {
    if (!cache.has(path)) cache.set(path, (async () => {
      const response = await fetcher(new URL(path, origin).toString(), {
        headers: { Accept: 'application/json', ...(apiKey ? { 'X-API-Key': apiKey } : {}) },
        redirect: 'manual', signal: AbortSignal.timeout(85000),
      });
      if (!response.ok) throw new Error(`Relais FFBB indisponible (HTTP ${response.status}).`);
      if (!response.headers.get('content-type')?.includes('application/json')) throw new Error('Relais FFBB en démarrage ou réponse non JSON. Réessayer plus tard.');
      const result = await response.json() as any;
      if (!result || typeof result !== 'object' || result.error || result.errors) throw new Error('Réponse du relais FFBB invalide.');
      return result;
    })());
    return cache.get(path)!;
  }
  async function club(id: string): Promise<Row> {
    if (!numberId(id)) throw new Error('Identifiant club FFBB invalide.');
    const data = await read(`/api/v1/club/${id}`);
    if (String(data.id) !== id || !data.nom || !data.code) throw new Error('Identité du club FFBB non vérifiée.');
    return data;
  }
  async function search(query: string): Promise<Row[]> {
    const clean = query.trim();
    if (numberId(hint.id) && key(hint.code) === key(clean)) {
      const c = await club(String(hint.id));
      if (key(c.code) === key(clean)) return [c];
    }
    const data = await read(`/api/v1/search?query=${encodeURIComponent(clean)}&limit=10`);
    if (!Array.isArray(data)) throw new Error('Recherche FFBB inattendue.');
    return data.filter(r => r.index_uid === 'ffbbserver_organismes').flatMap(r => Array.isArray(r.hits) ? r.hits : [])
      .filter(r => numberId(r.id) && r.code && r.nom);
  }
  async function resolveClub(code: string): Promise<string | null> {
    if (numberId(code)) { await club(code); return code; }
    const rows = await search(code);
    const exact = rows.filter(r => key(r.code) === key(code) || key(r.nom) === key(code));
    if (exact.length !== 1) return null;
    const found = await club(String(exact[0].id));
    if (key(found.code) !== key(code) && key(found.nom) !== key(code)) throw new Error('Code club FFBB non vérifié.');
    return String(found.id);
  }
  async function get(path: string): Promise<Row> {
    const route = path.match(/^\/api\/v1\/(club|poule)\/(\d+)(?:\/(matches|teams))?(?:\?.*)?$/);
    if (!route) throw new Error('Route relais FFBB non prise en charge.');
    const [, kind, id, action] = route;
    if (kind === 'poule') {
      const data = await read(`/api/v1/poule/${id}`);
      if (String(data.id) !== id || !Array.isArray(data.rencontres)) throw new Error('Poule FFBB non vérifiée.');
      // Remove ambiguous match-number aliases; only the official ID can match a score.
      return { ...data, rencontres: data.rencontres.filter((r: Row) => numberId(r.id)).map((r: Row) => ({
        id: r.id, date_rencontre: r.date_rencontre, horaire: r.horaire, joue: r.joue,
        resultatEquipe1: r.resultatEquipe1, resultatEquipe2: r.resultatEquipe2,
      })) };
    }
    const c = await club(id);
    if (!action) return c;
    if (action === 'teams') {
      const data = await read(`/api/v1/club/${id}/teams`);
      if (String(data.organisme_id) !== id || !Array.isArray(data.teams)) throw new Error('Équipes FFBB non vérifiées.');
      return data;
    }
    const validPoules = new Set((Array.isArray(c.engagements) ? c.engagements : []).map((e: Row) => String(e.idPoule?.id ?? e.idPoule ?? '')));
    // The verified teams endpoint can include phases not yet present in the club record.
    let additionalPoules: Promise<Set<string>> | undefined;
    function discoverPoules() {
      return additionalPoules ??= read(`/api/v1/club/${id}/teams`).then(data => {
        if (String(data.organisme_id) !== id || !Array.isArray(data.teams)) return new Set<string>();
        return new Set<string>(data.teams.map((team: Row) => String(team.poule_id ?? '')).filter(numberId));
      }).catch(() => new Set<string>());
    }
    const matches = new Map<string, Row>();
    const identities = new Map<string, string>();
    let received = 0;
    let total = 0;
    let sourceChecks: Row | undefined;
    let poulesChecked: string[] | undefined;
    for (let offset = 0; offset < 10000; offset += 500) {
      const data = await read(`/api/v1/club/${id}/matches?limit=500&offset=${offset}`);
      if (String(data.organisme_id) !== id || !Array.isArray(data.matches) || !Number.isSafeInteger(data.total) || data.total < 0) throw new Error('Calendrier FFBB non vérifié.');
      if (offset && data.total !== total) throw new Error('Calendrier FFBB modifié pendant la pagination.');
      total = data.total;
      if (!offset) {
        if (data.source_checks && typeof data.source_checks === 'object' && !Array.isArray(data.source_checks)) sourceChecks = data.source_checks;
        if (Array.isArray(data.poules_checked)) poulesChecked = [...new Set<string>(data.poules_checked.map(String).filter(numberId))];
      }
      received += data.matches.length;
      for (const m of data.matches) {
        if (!m || typeof m.isHome !== 'boolean' || !/^\d{4}-\d{2}-\d{2}$/.test(m.dateISO || '') || !key(m.team) || !key(m.opponent)) continue;
        const official = numberId(m.ffbbMatchId);
        if (official && validPoules.size && !validPoules.has(String(m.pouleId)) &&
            !(await discoverPoules()).has(String(m.pouleId))) continue;
        const identity = fallbackId(id, m);
        const matchId = official || communityId(m.ffbbMatchId) ? String(m.ffbbMatchId) : identity;
        const alias = identities.get(identity);
        if (alias && alias !== matchId) {
          if (!official || numberId(alias)) continue;
          matches.delete(alias);
        }
        if (matches.has(matchId) && identities.get(identity) !== matchId) throw new Error('Identifiant de rencontre du relais ambigu.');
        identities.set(identity, matchId);
        // A valid score pair can be used without an official match ID. Do not treat 0–0 placeholders as results.
        const played = m.joue !== false && m.joue !== 0 && m.played !== false;
        const local = played && score(m.scoreLocal) && score(m.scoreOpponent) && (Number(m.scoreLocal) + Number(m.scoreOpponent) > 0);
        const pair = played && score(m.scoreEquipe1) && score(m.scoreEquipe2) && (Number(m.scoreEquipe1) + Number(m.scoreEquipe2) > 0);
        const logo = (v: any) => typeof v === 'string' && /^\/api\/v1\/assets\/[\w-]+$/.test(v) ? new URL(v, origin).toString() : undefined;
        matches.set(matchId, { ...m, ffbbMatchId: official ? matchId : undefined, relayMatchId: official ? undefined : matchId, id: undefined, numero: undefined, numeroRencontre: undefined, matchId: undefined, rencontreId: undefined,
          scoreLocal: local ? Number(m.scoreLocal) : undefined, scoreOpponent: local ? Number(m.scoreOpponent) : undefined,
          scoreEquipe1: pair ? Number(m.scoreEquipe1) : undefined, scoreEquipe2: pair ? Number(m.scoreEquipe2) : undefined,
          resultatEquipe1: undefined, resultatEquipe2: undefined, resultat_equipe1: undefined, resultat_equipe2: undefined,
          score_local: undefined, score_opponent: undefined, score_equipe1: undefined, score_equipe2: undefined, score1: undefined, score2: undefined,
          teamLogo: logo(m.teamLogo), opponentLogo: logo(m.opponentLogo) });
      }
      if (offset + data.matches.length >= total) break;
      if (data.matches.length !== 500) throw new Error('Calendrier FFBB tronqué.');
    }
    if (received !== total || !matches.size) throw new Error('Le relais FFBB ne fournit aucun calendrier exploitable complet. Données existantes conservées.');
    // Relay data may lag or omit competitions: never use this source for a destructive club switch.
    return { club: c.nom, matches: [...matches.values()], total, source: 'ffbb_render', degraded: true, hasCommunityIds: [...matches.values()].some(m => !!m.relayMatchId), completeCalendar: matches.size === total, sourceChecks, poulesChecked };
  }
  async function inspectMembership(_orgId: string, _matchIds: string[]): Promise<{ foreignMatchIds: string[]; owned: Map<string, Row> }> {
    // The relay cannot prove a legacy match does NOT belong to the club.
    throw new Error('Appartenance historique non vérifiable via le relais.');
  }
  return { get, resolveClub, search, inspectMembership };
}
