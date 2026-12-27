#!/usr/bin/env bash
# The ci-gate of the repository: the lint, the typecheck and the tests of the
# board.
set -uo pipefail

cd "$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)" || exit 1

failed=0

[[ -d node_modules ]] || npm ci || failed=1
npm run lint || failed=1
npm run typecheck || failed=1
npm run test:run || failed=1

exit "$failed"
