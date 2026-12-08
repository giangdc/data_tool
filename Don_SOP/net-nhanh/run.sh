#!/usr/bin/env bash
# Tạo nhanh đơn net SOP STG. Ví dụ:
#   ./run.sh create                      # Giga · Gói 6T (6T+0) tại 123 Trương Định
#   ./run.sh create "Sky F1" "Gói 6T (6T+0)"
#   ./run.sh scan | ./run.sh contract HCMXJ0026Z08 | ./run.sh keys --force
# Máy có NO_PROXY chứa .fpt.vn → gọi thẳng STG bị timeout; ép mọi request qua proxy công ty.
cd "$(dirname "$0")" || exit 1
export NODE_USE_ENV_PROXY=1
export HTTPS_PROXY="${NET_PROXY:-http://proxy.hcm.fpt.vn:80}" HTTP_PROXY="${NET_PROXY:-http://proxy.hcm.fpt.vn:80}"
export NO_PROXY=localhost,127.0.0.1 no_proxy=localhost,127.0.0.1
exec node --import ./clockfix.mjs ./net.mjs "$@"
