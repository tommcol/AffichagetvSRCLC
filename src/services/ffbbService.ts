import { normalizeFFBBCategory, normalizeCategoryKey } from '../utils/ffbbCategory';
import { MatchItem, FinishedMatchNotification, FFBBTeamItem } from '../types';

export type { FFBBTeamItem };

export interface FFBBClubInfo {
  clubCode: string;
  organismeId?: string;
  officialClubCode?: string;
  foreignMatchIds?: string[];
  verifiedMatchIds?: string[];
  membershipChecked?: boolean;
  degraded?: boolean;
  clubName: string;
  logoUrl?: string;
  city?: string;
  gymnasiumDefault?: string;
  league: string; // Comité départemental / Ligue régionale
  season: string;
  teamsCount: number;
  teamsList: FFBBTeamItem[];
}

export { normalizeFFBBCategory, normalizeCategoryKey } from '../utils/ffbbCategory';
/**
 * Vérifie si une catégorie fait partie de la liste des équipes ignorées/décochées
 */
export function isTeamCategoryIgnored(category: string, ignoredCategories: string[] = []): boolean {
  if (!ignoredCategories || ignoredCategories.length === 0) return false;
  const targetKey = normalizeCategoryKey(category);
  return ignoredCategories.some((item) => normalizeCategoryKey(item) === targetKey);
}

/**
 * Service to handle FFBB API synchronization
 * Supports club code lookup, live match results, and match finished notifications
 */
export class FFBBService {
  /**
   * Search clubs on FFBB API
   */
  static async searchClub(rawQuery?: string): Promise<Array<{ code: string; name: string; city: string; committee: string }>> {
    const clean = (rawQuery || '').trim();
    try {
      const res = await fetch(`/api/ffbb/search?q=${encodeURIComponent(clean)}`);
      const contentType = res.headers.get('content-type') || '';
      if (res.ok && contentType.includes('application/json')) {
        const data = await res.json();
        if (data.clubs && Array.isArray(data.clubs) && data.clubs.length > 0) {
          return data.clubs;
        }
      }
    } catch (e) {
      // Continue to direct search
    }

    return [];
  }

  /**
   * Fetch club matches and results based on FFBB code
   */
  static async fetchClubData(rawClubCode?: string): Promise<{
    matches: MatchItem[];
    results: MatchItem[];
    clubInfo: FFBBClubInfo;
    source?: string;
    message?: string;
  }> {
    const clubCode = (rawClubCode || '').trim();
    if (!clubCode) throw new Error('Renseignez le code FFBB du club dans Identité du club.');
    try {
      const res = await fetch(`/api/ffbb/matches?code=${encodeURIComponent(clubCode)}`);
      const contentType = res.headers.get('content-type') || '';
      if (res.ok && contentType.includes('application/json')) {
        const data = await res.json();
        if (data.success !== true || !data.organismeId || !Array.isArray(data.matches) || !Array.isArray(data.results)) throw new Error('Réponse FFBB non vérifiée.');
        const matches: MatchItem[] = data.matches || [];
        const results: MatchItem[] = data.results || [];

        // Build teams from the official API teams or from unique match categories
        let teamsList: FFBBTeamItem[] = [];
        if (data.teams && Array.isArray(data.teams) && data.teams.length > 0) {
          teamsList = data.teams.map((t: any, idx: number) => {
            if (t.name && t.category && t.matchesCount !== undefined) {
              return {
                id: t.id || `team-${idx}`,
                name: t.name,
                category: t.category,
                gender: t.gender || 'M',
                competition: t.competition || '',
                poule: t.poule,
                pouleId: t.pouleId || t.poule_id,
                matchesCount: t.matchesCount || 0,
                status: 'active' as const,
              };
            }
            const comp = t.competition || '';
            const norm = normalizeFFBBCategory(`Équipe ${t.team_number || 1}`, comp);
            const teamMatches = matches.filter(m => m.pouleId === t.poule_id || m.competition === comp);
            return {
              id: `team-${t.engagement_id || idx}`,
              name: norm.displayName,
              category: norm.badgeCategory,
              gender: norm.gender,
              competition: comp,
              poule: teamMatches.find(m => m.poule)?.poule,
              pouleId: t.poule_id,
              matchesCount: teamMatches.length,
              status: 'active' as const,
            };
          });
        } else {
          // Extract distinct categories from real matches
          const distinctCategories = Array.from(new Set(matches.map(m => m.category))).filter(Boolean);
          teamsList = distinctCategories.map((cat, idx) => {
            const catMatches = matches.filter(m => m.category === cat);
            const sample = catMatches[0];
            const norm = normalizeFFBBCategory(cat, sample?.competition);
            return {
              id: `cat-${idx}`,
              name: norm.displayName,
              category: norm.badgeCategory,
              gender: norm.gender,
              competition: sample?.competition || 'Championnat FFBB',
              poule: sample?.poule,
              pouleId: sample?.pouleId,
              matchesCount: catMatches.length,
              status: 'active' as const,
            };
          });
        }

            const clubNom = data.clubName || `Club ${clubCode}`;

        const clubInfo: FFBBClubInfo = {
          clubCode,
          organismeId: String(data.organismeId), officialClubCode: data.officialClubCode,
          foreignMatchIds: data.foreignMatchIds, verifiedMatchIds: data.verifiedMatchIds, membershipChecked: data.membershipChecked,
          degraded: data.degraded === true,
          clubName: clubNom,
          logoUrl: data.logoUrl,
          city: data.city,
          gymnasiumDefault: data.gymnasiumDefault,
          league: 'Ligue Régionale & Comité Départemental FFBB',
          season: '2026-2027',
          teamsCount: teamsList.length,
          teamsList,
        };

        return {
          matches,
          results,
          clubInfo,
          source: data.source || 'ffbb_mobile',
          message: data.message,
        };
      }
    } catch (e) {
      console.warn("Récupération FFBB non vérifiée, données conservées :", e);
    }

    throw new Error('Récupération FFBB impossible : le club et ses données précédentes restent conservés.');
  }

  /**
   * Helper to trigger and format a finished match notification event (1-hour overlay)
   */
  static createFinishedNotification(
    match: MatchItem,
    ourScore: number,
    opponentScore: number,
    durationMinutes: number = 60
  ): FinishedMatchNotification {
    const isWin = ourScore > opponentScore;
    const now = Date.now();

    return {
      id: `notif-${match.id}-${now}`,
      matchId: match.id,
      team: match.category,
      category: match.category,
      competition: match.competition,
      ourTeam: match.ourClubName,
      opponent: match.isHomeMatch ? match.teamAway : match.teamHome,
      isWin,
      ourScore,
      opponentScore,
      timestamp: now,
      expiresAt: now + durationMinutes * 60 * 1000,
      gymnasium: match.gymnasium,
      triggeredBy: 'ffbb',
    };
  }
}
