#!/usr/bin/env bash
# Tạo nhanh đơn Tổng đài Oncall SOP STG: ./oncall.sh list | check|create [gói|1|2] [chu kỳ]
# Máy có NO_PROXY chứa .fpt.vn → gọi thẳng STG bị timeout; ép mọi request qua proxy công ty.
cd "$(dirname "$0")" || exit 1
export NODE_USE_ENV_PROXY=1
export HTTPS_PROXY="${NET_PROXY:-http://proxy.hcm.fpt.vn:80}" HTTP_PROXY="${NET_PROXY:-http://proxy.hcm.fpt.vn:80}"
export NO_PROXY=localhost,127.0.0.1 no_proxy=localhost,127.0.0.1
exec node --import ./clockfix.mjs ./oncall.mjs "$@"
