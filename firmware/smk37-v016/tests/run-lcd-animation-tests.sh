#!/bin/sh
set -eu
ROOT="$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
cc -std=c99 -Wall -Wextra -Werror -pedantic -I"$ROOT" \
  "$ROOT/lcd_animation.c" "$ROOT/tests/test_lcd_animation.c" \
  -o "$TMP/test_lcd_animation"
"$TMP/test_lcd_animation"
