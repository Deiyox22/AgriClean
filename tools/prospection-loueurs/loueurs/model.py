"""Fiche loueur : normalisation, classification et score de priorite."""

from __future__ import annotations

import re
from dataclasses import asdict, dataclass, field

# Types de commerce susceptibles de louer du materiel, par tag OSM.
CATEGORIES: dict[tuple[str, str], str] = {
    ("shop", "rental"): "loueur",
    ("amenity", "car_rental"): "loueur_vehicule",
    ("amenity", "motorcycle_rental"): "loueur_vehicule",
    ("amenity", "boat_rental"): "nautisme",
    ("shop", "agrarian"): "agricole",
    ("craft", "agricultural_engines"): "agricole",
    ("shop", "caravan"): "caravaning",
    ("shop", "trade"): "negoce",
    ("shop", "doityourself"): "bricolage",
    ("shop", "hardware"): "bricolage",
    ("shop", "garden_centre"): "jardinerie",
}

# Categories a panier eleve : une commission y est economiquement viable.
CATEGORIES_PANIER_ELEVE = {"agricole", "caravaning", "nautisme", "negoce", "loueur_vehicule"}

# Enseignes nationales : beaucoup plus dur a signer en direct qu'un independant.
ENSEIGNES = (
    "kiloutou", "loxam", "salti", "newloc", "boels", "cramo", "algeco",
    "leroy merlin", "castorama", "brico depot", "bricomarche", "bricorama",
    "mr bricolage", "weldom", "point p", "gedimat", "tout faire", "bigmat",
    "gamm vert", "point vert", "magasin vert", "espace emeraude",
    "hertz", "europcar", "avis", "ada", "rent a car", "ucar", "sixt",
)

# "Loc'" en prefixe est un motif de nom tres courant chez les loueurs francais.
_RE_LOCATION = re.compile(r"\b(locations?|loueur|louez|rental|loc[.'])", re.IGNORECASE)


def departement(code_postal: str | None) -> str | None:
    """Numero de departement francais deduit du code postal."""
    if not code_postal:
        return None
    cp = code_postal.strip().replace(" ", "")
    if not re.fullmatch(r"\d{5}", cp):
        return None
    if cp.startswith("97") or cp.startswith("98"):
        return cp[:3]
    if cp.startswith("20"):  # Corse : 20xxx couvre 2A et 2B
        return "2A" if int(cp) < 20200 else "2B"
    return cp[:2]


def classifier(tags: dict[str, str]) -> str:
    """Categorie metier deduite des tags OSM."""
    for (cle, valeur), categorie in CATEGORIES.items():
        if tags.get(cle) == valeur:
            return categorie
    # Un point portant un tag rental=* loue par definition, meme quand son
    # type de commerce n'est pas renseigne dans OSM.
    if tags.get("rental") or _RE_LOCATION.search(tags.get("name", "")):
        return "loueur"
    return "autre"


def indices_location(tags: dict[str, str]) -> list[str]:
    """Raisons de penser que ce point loue effectivement du materiel."""
    indices: list[str] = []
    if tags.get("shop") == "rental":
        indices.append("tag shop=rental")
    for cle in ("amenity",):
        valeur = tags.get(cle, "")
        if valeur.endswith("_rental"):
            indices.append(f"tag {cle}={valeur}")
    if tags.get("rental"):
        indices.append(f"tag rental={tags['rental']}")
    if "rental" in tags.get("service", ""):
        indices.append("tag service=rental")
    if _RE_LOCATION.search(tags.get("name", "")):
        indices.append("nom commercial")
    return indices


def est_enseigne(nom: str | None, marque: str | None = None) -> bool:
    """Vrai si le point appartient a une enseigne nationale connue."""
    cible = f"{nom or ''} {marque or ''}".lower()
    cible = cible.replace("é", "e").replace("è", "e").replace("ô", "o")
    return any(enseigne in cible for enseigne in ENSEIGNES)


@dataclass
class Loueur:
    """Un prospect loueur, tel qu'on l'appellera au telephone."""

    osm_type: str
    osm_id: int
    nom: str
    categorie: str = "autre"
    indices_location: list[str] = field(default_factory=list)
    enseigne_nationale: bool = False
    adresse: str | None = None
    code_postal: str | None = None
    commune: str | None = None
    departement: str | None = None
    telephone: str | None = None
    email: str | None = None
    site_web: str | None = None
    horaires: str | None = None
    lat: float | None = None
    lon: float | None = None
    # Rempli par l'etape d'enrichissement (--enrich).
    materiel_detecte: list[str] = field(default_factory=list)
    reservation_en_ligne: bool | None = None
    enrichissement: str | None = None
    # Colonne de travail, a remplir a la main pendant la prospection.
    statut: str = "a_contacter"

    @property
    def url_osm(self) -> str:
        return f"https://www.openstreetmap.org/{self.osm_type}/{self.osm_id}"

    def score(self) -> int:
        """Priorite d'appel. Plus c'est haut, plus le prospect est interessant.

        Le partenaire ideal pour de l'apport d'affaires a du materiel reel et
        une presence en ligne faible : c'est la ou l'on apporte quelque chose.
        """
        points = 0
        if self.indices_location:
            points += 3
        if self.categorie in CATEGORIES_PANIER_ELEVE:
            points += 2
        if self.telephone:
            points += 1
        if not self.site_web:
            points += 3
        elif self.reservation_en_ligne is False:
            points += 2
        elif self.reservation_en_ligne is True:
            points -= 1
        if self.enseigne_nationale:
            points -= 3
        if self.materiel_detecte:
            points += 1
        return points

    def to_dict(self) -> dict:
        donnees = asdict(self)
        donnees["url_osm"] = self.url_osm
        donnees["score"] = self.score()
        return donnees


def depuis_element_osm(element: dict) -> Loueur | None:
    """Construit une fiche a partir d'un element Overpass. None si inexploitable."""
    tags = element.get("tags") or {}
    nom = tags.get("name") or tags.get("operator") or tags.get("brand")
    if not nom:
        return None  # sans nom, impossible d'appeler qui que ce soit

    centre = element.get("center") or {}
    code_postal = tags.get("addr:postcode")
    rue = " ".join(filter(None, (tags.get("addr:housenumber"), tags.get("addr:street"))))

    return Loueur(
        osm_type=element.get("type", "node"),
        osm_id=element.get("id", 0),
        nom=nom.strip(),
        categorie=classifier(tags),
        indices_location=indices_location(tags),
        enseigne_nationale=est_enseigne(nom, tags.get("brand")),
        adresse=rue or None,
        code_postal=code_postal,
        commune=tags.get("addr:city"),
        departement=departement(code_postal),
        telephone=tags.get("phone") or tags.get("contact:phone"),
        email=tags.get("email") or tags.get("contact:email"),
        site_web=tags.get("website") or tags.get("contact:website"),
        horaires=tags.get("opening_hours"),
        lat=element.get("lat", centre.get("lat")),
        lon=element.get("lon", centre.get("lon")),
    )
