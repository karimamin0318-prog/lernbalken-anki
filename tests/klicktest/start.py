"""Klicktest im echten Anki: Semester-Plan, Rechtsklick Passed/Failed, Auge neben dem Zahnrad, Deckliste mittig.

Legt ein getrenntes Test-Anki an (eigener Ordner im Temp-Verzeichnis, eigenes Profil, Kopie des Add-ons ohne
meta.json), laesst das Pruef-Add-on alles durchklicken und prueft danach das Protokoll. Die eigene Sammlung und
die eigenen Einstellungen bleiben unberuehrt, auch wenn das normale Anki gerade offen ist.

Ausfuehren mit Ankis eigenem Python:

    "%LOCALAPPDATA%\\AnkiProgramFiles\\.venv\\Scripts\\python.exe" tests\\klicktest\\start.py

Am Ende steht OK oder FEHLER, die Bildschirmfotos liegen im angezeigten Ordner "ergebnis".
"""

from __future__ import annotations

import json
import os
import shutil
import subprocess
import sys
import tempfile

HIER = os.path.dirname(os.path.abspath(__file__))
ADDON = os.path.join(HIER, "..", "..", "lernbalken_anki")
BASIS = os.path.join(tempfile.gettempdir(), "lernbalken-klicktest", "anki")
ERGEBNIS = os.path.join(os.path.dirname(BASIS), "ergebnis")


def aufbauen() -> None:
    if os.path.exists(os.path.dirname(BASIS)):
        shutil.rmtree(os.path.dirname(BASIS))
    os.makedirs(BASIS)
    from aqt import profiles
    from aqt.profiles import ProfileManager
    pm = ProfileManager(profiles.ProfileManager.get_created_base_folder(BASIS))
    pm.setupMeta()
    pm.meta["firstRun"] = False
    pm.create("Test")
    pm.load("Test")
    pm.save()
    import anki.collection  # noqa: F401  (zuerst laden, sonst Import-Kreis in anki.decks)
    from anki.collection import Collection
    os.makedirs(os.path.join(BASIS, "Test"), exist_ok=True)
    col = Collection(os.path.join(BASIS, "Test", "collection.anki2"))
    m = col.models.by_name("Basic")
    for deck, n in (("Statistik", 12), ("Anatomie", 30), ("Biomechanik::Teil 1", 8), ("Sportgeschichte", 15)):
        did = col.decks.id(deck)
        for i in range(n):
            x = col.new_note(m)
            x["Front"], x["Back"] = f"{deck} {i}", "a"
            col.add_note(x, did)
    col.decks.select(col.decks.id("Statistik"))
    col.close()
    ad = os.path.join(BASIS, "addons21")
    shutil.copytree(ADDON, os.path.join(ad, "lernbalken_anki"), ignore=shutil.ignore_patterns("meta.json", "__pycache__"))
    shutil.copytree(os.path.join(HIER, "pruef_addon"), os.path.join(ad, "lbpruef"), ignore=shutil.ignore_patterns("__pycache__"))


def anki_starten() -> str:
    ordner = os.path.dirname(sys.executable)
    exe = next((os.path.join(ordner, n) for n in ("anki.exe", "anki") if os.path.exists(os.path.join(ordner, n))), None)
    if not exe:
        sys.exit(f"Anki nicht neben {sys.executable} gefunden. Mit Ankis eigenem Python starten.")
    # Anderer Benutzername: sonst haengt sich der Start an ein laufendes Anki an, statt ein eigenes zu oeffnen
    env = dict(os.environ, LOGNAME="lernbalken-klicktest")
    r = subprocess.run([exe, "-b", BASIS, "-l", "en_US"], env=env, capture_output=True, text=True,
                       encoding="utf-8", errors="replace", timeout=240)
    return r.stdout + r.stderr


