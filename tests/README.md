# Tests

Deux niveaux, volontairement séparés.

## Logique pure (intégration continue)

```bash
php tests/run.php --pure
```

Sans base ni Jeedom : typage des tuiles, icônes, libellés, seuils de
fraîcheur, comparaison d'origine (CSRF) et arrondi au pas des curseurs. C'est
ce que lance `.github/workflows/ci.yml` à chaque poussée, avec `php -l` sur tous
les fichiers et `node --check` sur le JavaScript.

## Tests locaux hors domotique

Depuis la racine, PHP CLI, Node 20+, Python 3 et Chromium :

```bash
python3 tests/layout.py
python3 tests/backend.py
node --test tests/*.test.js
python3 -m pip install playwright==1.62.0
python3 -m playwright install chromium
python3 tests/homeboard_ui.py
python3 tests/offline.py  # serveur éphémère limité à la boucle locale
```

Utiliser un environnement virtuel pour les dépendances des tests. La suite UI
utilise Chromium système si disponible, sinon celui de Playwright. Elle simule
les réponses aux dimensions 393×852, 768×1024 et 1536×960, pas Safari réel.

## Intégration Jeedom — instance jetable uniquement

Même sans `--destructive`, des réglages existants (marqueur de migration) sont
modifiés temporairement et des opérations de suppression sont testées. Un arrêt
inattendu ou un défaut du plugin peut empêcher la restauration. Utiliser une base
isolée sans équipement connecté. Ne jamais programmer cette suite en production.

```bash
sudo -u www-data php /var/www/html/plugins/homeboard/tests/run.php
```

En plus du niveau pur, vérifie ce qui dépend réellement de Jeedom : périmètre
des commandes autorisées, exclusion des tuiles de pièces masquées, scénarios
tuilés ou non, enregistrement en masse d'une ligne incohérente, bornes des
libellés et des icônes de pièce.

Le mode `--destructive` manipule aussi les tables de migration. Réserver ce mode
à une copie jetable, jamais à une installation réelle.
