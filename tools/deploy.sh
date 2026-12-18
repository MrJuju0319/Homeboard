#!/bin/bash
# Déploiement du plugin Homeboard sur une instance Jeedom.
#
#   JEEDOM_HOST=root@jeedom.local ./tools/deploy.sh
#
# Variables (ou fichier .deploy.env à la racine du plugin, non versionné) :
#   JEEDOM_HOST     cible SSH             (obligatoire, ex. root@192.0.2.10)
#   JEEDOM_PATH     dossier des plugins   (défaut : /var/www/html/plugins)
#   JEEDOM_WEBUSER  propriétaire web      (défaut : www-data)
set -e

SRC="$(cd "$(dirname "$0")/.." && pwd)"
cd "$SRC"

if [ -f .deploy.env ]; then
	# shellcheck disable=SC1091
	. ./.deploy.env
fi

HOST="${JEEDOM_HOST:-}"
PLUGINS="${JEEDOM_PATH:-/var/www/html/plugins}"
WEBUSER="${JEEDOM_WEBUSER:-www-data}"

if [ -z "$HOST" ]; then
	echo "JEEDOM_HOST manquant. Exemple : JEEDOM_HOST=root@192.0.2.10 $0" >&2
	exit 1
fi

DRY=""
if [ "${1:-}" = "--dry-run" ]; then
	DRY="--dry-run --itemize-changes"
	echo "mode simulation : rien n'est écrit sur la cible"
fi

# Vérifications locales avant tout envoi (aucun effet de bord).
for f in $(find core desktop plugin_info pwa -name '*.php'); do
	php -l "$f" > /dev/null || { echo "ERREUR PHP: $f"; exit 1; }
done
if command -v node >/dev/null 2>&1; then
	for f in desktop/js/*.js pwa/sw.js; do
		node --check "$f" || { echo "ERREUR JS: $f"; exit 1; }
	done
fi
php tests/run.php --pure > /dev/null || { echo "ERREUR: tests purs en échec"; exit 1; }

# Garde-fou d'identité de la destination : pas de synchronisation dans un
# dossier vide ou qui n'est pas un plugin Homeboard.
if [ -z "$DRY" ]; then
	ssh "$HOST" "test -f '$PLUGINS/homeboard/plugin_info/info.json'" \
		|| { echo "ERREUR: $HOST:$PLUGINS/homeboard n'est pas un plugin Homeboard"; exit 1; }
fi

# Liste explicite de ce qui est livré (pas de tests, pas d'outils, pas de
# .github). rsync --delete retire sur la cible ce qui n'est plus listé.
# rsync plutôt que rm + mv : la synchronisation en place ne supprime jamais le
# dossier du plugin, donc aucune fenêtre en 404/500 sur les requêtes en cours.
rsync -az --delete $DRY \
	core desktop plugin_info pwa LICENSE README.md \
	"$HOST:$PLUGINS/homeboard/"

ssh "$HOST" "set -e
  chown -R '$WEBUSER:$WEBUSER' '$PLUGINS/homeboard'
  find '$PLUGINS/homeboard' -type d -exec chmod 755 {} \;
  find '$PLUGINS/homeboard' -type f -exec chmod 644 {} \;
  echo '--- déployé:' \$(find '$PLUGINS/homeboard' -type f | wc -l) 'fichiers'"
