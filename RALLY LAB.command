#!/bin/zsh
# User-started only. Closing this Terminal session stops the local companion.
set -eu
cd -- "${0:A:h}"
exec "$HOME/.local/node/bin/node" tools/mac-publisher.cjs --open
