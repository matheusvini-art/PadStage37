#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "\${BASH_SOURCE[0]}")/.." && pwd)"
JELLYBEAN_DIR="\${1:-\${ROOT_DIR}/.cache/jellybean-37}"
JELLYBEAN_REF="\${PADSTAGE37_JELLYBEAN_REF:-e73b8265fbc7a3ceee219c3b12a694b6759c2961}"

if ! command -v cmake >/dev/null 2>&1 || ! command -v ninja >/dev/null 2>&1; then
  echo "CMake e Ninja são necessários para compilar o firmware RAM." >&2
  exit 2
fi

if [[ ! -d "\${JELLYBEAN_DIR}/.git" ]]; then
  mkdir -p "$(dirname "\${JELLYBEAN_DIR}")"
  git clone https://github.com/edco/jellybean-37.git "\${JELLYBEAN_DIR}"
fi

git -C "\${JELLYBEAN_DIR}" fetch --depth 1 origin "\${JELLYBEAN_REF}"
git -C "\${JELLYBEAN_DIR}" checkout --detach FETCH_HEAD
git -C "\${JELLYBEAN_DIR}" submodule update --init --recursive --depth 1

python3 "\${ROOT_DIR}/firmware/ram-link/jieli/apply_jellybean_patch.py" "\${JELLYBEAN_DIR}"

(
  cd "\${JELLYBEAN_DIR}"
  ./tools/setup_toolchain.sh
  cmake --preset mcu -DPADSTAGE37_SCREEN_ONLY=ON
  cmake --build build/mcu --target jellybean37_ram.elf --parallel 2
)

RAM_BIN="\${JELLYBEAN_DIR}/build/mcu/bin/jellybean37_ram.bin"
RAM_ELF="\${JELLYBEAN_DIR}/build/mcu/bin/jellybean37_ram.elf"
if [[ ! -s "\${RAM_BIN}" || ! -s "\${RAM_ELF}" ]]; then
  echo "A compilação terminou sem gerar jellybean37_ram.bin e jellybean37_ram.elf." >&2
  exit 3
fi

python3 - "\${RAM_BIN}" <<'PY'
import pathlib
import sys

path = pathlib.Path(sys.argv[1])
size = path.stat().st_size
if size < 512 or size % 512:
    raise SystemExit(f"Imagem RAM não está alinhada em blocos de 512 bytes: {size}")
if size > (0x01C7FD80 - 0x01C02000):
    raise SystemExit(f"Imagem RAM excede a janela SRAM segura: {size}")
print(f"Imagem RAM validada: {size} bytes, {size // 512} blocos.")
PY

echo "Firmware visual RAM pronto:"
echo "  ELF: \${RAM_ELF}"
echo "  BIN: \${RAM_BIN}"
sha256sum "\${RAM_BIN}"
