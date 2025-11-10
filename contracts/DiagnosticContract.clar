;; DiagnosticContract.clar

(define-constant ERR-NOT-AUTHORIZED u100)
(define-constant ERR-INVALID-COMPLAINT-ID u101)
(define-constant ERR-INVALID-DIAGNOSTIC-TYPE u102)
(define-constant ERR-INVALID-PROVIDER u103)
(define-constant ERR-INVALID-CONFIDENCE u104)
(define-constant ERR-INVALID-DETAILS u105)
(define-constant ERR-DIAGNOSTIC-ALREADY-EXISTS u106)
(define-constant ERR-DIAGNOSTIC-NOT-FOUND u107)
(define-constant ERR-INVALID-TIMESTAMP u108)
(define-constant ERR-AUTHORITY-NOT-VERIFIED u109)
(define-constant ERR-INVALID-FEE u110)
(define-constant ERR-MAX-DIAGNOSTICS-EXCEEDED u111)
(define-constant ERR-INVALID-STATUS u112)
(define-constant ERR-ORACLE-NOT-VERIFIED u113)
(define-constant ERR-SIGNATURE-MISMATCH u114)

(define-data-var next-diagnostic-id uint u0)
(define-data-var max-diagnostics uint u500)
(define-data-var diagnostic-fee uint u500)
(define-data-var authority-contract (optional principal) none)
(define-data-var oracle-contract (optional principal) none)

(define-map diagnostics
  uint
  {
    id: uint,
    complaint-id: uint,
    provider: principal,
    diagnostic-type: (string-ascii 32),
    result: bool,
    confidence: uint,
    details: (string-utf8 256),
    timestamp: uint,
    status: (string-ascii 32),
    verified: bool
  }
)

(define-map providers
  principal
  {
    name: (string-utf8 100),
    is-active: bool,
    registration-timestamp: uint
  }
)

(define-map diagnostic-updates
  uint
  {
    update-id: uint,
    update-confidence: uint,
    update-details: (string-utf8 256),
    update-timestamp: uint,
    updater: principal
  }
)

(define-trait diagnostic-trait
  (
    (request-diagnostic (uint (string-ascii 32) principal) (response uint uint))
    (submit-result (uint bool uint (string-utf8 256) (buff 65)) (response bool uint))
    (verify-result (uint principal) (response bool uint))
    (get-diagnostic (uint) (response (optional {id: uint, complaint-id: uint, provider: principal, diagnostic-type: (string-ascii 32), result: bool, confidence: uint, details: (string-utf8 256), timestamp: uint, status: (string-ascii 32), verified: bool}) uint))
  )
)

(define-read-only (get-diagnostic (id uint))
  (ok (map-get? diagnostics id))
)

(define-read-only (get-provider (provider principal))
  (map-get? providers provider)
)

(define-read-only (is-diagnostic-pending (id uint))
  (match (map-get? diagnostics id)
    some-diag (is-eq (get status some-diag) "pending")
    false
  )
)

(define-read-only (get-diagnostic-count)
  (ok (var-get next-diagnostic-id))
)

(define-private (validate-complaint-id (cid uint))
  (if (> cid u0)
      (ok true)
      (err ERR-INVALID-COMPLAINT-ID))
)

(define-private (validate-diagnostic-type (dtype (string-ascii 32)))
  (if (or (is-eq dtype "signal") (is-eq dtype "network") (is-eq dtype "device"))
      (ok true)
      (err ERR-INVALID-DIAGNOSTIC-TYPE))
)

(define-private (validate-provider (prov principal))
  (match (map-get? providers prov)
    some-prov (if (get is-active some-prov) (ok true) (err ERR-INVALID-PROVIDER))
    (err ERR-INVALID-PROVIDER))
)

(define-private (validate-confidence (conf uint))
  (if (and (<= conf u100) (> conf u0))
      (ok true)
      (err ERR-INVALID-CONFIDENCE))
)

(define-private (validate-details (det (string-utf8 256)))
  (if (and (> (len det) u0) (<= (len det) u256))
      (ok true)
      (err ERR-INVALID-DETAILS))
)

(define-private (validate-timestamp (ts uint))
  (if (>= ts block-height)
      (ok true)
      (err ERR-INVALID-TIMESTAMP))
)

(define-private (validate-status (stat (string-ascii 32)))
  (if (or (is-eq stat "pending") (is-eq stat "completed") (is-eq stat "verified"))
      (ok true)
      (err ERR-INVALID-STATUS))
)

(define-private (validate-signature (sig (buff 65)) (expected (buff 65)))
  (if (is-eq sig expected)
      (ok true)
      (err ERR-SIGNATURE-MISMATCH))
)

