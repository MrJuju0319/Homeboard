#!/bin/bash
# Déploiement du plugin Homeboard sur une instance Jeedom.
#
#   JEEDOM_HOST=root@jeedom.local ./tools/deploy.sh
#   JEEDOM_HOST=root@jeedom.local ./tools/deploy.sh --dry-run
#
# Variables (ou fichier .deploy.env à la racine du plugin, non versionné) :
#   JEEDOM_HOST     cible SSH             (obligatoire, ex. root@192.0.2.10)
#   JEEDOM_PATH     dossier des plugins   (défaut : /var/www/html/plugins)
#   JEEDOM_WEBUSER  propriétaire web      (défaut : www-data)
set -euo pipefail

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

DRY=0
if [ "${1:-}" = "--dry-run" ]; then
	DRY=1
	echo "mode simulation : aucune écriture sur la cible"
fi

# Vérifications locales avant tout envoi (aucun effet de bord).
PLUGIN_ID=$(php -r '$d = json_decode(file_get_contents("plugin_info/info.json"), true); echo isset($d["id"]) ? $d["id"] : "";')
if [ "$PLUGIN_ID" != "homeboard" ]; then
	echo "ERREUR: plugin_info/info.json n'identifie pas le plugin homeboard" >&2
	exit 1
fi
for f in $(find core desktop plugin_info pwa -name '*.php'); do
	php -l "$f" > /dev/null || { echo "ERREUR PHP: $f"; exit 1; }
done
if command -v node >/dev/null 2>&1; then
	for f in desktop/js/*.js pwa/*.js; do
		node --check "$f" || { echo "ERREUR JS: $f"; exit 1; }
	done
fi
php tests/run.php --pure > /dev/null || { echo "ERREUR: tests purs en échec"; exit 1; }

# Arborescence de livraison complète dans un dossier temporaire : la cible est
# synchronisée avec cette racine, ce qui retire aussi les dossiers exclus de la
# liste (tests/, tools/, .github/) laissés par d'anciens déploiements.
STAGE="$(mktemp -d)"
trap 'rm -rf "$STAGE"' EXIT
cp -a core desktop plugin_info pwa LICENSE README.md "$STAGE/"

# Garde-fou d'identité de la destination (lecture seule, aussi en simulation).
ssh "$HOST" "test -f $PLUGINS/homeboard/plugin_info/info.json" \
	|| { echo "ERREUR: $HOST:$PLUGINS/homeboard n'est pas un plugin Homeboard"; exit 1; }

# rsync plutôt que rm + mv : la synchronisation en place ne supprime jamais le
# dossier du plugin, donc aucune fenêtre en 404/500 sur les requêtes en cours.
if [ "$DRY" = "1" ]; then
	rsync -az --delete --dry-run --itemize-changes "$STAGE/" "$HOST:$PLUGINS/homeboard/"
	echo "--- simulation terminée : aucune écriture sur $HOST"
	exit 0
fi

rsync -az --delete "$STAGE/" "$HOST:$PLUGINS/homeboard/"

ssh "$HOST" "set -e
  chown -R $WEBUSER:$WEBUSER $PLUGINS/homeboard
  find $PLUGINS/homeboard -type d -exec chmod 755 {} +
  find $PLUGINS/homeboard -type f -exec chmod 644 {} +
  if [ -e $PLUGINS/homeboard/tests ] || [ -e $PLUGINS/homeboard/tools ]; then
    echo 'ERREUR: tests/ ou tools/ encore presents sur la cible' >&2; exit 1
  fi
  echo '--- deploye:' \$(find $PLUGINS/homeboard -type f | wc -l) 'fichiers'"
