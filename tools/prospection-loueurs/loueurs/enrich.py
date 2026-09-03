"""Enrichissement d'une fiche a partir du site public du loueur.

On consulte uniquement la page d'accueil, comme le ferait un visiteur, et
seulement si robots.txt l'autorise. Objectif : savoir quel materiel la maison
propose et si elle sait deja prendre une reservation en ligne. Rien n'est
republie, ces informations servent a preparer un appel.
"""

from __future__ import annotations

import re
import urllib.robotparser
from urllib.parse import urljoin, urlparse

import requests

USER_AGENT = "prospection-loueurs/0.1 (outil interne de prospection)"
TAILLE_MAX = 1_500_000  # octets lus par page, au-dela on tronque

# Familles de materiel. Les familles a panier eleve sont celles ou une
# commission d'apporteur d'affaires peut reellement se financer.
LEXIQUE: dict[str, tuple[str, ...]] = {
    "agricole": (
        "tracteur", "epandeur", "telescopique", "girobroyeur", "semoir",
        "presse a balles", "benne agricole", "remorque agricole", "desileuse",
    ),
    "btp": (
        "mini-pelle", "minipelle", "nacelle", "echafaudage", "betonniere",
        "marteau-piqueur", "compacteur", "dumper", "chariot elevateur",
        "groupe electrogene", "pelleteuse", "chargeuse", "brise-beton",
    ),
    "nettoyage": (
        "nettoyeur haute pression", "karcher", "hydrocureur", "autolaveuse",
        "aspirateur industriel", "nettoyeur vapeur", "monobrosse",
    ),
    "espaces_verts": (
        "tondeuse", "debroussailleuse", "tronconneuse", "broyeur",
        "motoculteur", "scarificateur", "taille-haie", "fendeuse",
    ),
    "transport": (
        "remorque", "porte-voiture", "utilitaire", "fourgon", "camion benne",
        "hayon", "vehicule de demenagement", "monte-meuble",
    ),
    "loisirs": (
        "caravane", "camping-car", "van amenage", "bateau", "jet-ski",
        "fourgon amenage",
    ),
    "evenementiel": (
        "chapiteau", "barnum", "tente de reception", "podium", "sonorisation",
        "mobilier de reception",
    ),
}

FAMILLES_PANIER_ELEVE = {"agricole", "btp", "transport", "loisirs", "evenementiel"}

_RESERVATION = (
    "reserver en ligne", "reservation en ligne", "louer en ligne",
    "ajouter au panier", "reservez en ligne", "devis en ligne",
    "verifier la disponibilite", "disponibilites en ligne",
)

_RE_SCRIPT = re.compile(r"<(script|style|noscript)\b.*?</\1>", re.IGNORECASE | re.DOTALL)
_RE_BALISE = re.compile(r"<[^>]+>")
_RE_ESPACES = re.compile(r"\s+")
_RE_EMAIL = re.compile(r"[\w.+-]+@[\w-]+\.[\w.]{2,}")

_ACCENTS = str.maketrans("àâäéèêëîïôöùûüç", "aaaeeeeiioouuuc")


def normaliser(texte: str) -> str:
    """Minuscules, sans accents, espaces reduits : pour la recherche de mots-cles."""
    return _RE_ESPACES.sub(" ", texte.lower().translate(_ACCENTS))


def html_vers_texte(html: str) -> str:
    sans_script = _RE_SCRIPT.sub(" ", html)
    return _RE_ESPACES.sub(" ", _RE_BALISE.sub(" ", sans_script))


def verifier_robots(url: str, session: requests.Session) -> str:
    """Consulte robots.txt.

    Renvoie "autorise", "interdit" ou "injoignable". On distingue le refus
    explicite de la panne reseau : ce n'est pas le meme diagnostic quand on
    relit la liste d'appels.
    """
    try:
        decoupe = urlparse(url)
        base = f"{decoupe.scheme}://{decoupe.netloc}"
        reponse = session.get(urljoin(base, "/robots.txt"), timeout=10,
                              headers={"User-Agent": USER_AGENT})
    except requests.RequestException:
        return "injoignable"

    if reponse.status_code >= 400:
        return "autorise"  # pas de robots.txt publie : acces libre
    parseur = urllib.robotparser.RobotFileParser()
    parseur.parse(reponse.text.splitlines())
    return "autorise" if parseur.can_fetch(USER_AGENT, url) else "interdit"


def analyser_site(
    url: str,
    session: requests.Session | None = None,
    timeout: int = 15,
) -> dict:
    """Consulte la page d'accueil et en deduit materiel, email et reservation.

    Renvoie toujours un dictionnaire ; la cle 'statut' dit ce qui s'est passe.
    """
    session = session or requests.Session()
    resultat: dict = {
        "materiel_detecte": [],
        "reservation_en_ligne": None,
        "email": None,
        "statut": "",
    }

    if not url:
        resultat["statut"] = "pas de site"
        return resultat
    if not urlparse(url).scheme:
        url = "https://" + url

    verdict = verifier_robots(url, session)
    if verdict == "interdit":
        resultat["statut"] = "robots.txt interdit la consultation"
        return resultat
    if verdict == "injoignable":
        resultat["statut"] = "site injoignable (robots.txt inaccessible)"
        return resultat

    try:
        reponse = session.get(url, timeout=timeout, headers={"User-Agent": USER_AGENT},
                              stream=True)
        reponse.raise_for_status()
        contenu = reponse.raw.read(TAILLE_MAX, decode_content=True)
        html = contenu.decode(reponse.encoding or "utf-8", errors="replace")
    except requests.RequestException as erreur:
        resultat["statut"] = f"site injoignable ({type(erreur).__name__})"
        return resultat

    texte = normaliser(html_vers_texte(html))

    trouves: list[str] = []
    for famille, mots in LEXIQUE.items():
        for mot in mots:
            if normaliser(mot) in texte:
                trouves.append(f"{famille}:{mot}")
    resultat["materiel_detecte"] = trouves
    resultat["reservation_en_ligne"] = any(normaliser(m) in texte for m in _RESERVATION)

    emails = [e for e in _RE_EMAIL.findall(html) if not e.lower().endswith((".png", ".jpg", ".gif"))]
    resultat["email"] = emails[0] if emails else None
    resultat["statut"] = "ok"
    return resultat


def familles(materiel: list[str]) -> set[str]:
    """Familles de materiel presentes dans une liste de detections."""
    return {m.split(":", 1)[0] for m in materiel}
