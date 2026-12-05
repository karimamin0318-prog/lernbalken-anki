"""Semester-Plan: Lehrveranstaltungen (LVs) pro Semester, mit Decks verbunden, mit Pruefungsterminen.

Gespeichert in der Sammlung (col config "lernbalken_semester"):
  {"lvs": [{"id", "name", "sem", "decks": [Deck-Ids], "status": None|"ok"|"nein",
            "termine": [{"id", "datum": "JJJJ-MM-TT", "zeit": "HH:MM"|"", "notiz"}], "fix": Termin-Id|None,
            "weiter": Semester|None}]}
Semester heissen "2026W" (WS 2026/27, Oktober bis Februar) und "2027S" (SS 2027, Maerz bis September).
Geschafft / nicht geschafft fuer Decks steht in deckliste ("status"), hier nur fuer die LVs.
"""

from __future__ import annotations

import datetime as dt
import time

from . import deckliste

SCHLUESSEL = "lernbalken_semester"
KALENDER_ZU = "lernbalken_kalender_zu"   # Kalender rechts eingeklappt? (bleibt ueber Neustarts)
STATUS = ("ok", "nein")


# Semester rechnen
##########################################################################


def sem_von_datum(tag: dt.date) -> str:
    if tag.month >= 10:
        return f"{tag.year}W"
    if tag.month <= 2:
        return f"{tag.year - 1}W"
    return f"{tag.year}S"


def sem_weiter(sem: str, n: int = 1) -> str:
    jahr, art = int(sem[:-1]), sem[-1]
    for _ in range(abs(n)):
        if n > 0:
            jahr, art = (jahr, "W") if art == "S" else (jahr + 1, "S")
        else:
            jahr, art = (jahr - 1, "W") if art == "S" else (jahr, "S")
    return f"{jahr}{art}"


def sem_name(sem: str) -> str:
    jahr = int(sem[:-1])
    return f"WS {jahr}/{(jahr + 1) % 100:02d}" if sem.endswith("W") else f"SS {jahr}"


def _schluessel(sem: str) -> tuple[int, int]:
    return int(sem[:-1]), 0 if sem.endswith("S") else 1


# Lesen und schreiben
##########################################################################


def lies(col) -> dict:
    d = col.get_config(SCHLUESSEL, default=None) or {}
    lvs = []
    for lv in d.get("lvs") or []:
        lvs.append({
            "id": str(lv["id"]), "name": str(lv.get("name") or ""), "sem": str(lv["sem"]),
            "decks": [int(i) for i in lv.get("decks") or []],
            "status": lv.get("status") if lv.get("status") in STATUS else None,
            "termine": [{"id": str(t["id"]), "datum": str(t["datum"]), "zeit": str(t.get("zeit") or ""),
                         "notiz": str(t.get("notiz") or "")} for t in lv.get("termine") or []],
            "fix": str(lv["fix"]) if lv.get("fix") else None,
            "weiter": lv.get("weiter") or None,
        })
    return {"lvs": lvs}


def schreibe(col, d: dict) -> None:
    col.set_config(SCHLUESSEL, d)


def _neue_id() -> str:
    _neue_id.n = getattr(_neue_id, "n", 0) + 1
    return f"{int(time.time() * 1000):x}{_neue_id.n}"


def _lv(d: dict, lid) -> dict:
    for lv in d["lvs"]:
        if lv["id"] == str(lid):
            return lv
    raise KeyError(f"LV {lid} gibt es nicht")


# Aenderungen
##########################################################################


def deck_status_setzen(col, did: int, status: str | None) -> str | None:
    """Deck als geschafft / nicht geschafft markieren (oder zuruecksetzen) und die damit verbundenen offenen LVs mit.
    Gibt die Id der LV zurueck, die dadurch neu markiert wurde (bei "nein" fragt die Oberflaeche nach dem Semester)."""
    dl = deckliste.lies(col)
    vorher = dl["status"].get(str(did))
    if status in STATUS:
        dl["status"][str(did)] = status
        dl["aus"] = [i for i in dl["aus"] if i != did]
    else:
        dl["status"].pop(str(did), None)
    deckliste.schreibe(col, dl)
    d = lies(col)
    getroffen = None
    for lv in d["lvs"]:
        if did not in lv["decks"]:
            continue
        if status in STATUS and lv["status"] is None:
            lv["status"] = status
            getroffen = lv["id"]
        elif status not in STATUS and vorher and lv["status"] == vorher and not lv["weiter"]:
            lv["status"] = None   # versehentlich markiert: die LV wird wieder offen
    schreibe(col, d)
    return getroffen


