#!/usr/bin/env bash
set -euo pipefail

# Prevent Git Bash / MSYS2 from rewriting URI-like arguments on Windows
export MSYS_NO_PATHCONV=1

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"

API_BASE="${API_BASE:-http://localhost:8080}"
CURL_BIN="${CURL_BIN:-curl}"
PG_CONTAINER="${DOCKER_POSTGRES_CONTAINER:-homestay-postgres}"
REDIS_CONTAINER="${DOCKER_REDIS_CONTAINER:-homestay-redis}"

TMP_DIR="$(mktemp -d)"
COOKIE_JAR="${TMP_DIR}/cookies.txt"
RESP_FILE="${TMP_DIR}/response.bin"
HDR_FILE="${TMP_DIR}/headers.txt"
PNG_FILE="${TMP_DIR}/sample.png"
BAD_FILE="${TMP_DIR}/bad.bin"

# Track unique E-01..E-78 endpoint IDs covered during this run
declare -A COVERED_ENDPOINTS=()
PASS_COUNT=0
FAIL_COUNT=0

# Synthetic identifiers (safe to purge without touching seeded dev catalog/users)
RUN_TAG="$(date +%s)"
TEMP_SLUG="curl-smoke-${RUN_TAG}"
TEMP_COUPON="CURLCPN${RUN_TAG: -5}"
GUEST1_PHONE="+919900099001"
GUEST2_PHONE="+919900099002"
CARETAKER_PHONE="+919900099003"
MANUAL_GUEST_PHONE="+919900099004"
RATE_LIMIT_PHONE="+919900099099"
OWNER_A_PHONE="+919811100105"
OWNER_B_PHONE="+919811100101"

PROP_ID=""
UNIT_VILLA_ID=""
UNIT_ROOM1_ID=""
UNIT_ROOM2_ID=""
MEAL_PLAN_ID=""
MEDIA_ID_1=""
MEDIA_ID_2=""
MEDIA_KEY_1=""
CARETAKER_ID=""
COUPON_ID=""
TAX_RULE_ID=""
OVERRIDE_ID=""
BOOKING_1_CODE=""
BOOKING_1_ORDER=""
BOOKING_1_PAISE=""
BOOKING_2_CODE=""
MANUAL_CODE=""
KYC_1_ID=""
KYC_2_ID=""
PHOTO_1_ID=""
BLOCK_1_ID=""
LEDGER_ID=""
INVOICE_ID=""

require_cmd() {
  if ! command -v "$1" >/dev/null 2>&1; then
    echo "ERROR: Required command '$1' is not installed or not on PATH." >&2
    exit 1
  fi
}

require_cmd "$CURL_BIN"
require_cmd node
require_cmd docker

# Convert MSYS/Git-Bash POSIX paths to forward-slash Windows paths for native Windows binaries (node.exe, curl.exe)
native_path() {
  local p="$1"
  if command -v cygpath >/dev/null 2>&1; then
    cygpath -m "$p"
  else
    printf '%s' "$p"
  fi
}

read_env_var() {
  local key="$1"
  local fallback="$2"
  local env_file="${ROOT_DIR}/.env"
  if [[ ! -f "$env_file" ]]; then
    printf '%s' "$fallback"
    return
  fi
  node -e '
    const fs = require("fs");
    const lines = fs.readFileSync(process.argv[1], "utf8").split(/\r?\n/);
    for (const raw of lines) {
      const line = raw.trim();
      if (!line || line.startsWith("#")) continue;
      const idx = line.indexOf("=");
      if (idx > 0 && line.slice(0, idx).trim() === process.argv[2]) {
        process.stdout.write(line.slice(idx + 1).trim());
        process.exit(0);
      }
    }
    process.stdout.write(process.argv[3]);
  ' "$(native_path "$env_file")" "$key" "$fallback"
}

POSTGRES_USER="${POSTGRES_USER:-$(read_env_var POSTGRES_USER homestay)}"
POSTGRES_DB="${POSTGRES_DB:-$(read_env_var POSTGRES_DB homestay)}"
ADMIN_EMAIL="${BOOTSTRAP_ADMIN_EMAIL:-$(read_env_var BOOTSTRAP_ADMIN_EMAIL admin@homestay.local)}"
ADMIN_PASSWORD="${BOOTSTRAP_ADMIN_PASSWORD:-$(read_env_var BOOTSTRAP_ADMIN_PASSWORD AdminLocalDev!ChangeMe123)}"
WEBHOOK_SECRET="${RAZORPAY_WEBHOOK_SECRET:-$(read_env_var RAZORPAY_WEBHOOK_SECRET local-dev-razorpay-webhook-secret-0123456789)}"

# Write tiny valid PNG (1x1 transparent) & invalid MIME test payload without external fixtures
node -e '
  const fs = require("fs");
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=", "base64");
  fs.writeFileSync(process.argv[1], png);
  fs.writeFileSync(process.argv[2], Buffer.from("not-an-image-payload"));
' "$(native_path "$PNG_FILE")" "$(native_path "$BAD_FILE")"

run_psql() {
  local sql="$1"
  docker exec "$PG_CONTAINER" psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1 -q -c "$sql" >/dev/null
}

reset_otp_redis() {
  local phone="$1"
  docker exec "$REDIS_CONTAINER" redis-cli DEL \
    "otp:code:${phone}" \
    "otp:ratelimit:${phone}" \
    "otp:attempts:${phone}" >/dev/null || true
}

read_otp_from_redis() {
  local phone="$1"
  local val=""
  for _ in $(seq 1 20); do
    val="$(docker exec "$REDIS_CONTAINER" redis-cli GET "otp:code:${phone}" | tr -d '\r\n')"
    if [[ "$val" =~ ^[0-9]{6}$ ]]; then
      printf '%s' "$val"
      return 0
    fi
    if [[ "$val" =~ ^[a-fA-F0-9]{64}$ ]]; then
      node -e '
        const { createHash } = require("crypto");
        const target = process.argv[1].toLowerCase();
        for (let n = 0; n < 1000000; n += 1) {
          const cand = String(n).padStart(6, "0");
          if (createHash("sha256").update(cand).digest("hex") === target) {
            process.stdout.write(cand);
            process.exit(0);
          }
        }
        process.exit(1);
      ' "$val"
      return 0
    fi
    sleep 0.15
  done
  echo "ERROR: Timed out reading OTP hash/code from Redis for ${phone}" >&2
  return 1
}

hmac_sha256_hex() {
  node -e '
    const { createHmac } = require("crypto");
    const sig = createHmac("sha256", process.argv[1]).update(process.argv[2], "utf8").digest("hex");
    process.stdout.write(sig);
  ' "$1" "$2"
}

json_eval() {
  local expr="$1"
  node -e '
    const fs = require("fs");
    const data = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
    const out = new Function("d", "return (" + process.argv[2] + ")")(data);
    if (out === undefined || out === null) process.exit(2);
    process.stdout.write(typeof out === "string" ? out : JSON.stringify(out));
  ' "$(native_path "$RESP_FILE")" "$expr"
}

json_assert() {
  local expr="$1"
  node -e '
    const fs = require("fs");
    const data = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
    const ok = Boolean(new Function("d", "return (" + process.argv[2] + ")")(data));
    if (!ok) {
      console.error("JSON assertion failed:", process.argv[2]);
      process.exit(1);
    }
  ' "$(native_path "$RESP_FILE")" "$expr"
}

