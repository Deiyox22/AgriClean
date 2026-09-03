"""Resolution d'un nom de zone en boite englobante, via Nominatim."""

from __future__ import annotations

import time
from dataclasses import dataclass

import requests

NOMINATIM_URL = "https://nominatim.openstreetmap.org/search"
USER_AGENT = "prospection-loueurs/0.1 (outil interne de prospection)"


class ZoneIntrouvable(RuntimeError):
    pass


@dataclass(frozen=True)
class Bbox:
    """Boite englobante, dans l'ordre attendu par Overpass : sud, ouest, nord, est."""

    sud: float
    ouest: float
    nord: float
    est: float

    def __str__(self) -> str:
        return f"{self.sud},{self.ouest},{self.nord},{self.est}"

    @classmethod
    def depuis_texte(cls, texte: str) -> "Bbox":
        morceaux = [m.strip() for m in texte.split(",")]
        if len(morceaux) != 4:
            raise ValueError("Format attendu : sud,ouest,nord,est")
        sud, ouest, nord, est = (float(m) for m in morceaux)
        if sud >= nord or ouest >= est:
            raise ValueError("Boite invalide : il faut sud < nord et ouest < est")
        return cls(sud, ouest, nord, est)


def resoudre_zone(nom: str, session: requests.Session | None = None) -> tuple[Bbox, str]:
    """Cherche une zone par son nom. Renvoie sa boite englobante et son libelle complet."""
    session = session or requests.Session()
    reponse = session.get(
        NOMINATIM_URL,
        params={"q": nom, "format": "jsonv2", "limit": 1, "polygon_bbox": 1},
        headers={"User-Agent": USER_AGENT},
        timeout=30,
    )
    reponse.raise_for_status()
    resultats = reponse.json()
    if not resultats:
        raise ZoneIntrouvable(f"Aucune zone trouvee pour : {nom}")

    premier = resultats[0]
    sud, nord, ouest, est = (float(v) for v in premier["boundingbox"])
    time.sleep(1)  # Nominatim : une requete par seconde maximum
    return Bbox(sud, ouest, nord, est), premier.get("display_name", nom)
