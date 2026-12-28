#!/bin/zsh
cd -- "${0:A:h}" || exit 1
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
export npm_config_cache="$PWD/.cache/npm"
export TMPDIR="$PWD/.cache"
mkdir -p .cache
fail() {
  print -r -- "$1"
  read -r "?Натисніть Enter, щоб закрити вікно. "
  exit 1
}
required="$(cat .nvmrc)"
if [[ -x "$HOME/.nvm/versions/node/v$required/bin/node" ]]; then
  export PATH="$HOME/.nvm/versions/node/v$required/bin:$PATH"
fi
command -v node >/dev/null && command -v npm >/dev/null || fail "Установіть Node.js $required з npm і запустіть ще раз."
[[ "$(node -p 'process.versions.node')" == "$required" ]] || fail "Потрібна версія Node.js $required. Перевірте node -v або виконайте nvm install у теці гри."
if [[ ! -x node_modules/.bin/vite || ! -x node_modules/.bin/tsc || package-lock.json -nt node_modules/.package-lock.json ]] || ! npm ls --depth=0 --offline >/dev/null 2>&1; then
  print "Установлення залежностей. Для першого запуску потрібен інтернет."
  npm ci --no-audit --no-fund || fail "Перевірте інтернет і виконайте npm ci у теці гри."
fi
if [[ ! -f dist/index.html || ! -d dist/assets || -n "$(find . -maxdepth 1 -type f \( -name '*.ts' -o -name '*.tsx' -o -name '*.css' -o -name 'index.html' -o -name 'package-lock.json' \) -newer dist/index.html -print -quit)" || -n "$(find public -newer dist/index.html -print -quit)" ]]; then
  print "Збираємо Чапаті…"
  npm run build || fail "Збірка не вдалася. Перевірте версію Node.js, виконайте npm ci та npm run build."
fi
print "Залиште це вікно відкритим. Для зупинки натисніть Control+C."
node server.ts || fail "Перевірте, чи гру вже запущено, чи доступна тека для запису. Для іншого порту виконайте PORT=2028 npm start."
