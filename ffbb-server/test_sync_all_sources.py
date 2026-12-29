"""Offline regression for the pinned upstream FFBB router (no network or real club)."""
import ast
import asyncio
import logging
import sys
import unittest
from datetime import date
from pathlib import Path
from types import SimpleNamespace
from typing import Any

SOURCE = Path(sys.argv.pop(1))
FUNCTIONS = {
    "_get_club_matches_meilisearch", "_merge_official_poule_rencontres_to_club",
    "_norm_team_label", "_filter_club_matches", "_build_club_matches_response",
}
def load_route(env):
    tree = ast.parse(SOURCE.read_text())
    selected = ast.Module(body=[node for node in tree.body
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef))
        and node.name in FUNCTIONS], type_ignores=[])
    exec(compile(selected, str(SOURCE), "exec"), env)
    return env["_get_club_matches_meilisearch"]

def row(rid, day, home, away, *, hour="", round_no="1", score=None):
    return {"id": rid, "date_rencontre": day + "T00:00:00", "horaire": hour,
            "nomEquipe1": home, "nomEquipe2": away, "numeroJournee": round_no,
            "joue": bool(score), "resultatEquipe1": score[0] if score else None,
            "resultatEquipe2": score[1] if score else None}

class MultiSourceTests(unittest.IsolatedAsyncioTestCase):
    async def run_case(self, missing_sources=False):
        calls = {"sr": [], "sc": [], "archive": [], "writes": []}
        async def organisme(_):
            return {"nom": "CLUB EXEMPLE", "code": "TEST",
                    "engagements": [
                        {"idPoule": {"id": "101", "nom": "A"}, "idCompetition": {"id": "1","nom":"U18 M"}},
                        {"idPoule": {"id": "102", "nom": "B"}, "idCompetition": {"id": "2","nom":"U18 M"}},
                    ]}
        async def meili(_): return []
        async def sc_club(*args, **kwargs): return []
        async def discover(*args): return []
        async def sr(pid, cid):
            calls["sr"].append((pid,cid))
            if pid == "101" and missing_sources:
                raise RuntimeError("SportsRegions offline")
            if pid == "102":
                return [row("sr_102_example","2027-01-02","CLUB EXEMPLE","ADVERSAIRE C",score=(60,50))]
            return []
        async def sc(pid,cid):
            calls["sc"].append((pid,cid))
            if pid == "102":
                raise RuntimeError("Score'n'co offline")
            return [
                row("sc_101_1001","2027-01-30","CLUB EXEMPLE","ADVERSAIRE A",hour="18:45"),
                row("sc_101_1002","2027-04-04","ADVERSAIRE A","CLUB EXEMPLE",round_no="2"),
                row("sc_101_1003","2027-04-05","AUTRE CLUB","ADVERSAIRE B",round_no="3"),
            ]
        def archive(pid):
            calls["archive"].append(pid)
            if pid == "101":
                # This known official fixture must retain its identifier, and acquire the missing time.
                return [row("901","2027-01-30","CLUB EXEMPLE","ADVERSAIRE A")]
            return []
        def write(pid, rows): calls["writes"].append((pid,rows))
        def team_match(a,b): return a.strip().upper() == b.strip().upper()
        env = dict(asyncio=asyncio, Any=Any, Response=Any, date=date, logger=logging.getLogger("test"),
                   organisme_from_meilisearch=organisme, club_rencontres_from_meilisearch=meili,
                   fetch_scorenco_club_events=sc_club, discover_sportsregions_club_phase_teams=discover,
                   fetch_sportsregions_poule_rencontres=sr, fetch_scorenco_poule_rencontres=sc,
                   load_archived_rencontres=archive, archive_rencontres=write,
                   scorenco_club_window=lambda: ("2027-01-01T00:00:00Z","2027-05-01T23:59:59Z"),
                   extract_poule_id_from_fede_url=lambda _: "", teams_match=team_match,
                   teams_match_loose=team_match, format_french_date=lambda x: x,
                   _meili_salle_location=lambda _: "", _merge_scorenco_club_events=lambda *a: False,
                   match_aware_cache_control=lambda *a: "no-cache")
        fn=load_route(env)
        result=await fn(SimpleNamespace(headers={}),42,team=None,limit=500,offset=0,
                        date_from=date(2027,1,1),date_to=date(2027,5,1))
        self.assertEqual(set(result["poules_checked"]), {"101","102"})
        self.assertEqual(set(calls["sr"]), {("101","1"),("102","2")})
        self.assertEqual(set(calls["sc"]), {("101","1"),("102","2")})
        self.assertEqual(set(calls["archive"]), {"101","102"})
        by_day={m["dateISO"]:m for m in result["matches"]}
        self.assertEqual(result["total"],3)
        self.assertEqual(by_day["2027-01-30"]["ffbbMatchId"], "901")
        self.assertEqual(by_day["2027-01-30"]["time"], "18:45")
        self.assertEqual(by_day["2027-04-04"]["ffbbMatchId"], "sc_1002")
        self.assertEqual(by_day["2027-04-04"]["time"], "00:00")
        self.assertFalse(by_day["2027-04-04"]["isHome"])
        self.assertEqual(by_day["2027-01-02"]["scoreLocal"],60)
        self.assertNotIn("2027-04-05",by_day)
        self.assertEqual(result["source_checks"]["scorenco_poules"]["102"]["status"],"error")
        self.assertEqual(result["source_checks"]["directus"],"disabled")
        self.assertEqual(calls["writes"][0][1][0]["id"],"sr_102_example")
        if missing_sources:
            self.assertEqual(result["source_checks"]["sportsregions"]["101"]["status"],"error")
    async def test_unseen_registered_pools_and_dedup(self):
        await self.run_case()
    async def test_provider_failure_does_not_cancel_other_sources(self):
        await self.run_case(True)

if __name__ == "__main__":
    unittest.main()