def befehl(col, a: dict) -> dict:
    """Eine Aenderung aus dem Semester-Bereich. Gibt {"baum": True} zurueck, wenn sich Decks in der Liste aendern."""
    art = a.get("art")
    if art == "kalender":
        col.set_config(KALENDER_ZU, bool(a.get("zu")))
        return {"baum": False}
    d = lies(col)
    baum = False
    antwort: dict = {}
    if art == "lv_neu":
        name = str(a.get("name") or "").strip()
        if not name:
            return {}
        lv = {"id": _neue_id(), "name": name[:120], "sem": str(a["sem"]), "decks": [], "status": None,
              "termine": [], "fix": None, "weiter": None}
        d["lvs"].append(lv)
        antwort["lv"] = lv["id"]
    elif art == "lv_name":
        name = str(a.get("name") or "").strip()
        if name:
            _lv(d, a["lv"])["name"] = name[:120]
    elif art == "lv_weg":
        d["lvs"] = [lv for lv in d["lvs"] if lv["id"] != str(a["lv"])]
    elif art == "ordnen":
        # Neue Reihenfolge der LVs eines Semesters (per Ziehen); LVs anderer Semester bleiben, wo sie sind
        sem, reihe = str(a["sem"]), [str(i) for i in a.get("reihe") or []]
        eigene = [lv for lv in d["lvs"] if lv["sem"] == sem]
        rang = {lid: i for i, lid in enumerate(reihe)}
        eigene.sort(key=lambda lv: rang.get(lv["id"], len(rang)))
        der_reihe = iter(eigene)
        d["lvs"] = [next(der_reihe) if lv["sem"] == sem else lv for lv in d["lvs"]]
    elif art == "decks":
        _lv(d, a["lv"])["decks"] = list(dict.fromkeys(int(i) for i in a.get("decks") or []))
    elif art == "termin_neu":
        datum = str(a.get("datum") or "")
        dt.date.fromisoformat(datum)  # wirft bei Unsinn
        _lv(d, a["lv"])["termine"].append({"id": _neue_id(), "datum": datum, "zeit": str(a.get("zeit") or "")[:5],
                                           "notiz": str(a.get("notiz") or "").strip()[:80]})
    elif art == "termin_weg":
        lv = _lv(d, a["lv"])
        lv["termine"] = [t for t in lv["termine"] if t["id"] != str(a["termin"])]
        if lv["fix"] == str(a["termin"]):
            lv["fix"] = None
    elif art == "termin_fix":
        lv = _lv(d, a["lv"])
        t = a.get("termin")
        lv["fix"] = str(t) if t and any(x["id"] == str(t) for x in lv["termine"]) else None
    elif art == "status":
        # Von der LV aus: die verbundenen Decks gehen mit (geschafft/nicht geschafft = aus der Liste, zuruecksetzen = wieder da)
        lv = _lv(d, a["lv"])
        status = a.get("status") if a.get("status") in STATUS else None
        lv["status"] = status
        if status is None:
            lv["weiter"] = None
        dl = deckliste.lies(col)
        for did in lv["decks"]:
            if status:
                dl["status"][str(did)] = status
            else:
                dl["status"].pop(str(did), None)
        deckliste.schreibe(col, dl)
        baum = bool(lv["decks"])
    elif art == "weiter":
        # Nicht geschafft: in einem spaeteren Semester nochmal, mit denselben Decks. Die kommen dafuer zurueck in die Liste.
        lv = _lv(d, a["lv"])
        ziel = str(a["ziel"])
        lv["weiter"] = ziel
        # Steht sie dort schon offen (z. B. zweimal Failed gewaehlt), keine zweite anlegen
        if not any(x["sem"] == ziel and x["name"] == lv["name"] and x["decks"] == lv["decks"] and x["status"] is None
                   for x in d["lvs"]):
            d["lvs"].append({"id": _neue_id(), "name": lv["name"], "sem": ziel, "decks": list(lv["decks"]),
                             "status": None, "termine": [], "fix": None, "weiter": None})
        dl = deckliste.lies(col)
        for did in lv["decks"]:
            dl["status"].pop(str(did), None)
        deckliste.schreibe(col, dl)
        baum = bool(lv["decks"])
    elif art == "import":
        # Pruefungstermine aus einer KI-Antwort (Screenshot von UNIGRAZonline). Erst Vorschau, dann eintragen.
        plan = importieren(d, lies_import(str(a.get("text") or "")), str(a.get("sem") or ""))
        if a.get("vorschau"):
            return {"vorschau": plan, "baum": False}
        antwort["importiert"] = len(plan)
    else:
        raise ValueError(f"Unbekannt: {art}")
    schreibe(col, d)
    antwort["baum"] = baum
    return antwort