def pruefen(log: dict, ausgabe: str) -> list[str]:
    fehler = []

    def soll(bedingung, text):
        if not bedingung:
            fehler.append(text)

    soll(log.get("fertig"), "Durchlauf nicht bis zum Ende gekommen")
    js = [z for z in ausgabe.splitlines() if "JS error" in z]
    soll(not js, "JS-Fehler: " + " | ".join(js[:3]))
    z = log.get("zahnrad") or {}
    soll(z.get("auge") and abs(z["auge"][0] - z["zahnrad"][0]) < 1 and abs(z["auge"][1] - z["zahnrad"][1]) < 1,
         f"Auge nicht auf Hoehe des Zahnrads: {z}")
    m = log.get("mitte") or {}
    soll(m and abs(m["tabelle"] - m["fenster"]) < 2, f"Deckliste nicht mittig: {m}")
    o = log.get("ohne fixen termin") or {}
    soll([l["info"] for l in o.get("lvs", [])][:1] == ["3 dates"], f"drei Termine ohne fixen erwartet: {o.get('lvs')}")
    soll(log.get("andere termine sichtbar") == 2, "nach Confirm sollen die anderen Termine sichtbar bleiben")
    v = log.get("vorher") or {}
    soll(v.get("countdown") and v.get("countdown_farbe"), "Countdown fehlt oder ist nicht rot")
    soll([l["name"] for l in v.get("lvs", [])] == ["Statistik", "Anatomie", "Sportgeschichte"], f"LVs vorher: {v.get('lvs')}")
    k = log.get("kalender") or {}
    soll(k and "heute" in (k.get("heute") or "") and "lern" in (k.get("heute") or ""), f"Heute nicht markiert/keine Lernphase: {k}")
    soll("pruef" in (k.get("pruef") or "") and "moeglich" not in (k.get("pruef") or ""), f"Pruefung nicht rot: {k}")
    soll("lern" in (k.get("lern") or "") and "lern" not in (k.get("davor") or "x"), f"Lernphase nicht genau 14 Tage: {k}")
    soll(k.get("count") == "9days", f"Countdown im Kalender falsch: {k.get('count')}")
    soll(k.get("rechts") == 14 and k.get("tabelle") and not k.get("zu"), f"Kalender nicht rechts / ueberdeckt die Liste: {k}")
    s = log.get("kalender scrollen") or {}
    soll(s and s["runter"] != s["vorher"] and s["hoch"] != s["vorher"] and s["monate"] > 19, f"Scrollen im Kalender: {s}")
    soll((log.get("kalender nach neuladen") or {}).get("zu") is True, "eingeklappter Kalender nach Neuladen wieder offen")
    a = log.get("kalender andere termine") or {}
    soll(a and a["fix"].split()[-1:] != [] and "pruef" in a["fix"] and "andere" not in a["fix"] and "andere" in (a["andere"] or ""),
         f"Angemeldet/andere Termine im Kalender: {a}")
    soll(a.get("kommend", [])[:2] == ["Sportgeschichte", "Statistik"] and a.get("punkte", 0) >= 4, f"Liste/Punkte im Kalender: {a}")
    iv = log.get("import vorschau") or {}
    soll(iv.get("liste") == ["Sportgeschichte", "Biomechaniknew course"] and not iv.get("aus") and "3" in iv.get("knopf", ""),
         f"Import-Vorschau: {iv}")
    ni = log.get("nach import") or {}
    soll(any(l["name"] == "Biomechanik" and l["info"] == "40 d" for l in ni.get("lvs", [])), f"nach Import: {ni.get('lvs')}")
    soll(log.get("ziehen") == "zieht", "Ziehen startet nicht")
    n = log.get("nach ziehen") or {}
    soll([l["name"] for l in n.get("lvs", [])] == ["Anatomie", "Sportgeschichte", "Statistik"], f"nach Ziehen: {n.get('lvs')}")
    soll(log.get("menue") is True, "Rechtsklick-Menue erscheint nicht")
    p = log.get("passed") or {}
    statistik = next((l for l in p.get("lvs", []) if l["name"] == "Statistik"), {})
    soll(statistik.get("status") == "ok", f"Statistik nicht gruen nach Passed: {statistik}")
    soll("Statistik" not in p.get("decks", []) and "Passed (1)" in p.get("ablage", ""), "Deck nicht unter Passed abgelegt")
    soll([l["name"] for l in p.get("lvs", [])] == ["Anatomie", "Sportgeschichte", "Statistik"], "Reihenfolge nach Neuladen weg")
    soll(log.get("frage nach semester") is True, "keine Frage nach dem Semester bei Failed")
    f = log.get("failed") or {}
    anatomie = next((l for l in f.get("lvs", []) if l["name"] == "Anatomie"), {})
    soll(anatomie.get("status") == "nein" and anatomie.get("info", "").startswith("→"), f"Anatomie nach Failed: {anatomie}")
    soll("Anatomie" in f.get("decks", []), "Deck Anatomie nicht zurueck in der Liste")
    w = log.get("naechstes semester") or {}
    soll([(l["name"], l["status"]) for l in w.get("lvs", [])] == [("Anatomie", "offen")], f"naechstes Semester: {w.get('lvs')}")
    return fehler


def main() -> None:
    sys.stdout.reconfigure(errors="replace")   # Windows-Konsole kennt nicht jedes Zeichen (z. B. →)
    aufbauen()
    ausgabe = anki_starten()
    try:
        with open(os.path.join(ERGEBNIS, "log.json"), encoding="utf-8") as f:
            log = json.load(f)
    except FileNotFoundError:
        log = {}
    fehler = pruefen(log, ausgabe)
    print(f"Fotos und Protokoll: {ERGEBNIS}")
    if fehler:
        print("FEHLER")
        for t in fehler:
            print("  -", t)
        if not log:
            print(ausgabe[-2000:])
        sys.exit(1)
    print("OK: Klicktest in Ordnung")


if __name__ == "__main__":
    main()