assert_pdf_response() {
  node -e '
    const fs = require("fs");
    const buf = fs.readFileSync(process.argv[1]);
    if (buf.length < 16 || buf.subarray(0, 4).toString("ascii") !== "%PDF") {
      console.error("Expected %PDF bytes, got length=" + buf.length);
      process.exit(1);
    }
  ' "$(native_path "$RESP_FILE")"
}

assert_png_response() {
  node -e '
    const fs = require("fs");
    const buf = fs.readFileSync(process.argv[1]);
    if (buf.length < 8 || buf[0] !== 0x89 || buf[1] !== 0x50 || buf[2] !== 0x4e || buf[3] !== 0x47) {
      console.error("Expected PNG magic bytes, got length=" + buf.length);
      process.exit(1);
    }
  ' "$(native_path "$RESP_FILE")"
}

assert_csv_nonempty() {
  node -e '
    const fs = require("fs");
    const text = fs.readFileSync(process.argv[1], "utf8").trim();
    if (!text || !text.includes(",")) {
      console.error("Expected non-empty CSV output");
      process.exit(1);
    }
  ' "$(native_path "$RESP_FILE")"
}

mark_endpoint() {
  local id="$1"
  COVERED_ENDPOINTS["$id"]=1
}

# Usage: check_curl <E-ID|-> <expected_http_codes_csv> <METHOD> <path_or_url> [extra curl args...]
check_curl() {
  local eid="$1"
  local expected_csv="$2"
  local method="$3"
  local path_or_url="$4"
  shift 4

  local url="$path_or_url"
  if [[ "$path_or_url" != http://* && "$path_or_url" != https://* ]]; then
    url="${API_BASE}${path_or_url}"
  fi

  local code
  code="$("$CURL_BIN" -sS -o "$(native_path "$RESP_FILE")" -D "$(native_path "$HDR_FILE")" \
    -w "%{http_code}" -X "$method" "$@" "$url")" || {
      echo "[FAIL] ${eid} ${method} ${path_or_url} -> curl invocation error" >&2
      FAIL_COUNT=$((FAIL_COUNT + 1))
      exit 1
    }

  local matched=0
  IFS=',' read -r -a expected_arr <<< "$expected_csv"
  for exp in "${expected_arr[@]}"; do
    if [[ "$code" == "$exp" ]]; then
      matched=1
      break
    fi
  done

  if [[ "$matched" -ne 1 ]]; then
    echo "[FAIL] ${eid} ${method} ${path_or_url} -> HTTP ${code} (expected ${expected_csv})" >&2
    head -c 600 "$RESP_FILE" >&2 || true
    echo "" >&2
    FAIL_COUNT=$((FAIL_COUNT + 1))
    exit 1
  fi

  if [[ "$eid" != "-" ]]; then
    mark_endpoint "$eid"
  fi
  PASS_COUNT=$((PASS_COUNT + 1))
  printf '[PASS] %-5s %-6s %-58s -> HTTP %s\n' "$eid" "$method" "${path_or_url%%\?*}" "$code"
}

cleanup() {
  set +e
  echo ""
  echo "Cleaning up synthetic database rows, Redis keys, and temporary local storage artifacts..."

  run_psql "
    DELETE FROM availability_blocks
      WHERE unit_id IN (SELECT id FROM units WHERE property_id IN (SELECT id FROM properties WHERE slug LIKE 'curl-smoke-%'))
         OR booking_id IN (SELECT b.id FROM bookings b JOIN users u ON b.guest_id = u.id WHERE u.phone IN ('${GUEST1_PHONE}','${GUEST2_PHONE}','${MANUAL_GUEST_PHONE}'))
         OR reason LIKE 'Curl Smoke Block%';
    DELETE FROM guest_kyc
      WHERE booking_id IN (SELECT b.id FROM bookings b JOIN users u ON b.guest_id = u.id WHERE u.phone IN ('${GUEST1_PHONE}','${GUEST2_PHONE}','${MANUAL_GUEST_PHONE}'));
    DELETE FROM booking_inspection_photos
      WHERE booking_id IN (SELECT b.id FROM bookings b JOIN users u ON b.guest_id = u.id WHERE u.phone IN ('${GUEST1_PHONE}','${GUEST2_PHONE}','${MANUAL_GUEST_PHONE}'));
    DELETE FROM booking_refunds
      WHERE booking_id IN (SELECT b.id FROM bookings b JOIN users u ON b.guest_id = u.id WHERE u.phone IN ('${GUEST1_PHONE}','${GUEST2_PHONE}','${MANUAL_GUEST_PHONE}'));
    DELETE FROM invoices
      WHERE booking_id IN (SELECT b.id FROM bookings b JOIN users u ON b.guest_id = u.id WHERE u.phone IN ('${GUEST1_PHONE}','${GUEST2_PHONE}','${MANUAL_GUEST_PHONE}'));
    ALTER TABLE payout_ledger DISABLE TRIGGER ALL;
    DELETE FROM payout_ledger
      WHERE booking_id IN (SELECT b.id FROM bookings b JOIN users u ON b.guest_id = u.id WHERE u.phone IN ('${GUEST1_PHONE}','${GUEST2_PHONE}','${MANUAL_GUEST_PHONE}'));
    ALTER TABLE payout_ledger ENABLE TRIGGER ALL;
    DELETE FROM outbox_events
      WHERE aggregate_id IN (SELECT b.id FROM bookings b JOIN users u ON b.guest_id = u.id WHERE u.phone IN ('${GUEST1_PHONE}','${GUEST2_PHONE}','${MANUAL_GUEST_PHONE}'));
    DELETE FROM bookings
      WHERE guest_id IN (SELECT id FROM users WHERE phone IN ('${GUEST1_PHONE}','${GUEST2_PHONE}','${MANUAL_GUEST_PHONE}'));
    DELETE FROM pricing_overrides
      WHERE unit_id IN (SELECT id FROM units WHERE property_id IN (SELECT id FROM properties WHERE slug LIKE 'curl-smoke-%'))
         OR label LIKE 'Curl Smoke%';
    DELETE FROM property_caretakers
      WHERE property_id IN (SELECT id FROM properties WHERE slug LIKE 'curl-smoke-%')
         OR caretaker_id IN (SELECT id FROM users WHERE phone = '${CARETAKER_PHONE}');
    DELETE FROM meal_plans
      WHERE property_id IN (SELECT id FROM properties WHERE slug LIKE 'curl-smoke-%');
    DELETE FROM property_media
      WHERE property_id IN (SELECT id FROM properties WHERE slug LIKE 'curl-smoke-%');
    DELETE FROM units
      WHERE property_id IN (SELECT id FROM properties WHERE slug LIKE 'curl-smoke-%');
    DELETE FROM properties
      WHERE slug LIKE 'curl-smoke-%';
    DELETE FROM coupons
      WHERE code LIKE 'CURLCPN%';
    DELETE FROM tax_rules
      WHERE description LIKE 'Curl Smoke%';
    DELETE FROM users
      WHERE phone IN ('${GUEST1_PHONE}','${GUEST2_PHONE}','${CARETAKER_PHONE}','${MANUAL_GUEST_PHONE}','${RATE_LIMIT_PHONE}');
  " 2>/dev/null || true

  for p in "$GUEST1_PHONE" "$GUEST2_PHONE" "$CARETAKER_PHONE" "$MANUAL_GUEST_PHONE" "$RATE_LIMIT_PHONE" "$OWNER_A_PHONE" "$OWNER_B_PHONE"; do
    reset_otp_redis "$p"
  done

  # Purge any leftover 2030-* lock keys created during tests
  local lock_keys
  lock_keys="$(docker exec "$REDIS_CONTAINER" redis-cli --raw KEYS 'lock:unit:*:2030-*' 2>/dev/null | tr -d '\r' | awk 'NF')"
  if [[ -n "$lock_keys" ]]; then
    while IFS= read -r k; do
      docker exec "$REDIS_CONTAINER" redis-cli DEL "$k" >/dev/null 2>&1 || true
    done <<< "$lock_keys"
  fi

  # Clean local storage artifacts solely for our synthetic property & bookings
  for base in "${ROOT_DIR}/.local-storage" "${ROOT_DIR}/backend/.local-storage"; do
    if [[ -n "$PROP_ID" && -d "${base}/public-media/properties/${PROP_ID}" ]]; then
      rm -rf "${base}/public-media/properties/${PROP_ID}" || true
    fi
    for bc in "$BOOKING_1_CODE" "$BOOKING_2_CODE" "$MANUAL_CODE"; do
      if [[ -n "$bc" ]]; then
        rm -rf "${base}/private-kyc/bookings/${bc}" "${base}/private-kyc/invoices/${bc}" 2>/dev/null || true
      fi
    done
  done

  rm -rf "$TMP_DIR" || true
}
trap cleanup EXIT

echo "========================================================================"
echo "  Homestay Platform — Live All-Endpoint curl Smoke Suite (78 / 78)"
echo "  Target: ${API_BASE}"
echo "========================================================================"

# Ensure clean Redis OTP state before start
for p in "$GUEST1_PHONE" "$GUEST2_PHONE" "$CARETAKER_PHONE" "$MANUAL_GUEST_PHONE" "$RATE_LIMIT_PHONE" "$OWNER_A_PHONE" "$OWNER_B_PHONE"; do
  reset_otp_redis "$p"
done

# 1. Health, Unauthenticated Guards & Password / Cookie Auth (E-77, E-78, E-42, E-43, E-44, E-45)
check_curl "E-77" "200" "GET" "/actuator/health"
json_assert "d.status === 'UP'"

check_curl "-" "401" "GET" "/actuator/info"
check_curl "-" "401" "GET" "/api/v1/auth/me"
check_curl "-" "401" "POST" "/api/v1/auth/login" \
  -H "Content-Type: application/json" \
  -d "{\"email\":\"${ADMIN_EMAIL}\",\"password\":\"wrong-password-123\"}"

LOGIN_PAYLOAD="$(node -e 'process.stdout.write(JSON.stringify({email:process.argv[1],password:process.argv[2]}))' "$ADMIN_EMAIL" "$ADMIN_PASSWORD")"
check_curl "E-42" "200" "POST" "/api/v1/auth/login" \
  -c "$(native_path "$COOKIE_JAR")" \
  -H "Content-Type: application/json" \
  -d "$LOGIN_PAYLOAD"
ADMIN_JWT="$(json_eval 'd.accessToken')"

check_curl "E-78" "200" "GET" "/actuator/info" \
  -H "Authorization: Bearer ${ADMIN_JWT}"

check_curl "E-45" "200" "GET" "/api/v1/auth/me" \
  -H "Authorization: Bearer ${ADMIN_JWT}"
json_assert "d.role === 'ADMIN'"

check_curl "E-43" "200" "POST" "/api/v1/auth/refresh" \
  -b "$(native_path "$COOKIE_JAR")" \
  -c "$(native_path "$COOKIE_JAR")"
ADMIN_JWT="$(json_eval 'd.accessToken')"

check_curl "E-44" "204" "POST" "/api/v1/auth/logout" \
  -b "$(native_path "$COOKIE_JAR")" \
  -c "$(native_path "$COOKIE_JAR")" \
  -H "Authorization: Bearer ${ADMIN_JWT}"

check_curl "-" "401" "POST" "/api/v1/auth/refresh" \
  -b "$(native_path "$COOKIE_JAR")"

check_curl "-" "200" "POST" "/api/v1/auth/login" \
  -c "$(native_path "$COOKIE_JAR")" \
  -H "Content-Type: application/json" \
  -d "$LOGIN_PAYLOAD"
ADMIN_JWT="$(json_eval 'd.accessToken')"

# 2. OTP Send / Rate Limit / Verify for Guests (E-40, E-41)
check_curl "-" "400" "POST" "/api/v1/auth/otp/send" \
  -H "Content-Type: application/json" \
  -d '{"phone":"123"}'

for _ in 1 2 3; do
  check_curl "E-40" "200" "POST" "/api/v1/auth/otp/send" \
    -H "Content-Type: application/json" \
    -d "{\"phone\":\"${RATE_LIMIT_PHONE}\"}"
done
check_curl "-" "429" "POST" "/api/v1/auth/otp/send" \
  -H "Content-Type: application/json" \
  -d "{\"phone\":\"${RATE_LIMIT_PHONE}\"}"
reset_otp_redis "$RATE_LIMIT_PHONE"

check_curl "-" "200" "POST" "/api/v1/auth/otp/send" \
  -H "Content-Type: application/json" \
  -d "{\"phone\":\"${GUEST1_PHONE}\"}"
check_curl "-" "401" "POST" "/api/v1/auth/otp/verify" \
  -H "Content-Type: application/json" \
  -d "{\"phone\":\"${GUEST1_PHONE}\",\"otp\":\"000000\"}"
GUEST1_OTP="$(read_otp_from_redis "$GUEST1_PHONE")"
check_curl "E-41" "200" "POST" "/api/v1/auth/otp/verify" \
  -H "Content-Type: application/json" \
  -d "{\"phone\":\"${GUEST1_PHONE}\",\"otp\":\"${GUEST1_OTP}\"}"
GUEST1_JWT="$(json_eval 'd.accessToken')"

check_curl "-" "200" "POST" "/api/v1/auth/otp/send" \
  -H "Content-Type: application/json" \
  -d "{\"phone\":\"${GUEST2_PHONE}\"}"
GUEST2_OTP="$(read_otp_from_redis "$GUEST2_PHONE")"
check_curl "-" "200" "POST" "/api/v1/auth/otp/verify" \
  -H "Content-Type: application/json" \
  -d "{\"phone\":\"${GUEST2_PHONE}\",\"otp\":\"${GUEST2_OTP}\"}"
GUEST2_JWT="$(json_eval 'd.accessToken')"

# Negative RBAC checks: Guest cannot access Admin endpoints
check_curl "-" "403" "GET" "/api/v1/admin/properties" \
  -H "Authorization: Bearer ${GUEST1_JWT}"

# Lookup seeded Mukteshwar ownerId cleanly via Admin Properties API
check_curl "E-27" "200" "GET" "/api/v1/admin/properties?size=20" \
  -H "Authorization: Bearer ${ADMIN_JWT}"
OWNER_A_ID="$(json_eval "(d.content.find(p => p.slug === 'nanda-skyglass-mukteshwar') || d.content[0]).ownerId")"

# 3. Admin Property, Caretaker, Unit, Meal Plan, Media CRUD (E-27..E-37, E-19..E-26, E-47, E-56, E-57)
check_curl "E-29" "201" "POST" "/api/v1/admin/properties" \
  -H "Authorization: Bearer ${ADMIN_JWT}" \
  -H "Content-Type: application/json" \
  -d "{
    \"ownerId\": \"${OWNER_A_ID}\",
    \"name\": \"Curl Smoke Sanctuary ${RUN_TAG}\",
    \"slug\": \"${TEMP_SLUG}\",
    \"city\": \"Almora\",
    \"state\": \"Uttarakhand\",
    \"address\": \"Kasardevi Loop\",
    \"latitude\": 29.6311,
    \"longitude\": 79.6602,
    \"gstRegistered\": false,
    \"gstin\": null,
    \"commissionPct\": 20.00,
    \"securityDepositDefault\": 10000.00,
    \"amenities\": [\"Snow Views\", \"Fireplace\", \"Chef on Call\"],
    \"policies\": {\"altitudeFt\": 6200, \"regionGroup\": \"Kumaon\"}
  }"
PROP_ID="$(json_eval 'd.id')"

check_curl "E-28" "200" "GET" "/api/v1/admin/properties/${PROP_ID}" \
  -H "Authorization: Bearer ${ADMIN_JWT}"

check_curl "E-30" "200" "PUT" "/api/v1/admin/properties/${PROP_ID}" \
  -H "Authorization: Bearer ${ADMIN_JWT}" \
  -H "Content-Type: application/json" \
  -d "{
    \"ownerId\": \"${OWNER_A_ID}\",
    \"name\": \"Curl Smoke Sanctuary Updated\",
    \"slug\": \"${TEMP_SLUG}\",
    \"city\": \"Almora\",
    \"state\": \"Uttarakhand\",
    \"address\": \"Kasardevi Ridge Top\",
    \"latitude\": 29.6311,
    \"longitude\": 79.6602,
    \"gstRegistered\": false,
    \"gstin\": null,
    \"commissionPct\": 20.00,
    \"securityDepositDefault\": 12000.00,
    \"amenities\": [\"Snow Views\", \"Fireplace\", \"Chef on Call\"],
    \"policies\": {\"altitudeFt\": 6300, \"regionGroup\": \"Kumaon\"}
  }"