# Import von Pruefungsterminen
##########################################################################
# Format (das liefert die KI mit der Anleitung aus pruefungen_ki.txt):
#   {"semester": "2026W" (optional), "lvs": [{"name": "Biomechanik", "termine": [
#       {"datum": "2027-01-29", "zeit": "09:00", "ende": "09:45", "ort": "Schuhmeister", "angemeldet": false}]}]}

_TYPEN = {"vo", "ue", "vu", "vs", "se", "ps", "ks", "ku", "ex", "lv", "pr", "ko", "pv", "sl", "pk"}


def lies_import(text: str) -> dict:
    """JSON aus einer KI-Antwort holen, auch wenn drumherum Text oder ```json steht."""
    import json
    anfang, ende = text.find("{"), text.rfind("}")
    if anfang < 0 or ende < anfang:
        raise ValueError("Kein Import-Text gefunden")
    d = json.loads(text[anfang:ende + 1])
    if not isinstance(d, dict) or not isinstance(d.get("lvs"), list):
        raise ValueError("Kein Import-Text gefunden")
    return d


def _vergleich(name: str) -> str:
    """Name zum Vergleichen: klein, ohne LV-Typ (VO, UE …), LV-Nummer und Satzzeichen."""
    woerter = "".join(c if c.isalnum() else " " for c in name.lower()).split()
    woerter = [w for w in woerter if w not in _TYPEN and not any(z.isdigit() for z in w)]
    return " ".join(woerter)


def _passende_lv(lvs: list, name: str) -> dict | None:
    soll = _vergleich(name)
    if not soll:
        return None
    for lv in lvs:
        if _vergleich(lv["name"]) == soll:
            return lv
    treffer = [lv for lv in lvs if len(min(_vergleich(lv["name"]), soll, key=len)) >= 4
               and (_vergleich(lv["name"]) in soll or soll in _vergleich(lv["name"]))]
    return treffer[0] if len(treffer) == 1 else None   # "Biomechanik" ~ "VO Biomechanik des Sports", nur eindeutig


def _uhrzeit(s) -> str:
    s = str(s or "").strip().replace(".", ":")
    try:
        h, m = s.split(":")[:2]
        return f"{int(h):02d}:{int(m[:2]):02d}"
    except ValueError:
        return ""


