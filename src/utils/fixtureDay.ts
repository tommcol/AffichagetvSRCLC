import type { MatchItem } from '../types';
import { mergeMatchItems } from './ffbbMergeUtils';

export function officialNumber(m: MatchItem) {
  const value = String(m.ffbbMatchNumber || m.id).replace(/^(?:ffbb[-_])+/i, '');
  return /^\d+$/.test(value) ? value : '';
}

export function teamDay(m: MatchItem, club: string) {
  const team = (m.rawFfbbCategory || m.category || '').toUpperCase().replace(/\s+/g, '');
  if (!club || !team || !m.date || m.isManualMatch || m.calendarSource === 'excel'
    || !/^ffbb-/i.test(m.id) || (m.ffbbClubId && m.ffbbClubId !== club)) return '';
  return JSON.stringify([club, team, m.date]);
}

// Keep the original opponent readable for older screens that only detect the word Exempt.
export function markBye(m: MatchItem): MatchItem {
  const side = m.isHomeMatch ? 'teamAway' : 'teamHome';
  const original = m[side] || '';
  const name = original.replace(/^Exempt — /, '');
  const bye = /^0?0[:h]00(?::00)?$/i.test(m.time || '') || /^(?:bye|repos|exempte?e?s?|sans match)$/i.test(name.trim());
  const label = bye && !/exempt/i.test(name) ? 'Exempt — ' + name : name;
  return label === original ? m : { ...m, [side]: label };
}

// Collapse cross-source duplicates only. Never erase two distinct official fixtures.
export function compactFixtures(rows: MatchItem[], club: string, names: Record<string,string> = {}) {
  const groups = new Map<string, MatchItem[]>();
  const replacements = new Map<string, MatchItem>();
  for (const row of rows) {
    const key = teamDay(row, club);
    if (!key) continue;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(row);
  }
  for (const group of groups.values()) {
    const official = group.filter(officialNumber);
    if (official.length !== 1 || group.length === 1) continue;
    let winner = official[0];
    for (const other of group) {
      if (officialNumber(other)) continue;
      const aligned = { ...other, ffbbMatchNumber: 'FFBB-' + officialNumber(winner) };
      const merged = mergeMatchItems([aligned], [winner], names)[0];
      const next = { ...other, ...winner, id: winner.id };
      for (const field of ['date','time','gymnasium','opponentLogo'] as const) {
        const flag = ({date:'isDateManual',time:'isTimeManual',gymnasium:'isGymnasiumManual',opponentLogo:'isOpponentLogoManual'} as const)[field];
        if (other[flag] && !winner[flag]) Object.assign(next, { [field]: other[field], [flag]: true });
      }
      if (!winner.isScoreManual && (other.isScoreManual || !Number.isFinite(winner.homeScore) || !Number.isFinite(winner.awayScore))
          && Number.isFinite(other.homeScore) && Number.isFinite(other.awayScore)) {
        for (const k of ['homeScore','awayScore','result','resultSource','status','finishedAt','resultReceivedAt','isScoreManual'] as const)
          Object.assign(next, { [k]: other[k] });
      }
      next.selectedForWeekend = winner.selectedForWeekend ?? other.selectedForWeekend;
      next.opponentLogo ||= merged.opponentLogo;
      next.teamLogo ||= merged.teamLogo;
      next.category = names[winner.ffbbTeamId || ''] || names[winner.rawFfbbCategory || winner.category] || winner.category;
      winner = next;
    }
    for (const row of group) replacements.set(row.id, winner);
  }
  return rows.flatMap(row => {
    const next = replacements.get(row.id) || row;
    return next.id !== row.id ? [] : [teamDay(next, club) ? markBye(next) : next];
  });
}
