#!/usr/bin/env python3
"""Collecte de prospects loueurs sur une zone donnee.

Sert a preparer une campagne d'appels en apport d'affaires : qui loue du
materiel autour de moi, comment le joindre, et lesquels ont une presence en
ligne assez faible pour qu'un apporteur leur soit utile.

Les donnees viennent d'OpenStreetMap (ODbL). L'option --enrich consulte en
plus la page d'accueil publique de chaque loueur, si robots.txt l'autorise.
"""

from __future__ import annotations

import argparse
import sys
import time
from pathlib import Path

import requests

from loueurs.area import Bbox, ZoneIntrouvable, resoudre_zone
from loueurs.enrich import USER_AGENT, analyser_site
from loueurs.export import ecrire_csv, ecrire_json, resume, trier
from loueurs.model import Loueur, depuis_element_osm
from loueurs.overpass import MIROIRS, OverpassIndisponible, PRESETS, construire_requete, interroger


def analyser_arguments(argv: list[str] | None = None) -> argparse.Namespace:
    analyseur = argparse.ArgumentParser(
        prog="collect.py",
        description="Construit une liste d'appels de loueurs a partir d'OpenStreetMap.",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog=(
            "Exemples :\n"
            "  ./collect.py --zone Finistere --out data/finistere\n"
            "  ./collect.py --zone Quimper --preset agricole --enrich --out data/quimper\n"
            "  ./collect.py --bbox 47.9,-4.2,48.1,-4.0 --preset all --out data/local\n"
        ),
    )
    cible = analyseur.add_mutually_exclusive_group(required=True)
    cible.add_argument("--zone", help="Nom de la zone : commune, departement, region")
    cible.add_argument("--bbox", help="Boite englobante sud,ouest,nord,est")

    analyseur.add_argument("--preset", default="location", choices=sorted(PRESETS),
                           help="Types de commerces recherches (defaut : location)")
    analyseur.add_argument("--out", default="data/loueurs",
                           help="Prefixe des fichiers produits (defaut : data/loueurs)")
    analyseur.add_argument("--enrich", action="store_true",
                           help="Consulter la page d'accueil de chaque loueur")
    analyseur.add_argument("--max-enrich", type=int, default=200,
                           help="Nombre maximum de sites consultes (defaut : 200)")
    analyseur.add_argument("--sleep", type=float, default=1.0,
                           help="Pause entre deux sites, en secondes (defaut : 1.0)")
    analyseur.add_argument("--min-score", type=int, default=None,
                           help="Ne garder que les prospects au-dessus de ce score")
    analyseur.add_argument("--sans-enseignes", action="store_true",
                           help="Exclure les enseignes nationales")
    analyseur.add_argument("--overpass-url", action="append", default=None,
                           help="Miroir Overpass a utiliser (repetable)")
    analyseur.add_argument("--cache-dir", default=".cache",
                           help="Dossier de cache des reponses Overpass (defaut : .cache)")
    analyseur.add_argument("--no-cache", action="store_true", help="Ignorer le cache")
    return analyseur.parse_args(argv)


def collecter(bbox: Bbox, preset: str, miroirs, cache_dir: Path | None) -> list[Loueur]:
    """Interroge Overpass et transforme la reponse en fiches."""
    requete = construire_requete(bbox, preset)
    donnees = interroger(requete, miroirs=miroirs, cache_dir=cache_dir)

    loueurs: list[Loueur] = []
    vus: set[tuple[str, int]] = set()
    for element in donnees.get("elements", []):
        fiche = depuis_element_osm(element)
        if fiche is None:
            continue
        cle = (fiche.osm_type, fiche.osm_id)
        if cle in vus:
            continue
        vus.add(cle)
        loueurs.append(fiche)
    return loueurs


def enrichir(loueurs: list[Loueur], maximum: int, pause: float) -> None:
    """Complete les fiches ayant un site web, dans l'ordre de priorite."""
    session = requests.Session()
    session.headers.update({"User-Agent": USER_AGENT})

    candidats = [l for l in trier(loueurs) if l.site_web][:maximum]
    total = len(candidats)
    if not total:
        print("  aucun site web a consulter")
        return

    print(f"  {total} sites a consulter")
    for index, loueur in enumerate(candidats, start=1):
        resultat = analyser_site(loueur.site_web, session=session)
        loueur.materiel_detecte = resultat["materiel_detecte"]
        loueur.reservation_en_ligne = resultat["reservation_en_ligne"]
        loueur.enrichissement = resultat["statut"]
        if resultat["email"] and not loueur.email:
            loueur.email = resultat["email"]
        print(f"  [{index}/{total}] {loueur.nom} : {resultat['statut']}")
        if index < total:
            time.sleep(pause)


def main(argv: list[str] | None = None) -> int:
    args = analyser_arguments(argv)

    # 1. Determiner la zone
    if args.zone:
        try:
            bbox, libelle = resoudre_zone(args.zone)
        except (ZoneIntrouvable, requests.RequestException) as erreur:
            print(f"Zone introuvable : {erreur}", file=sys.stderr)
            return 2
    else:
        try:
            bbox, libelle = Bbox.depuis_texte(args.bbox), args.bbox
        except ValueError as erreur:
            print(f"Boite englobante invalide : {erreur}", file=sys.stderr)
            return 2
    print(f"Zone : {libelle}\n  boite : {bbox}\n  preselection : {args.preset}")

    # 2. Collecter
    miroirs = tuple(args.overpass_url) if args.overpass_url else MIROIRS
    cache_dir = None if args.no_cache else Path(args.cache_dir)
    try:
        loueurs = collecter(bbox, args.preset, miroirs, cache_dir)
    except OverpassIndisponible as erreur:
        print(f"\n{erreur}\n\nReessayez plus tard ou passez un miroir avec --overpass-url.",
              file=sys.stderr)
        return 3
    print(f"  {len(loueurs)} points nommes recuperes")

    # 3. Filtrer
    if args.sans_enseignes:
        avant = len(loueurs)
        loueurs = [l for l in loueurs if not l.enseigne_nationale]
        print(f"  {avant - len(loueurs)} enseignes nationales ecartees")

    # 4. Enrichir
    if args.enrich:
        print("Consultation des sites web")
        enrichir(loueurs, args.max_enrich, args.sleep)

    # 5. Filtrer sur le score (apres enrichissement, qui le fait bouger)
    if args.min_score is not None:
        avant = len(loueurs)
        loueurs = [l for l in loueurs if l.score() >= args.min_score]
        print(f"  {avant - len(loueurs)} prospects sous le score {args.min_score} ecartes")

    # 6. Ecrire
    loueurs = trier(loueurs)
    prefixe = Path(args.out)
    chemin_csv = prefixe.with_suffix(".csv")
    chemin_json = prefixe.with_suffix(".json")
    ecrire_csv(loueurs, chemin_csv)
    ecrire_json(loueurs, chemin_json, meta={
        "zone": libelle,
        "bbox": str(bbox),
        "preset": args.preset,
        "enrichi": args.enrich,
    })

    print("\n" + resume(loueurs))
    print(f"\nEcrit :\n  {chemin_csv}\n  {chemin_json}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