def importieren(d: dict, roh: dict, sem: str) -> list[dict]:
    """Traegt die Termine in d ein (fehlende LVs werden angelegt) und gibt zurueck, was sich geaendert hat.
    Schon vorhandene Termine (gleicher Tag, gleiche Uhrzeit) kommen nicht doppelt.
    "angemeldet": true macht den Termin fix, wie Choose → Confirm."""
    ziel = str(roh.get("semester") or "").strip() or sem
    if not (len(ziel) == 5 and ziel[:4].isdigit() and ziel[4] in "SW"):
        ziel = sem_von_datum(dt.date.today())
    plan = []
    for x in roh["lvs"]:
        if not isinstance(x, dict):
            continue
        name = str(x.get("name") or "").strip()[:120]
        if not name:
            continue
        lv = _passende_lv([l for l in d["lvs"] if l["sem"] == ziel], name)
        neu_lv = lv is None
        if neu_lv:
            lv = {"id": _neue_id(), "name": name, "sem": ziel, "decks": [], "status": None,
                  "termine": [], "fix": None, "weiter": None}
        neue, fix = [], None
        for t in x.get("termine") or []:
            try:
                datum = dt.date.fromisoformat(str(t.get("datum"))[:10]).isoformat()
            except (AttributeError, TypeError, ValueError):
                continue
            zeit, ende = _uhrzeit(t.get("zeit")), _uhrzeit(t.get("ende"))
            notiz = " · ".join(s for s in (f"until {ende}" if ende else "", str(t.get("ort") or "").strip()) if s)[:80]
            da = next((v for v in lv["termine"]
                       if v["datum"] == datum and (v["zeit"] == zeit or not v["zeit"] or not zeit)), None)
            if da is None:
                da = {"id": _neue_id(), "datum": datum, "zeit": zeit, "notiz": notiz}
                lv["termine"].append(da)
                neue.append({"datum": datum, "zeit": zeit})
            else:
                da["zeit"] = da["zeit"] or zeit
                da["notiz"] = da["notiz"] or notiz
            if t.get("angemeldet") is True and lv["fix"] != da["id"]:
                lv["fix"] = da["id"]
                fix = datum
        if neu_lv and not lv["termine"]:
            continue
        if neu_lv:
            d["lvs"].append(lv)
        if neu_lv or neue or fix:
            plan.append({"name": lv["name"], "neu": neu_lv, "termine": sorted(neue, key=lambda t: (t["datum"], t["zeit"])), "fix": fix})
    return plan


# Fuer die Oberflaeche
##########################################################################


def naechste_pruefung(d: dict, heute: dt.date) -> dict | None:
    """Der naechste fix gewaehlte Termin einer noch offenen LV, ab heute."""
    beste = None
    for lv in d["lvs"]:
        if lv["status"] or not lv["fix"]:
            continue
        t = next((t for t in lv["termine"] if t["id"] == lv["fix"]), None)
        if not t:
            continue
        tag = dt.date.fromisoformat(t["datum"])
        if tag < heute:
            continue
        schluessel = (tag, t["zeit"] or "99")
        if beste is None or schluessel < beste[0]:
            beste = (schluessel, {"lv": lv["id"], "name": lv["name"], "datum": t["datum"], "zeit": t["zeit"],
                                  "tage": (tag - heute).days})
    return beste[1] if beste else None


def daten(col, heute: dt.date, sichtbar: list[int]) -> dict:
    """Alles, was der Semester-Bereich zum Zeichnen braucht."""
    d = lies(col)
    jetzt = sem_von_datum(heute)
    sems = {jetzt, sem_weiter(jetzt), sem_weiter(jetzt, 2)} | {lv["sem"] for lv in d["lvs"]}
    erstes, letztes = min(sems, key=_schluessel), max(sems, key=_schluessel)
    reihe, s = [], erstes
    while True:
        reihe.append(s)
        if s == letztes:
            break
        s = sem_weiter(s)
    gebraucht = set(sichtbar) | {i for lv in d["lvs"] for i in lv["decks"]}
    namen = {}
    for did in gebraucht:
        deck = col.decks.get(did, default=False)
        if deck:
            namen[str(did)] = deck["name"].replace("::", " › ")
    status = deckliste.lies(col)["status"]
    return {
        "heute": heute.isoformat(),
        "jetzt": jetzt,
        "sems": [{"key": s, "name": sem_name(s)} for s in reihe],
        "lvs": d["lvs"],
        "sichtbar": [i for i in sichtbar if str(i) in namen],
        "decknamen": namen,
        "deckstatus": status,
        "naechste": naechste_pruefung(d, heute),
        "kalenderZu": bool(col.get_config(KALENDER_ZU, default=False)),
    }