check_curl "E-31" "200" "PATCH" "/api/v1/admin/properties/${PROP_ID}/publish" \
  -H "Authorization: Bearer ${ADMIN_JWT}" \
  -H "Content-Type: application/json" \
  -d '{"published":true}'

check_curl "E-57" "201" "POST" "/api/v1/admin/properties/${PROP_ID}/caretakers" \
  -H "Authorization: Bearer ${ADMIN_JWT}" \
  -H "Content-Type: application/json" \
  -d "{\"caretakerPhone\":\"${CARETAKER_PHONE}\",\"caretakerName\":\"Curl Smoke Caretaker\"}"
CARETAKER_ID="$(json_eval 'd.caretakerId')"

check_curl "E-56" "200" "GET" "/api/v1/admin/properties/${PROP_ID}/caretakers" \
  -H "Authorization: Bearer ${ADMIN_JWT}"
json_assert "d.length === 1"

check_curl "E-33" "204" "DELETE" "/api/v1/admin/properties/${PROP_ID}/caretakers/${CARETAKER_ID}" \
  -H "Authorization: Bearer ${ADMIN_JWT}"

check_curl "E-32" "204" "POST" "/api/v1/admin/properties/${PROP_ID}/caretakers/${CARETAKER_ID}" \
  -H "Authorization: Bearer ${ADMIN_JWT}"

