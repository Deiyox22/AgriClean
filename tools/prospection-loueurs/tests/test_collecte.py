"""Tests de la chaine : reponse Overpass -> fiches -> tri -> export."""

from __future__ import annotations

import csv
import json
import sys
import tempfile
import unittest
from pathlib import Path

RACINE = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(RACINE))

import requests  # noqa: E402

from loueurs.enrich import (  # noqa: E402
    analyser_site, familles, html_vers_texte, normaliser, verifier_robots,
)
from loueurs.export import COLONNES, ecrire_csv, ecrire_json, trier  # noqa: E402
from loueurs.model import departement, depuis_element_osm, est_enseigne  # noqa: E402

FIXTURE = RACINE / "tests" / "fixtures" / "overpass_bretagne.json"


def charger_fiches():
    donnees = json.loads(FIXTURE.read_text(encoding="utf-8"))
    fiches, vus = [], set()
    for element in donnees["elements"]:
        fiche = depuis_element_osm(element)
        if fiche is None:
            continue
        cle = (fiche.osm_type, fiche.osm_id)
        if cle in vus:
            continue
        vus.add(cle)
        fiches.append(fiche)
    return fiches


class TestModele(unittest.TestCase):
    def test_departement_depuis_code_postal(self):
        self.assertEqual(departement("29000"), "29")
        self.assertEqual(departement("20190"), "2A")
        self.assertEqual(departement("20600"), "2B")
        self.assertEqual(departement("97400"), "974")
        self.assertIsNone(departement("ABC"))
        self.assertIsNone(departement(None))

    def test_enseignes_nationales_reperees(self):
        self.assertTrue(est_enseigne("Kiloutou Quimper"))
        self.assertTrue(est_enseigne("Bricomarche", "Bricomarche"))
        self.assertFalse(est_enseigne("Armor Location"))

    def test_point_sans_nom_ecarte(self):
        anonyme = {"type": "node", "id": 1, "tags": {"shop": "rental"}}
        self.assertIsNone(depuis_element_osm(anonyme))

    def test_doublons_ecartes(self):
        fiches = charger_fiches()
        identifiants = [(f.osm_type, f.osm_id) for f in fiches]
        self.assertEqual(len(identifiants), len(set(identifiants)))
        self.assertEqual(len(fiches), 6)  # 8 elements, 1 doublon, 1 sans nom

    def test_classification(self):
        par_nom = {f.nom: f for f in charger_fiches()}
        self.assertEqual(par_nom["Armor Location"].categorie, "loueur")
        self.assertEqual(par_nom["Cornouaille Agri Services"].categorie, "agricole")
        self.assertEqual(par_nom["Bricomarche"].categorie, "bricolage")
        self.assertEqual(par_nom["Breizh Caravaning"].categorie, "caravaning")
        self.assertEqual(par_nom["ADA"].categorie, "loueur_vehicule")
        # Tag rental=* sans type de commerce, et prefixe "Loc'" dans le nom.
        self.assertEqual(par_nom["Loc'Ouest Remorques"].categorie, "loueur")

    def test_way_utilise_son_centre(self):
        par_nom = {f.nom: f for f in charger_fiches()}
        agri = par_nom["Cornouaille Agri Services"]
        self.assertAlmostEqual(agri.lat, 48.1113)
        self.assertAlmostEqual(agri.lon, -3.9021)
        self.assertEqual(agri.departement, "29")
        self.assertEqual(agri.telephone, "0298000002")

    def test_indices_de_location(self):
        par_nom = {f.nom: f for f in charger_fiches()}
        self.assertIn("tag shop=rental", par_nom["Armor Location"].indices_location)
        self.assertIn("nom commercial", par_nom["Armor Location"].indices_location)
        self.assertTrue(any("rental=trailer" in i
                            for i in par_nom["Loc'Ouest Remorques"].indices_location))
        self.assertEqual(par_nom["Cornouaille Agri Services"].indices_location, [])


class TestScore(unittest.TestCase):
    def test_enseigne_nationale_moins_prioritaire_qu_un_independant(self):
        par_nom = {f.nom: f for f in charger_fiches()}
        self.assertGreater(par_nom["Loc'Ouest Remorques"].score(),
                           par_nom["ADA"].score())

    def test_absence_de_site_web_remonte_le_score(self):
        par_nom = {f.nom: f for f in charger_fiches()}
        sans_site = par_nom["Loc'Ouest Remorques"]  # loue, pas de site
        avec_site = par_nom["Armor Location"]       # loue, site connu
        self.assertIsNone(sans_site.site_web)
        self.assertGreater(sans_site.score(), avec_site.score())

    def test_reservation_en_ligne_deja_en_place_baisse_le_score(self):
        fiche = {f.nom: f for f in charger_fiches()}["Armor Location"]
        fiche.reservation_en_ligne = False
        score_sans_reservation = fiche.score()
        fiche.reservation_en_ligne = True
        self.assertLess(fiche.score(), score_sans_reservation)

    def test_tri_place_le_meilleur_prospect_en_tete(self):
        classees = trier(charger_fiches())
        self.assertEqual(classees[0].nom, "Loc'Ouest Remorques")
        self.assertEqual(classees[-1].nom, "Bricomarche")


