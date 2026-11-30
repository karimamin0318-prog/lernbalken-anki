"""Deckliste: Decks per Ziehen sortieren, mit dem Auge ausblenden, per Rechtsklick als geschafft / nicht geschafft ablegen.

Gespeichert in der Sammlung (col config "lernbalken_decks"), also auch nach Neustart und Sync:
  {"reihe": {"<Eltern-Id>": [Deck-Ids ...]}, "aus": [Deck-Ids ...], "status": {"<Deck-Id>": "ok"|"nein"}}
  Eltern-Id 0 = oberste Ebene
"""

from __future__ import annotations

import html
import json

from anki.decks import DeckTreeNode

from . import core

SCHLUESSEL = "lernbalken_decks"


def lies(col) -> dict:
    d = col.get_config(SCHLUESSEL, default=None) or {}
    reihe = {str(k): [int(i) for i in v] for k, v in (d.get("reihe") or {}).items()}
    status = {str(k): v for k, v in (d.get("status") or {}).items() if v in ("ok", "nein")}
    return {"reihe": reihe, "aus": [int(i) for i in d.get("aus") or []], "status": status}


def schreibe(col, d: dict) -> None:
    col.set_config(SCHLUESSEL, d)


def baum_anpassen(top: DeckTreeNode, d: dict, anzeige=None) -> tuple[DeckTreeNode, dict, list, dict]:
    """Kopie des Baums in eigener Reihenfolge, ohne ausgeblendete und ohne geschaffte / nicht geschaffte Decks.
    Gibt ausserdem die Eltern jedes sichtbaren Decks, die ausgeblendeten Decks (Id, voller Name) und die abgelegten
    Decks ({"ok": [(Id, Name)], "nein": [...]}) zurueck."""
    neu = DeckTreeNode()
    neu.CopyFrom(top)
    aus = set(d["aus"])
    eltern: dict[int, int] = {}
    versteckt: list[tuple[int, str]] = []
    erledigt: dict[str, list] = {"ok": [], "nein": []}

    def gehe(knoten: DeckTreeNode, pfad: str) -> None:
        kinder = {}
        for k in knoten.children:
            kopie = DeckTreeNode()
            kopie.CopyFrom(k)
            kinder[k.deck_id] = kopie
        reihe = core.ordne([(i, k.name) for i, k in kinder.items()], d["reihe"].get(str(knoten.deck_id), []))
        del knoten.children[:]
        for i in reihe:
            k = kinder[i]
            name = f"{pfad}::{k.name}" if pfad else k.name
            if str(i) in d["status"]:
                erledigt[d["status"][str(i)]].append((i, name))
                continue
            if i in aus:
                versteckt.append((i, name))
                continue
            eltern[i] = knoten.deck_id
            if anzeige:
                neu_name = anzeige(name, k)
                if neu_name:
                    k.name = neu_name
            gehe(k, name)
            knoten.children.append(k)

    gehe(neu, "")
    return neu, eltern, versteckt, erledigt


def befehl(col, nachricht: str) -> bool:
    """Verarbeitet lb_ordnen / lb_aus / lb_ein aus der Deckliste. True, wenn neu gezeichnet werden soll."""
    teile = nachricht.split(":")
    d = lies(col)
    if teile[0] == "lb_aus" and len(teile) == 2:
        did = int(teile[1])
        if did not in d["aus"]:
            d["aus"].append(did)
    elif teile[0] == "lb_ein" and len(teile) == 2:
        d["aus"] = [i for i in d["aus"] if i != int(teile[1])]
    elif teile[0] == "lb_ordnen" and len(teile) == 5:
        # lb_ordnen:<eltern>:<deck>:<ziel>:<vor|nach>, dazu die aktuell sichtbare Reihenfolge aus dem Baum
        eltern, did, ziel, wo = int(teile[1]), int(teile[2]), int(teile[3]), teile[4]
        geschwister = _geschwister(col, eltern, d)
        d["reihe"][str(eltern)] = core.verschiebe(geschwister, did, ziel, wo)
    else:
        return False
    schreibe(col, d)
    return True


def _geschwister(col, eltern: int, d: dict) -> list[int]:
    """Alle Kinder (auch ausgeblendete) in der aktuellen Reihenfolge."""
    top = col.decks.deck_tree()
    knoten = top if eltern == 0 else col.decks.find_deck_in_tree(top, eltern)
    if knoten is None:
        return []
    return core.ordne([(k.deck_id, k.name) for k in knoten.children], d["reihe"].get(str(eltern), []))


AUGE = ('<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="none" stroke="currentColor" '
        'stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/>'
        '<circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>')
AUGE_ZU = ('<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="none" stroke="currentColor" '
           'stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" d="M3 3l18 18M10.6 5.1A10.4 10.4 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3.2 4.1M6.6 6.6C3.8 8.4 2 12 2 12s3.6 7 10 7a9.7 9.7 0 0 0 5.4-1.6M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>')


HAKEN = ('<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path fill="none" stroke="currentColor" '
         'stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" d="M5 12.5l4.5 4.5L19 7.5"/></svg>')
KREUZ = ('<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path fill="none" stroke="currentColor" '
         'stroke-width="2.6" stroke-linecap="round" d="M7 7l10 10M17 7L7 17"/></svg>')


def _bereich(klasse: str, titel: str, decks: list, symbol: str, befehl_: str) -> str:
    if not decks:
        return ""
    knoepfe = "".join(
        f'<button type="button" class="lb-aus-deck" title="Back to the deck list" '
        f'onclick="return pycmd(\'{befehl_}:{did}\')"><i class="lb-aus-icon">{symbol}</i>'
        f'<span>{html.escape(name.replace("::", " › "))}</span></button>'
        for did, name in sorted(decks, key=lambda v: core._natuerlich(v[1]))
    )
    return (f'<details class="lb-aus {klasse}"><summary><i class="lb-aus-icon">{symbol}</i>{titel} ({len(decks)})</summary>'
            f'<div class="lb-aus-liste">{knoepfe}</div></details>')


def html_dazu(eltern: dict, versteckt: list, erledigt: dict | None = None) -> tuple[str, str]:
    """(Skript fuer die Tabelle, Bereiche "Passed", "Failed" und "Hidden decks" unter der Tabelle)."""
    erledigt = erledigt or {"ok": [], "nein": []}
    skript = "<script>window.LB_DECKS = %s;</script>" % json.dumps(
        {"eltern": {str(k): v for k, v in eltern.items()}, "auge": AUGE, "haken": HAKEN, "kreuz": KREUZ}
    )
    bereiche = (
        _bereich("lb-ok", "Passed", erledigt["ok"], HAKEN, "lb_status_weg")
        + _bereich("lb-nein", "Failed", erledigt["nein"], KREUZ, "lb_status_weg")
        + _bereich("lb-versteckt", "Hidden decks", versteckt, AUGE_ZU, "lb_ein")
    )
    return skript, (f'<div class="lb-ablage">{bereiche}</div>' if bereiche else "")
