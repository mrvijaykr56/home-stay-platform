# Full-Stack DevSecOps Audit & Remediation Report

- **Audit Date:** 2026-12-31
- **Status:** `REMEDIATED_AND_VERIFIED_PENDING_SONAR_TOKEN` (Code, Test Suites, Semgrep, Trivy, `npm audit`, and OWASP ZAP Clean Sweep Complete; SonarQube Quality Gate Upload Pending User `SONAR_TOKEN`)
- **Targets Audited:**
  - `backend/` — Spring Boot 4.2.1 / Java 21 modular monolith (`:8080`, `dev` profile)
  - `frontend/` — Angular 21 SSR + lazy portals (`:4200`)
  - `infra/`, `.github/`, and git history

---

## 1. Before vs. After Clean Sweep Summary

| Tool / Gate | Phase 1 Baseline | Phase 3 Clean Sweep (Post-Fix) | Exit Criteria Status |
|---|---|---|---|
| **Backend Tests & JaCoCo** | `.\mvnw.cmd verify -B`: `95.31%` line cov (`209` classes) | `.\mvnw.cmd verify -B`: `80` unit + `18` Testcontainers ITs = `98` passed (`0` failures); JaCoCo `211` classes (`5088/5347` lines = `95.16%`) | `PASS` |
| **Frontend Lint, Unit & Build** | Missing `@vitest/coverage-v8` for LCOV | `npm run lint` (`0` errors), `ng test shared-models` (`9/9`, `77.77%` line LCOV), `ng test homestay` (`40/40`, `68.84%` line LCOV), `ng build` (`0` errors) | `PASS` |
| **Playwright E2E Suites** | Baseline functional green | Mocked `npx playwright test` (`14/14` passed); Cross-Browser `playwright.360.config.ts` (`7 passed, 3 skipped` — skipped portal runs on Firefox/WebKit/Tablet by spec design); Live Full-Stack `playwright.live.config.ts` (`11 passed, 3 skipped` — desktop-only portal specs skipped on mobile by design) | `PASS` |
| **Semgrep SAST** | `semgrep.json`: `6` `ERROR` (`load-stress.mjs`), `4` `WARNING` (`ci.yml`) | `semgrep-recheck.json` (`563` rules evaluated / `174` matching rules run on `292` files, `0` errors): **`0` findings (`0` blocking)** + `p/ci` on `.github`: **`0` findings** | `PASS` (`0` High/Blocking) |
| **Trivy SCA, JAR & `npm audit`** | `jjwt-impl:0.13.0` HIGH `CVE-2026-142242`; `48` dev/CLI npm CVEs (`23` HIGH); `0` secrets/IaC fails | `trivy-fs-recheck.json`: **`0` CVEs, `0` secrets, `0` misconfig fails**; `trivy-jar-recheck.json` (`156` unpacked JAR libs): **`0` CVEs**; `trivy-npm-dev-recheck.json` (`--include-dev-deps`): **`0` CVEs**; `npm audit`: **`0` vulnerabilities** | `PASS` (`0` CRIT/HIGH, `0` Secrets) |
| **OWASP ZAP Frontend DAST (`:4200`)** | `zap-frontend.json`: `0` High, **`4` Medium (`16` instances)** (`10055` CSP wildcard/unsafe-inline, `90003` SRI missing), `4` Low | `zap-frontend-recheck.json` (`88` URLs): **`0` High, `0` Medium**, `2` Low rules (`10110` Angular runtime sanitizer chunk x1, `10096` timestamp literal x5), `2` Info rules (`10109`, `10049`), **`64` PASS** | `PASS` (`0` High, `0` Medium) |
| **OWASP ZAP Backend Unauth (`:8080`)** | `zap-backend-unauth.json`: `2` Low rules (`100000` HTTP `500` x8, `90004` CORP missing x3) | `zap-backend-unauth-recheck.json` (`40` imported / `125` total URLs via `openapi-baseline.json`): **`0` High, `0` Medium, `0` Low, `0` Info — `120` PASS** | `PASS` (`0` High, `0` Medium, `0` Low) |
| **OWASP ZAP Backend Auth (`GUEST` JWT, `:8080`)** | `zap-backend-auth.json`: `2` Low rules (`100000` HTTP `500` x8, `90004` CORP missing x4) | `zap-backend-auth-recheck.json` (`125` URLs, ephemeral `GUEST` user deleted post-scan): **`0` High, `0` Medium, `0` Low, `0` Info — `120` PASS** | `PASS` (`0` High, `0` Medium, `0` Low) |
| **SonarQube Quality Gate** | `homestay-sonarqube` running on `:9000`, awaiting `SONAR_TOKEN` | Backend JaCoCo XML & Frontend LCOV (`frontend/coverage/homestay/lcov.info` `148,306` B, `frontend/coverage/shared-models/lcov.info` `9,947` B) generated; `homestay-sonarqube` stays running on `http://localhost:9000` awaiting `SONAR_TOKEN` | `PENDING_TOKEN` (env lacked `SONAR_TOKEN`) |

---

## 2. Remediated Issues Summary (`ISS-074` – `ISS-079`)