check_curl "E-35" "201" "POST" "/api/v1/admin/properties/${PROP_ID}/units" \
  -H "Authorization: Bearer ${ADMIN_JWT}" \
  -H "Content-Type: application/json" \
  -d '{"parentUnitId":null,"name":"Curl Entire Villa","unitType":"ENTIRE_VILLA","baseGuests":4,"maxGuests":6,"weekdayPrice":12000.00,"weekendPrice":15000.00,"extraGuestPrice":1500.00}'
UNIT_VILLA_ID="$(json_eval 'd.id')"

check_curl "-" "201" "POST" "/api/v1/admin/properties/${PROP_ID}/units" \
  -H "Authorization: Bearer ${ADMIN_JWT}" \
  -H "Content-Type: application/json" \
  -d "{\"parentUnitId\":\"${UNIT_VILLA_ID}\",\"name\":\"Curl Suite 1\",\"unitType\":\"ROOM\",\"baseGuests\":2,\"maxGuests\":3,\"weekdayPrice\":6000.00,\"weekendPrice\":7500.00,\"extraGuestPrice\":1200.00}"
UNIT_ROOM1_ID="$(json_eval 'd.id')"

check_curl "-" "201" "POST" "/api/v1/admin/properties/${PROP_ID}/units" \
  -H "Authorization: Bearer ${ADMIN_JWT}" \
  -H "Content-Type: application/json" \
  -d "{\"parentUnitId\":\"${UNIT_VILLA_ID}\",\"name\":\"Curl Suite 2\",\"unitType\":\"ROOM\",\"baseGuests\":2,\"maxGuests\":3,\"weekdayPrice\":6000.00,\"weekendPrice\":7500.00,\"extraGuestPrice\":1200.00}"
UNIT_ROOM2_ID="$(json_eval 'd.id')"

check_curl "E-34" "200" "GET" "/api/v1/admin/properties/${PROP_ID}/units" \
  -H "Authorization: Bearer ${ADMIN_JWT}"
json_assert "d.length === 3"

check_curl "E-36" "200" "PUT" "/api/v1/admin/units/${UNIT_ROOM1_ID}" \
  -H "Authorization: Bearer ${ADMIN_JWT}" \
  -H "Content-Type: application/json" \
  -d "{\"parentUnitId\":\"${UNIT_VILLA_ID}\",\"name\":\"Curl Cedar Suite 1\",\"unitType\":\"ROOM\",\"baseGuests\":2,\"maxGuests\":3,\"weekdayPrice\":6200.00,\"weekendPrice\":7600.00,\"extraGuestPrice\":1200.00}"

check_curl "E-37" "200" "PATCH" "/api/v1/admin/units/${UNIT_ROOM1_ID}/active" \
  -H "Authorization: Bearer ${ADMIN_JWT}" \
  -H "Content-Type: application/json" \
  -d '{"active":false}'
check_curl "-" "200" "PATCH" "/api/v1/admin/units/${UNIT_ROOM1_ID}/active" \
  -H "Authorization: Bearer ${ADMIN_JWT}" \
  -H "Content-Type: application/json" \
  -d '{"active":true}'

check_curl "E-20" "201" "POST" "/api/v1/admin/properties/${PROP_ID}/meal-plans" \
  -H "Authorization: Bearer ${ADMIN_JWT}" \
  -H "Content-Type: application/json" \
  -d '{"name":"Curl Kumaoni Dining","vegAdultPrice":1100.00,"nonVegAdultPrice":1400.00,"jainAdultPrice":1050.00,"childPrice":650.00}'
MEAL_PLAN_ID="$(json_eval 'd.id')"

check_curl "E-19" "200" "GET" "/api/v1/admin/properties/${PROP_ID}/meal-plans" \
  -H "Authorization: Bearer ${ADMIN_JWT}"

check_curl "E-21" "200" "PUT" "/api/v1/admin/meal-plans/${MEAL_PLAN_ID}" \
  -H "Authorization: Bearer ${ADMIN_JWT}" \
  -H "Content-Type: application/json" \
  -d '{"name":"Curl Kumaoni Royal Dining","vegAdultPrice":1200.00,"nonVegAdultPrice":1500.00,"jainAdultPrice":1100.00,"childPrice":700.00}'

