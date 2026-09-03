"""Construction et execution des requetes Overpass."""

from __future__ import annotations

import hashlib
import json
import time
from pathlib import Path

import requests

from .area import Bbox

MIROIRS = (
    "https://overpass-api.de/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
    "https://overpass.private.coffee/api/interpreter",
    "https://overpass.osm.ch/api/interpreter",
)

USER_AGENT = "prospection-loueurs/0.1 (outil interne de prospection)"

# Selecteurs communs a toutes les preselections : tout ce qui prouve une
# activite de location, quel que soit le type de commerce.
_LOCATION = [
    '["shop"="rental"]',
    '["amenity"="car_rental"]',
    '["amenity"="motorcycle_rental"]',
    '["rental"]',
    '["name"~"location|loueur|louez|rental|loc[\'.]",i]',
]

PRESETS: dict[str, list[str]] = {
    # Uniquement les points ou la location est averee. Peu de bruit.
    "location": _LOCATION,
    # Concessionnaires et fournisseurs agricoles : flottes de demonstration
    # et de location, tres peu numerisees.
    "agricole": _LOCATION + [
        '["shop"="agrarian"]',
        '["craft"="agricultural_engines"]',
    ],
    # Negoce de materiaux et grandes surfaces de bricolage : comptoirs de
    # location existants, reservation en ligne souvent mediocre.
    "btp": _LOCATION + [
        '["shop"="trade"]',
        '["shop"="doityourself"]',
        '["shop"="hardware"]',
    ],
    # Panier eleve : caravanes, camping-cars, bateaux.
    "loisirs": _LOCATION + [
        '["shop"="caravan"]',
        '["amenity"="boat_rental"]',
    ],
}
PRESETS["all"] = sorted({s for liste in PRESETS.values() for s in liste} | {
    '["shop"="garden_centre"]',
})


class OverpassIndisponible(RuntimeError):
    pass


def construire_requete(bbox: Bbox, preset: str = "location", timeout: int = 180) -> str:
    """Assemble la requete Overpass QL pour une zone et une preselection."""
    if preset not in PRESETS:
        raise ValueError(f"Preselection inconnue : {preset}. Au choix : {', '.join(sorted(PRESETS))}")
    corps = "\n".join(f"  nwr{selecteur}({bbox});" for selecteur in PRESETS[preset])
    return f"[out:json][timeout:{timeout}];\n(\n{corps}\n);\nout center tags;"


def _chemin_cache(dossier: Path, requete: str) -> Path:
    empreinte = hashlib.sha256(requete.encode("utf-8")).hexdigest()[:16]
    return dossier / f"overpass_{empreinte}.json"


def interroger(
    requete: str,
    miroirs: tuple[str, ...] = MIROIRS,
    cache_dir: Path | None = None,
    timeout: int = 240,
    journal=print,
) -> dict:
    """Execute la requete, en essayant chaque miroir jusqu'au premier qui repond."""
    if cache_dir:
        cache_dir.mkdir(parents=True, exist_ok=True)
        cache = _chemin_cache(cache_dir, requete)
        if cache.exists():
            journal(f"  cache : reutilisation de {cache.name}")
            return json.loads(cache.read_text(encoding="utf-8"))

    erreurs: list[str] = []
    for index, url in enumerate(miroirs):
        try:
            journal(f"  interrogation de {url}")
            reponse = requests.post(
                url,
                data={"data": requete},
                headers={"User-Agent": USER_AGENT},
                timeout=timeout,
            )
            reponse.raise_for_status()
            donnees = reponse.json()
        except Exception as erreur:  # reseau, HTTP, JSON : on passe au miroir suivant
            erreurs.append(f"{url} : {type(erreur).__name__} {erreur}")
            journal(f"  echec ({type(erreur).__name__}), miroir suivant")
            if index < len(miroirs) - 1:
                time.sleep(2)
            continue

        if cache_dir:
            _chemin_cache(cache_dir, requete).write_text(
                json.dumps(donnees, ensure_ascii=False), encoding="utf-8"
            )
        return donnees

    raise OverpassIndisponible(
        "Aucun miroir Overpass n'a repondu.\n" + "\n".join(f"  - {e}" for e in erreurs)
    )
