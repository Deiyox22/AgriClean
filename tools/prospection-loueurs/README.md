# Prospection loueurs

Outil en ligne de commande qui construit une **liste d'appels** : qui loue du
materiel sur une zone donnee, comment le joindre, et lesquels ont une presence
en ligne assez faible pour qu'un apporteur d'affaires leur soit utile.

Il ne fait pas partie de l'application AgriClean. C'est un utilitaire autonome,
sans effet sur le code React.

## A quoi ca sert

Le modele vise est l'**apport d'affaires** : on ne possede pas de materiel, on
oriente une demande vers un loueur qui en a, et on prend une commission. La
premiere difficulte n'est pas technique, c'est de savoir qui appeler. Cet outil
repond a cette question.

Les donnees viennent d'OpenStreetMap, sous licence ODbL. L'option `--enrich`
consulte en plus la page d'accueil publique de chaque loueur, comme le ferait
un visiteur, et uniquement si `robots.txt` l'autorise.

**Ce que l'outil ne fait pas** : il ne recopie pas les catalogues des loueurs
et ne republie rien. Les informations collectees servent a preparer un appel,
pas a alimenter un site. Republier le catalogue d'un loueur sans son accord
expose au droit du producteur de base de donnees et au parasitisme.

## Installation

```bash
cd tools/prospection-loueurs
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
```

## Utilisation

```bash
# Tous les loueurs averes d'un departement
./collect.py --zone Finistere --out data/finistere

# Concessionnaires et fournisseurs agricoles autour d'une ville,
# avec consultation des sites web
./collect.py --zone Quimper --preset agricole --enrich --out data/quimper

# Zone precise, uniquement les independants au-dessus d'un score
./collect.py --bbox 47.9,-4.2,48.1,-4.0 --preset all \
             --sans-enseignes --min-score 5 --out data/local
```

Deux fichiers sont produits : un `.csv` a ouvrir dans un tableur pour
telephoner, et un `.json` pour retraiter les donnees.

### Preselections

| Preselection | Ce qu'elle cherche |
|---|---|
| `location` *(defaut)* | Uniquement les points ou la location est averee. Peu de bruit. |
| `agricole` | Ajoute concessionnaires et fournisseurs agricoles. |
| `btp` | Ajoute negoce de materiaux et grandes surfaces de bricolage. |
| `loisirs` | Ajoute caravaning et location de bateaux. |
| `all` | Tout, jardineries comprises. Beaucoup de bruit. |

## Le score de priorite

Les prospects sont classes du plus interessant au moins interessant. Le
partenaire ideal a du **materiel reel** et une **presence en ligne faible** :
c'est la qu'un apporteur apporte quelque chose.

| Critere | Effet |
|---|---|
| Location averee (tag ou nom commercial) | +3 |
| Aucun site web | +3 |
| Site web sans reservation en ligne | +2 |
| Categorie a panier eleve (agricole, caravaning, nautisme, negoce, vehicules) | +2 |
| Telephone connu | +1 |
| Materiel detecte sur le site | +1 |
| Reservation en ligne deja en place | -1 |
| Enseigne nationale | -3 |

Les enseignes nationales sont penalisees parce qu'un accord de commission
local y est nettement plus dur a signer que chez un independant.

Le panier eleve est privilegie pour une raison economique : une commission sur
une location a quelques dizaines d'euros ne finance pas l'acquisition d'un
client. Remorques, materiel de chantier, nacelles et caravaning laissent une
marge exploitable, le petit outillage non.

## Colonnes du CSV

`score`, `statut`, `nom`, `categorie`, `telephone`, `commune`, `code_postal`,
`departement`, `site_web`, `email`, `materiel_detecte`, `reservation_en_ligne`,
`enseigne_nationale`, `indices_location`, `adresse`, `horaires`,
`enrichissement`, `url_osm`, `lat`, `lon`.

La colonne `statut` vaut `a_contacter` au depart. Elle est la pour etre
remplie a la main pendant la campagne, avec le meme vocabulaire que les
prospects d'AgriClean : `a_contacter`, `contacte`, `devis_envoye`, `client`.

## Bon usage

- Les reponses Overpass sont mises en cache dans `.cache`. Relancer une meme
  requete ne recharge rien. `--no-cache` force le rechargement.
- Overpass est un service public gratuit et souvent charge. L'outil essaie
  plusieurs miroirs, mais evitez de balayer une region entiere en boucle.
- Nominatim impose une requete par seconde, respectee par l'outil.
- L'enrichissement marque une pause entre deux sites, reglable avec `--sleep`.
  Ne la reduisez pas sous une seconde.

## Tests

```bash
python3 -m unittest discover -s tests -v
```

Les tests couvrent la transformation d'une reponse Overpass en fiches, la
classification, le score, le tri et les deux exports. Ils tournent sans reseau,
sur un jeu de donnees fixe.