check_curl "E-22" "200" "PATCH" "/api/v1/admin/meal-plans/${MEAL_PLAN_ID}/active" \
  -H "Authorization: Bearer ${ADMIN_JWT}" \
  -H "Content-Type: application/json" \
  -d '{"active":false}'
check_curl "-" "200" "PATCH" "/api/v1/admin/meal-plans/${MEAL_PLAN_ID}/active" \
  -H "Authorization: Bearer ${ADMIN_JWT}" \
  -H "Content-Type: application/json" \
  -d '{"active":true}'

check_curl "E-24" "201" "POST" "/api/v1/admin/properties/${PROP_ID}/media" \
  -H "Authorization: Bearer ${ADMIN_JWT}" \
  -F "file=@$(native_path "$PNG_FILE");type=image/png" \
  -F "caption=Curl Exterior Hero" \
  -F "displayOrder=0" \
  -F "hero=true"
MEDIA_ID_1="$(json_eval 'd.id')"
MEDIA_KEY_1="$(json_eval 'd.r2Key')"

check_curl "-" "201" "POST" "/api/v1/admin/properties/${PROP_ID}/media" \
  -H "Authorization: Bearer ${ADMIN_JWT}" \
  -F "file=@$(native_path "$PNG_FILE");type=image/png" \
  -F "caption=Curl Extra Photo" \
  -F "displayOrder=1" \
  -F "hero=false"
MEDIA_ID_2="$(json_eval 'd.id')"

check_curl "E-23" "200" "GET" "/api/v1/admin/properties/${PROP_ID}/media" \
  -H "Authorization: Bearer ${ADMIN_JWT}"
json_assert "d.length === 2"

check_curl "E-47" "200" "GET" "/media/${MEDIA_KEY_1}"
assert_png_response
check_curl "-" "400" "GET" "/media/properties/foo..bar.png" --path-as-is
check_curl "-" "400,401" "GET" "/media/%2e%2e/private-kyc/secret.png" --path-as-is

check_curl "E-25" "200" "PUT" "/api/v1/admin/media/${MEDIA_ID_1}" \
  -H "Authorization: Bearer ${ADMIN_JWT}" \
  -H "Content-Type: application/json" \
  -d '{"caption":"Curl Exterior Hero Updated","displayOrder":0,"hero":true}'

check_curl "E-26" "204" "DELETE" "/api/v1/admin/media/${MEDIA_ID_2}" \
  -H "Authorization: Bearer ${ADMIN_JWT}"

# 4. Admin Coupons, Tax Rules & Pricing Overrides (E-15..E-18, E-69..E-75)
check_curl "E-16" "201" "POST" "/api/v1/admin/coupons" \
  -H "Authorization: Bearer ${ADMIN_JWT}" \
  -H "Content-Type: application/json" \
  -d "{\"code\":\"${TEMP_COUPON}\",\"discountType\":\"PERCENTAGE\",\"discountValue\":10.00,\"maxDiscount\":2500.00,\"minBookingValue\":4000.00,\"validFrom\":\"2026-01-01T00:00:00Z\",\"validUntil\":\"2031-01-01T00:00:00Z\",\"usageLimit\":50}"
COUPON_ID="$(json_eval 'd.id')"

check_curl "E-15" "200" "GET" "/api/v1/admin/coupons" \
  -H "Authorization: Bearer ${ADMIN_JWT}"

check_curl "E-17" "200" "PUT" "/api/v1/admin/coupons/${COUPON_ID}" \
  -H "Authorization: Bearer ${ADMIN_JWT}" \
  -H "Content-Type: application/json" \
  -d "{\"code\":\"${TEMP_COUPON}\",\"discountType\":\"FLAT\",\"discountValue\":1200.00,\"maxDiscount\":null,\"minBookingValue\":4000.00,\"validFrom\":\"2026-01-01T00:00:00Z\",\"validUntil\":\"2031-01-01T00:00:00Z\",\"usageLimit\":75}"

check_curl "E-18" "200" "PATCH" "/api/v1/admin/coupons/${COUPON_ID}/active" \
  -H "Authorization: Bearer ${ADMIN_JWT}" \
  -H "Content-Type: application/json" \
  -d '{"active":false}'

# Create non-overlapping historical 2024 tax slab, verify overlap 409, update, list & delete cleanly
check_curl "E-73" "201" "POST" "/api/v1/admin/tax-rules" \
  -H "Authorization: Bearer ${ADMIN_JWT}" \
  -H "Content-Type: application/json" \
  -d '{"minNightlyTariff":0.00,"maxNightlyTariff":7500.00,"gstPct":12.00,"effectiveFrom":"2024-01-01","effectiveTo":"2024-12-31","description":"Curl Smoke 2024 12% Slab"}'
TAX_RULE_ID="$(json_eval 'd.id')"

check_curl "-" "409" "POST" "/api/v1/admin/tax-rules" \
  -H "Authorization: Bearer ${ADMIN_JWT}" \
  -H "Content-Type: application/json" \
  -d '{"minNightlyTariff":5000.00,"maxNightlyTariff":9000.00,"gstPct":18.00,"effectiveFrom":"2024-06-01","effectiveTo":"2024-12-31","description":"Curl Smoke Overlap Slab"}'

check_curl "E-72" "200" "GET" "/api/v1/admin/tax-rules" \
  -H "Authorization: Bearer ${ADMIN_JWT}"

check_curl "E-74" "200" "PUT" "/api/v1/admin/tax-rules/${TAX_RULE_ID}" \
  -H "Authorization: Bearer ${ADMIN_JWT}" \
  -H "Content-Type: application/json" \
  -d '{"minNightlyTariff":0.00,"maxNightlyTariff":7500.00,"gstPct":12.00,"effectiveFrom":"2024-01-01","effectiveTo":"2024-12-31","description":"Curl Smoke 2024 12% Updated"}'

check_curl "E-75" "204" "DELETE" "/api/v1/admin/tax-rules/${TAX_RULE_ID}" \
  -H "Authorization: Bearer ${ADMIN_JWT}"

check_curl "E-70" "201" "POST" "/api/v1/admin/units/${UNIT_ROOM1_ID}/pricing-overrides" \
  -H "Authorization: Bearer ${ADMIN_JWT}" \
  -H "Content-Type: application/json" \
  -d '{"startDate":"2030-11-10","endDate":"2030-11-15","nightlyPrice":8900.00,"minNights":1,"label":"Curl Smoke Peak"}'
OVERRIDE_ID="$(json_eval 'd.id')"

check_curl "-" "409" "POST" "/api/v1/admin/units/${UNIT_ROOM1_ID}/pricing-overrides" \
  -H "Authorization: Bearer ${ADMIN_JWT}" \
  -H "Content-Type: application/json" \
  -d '{"startDate":"2030-11-12","endDate":"2030-11-16","nightlyPrice":9500.00,"minNights":1,"label":"Curl Smoke Overlap"}'

check_curl "E-69" "200" "GET" "/api/v1/admin/units/${UNIT_ROOM1_ID}/pricing-overrides" \
  -H "Authorization: Bearer ${ADMIN_JWT}"
json_assert "d.length === 1"

