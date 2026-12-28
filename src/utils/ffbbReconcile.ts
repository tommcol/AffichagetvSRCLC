import type { MatchItem } from '../types';
import { mergeMatchItems } from './ffbbMergeUtils';

/** Match identity is upgraded without changing the existing application ID. */
export function reconcileFfbbFixtures(
  storedMatches: MatchItem[], storedResults: MatchItem[], incoming: MatchItem[],
  incomingResults: MatchItem[], clubId: string, customNames: Record<string, string> = {},
) {
  const clean = (v: unknown) => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const key = (v: unknown) => String(v ?? '').trim().replace(/^(?:ffbb[-_])+/i, '').toLowerCase();
  const number = (m: MatchItem) => { const n = key(m.ffbbMatchNumber || m.id); return /^\d+$/.test(n) ? n : ''; };
  const safe = (m: MatchItem) => m && !m.isManualMatch && m.calendarSource !== 'excel'
    && (!m.ffbbClubId || m.ffbbClubId === clubId) && /^ffbb-/i.test(m.id);
  const knownTime = (m: MatchItem) => /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(m.time || '') && m.time !== '00:00' ? m.time : '';
  const scored = (m: MatchItem) => Number.isFinite(m.homeScore) && Number.isFinite(m.awayScore);
  const old = new Map<string, MatchItem>();
  for (const m of [...storedMatches, ...storedResults]) {
    if (!safe(m)) continue;
    const previous = old.get(m.id);
    // Matches carry display choices; a results-only score must not disappear.
    if (!previous) old.set(m.id, m);
    else if (!scored(previous) && scored(m)) old.set(m.id, { ...previous, homeScore: m.homeScore, awayScore: m.awayScore,
      result: m.result, status: 'finished', resultSource: m.resultSource, resultReceivedAt: m.resultReceivedAt,
      finishedAt: m.finishedAt, isScoreManual: m.isScoreManual });
  }
  const olds = [...old.values()];
  const sameFixture = (a: MatchItem, b: MatchItem) => {
    if (number(a) && number(b) && number(a) !== number(b)) return false;
    const ca = clean(a.rawFfbbCategory || a.category), cb = clean(b.rawFfbbCategory || b.category);
    return a.date === b.date && typeof a.isHomeMatch === 'boolean' && a.isHomeMatch === b.isHomeMatch
      && !!ca && (ca === cb || !!a.ffbbTeamId && a.ffbbTeamId === b.ffbbTeamId)
      && !!clean(a.teamHome) && clean(a.teamHome) === clean(b.teamHome)
      && !!clean(a.teamAway) && clean(a.teamAway) === clean(b.teamAway)
      && (!a.pouleId || !b.pouleId || String(a.pouleId) === String(b.pouleId));
  };
  const choose = (m: MatchItem, pool: MatchItem[]) => {
    const exact = pool.filter(p => (number(m) && number(p) === number(m)) || (p.id === m.id && (!number(m) || !number(p) || number(m) === number(p))));
    if (exact.length) return exact.length === 1 ? exact[0] : undefined;
    const candidates = pool.filter(p => (!number(m) || !number(p)) && sameFixture(m, p));
    if (candidates.length === 1) return candidates[0];
    const timed = candidates.filter(p => knownTime(m) && knownTime(p) === knownTime(m));
    return timed.length === 1 ? timed[0] : undefined;
  };
  const aliases: Record<string, string> = {};
  const preserve = new Map<string, MatchItem>();
  const output = incoming.map(fresh => {
    const previous = choose(fresh, olds);
    // Mutual uniqueness prevents two incoming matches claiming the same old fixture.
    if (!previous || choose(previous, incoming)?.id !== fresh.id) return fresh;
    const official = number(fresh) || number(previous);
    // Preserve the internal ID even when the official number becomes available.
    const updated = { ...fresh, id: previous.id, ffbbMatchNumber: official ? 'FFBB-' + official : undefined };
    if (!knownTime(fresh) && knownTime(previous) && previous.date === fresh.date) updated.time = previous.time;
    const oldKey = key(previous.ffbbMatchNumber || previous.id);
    const newKey = key(updated.ffbbMatchNumber || updated.id);
    if (oldKey !== newKey && official) aliases[oldKey] = updated.ffbbMatchNumber!;
    // The existing browser uses removal keys; return a fully merged replacement so
    // selections, manual fields and confirmed scores survive the identity upgrade.
    const aligned = { ...previous, ffbbMatchNumber: updated.ffbbMatchNumber };
    const merged = { ...previous, ...mergeMatchItems([aligned], [updated], customNames)[0] };
    preserve.set(fresh.id, merged);
    return merged;
  });
  const resultIds = new Set(incomingResults.map(m => m.id));
  const results = output.filter((m, i) => resultIds.has(incoming[i].id) || scored(m)
    || (preserve.has(incoming[i].id) && storedResults.some(r => r.id === m.id)));
  return { matches: output, results, aliases, supersededKeys: Object.keys(aliases) };
}
