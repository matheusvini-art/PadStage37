#!/bin/sh
set -eu
ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
BIN=$(mktemp)
trap 'rm -f "$BIN"' EXIT
${CC:-cc} -std=c99 -Wall -Wextra -Werror -pedantic -I"$ROOT" "$ROOT/lcd_animation.c" "$ROOT/tests/test_lcd_animation.c" -o "$BIN"
"$BIN"