check_curl "E-71" "204" "DELETE" "/api/v1/admin/pricing-overrides/${OVERRIDE_ID}" \
  -H "Authorization: Bearer ${ADMIN_JWT}"

# 5. Public Property Catalog & Quote Endpoints (E-38, E-39, E-76)
check_curl "E-38" "200" "GET" "/api/v1/properties?city=Almora&checkIn=2030-05-10&checkOut=2030-05-12&adults=2"
json_assert "d.content.some(p => p.slug === '${TEMP_SLUG}')"

check_curl "E-39" "200" "GET" "/api/v1/properties/${TEMP_SLUG}?checkIn=2030-05-10&checkOut=2030-05-12&adults=2"
json_assert "d.units.length === 3 && d.mealPlans.length === 1"

check_curl "E-76" "200" "POST" "/api/v1/bookings/quote" \
  -H "Content-Type: application/json" \
  -d "{\"unitId\":\"${UNIT_ROOM1_ID}\",\"checkIn\":\"2030-05-10\",\"checkOut\":\"2030-05-12\",\"adults\":2,\"children\":0,\"mealPlanId\":\"${MEAL_PLAN_ID}\",\"couponCode\":\"HILLS10\",\"vegAdults\":2,\"nonVegAdults\":0,\"jainAdults\":0,\"guestState\":\"Uttarakhand\"}"
json_assert "d.gstAmount > 0 && d.securityDeposit > 0 && d.cgstAmount > 0 && d.igstAmount === 0"

check_curl "-" "400" "POST" "/api/v1/bookings/quote" \
  -H "Content-Type: application/json" \
  -d "{\"unitId\":\"${UNIT_ROOM1_ID}\",\"checkIn\":\"2030-05-12\",\"checkOut\":\"2030-05-10\",\"adults\":2,\"children\":0}"

# 6. Booking Hold, Idempotency-Key, Race/Leaf-Unit/Turnover, Webhook & Sim (E-04..E-09, E-14)
HOLD_BODY_1="{\"unitId\":\"${UNIT_ROOM1_ID}\",\"checkIn\":\"2030-05-10\",\"checkOut\":\"2030-05-12\",\"adults\":2,\"children\":0,\"pets\":0,\"mealPlanId\":\"${MEAL_PLAN_ID}\",\"couponCode\":null,\"vegAdults\":2,\"nonVegAdults\":0,\"jainAdults\":0,\"guestState\":\"Uttarakhand\"}"

# Missing Idempotency-Key -> 400
check_curl "-" "400" "POST" "/api/v1/bookings/hold" \
  -H "Authorization: Bearer ${GUEST1_JWT}" \
  -H "Content-Type: application/json" \
  -d "$HOLD_BODY_1"

IDEM_KEY_1="curl-hold-1-${RUN_TAG}"
check_curl "E-04" "201" "POST" "/api/v1/bookings/hold" \
  -H "Authorization: Bearer ${GUEST1_JWT}" \
  -H "Idempotency-Key: ${IDEM_KEY_1}" \
  -H "Content-Type: application/json" \
  -d "$HOLD_BODY_1"
BOOKING_1_CODE="$(json_eval 'd.bookingCode')"
BOOKING_1_ORDER="$(json_eval 'd.razorpayOrderId')"
BOOKING_1_PAISE="$(json_eval 'd.amountInPaise')"

# Replay same Idempotency-Key returns same bookingCode
check_curl "-" "200,201" "POST" "/api/v1/bookings/hold" \
  -H "Authorization: Bearer ${GUEST1_JWT}" \
  -H "Idempotency-Key: ${IDEM_KEY_1}" \
  -H "Content-Type: application/json" \
  -d "$HOLD_BODY_1"
json_assert "d.bookingCode === '${BOOKING_1_CODE}'"

# Second guest attempting same Room 1 dates -> 409 Conflict
check_curl "-" "409" "POST" "/api/v1/bookings/hold" \
  -H "Authorization: Bearer ${GUEST2_JWT}" \
  -H "Idempotency-Key: curl-hold-conflict-${RUN_TAG}" \
  -H "Content-Type: application/json" \
  -d "$HOLD_BODY_1"

# Booking status while PENDING
check_curl "E-06" "200" "GET" "/api/v1/bookings/${BOOKING_1_CODE}/status" \
  -H "Authorization: Bearer ${GUEST1_JWT}"
json_assert "d.status === 'PENDING'"

# Razorpay webhook tamper 401 -> valid 200 -> 2x idempotent replay 200
HOOK_BODY="{\"event\":\"payment.captured\",\"payload\":{\"payment\":{\"entity\":{\"id\":\"pay_curl_${RUN_TAG}\",\"order_id\":\"${BOOKING_1_ORDER}\",\"amount\":${BOOKING_1_PAISE},\"currency\":\"INR\"}}}}"
HOOK_SIG="$(hmac_sha256_hex "$WEBHOOK_SECRET" "$HOOK_BODY")"

check_curl "-" "401" "POST" "/api/v1/webhooks/razorpay" \
  -H "Content-Type: application/json" \
  -H "X-Razorpay-Signature: deadbeef0000" \
  -d "$HOOK_BODY"

for _ in 1 2 3; do
  check_curl "E-14" "200" "POST" "/api/v1/webhooks/razorpay" \
    -H "Content-Type: application/json" \
    -H "X-Razorpay-Signature: ${HOOK_SIG}" \
    -d "$HOOK_BODY"
done

check_curl "-" "200" "GET" "/api/v1/bookings/${BOOKING_1_CODE}/status" \
  -H "Authorization: Bearer ${GUEST1_JWT}"
json_assert "d.status === 'CONFIRMED'"

# Leaf-unit: ENTIRE_VILLA blocked (409), ROOM 2 bookable (201), same-day turnover on ROOM 1 bookable (201)
check_curl "-" "409" "POST" "/api/v1/bookings/hold" \
  -H "Authorization: Bearer ${GUEST2_JWT}" \
  -H "Idempotency-Key: curl-villa-blocked-${RUN_TAG}" \
  -H "Content-Type: application/json" \
  -d "{\"unitId\":\"${UNIT_VILLA_ID}\",\"checkIn\":\"2030-05-10\",\"checkOut\":\"2030-05-12\",\"adults\":4,\"children\":0,\"pets\":0}"

check_curl "-" "201" "POST" "/api/v1/bookings/hold" \
  -H "Authorization: Bearer ${GUEST2_JWT}" \
  -H "Idempotency-Key: curl-room2-ok-${RUN_TAG}" \
  -H "Content-Type: application/json" \
  -d "{\"unitId\":\"${UNIT_ROOM2_ID}\",\"checkIn\":\"2030-05-10\",\"checkOut\":\"2030-05-12\",\"adults\":2,\"children\":0,\"pets\":0}"
BOOKING_2_CODE="$(json_eval 'd.bookingCode')"

check_curl "E-09" "200" "POST" "/api/v1/dev/payments/simulate-success" \
  -H "Authorization: Bearer ${GUEST2_JWT}" \
  -H "Content-Type: application/json" \
  -d "{\"bookingCode\":\"${BOOKING_2_CODE}\"}"
json_assert "d.status === 'CONFIRMED'"

check_curl "-" "201" "POST" "/api/v1/bookings/hold" \
  -H "Authorization: Bearer ${GUEST2_JWT}" \
  -H "Idempotency-Key: curl-turnover-ok-${RUN_TAG}" \
  -H "Content-Type: application/json" \
  -d "{\"unitId\":\"${UNIT_ROOM1_ID}\",\"checkIn\":\"2030-05-12\",\"checkOut\":\"2030-05-14\",\"adults\":2,\"children\":0,\"pets\":0}"