(define-private (validate-principal (p principal))
  (if (not (is-eq p 'SP000000000000000000002Q6VF78))
      (ok true)
      (err ERR-NOT-AUTHORIZED))
)

(define-public (set-authority-contract (contract-principal principal))
  (begin
    (try! (validate-principal contract-principal))
    (asserts! (is-none (var-get authority-contract)) (err ERR-AUTHORITY-NOT-VERIFIED))
    (var-set authority-contract (some contract-principal))
    (ok true)
  )
)

(define-public (set-oracle-contract (oracle-principal principal))
  (begin
    (asserts! (is-some (var-get authority-contract)) (err ERR-AUTHORITY-NOT-VERIFIED))
    (var-set oracle-contract (some oracle-principal))
    (ok true)
  )
)

(define-public (set-diagnostic-fee (new-fee uint))
  (begin
    (asserts! (>= new-fee u0) (err ERR-INVALID-FEE))
    (asserts! (is-some (var-get authority-contract)) (err ERR-AUTHORITY-NOT-VERIFIED))
    (var-set diagnostic-fee new-fee)
    (ok true)
  )
)

(define-public (register-provider (prov-name (string-utf8 100)))
  (begin
    (asserts! (is-some (var-get authority-contract)) (err ERR-AUTHORITY-NOT-VERIFIED))
    (try! (validate-details (string-ascii-as-utf8 prov-name)))
    (map-set providers tx-sender
      {
        name: prov-name,
        is-active: true,
        registration-timestamp: block-height
      }
    )
    (ok true)
  )
)

(define-public (deactivate-provider (target-provider principal))
  (begin
    (asserts! (is-some (var-get authority-contract)) (err ERR-AUTHORITY-NOT-VERIFIED))
    (match (map-get? providers target-provider)
      some-prov
        (begin
          (map-set providers target-provider (merge some-prov {is-active: false}))
          (ok true)
        )
      (err ERR-INVALID-PROVIDER)
    )
  )
)

(define-public (request-diagnostic (complaint-id uint) (diagnostic-type (string-ascii 32)) (provider principal))
  (let (
        (next-id (var-get next-diagnostic-id))
        (current-max (var-get max-diagnostics))
        (authority (var-get authority-contract))
      )
    (asserts! (< next-id current-max) (err ERR-MAX-DIAGNOSTICS-EXCEEDED))
    (try! (validate-complaint-id complaint-id))
    (try! (validate-diagnostic-type diagnostic-type))
    (try! (validate-provider provider))
    (asserts! (is-none (map-get? diagnostics next-id)) (err ERR-DIAGNOSTIC-ALREADY-EXISTS))
    (asserts! (is-some authority) (err ERR-AUTHORITY-NOT-VERIFIED))
    (let ((authority-recipient (unwrap! authority (err ERR-AUTHORITY-NOT-VERIFIED))))
      (try! (stx-transfer? (var-get diagnostic-fee) tx-sender authority-recipient))
    )
    (map-set diagnostics next-id
      {
        id: next-id,
        complaint-id: complaint-id,
        provider: provider,
        diagnostic-type: diagnostic-type,
        result: false,
        confidence: u0,
        details: (string-ascii-as-utf8 ""),
        timestamp: block-height,
        status: "pending",
        verified: false
      }
    )
    (var-set next-diagnostic-id (+ next-id u1))
    (print { event: "diagnostic-requested", id: next-id })
    (ok next-id)
  )
)

(define-public (submit-result (diagnostic-id uint) (result bool) (confidence uint) (details (string-utf8 256)) (signature (buff 65)))
  (let ((oracle (var-get oracle-contract)))
    (asserts! (is-some oracle) (err ERR-ORACLE-NOT-VERIFIED))
    (let ((expected-sig (unwrap! oracle (buff-from-string "mock-sig"))))
      (try! (validate-signature signature expected-sig))
    )
    (match (map-get? diagnostics diagnostic-id)
      some-diag
        (begin
          (try! (validate-confidence confidence))
          (try! (validate-details details))
          (try! (validate-status "completed"))
          (map-set diagnostics diagnostic-id
            (merge some-diag
              {
                result: result,
                confidence: confidence,
                details: details,
                timestamp: block-height,
                status: "completed"
              }
            )
          )
          (map-set diagnostic-updates diagnostic-id
            {
              update-id: diagnostic-id,
              update-confidence: confidence,
              update-details: details,
              update-timestamp: block-height,
              updater: tx-sender
            }
          )
          (print { event: "result-submitted", id: diagnostic-id })
          (ok true)
        )
      (err ERR-DIAGNOSTIC-NOT-FOUND)
    )
  )
)

(define-public (verify-result (diagnostic-id uint) (verifier principal))
  (match (map-get? diagnostics diagnostic-id)
    some-diag
      (begin
        (asserts! (is-eq (get status some-diag) "completed") (err ERR-INVALID-STATUS))
        (map-set diagnostics diagnostic-id
          (merge some-diag {verified: true, status: "verified"})
        )
        (print { event: "result-verified", id: diagnostic-id })
        (ok true)
      )
    (err ERR-DIAGNOSTIC-NOT-FOUND)
  )
)