class TestExport(unittest.TestCase):
    def test_csv_complet_et_lisible(self):
        fiches = trier(charger_fiches())
        with tempfile.TemporaryDirectory() as dossier:
            chemin = Path(dossier) / "loueurs.csv"
            ecrire_csv(fiches, chemin)
            with chemin.open(encoding="utf-8-sig", newline="") as fichier:
                lignes = list(csv.DictReader(fichier))
        self.assertEqual(len(lignes), len(fiches))
        self.assertEqual(list(lignes[0].keys()), COLONNES)
        self.assertEqual(lignes[0]["nom"], "Loc'Ouest Remorques")
        self.assertEqual(lignes[0]["statut"], "a_contacter")
        self.assertIn("openstreetmap.org", lignes[0]["url_osm"])

    def test_json_porte_la_licence_et_les_metadonnees(self):
        fiches = charger_fiches()
        with tempfile.TemporaryDirectory() as dossier:
            chemin = Path(dossier) / "loueurs.json"
            ecrire_json(fiches, chemin, meta={"zone": "Finistere"})
            charge = json.loads(chemin.read_text(encoding="utf-8"))
        self.assertIn("ODbL", charge["source"])
        self.assertEqual(charge["meta"]["zone"], "Finistere")
        self.assertEqual(len(charge["loueurs"]), len(fiches))
        self.assertIn("score", charge["loueurs"][0])

    def test_listes_aplaties_pour_le_tableur(self):
        fiches = charger_fiches()
        fiches[0].materiel_detecte = ["btp:nacelle", "btp:minipelle"]
        with tempfile.TemporaryDirectory() as dossier:
            chemin = Path(dossier) / "l.csv"
            ecrire_csv(fiches, chemin)
            contenu = chemin.read_text(encoding="utf-8-sig")
        self.assertIn("btp:nacelle | btp:minipelle", contenu)


class TestAnalyseTexte(unittest.TestCase):
    def test_scripts_et_balises_retires(self):
        html = "<div>Nacelle</div><script>var x = 'minipelle';</script><style>a{}</style>"
        texte = html_vers_texte(html)
        self.assertIn("Nacelle", texte)
        self.assertNotIn("minipelle", texte)

    def test_normalisation_sans_accents(self):
        self.assertEqual(normaliser("Débroussailleuse   ÉLECTRIQUE"),
                         "debroussailleuse electrique")

    def test_familles_extraites(self):
        self.assertEqual(familles(["btp:nacelle", "btp:dumper", "loisirs:caravane"]),
                         {"btp", "loisirs"})


class ReponseSimulee:
    def __init__(self, texte="", code=200):
        self.text = texte
        self.status_code = code


class SessionSimulee:
    """Session minimale : sert une reponse par URL, ou leve une erreur reseau."""

    def __init__(self, reponses: dict):
        self.reponses = reponses

    def get(self, url, **_):
        reponse = self.reponses.get(url)
        if reponse is None:
            raise requests.ConnectionError(f"pas de route vers {url}")
        return reponse


class TestRobots(unittest.TestCase):
    ROBOTS = "https://loueur.test/robots.txt"
    ACCUEIL = "https://loueur.test/"

    def test_absence_de_robots_vaut_autorisation(self):
        session = SessionSimulee({self.ROBOTS: ReponseSimulee("", 404)})
        self.assertEqual(verifier_robots(self.ACCUEIL, session), "autorise")

    def test_refus_explicite(self):
        robots = ReponseSimulee("User-agent: *\nDisallow: /")
        session = SessionSimulee({self.ROBOTS: robots})
        self.assertEqual(verifier_robots(self.ACCUEIL, session), "interdit")

    def test_autorisation_explicite(self):
        robots = ReponseSimulee("User-agent: *\nDisallow: /admin")
        session = SessionSimulee({self.ROBOTS: robots})
        self.assertEqual(verifier_robots(self.ACCUEIL, session), "autorise")

    def test_panne_reseau_distincte_du_refus(self):
        self.assertEqual(verifier_robots(self.ACCUEIL, SessionSimulee({})), "injoignable")

    def test_site_injoignable_signale_comme_tel(self):
        resultat = analyser_site(self.ACCUEIL, session=SessionSimulee({}))
        self.assertIn("injoignable", resultat["statut"])
        self.assertNotIn("interdit", resultat["statut"])

    def test_sans_site_web(self):
        resultat = analyser_site("", session=SessionSimulee({}))
        self.assertEqual(resultat["statut"], "pas de site")


if __name__ == "__main__":
    unittest.main(verbosity=2)