# Booking detail + invoice aliases + IDOR 403
check_curl "E-05" "200" "GET" "/api/v1/bookings/${BOOKING_1_CODE}" \
  -H "Authorization: Bearer ${GUEST1_JWT}"
check_curl "-" "403" "GET" "/api/v1/bookings/${BOOKING_1_CODE}" \
  -H "Authorization: Bearer ${GUEST2_JWT}"

check_curl "E-07" "200" "GET" "/api/v1/bookings/${BOOKING_1_CODE}/invoice" \
  -H "Authorization: Bearer ${GUEST1_JWT}"
assert_pdf_response

check_curl "E-08" "200" "GET" "/api/v1/bookings/${BOOKING_1_CODE}/invoice/pdf" \
  -H "Authorization: Bearer ${GUEST1_JWT}"
assert_pdf_response
check_curl "-" "403" "GET" "/api/v1/bookings/${BOOKING_1_CODE}/invoice/pdf" \
  -H "Authorization: Bearer ${GUEST2_JWT}"

# 7. Guest KYC Endpoints (E-58, E-59)
check_curl "-" "400" "POST" "/api/v1/bookings/${BOOKING_1_CODE}/kyc" \
  -H "Authorization: Bearer ${GUEST1_JWT}" \
  -F "guestName=Curl Guest 1" \
  -F "idType=AADHAAR" \
  -F "foreignNational=false" \
  -F "file=@$(native_path "$BAD_FILE");type=application/octet-stream"

check_curl "E-59" "201" "POST" "/api/v1/bookings/${BOOKING_1_CODE}/kyc" \
  -H "Authorization: Bearer ${GUEST1_JWT}" \
  -F "guestName=Curl Guest 1" \
  -F "idType=AADHAAR" \
  -F "foreignNational=false" \
  -F "file=@$(native_path "$PNG_FILE");type=image/png"
KYC_1_ID="$(json_eval 'd.id')"

check_curl "E-58" "200" "GET" "/api/v1/bookings/${BOOKING_1_CODE}/kyc" \
  -H "Authorization: Bearer ${GUEST1_JWT}"
json_assert "d.length === 1"
check_curl "-" "403" "GET" "/api/v1/bookings/${BOOKING_1_CODE}/kyc" \
  -H "Authorization: Bearer ${GUEST2_JWT}"

# 8. Caretaker Ops & Dev Signed Private Storage Endpoints (E-60..E-68, E-46)
check_curl "-" "200" "POST" "/api/v1/auth/otp/send" \
  -H "Content-Type: application/json" \
  -d "{\"phone\":\"${CARETAKER_PHONE}\"}"
CARETAKER_OTP="$(read_otp_from_redis "$CARETAKER_PHONE")"
check_curl "-" "200" "POST" "/api/v1/auth/otp/verify" \
  -H "Content-Type: application/json" \
  -d "{\"phone\":\"${CARETAKER_PHONE}\",\"otp\":\"${CARETAKER_OTP}\"}"
CARETAKER_JWT="$(json_eval 'd.accessToken')"

check_curl "-" "403" "GET" "/api/v1/ops/today?date=2030-05-10" \
  -H "Authorization: Bearer ${GUEST1_JWT}"

check_curl "E-60" "200" "GET" "/api/v1/ops/today?date=2030-05-10&propertyId=${PROP_ID}" \
  -H "Authorization: Bearer ${CARETAKER_JWT}"
json_assert "d.arrivals.some(a => a.bookingCode === '${BOOKING_1_CODE}')"

check_curl "E-61" "200" "GET" "/api/v1/ops/bookings/${BOOKING_1_CODE}" \
  -H "Authorization: Bearer ${CARETAKER_JWT}"

check_curl "E-62" "201" "POST" "/api/v1/ops/bookings/${BOOKING_1_CODE}/kyc" \
  -H "Authorization: Bearer ${CARETAKER_JWT}" \
  -F "guestName=Curl CoGuest" \
  -F "idType=PASSPORT" \
  -F "foreignNational=false" \
  -F "file=@$(native_path "$PNG_FILE");type=image/png"
KYC_2_ID="$(json_eval 'd.id')"

check_curl "E-63" "200" "GET" "/api/v1/ops/kyc/${KYC_1_ID}/signed-url" \
  -H "Authorization: Bearer ${CARETAKER_JWT}"
KYC_SIGNED_URL="$(json_eval 'd.url')"

check_curl "E-46" "200" "GET" "${KYC_SIGNED_URL}"
assert_png_response
TAMPERED_SIGNED_URL="${KYC_SIGNED_URL:0:${#KYC_SIGNED_URL}-4}0000"
check_curl "-" "401,403" "GET" "${TAMPERED_SIGNED_URL}"

check_curl "E-65" "200" "POST" "/api/v1/ops/kyc/${KYC_1_ID}/verify" \
  -H "Authorization: Bearer ${CARETAKER_JWT}"
json_assert "d.verified === true"

check_curl "E-66" "200" "POST" "/api/v1/ops/bookings/${BOOKING_1_CODE}/checkin" \
  -H "Authorization: Bearer ${CARETAKER_JWT}"
json_assert "d.status === 'CHECKED_IN'"

check_curl "E-68" "201" "POST" "/api/v1/ops/bookings/${BOOKING_1_CODE}/inspection-photo" \
  -H "Authorization: Bearer ${CARETAKER_JWT}" \
  -F "file=@$(native_path "$PNG_FILE");type=image/png"
PHOTO_1_ID="$(json_eval 'd.photoId')"

check_curl "E-64" "200" "GET" "/api/v1/ops/inspection-photos/${PHOTO_1_ID}/signed-url" \
  -H "Authorization: Bearer ${CARETAKER_JWT}"
PHOTO_SIGNED_URL="$(json_eval 'd.url')"
check_curl "-" "200" "GET" "${PHOTO_SIGNED_URL}"
assert_png_response

check_curl "E-67" "200" "POST" "/api/v1/ops/bookings/${BOOKING_1_CODE}/checkout" \
  -H "Authorization: Bearer ${CARETAKER_JWT}" \
  -H "Content-Type: application/json" \
  -d '{"roomCleaned":true,"poolChecked":true,"keysReturned":true,"linenCount":6,"damageReported":false,"damageNotes":null}'
json_assert "d.status === 'COMPLETED'"

# 9. Owner Portal & Payouts Endpoints + Tenant IDOR (E-10..E-13, E-53..E-55)
check_curl "-" "200" "POST" "/api/v1/auth/otp/send" \
  -H "Content-Type: application/json" \
  -d "{\"phone\":\"${OWNER_A_PHONE}\"}"
OWNER_A_OTP="$(read_otp_from_redis "$OWNER_A_PHONE")"
check_curl "-" "200" "POST" "/api/v1/auth/otp/verify" \
  -H "Content-Type: application/json" \
  -d "{\"phone\":\"${OWNER_A_PHONE}\",\"otp\":\"${OWNER_A_OTP}\"}"
OWNER_A_JWT="$(json_eval 'd.accessToken')"

check_curl "-" "200" "POST" "/api/v1/auth/otp/send" \
  -H "Content-Type: application/json" \
  -d "{\"phone\":\"${OWNER_B_PHONE}\"}"