| Issue | Severity | Defect Closed | Root-Cause Fix & Regression Test | Verified Status |
|---|---|---|---|---|
| **ISS-074** | **P1** | `jjwt-impl:0.13.0` (`CVE-2026-142242`) HIGH SCA vulnerability | Removed `io.jsonwebtoken:jjwt-*` from `backend/pom.xml`; rewrote `JwtTokenProvider.java` using JCA `Mac` (`HmacSHA256`), `MessageDigest.isEqual`, and Jackson 3 `ObjectMapper` enforcing `<= 8192` chars, 3 segments, `"HS256"` only, `iss`, `jti`, `type=access`, and rejecting `zip`/`enc`/`crit` headers pre-verification (`OwaspUnitSecurityTest.jwtTokenProviderRejectsJweZipAlgConfusionAndOversizedTokens_ISS074`). | `VERIFIED_FIXED` |
| **ISS-075** | **P0** | Empty query chunk (`?=`) triggered Tomcat `InvalidParameterException` -> HTTP `500` | Mapped `org.apache.tomcat.util.http.InvalidParameterException.class` in `GlobalExceptionHandler.handleMalformedRequest` (`400` RFC 7807 `ProblemDetail`) and disabled Spring Boot error message/stacktrace/exception leakage in `application.yml` (`CommonPersistenceAndExceptionTest.globalExceptionHandlerMapsTomcatInvalidParameterTo400_ISS075`). | `VERIFIED_FIXED` |
| **ISS-076** | **P2** | Missing `Cross-Origin-Resource-Policy` header (`[90004]`) on `:8080` | Added `Cross-Origin-Resource-Policy: same-origin` static header writer in `SecurityConfig.java` (`OwaspSecurityHardeningIT.apiResponsesEmitOwaspSecurityHeadersAndCorrelationId_ISS067`). | `VERIFIED_FIXED` |
| **ISS-077** | **P1** | Cross-origin `http://localhost:8080/media/...` preload links (`[90003]`) and CSP `img-src https:` wildcard (`[10055]`) | Added `normalizeMediaUrl()` in `@homestay/shared-models` converting local backend media URLs to same-origin `/media/...`, expanded `/media` proxy rules in `proxy.conf.json` & `server.ts`, and tightened CSP `img-src` to `'self' data: blob:` (+ explicit `PUBLIC_MEDIA_ORIGIN` if set) (`shared-models.spec.ts` + `audit-360.spec.ts`). | `VERIFIED_FIXED` |
| **ISS-078** | **P1** | Static CSP `'unsafe-inline'`, `NgOptimizedImage` `fill` `'unsafe-hashes'`, missing COEP/strict COOP (`[90004]`), and font-swap CLS | Configured `<app-root ngCspNonce="__CSP_NONCE__">` + per-request CSPRNG nonce generation in `server.ts`, removed `'unsafe-inline'` and `'unsafe-hashes'` from `script-src`/`style-src`, replaced `NgOptimizedImage` `fill` attributes with explicit `width`/`height` + CSS sizing across Guest components, enforced `COOP: same-origin` & `COEP: credentialless`, and added metric-matched `'Cormorant Garamond Fallback'` `@font-face` (`audit-360.spec.ts`). | `VERIFIED_FIXED` |
| **ISS-079** | **P1** | `48` npm dev/CLI CVEs (`tar`/`domutils` etc.), missing `@vitest/coverage-v8`, mutable `@v4` CI tags, Semgrep `load-stress.mjs` findings | Added `overrides` (`beasties ^0.5.7`, `tar ^8.2.3`, `glob ^15.0.20`, `minimatch ^11.0.31`, `semver ^7.8.6`) + `@vitest/coverage-v8` in `frontend/package.json`; SHA-pinned `.github/workflows/ci.yml` actions; replaced `fetch` in `load-stress.mjs` with loopback-validated `node:http`/`node:https` requests. | `VERIFIED_FIXED` |

### Remaining Low/Info Informational Items in `zap-frontend-recheck.json` (Zero High / Zero Medium)
- **`10110` (Low, `1` instance):** Angular runtime bundle chunk (`chunk-622RSHIC.js`) contains Angular core's `DomSanitizerImpl.bypassSecurityTrustHtml` symbol name; Semgrep confirmed `0` `bypassSecurityTrust*` or `innerHTML` calls in workspace `frontend/src/` and `frontend/libs/`.
- **`10096` (Low, `5` instances):** Timestamp literals inside compiled JS runtime chunks (`chunk-622RSHIC.js`).
- **`10109` / `10049` (Informational):** SPA heuristic and explicit `Cache-Control: no-store` on dynamic HTML SSR responses.

---

## 3. Running SonarQube Upload Once `SONAR_TOKEN` Is Ready

1. Open `http://localhost:9000`, generate a Project/User token, and export it as `$env:SONAR_TOKEN`.
2. Run backend upload:
   `cd backend; .\mvnw.cmd sonar:sonar "-Dsonar.host.url=http://localhost:9000" "-Dsonar.token=$env:SONAR_TOKEN"`
3. Run frontend upload (`lcov.info` files already exist under `frontend/coverage/`):
   `docker run --rm --add-host=host.docker.internal:host-gateway -e SONAR_HOST_URL=http://host.docker.internal:9000 -e "SONAR_TOKEN=$env:SONAR_TOKEN" -v "${PWD}\frontend:/usr/src" sonarsource/sonar-scanner-cli`

---

## 4. Security Report Artifacts (`docs/security-reports/`, git-ignored)

- `semgrep.json` -> `semgrep-recheck.json`
- `trivy-fs.json` -> `trivy-fs-recheck.json`
- `trivy-jar.json` -> `trivy-jar-recheck.json`
- `trivy-npm-dev.json` -> `trivy-npm-dev-recheck.json`
- `trivy-git-secret.json`, `trivy-git-repo-secret.json`, `npm-audit.json`
- `zap-frontend.json`/`.html`/`.md` -> `zap-frontend-recheck.json`/`.html`/`.md`
- `zap-backend-unauth.json`/`.html`/`.md` -> `zap-backend-unauth-recheck.json`/`.html`/`.md`
- `zap-backend-auth.json`/`.html`/`.md` -> `zap-backend-auth-recheck.json`/`.html`/`.md`
- `openapi-baseline.json`
