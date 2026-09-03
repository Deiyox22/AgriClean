"""Ecriture des resultats en CSV (pour appeler) et JSON (pour retraiter)."""

from __future__ import annotations

import csv
import json
from pathlib import Path

from .model import Loueur

# Ordre pense pour la prospection : on lit de gauche a droite en telephonant.
COLONNES = [
    "score", "statut", "nom", "categorie", "telephone", "commune",
    "code_postal", "departement", "site_web", "email", "materiel_detecte",
    "reservation_en_ligne", "enseigne_nationale", "indices_location",
    "adresse", "horaires", "enrichissement", "url_osm", "lat", "lon",
]


def _aplatir(valeur):
    if isinstance(valeur, list):
        return " | ".join(str(v) for v in valeur)
    if isinstance(valeur, bool):
        return "oui" if valeur else "non"
    return "" if valeur is None else valeur


def trier(loueurs: list[Loueur]) -> list[Loueur]:
    """Meilleurs prospects en premier, puis par commune pour grouper les appels."""
    return sorted(loueurs, key=lambda l: (-l.score(), l.commune or "", l.nom))


def ecrire_csv(loueurs: list[Loueur], chemin: Path) -> None:
    chemin.parent.mkdir(parents=True, exist_ok=True)
    # utf-8-sig : Excel ouvre le fichier avec les accents corrects.
    with chemin.open("w", encoding="utf-8-sig", newline="") as fichier:
        redacteur = csv.DictWriter(fichier, fieldnames=COLONNES, extrasaction="ignore")
        redacteur.writeheader()
        for loueur in loueurs:
            donnees = loueur.to_dict()
            redacteur.writerow({c: _aplatir(donnees.get(c)) for c in COLONNES})


def ecrire_json(loueurs: list[Loueur], chemin: Path, meta: dict | None = None) -> None:
    chemin.parent.mkdir(parents=True, exist_ok=True)
    charge = {
        "meta": meta or {},
        "source": "OpenStreetMap contributors, ODbL 1.0 (https://osm.org/copyright)",
        "loueurs": [l.to_dict() for l in loueurs],
    }
    chemin.write_text(json.dumps(charge, ensure_ascii=False, indent=2), encoding="utf-8")


def resume(loueurs: list[Loueur]) -> str:
    """Recapitulatif texte affiche en fin de collecte."""
    if not loueurs:
        return "Aucun prospect trouve."

    par_categorie: dict[str, int] = {}
    for loueur in loueurs:
        par_categorie[loueur.categorie] = par_categorie.get(loueur.categorie, 0) + 1

    avec_tel = sum(1 for l in loueurs if l.telephone)
    sans_site = sum(1 for l in loueurs if not l.site_web)
    independants = sum(1 for l in loueurs if not l.enseigne_nationale)

    lignes = [
        f"{len(loueurs)} prospects retenus",
        f"  avec telephone      : {avec_tel}",
        f"  sans site web       : {sans_site}",
        f"  independants        : {independants}",
        "  par categorie       : " + ", ".join(
            f"{cat} {nb}" for cat, nb in sorted(par_categorie.items(), key=lambda x: -x[1])
        ),
    ]
    return "\n".join(lignes)