OWNER_B_OTP="$(read_otp_from_redis "$OWNER_B_PHONE")"
check_curl "-" "200" "POST" "/api/v1/auth/otp/verify" \
  -H "Content-Type: application/json" \
  -d "{\"phone\":\"${OWNER_B_PHONE}\",\"otp\":\"${OWNER_B_OTP}\"}"
OWNER_B_JWT="$(json_eval 'd.accessToken')"

CURR_MONTH="$(node -e 'const d = new Date(Date.now() + 19800000); process.stdout.write(d.toISOString().slice(0, 7));')"

check_curl "E-10" "200" "GET" "/api/v1/owner/dashboard" \
  -H "Authorization: Bearer ${OWNER_A_JWT}"
check_curl "-" "403" "GET" "/api/v1/owner/dashboard" \
  -H "Authorization: Bearer ${GUEST1_JWT}"

check_curl "E-11" "200" "GET" "/api/v1/owner/calendar?propertyId=${PROP_ID}&month=2030-05" \
  -H "Authorization: Bearer ${OWNER_A_JWT}"
check_curl "-" "403" "GET" "/api/v1/owner/calendar?propertyId=${PROP_ID}&month=2030-05" \
  -H "Authorization: Bearer ${OWNER_B_JWT}"

check_curl "E-12" "201" "POST" "/api/v1/owner/blocks" \
  -H "Authorization: Bearer ${OWNER_A_JWT}" \
  -H "Content-Type: application/json" \
  -d "{\"unitId\":\"${UNIT_ROOM1_ID}\",\"startDate\":\"2030-06-10\",\"endDate\":\"2030-06-12\",\"reason\":\"Curl Smoke Block Maintenance\"}"
BLOCK_1_ID="$(json_eval 'd[0].id')"

check_curl "-" "403" "DELETE" "/api/v1/owner/blocks/${BLOCK_1_ID}" \
  -H "Authorization: Bearer ${OWNER_B_JWT}"

check_curl "E-13" "204" "DELETE" "/api/v1/owner/blocks/${BLOCK_1_ID}" \
  -H "Authorization: Bearer ${OWNER_A_JWT}"

check_curl "E-53" "200" "GET" "/api/v1/owner/payouts?month=${CURR_MONTH}" \
  -H "Authorization: Bearer ${OWNER_A_JWT}"
check_curl "-" "403" "GET" "/api/v1/owner/payouts?ownerId=${OWNER_A_ID}&month=${CURR_MONTH}" \
  -H "Authorization: Bearer ${OWNER_B_JWT}"

check_curl "E-54" "200" "GET" "/api/v1/owner/payouts/export?month=${CURR_MONTH}" \
  -H "Authorization: Bearer ${OWNER_A_JWT}"
assert_csv_nonempty

check_curl "E-55" "200" "GET" "/api/v1/owner/payouts/export-pdf?month=${CURR_MONTH}" \
  -H "Authorization: Bearer ${OWNER_A_JWT}"
assert_pdf_response

# 10. Admin Manual Booking, Bookings List, Cancellation & Admin Finance (E-01..E-03, E-48..E-52)
check_curl "E-03" "201" "POST" "/api/v1/admin/bookings/manual" \
  -H "Authorization: Bearer ${ADMIN_JWT}" \
  -H "Content-Type: application/json" \
  -d "{\"unitId\":\"${UNIT_ROOM1_ID}\",\"guestPhone\":\"${MANUAL_GUEST_PHONE}\",\"guestName\":\"Curl Manual Guest\",\"guestEmail\":\"curlmanual@example.com\",\"checkIn\":\"2030-07-10\",\"checkOut\":\"2030-07-12\",\"adults\":2,\"children\":0,\"pets\":0,\"mealPlanId\":null,\"couponCode\":null,\"guestState\":\"Uttarakhand\",\"holdTtlMinutes\":120}"
MANUAL_CODE="$(json_eval 'd.bookingCode')"

check_curl "-" "200" "POST" "/api/v1/dev/payments/simulate-success" \
  -H "Authorization: Bearer ${ADMIN_JWT}" \
  -H "Content-Type: application/json" \
  -d "{\"bookingCode\":\"${MANUAL_CODE}\"}"

check_curl "E-02" "200" "GET" "/api/v1/admin/bookings?propertyId=${PROP_ID}&status=CONFIRMED" \
  -H "Authorization: Bearer ${ADMIN_JWT}"
json_assert "d.some(b => b.bookingCode === '${MANUAL_CODE}')"

check_curl "E-01" "200" "POST" "/api/v1/admin/bookings/${MANUAL_CODE}/cancel" \
  -H "Authorization: Bearer ${ADMIN_JWT}"
json_assert "d.bookingCode === '${MANUAL_CODE}'"
check_curl "-" "403" "POST" "/api/v1/admin/bookings/${BOOKING_1_CODE}/cancel" \
  -H "Authorization: Bearer ${GUEST1_JWT}"

check_curl "E-48" "200" "GET" "/api/v1/admin/finance/ledger?month=${CURR_MONTH}&status=PENDING" \
  -H "Authorization: Bearer ${ADMIN_JWT}"
LEDGER_ID="$(json_eval "d.find(r => r.bookingCode === '${BOOKING_1_CODE}').id")"

check_curl "E-49" "200" "PATCH" "/api/v1/admin/finance/ledger/${LEDGER_ID}/settle" \
  -H "Authorization: Bearer ${ADMIN_JWT}" \
  -H "Content-Type: application/json" \
  -d '{"settlementReference":"UTR-CURL-SMOKE-001"}'
json_assert "d.settlementStatus === 'SETTLED'"

check_curl "E-50" "200" "GET" "/api/v1/admin/finance/invoices?month=${CURR_MONTH}" \
  -H "Authorization: Bearer ${ADMIN_JWT}"
INVOICE_ID="$(json_eval "d.find(r => r.bookingCode === '${BOOKING_1_CODE}').id")"

check_curl "E-51" "200" "GET" "/api/v1/admin/finance/invoices/${INVOICE_ID}/pdf" \
  -H "Authorization: Bearer ${ADMIN_JWT}"
assert_pdf_response

check_curl "E-52" "200" "GET" "/api/v1/admin/finance/gstr8?month=${CURR_MONTH}&format=json" \
  -H "Authorization: Bearer ${ADMIN_JWT}"
json_assert "d.month === '${CURR_MONTH}'"

check_curl "-" "200" "GET" "/api/v1/admin/finance/gstr8?month=${CURR_MONTH}&format=csv" \
  -H "Authorization: Bearer ${ADMIN_JWT}"
assert_csv_nonempty

# Verify every single E-01..E-78 ID was exercised cleanly
MISSING_IDS=""
for i in $(seq -w 1 78); do
  key="E-${i}"
  if [[ -z "${COVERED_ENDPOINTS[$key]:-}" ]]; then
    MISSING_IDS="${MISSING_IDS} ${key}"
  fi
done

echo ""
echo "========================================================================"
if [[ -n "$MISSING_IDS" ]]; then
  echo "  INCOMPLETE COVERAGE! Missing endpoints:${MISSING_IDS}" >&2
  exit 1
fi
echo "  ALL ${#COVERED_ENDPOINTS[@]} / 78 BACKEND ENDPOINTS VERIFIED VIA CURL (${PASS_COUNT} total checks, 0 failed)"
echo "========================================================================"
