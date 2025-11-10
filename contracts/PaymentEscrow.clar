(impl-trait .trait-sip-010-ft-standard.sip-010-trait)
(impl-trait .trait-escrow.escrow-trait)

(define-constant ERR-NOT-AUTHORIZED u100)
(define-constant ERR-INVALID-AMOUNT u101)
(define-constant ERR-INVALID-COMPLAINT-ID u102)
(define-constant ERR-ESCROW-ALREADY-EXISTS u103)
(define-constant ERR-ESCROW-NOT-FOUND u104)
(define-constant ERR-INVALID-STATUS u105)
(define-constant ERR-INSUFFICIENT-BALANCE u106)
(define-constant ERR-RELEASE-NOT-AUTHORIZED u107)
(define-constant ERR-REFUND-NOT-AUTHORIZED u108)
(define-constant ERR-DISPUTE-NOT-ALLOWED u109)
(define-constant ERR-INVALID-TIMESTAMP u110)
(define-constant ERR-MAX-ESCROWS-EXCEEDED u111)
(define-constant ERR-INVALID-PENALTY-RATE u112)
(define-constant ERR-INVALID-GRACE-PERIOD u113)
(define-constant ERR-AUTHORITY-NOT-VERIFIED u114)
(define-constant ERR-INVALID-CURRENCY u115)

(define-data-var next-escrow-id uint u0)
(define-data-var max-escrows uint u500)
(define-data-var creation-fee uint u500)
(define-data-var authority-contract (optional principal) none)
(define-data-var default-penalty-rate uint u5)
(define-data-var default-grace-period uint u7)

(define-map escrows
  uint
  {
    complaint-id: uint,
    amount: uint,
    depositor: principal,
    technician: principal,
    status: (string-ascii 32),
    timestamp: uint,
    released: bool,
    refunded: bool,
    disputed: bool,
    penalty-rate: uint,
    grace-period: uint,
    currency: (string-ascii 10)
  }
)

(define-map escrows-by-complaint
  uint
  uint
)

(define-map escrow-updates
  uint
  {
    update-amount: uint,
    update-status: (string-ascii 32),
    update-timestamp: uint,
    updater: principal
  }
)

(define-fungible-token escrow-tokens u1000000)

(define-read-only (get-escrow (id uint))
  (map-get? escrows id)
)

(define-read-only (get-escrow-updates (id uint))
  (map-get? escrow-updates id)
)

(define-read-only (is-escrow-registered (complaint-id uint))
  (is-some (map-get? escrows-by-complaint complaint-id))
)

(define-private (validate-amount (amount uint))
  (if (> amount u0)
      (ok true)
      (err ERR-INVALID-AMOUNT))
)

(define-private (validate-complaint-id (id uint))
  (if (> id u0)
      (ok true)
      (err ERR-INVALID-COMPLAINT-ID))
)

(define-private (validate-status (status (string-ascii 32)))
  (if (or (is-eq status "active") (is-eq status "disputed") (is-eq status "released") (is-eq status "refunded"))
      (ok true)
      (err ERR-INVALID-STATUS))
)

(define-private (validate-timestamp (ts uint))
  (if (>= ts block-height)
      (ok true)
      (err ERR-INVALID-TIMESTAMP))
)

(define-private (validate-penalty-rate (rate uint))
  (if (<= rate u20)
      (ok true)
      (err ERR-INVALID-PENALTY-RATE))
)

(define-private (validate-grace-period (period uint))
  (if (<= period u14)
      (ok true)
      (err ERR-INVALID-GRACE-PERIOD))
)

(define-private (validate-currency (cur (string-ascii 10)))
  (if (or (is-eq cur "STX") (is-eq cur "sBTC"))
      (ok true)
      (err ERR-INVALID-CURRENCY))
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

(define-public (set-max-escrows (new-max uint))
  (begin
    (asserts! (> new-max u0) (err ERR-INVALID-AMOUNT))
    (asserts! (is-some (var-get authority-contract)) (err ERR-AUTHORITY-NOT-VERIFIED))
    (var-set max-escrows new-max)
    (ok true)
  )
)

(define-public (set-creation-fee (new-fee uint))
  (begin
    (asserts! (>= new-fee u0) (err ERR-INVALID-AMOUNT))
    (asserts! (is-some (var-get authority-contract)) (err ERR-AUTHORITY-NOT-VERIFIED))
    (var-set creation-fee new-fee)
    (ok true)
  )
)

(define-public (set-default-penalty-rate (new-rate uint))
  (begin
    (try! (validate-penalty-rate new-rate))
    (asserts! (is-some (var-get authority-contract)) (err ERR-AUTHORITY-NOT-VERIFIED))
    (var-set default-penalty-rate new-rate)
    (ok true)
  )
)

(define-public (set-default-grace-period (new-period uint))
  (begin
    (try! (validate-grace-period new-period))
    (asserts! (is-some (var-get authority-contract)) (err ERR-AUTHORITY-NOT-VERIFIED))
    (var-set default-grace-period new-period)
    (ok true)
  )
)

(define-public (deposit
  (complaint-id uint)
  (amount uint)
  (technician principal)
  (penalty-rate (optional uint))
  (grace-period (optional uint))
  (currency (string-ascii 10))
)
  (let (
        (next-id (var-get next-escrow-id))
        (current-max (var-get max-escrows))
        (authority (var-get authority-contract))
      )
    (asserts! (< next-id current-max) (err ERR-MAX-ESCROWS-EXCEEDED))
    (try! (validate-complaint-id complaint-id))
    (try! (validate-amount amount))
    (try! (validate-currency currency))
    (asserts! (is-none (map-get? escrows-by-complaint complaint-id)) (err ERR-ESCROW-ALREADY-EXISTS))
    (let (
          (final-penalty (match penalty-rate some-rate some-rate (var-get default-penalty-rate)))
          (final-grace (match grace-period some-period some-period (var-get default-grace-period)))
        )
      (try! (validate-penalty-rate final-penalty))
      (try! (validate-grace-period final-grace))
      (if (is-eq currency "STX")
          (try! (stx-transfer? amount tx-sender (as-contract tx-sender)))
          (try! (contract-call? .token-trait transfer amount tx-sender (as-contract tx-sender) none))
      )
      (let ((authority-recipient (unwrap! authority (err ERR-AUTHORITY-NOT-VERIFIED))))
        (try! (stx-transfer? (var-get creation-fee) tx-sender authority-recipient))
      )
      (map-set escrows next-id
        {
          complaint-id: complaint-id,
          amount: amount,
          depositor: tx-sender,
          technician: technician,
          status: "active",
          timestamp: block-height,
          released: false,
          refunded: false,
          disputed: false,
          penalty-rate: final-penalty,
          grace-period: final-grace,
          currency: currency
        }
      )
      (map-set escrows-by-complaint complaint-id next-id)
      (var-set next-escrow-id (+ next-id u1))
      (print { event: "escrow-deposited", id: next-id })
      (ok next-id)
    )
  )
)

(define-public (release (escrow-id uint) (caller principal))
  (let ((escrow (map-get? escrows escrow-id)))
    (match escrow
      e
        (begin
          (asserts! (is-eq (get status e) "active") (err ERR-INVALID-STATUS))
          (asserts! (or (is-eq caller (get technician e)) (is-eq caller (get depositor e))) (err ERR-RELEASE-NOT-AUTHORIZED))
          (asserts! (not (get released e)) (err ERR-INVALID-STATUS))
          (asserts! (not (get disputed e)) (err ERR-DISPUTE-NOT-ALLOWED))
          (let (
                (release-amount (get amount e))
                (tech (get technician e))
              )
            (if (is-eq (get currency e) "STX")
                (as-contract (try! (stx-transfer? release-amount tx-sender tech)))
                (as-contract (try! (contract-call? .token-trait transfer release-amount tx-sender tech none)))
            )
            (map-set escrows escrow-id
              (merge e
                {
                  status: "released",
                  released: true,
                  timestamp: block-height
                }
              )
            )
            (map-set escrow-updates escrow-id
              {
                update-amount: release-amount,
                update-status: "released",
                update-timestamp: block-height,
                updater: caller
              }
            )
            (print { event: "escrow-released", id: escrow-id })
            (ok true)
          )
        )
      (err ERR-ESCROW-NOT-FOUND)
    )
  )
)

(define-public (refund (escrow-id uint) (caller principal))
  (let ((escrow (map-get? escrows escrow-id)))
    (match escrow
      e
        (begin
          (asserts! (is-eq (get status e) "active") (err ERR-INVALID-STATUS))
          (asserts! (is-eq caller (get depositor e)) (err ERR-REFUND-NOT-AUTHORIZED))
          (asserts! (not (get refunded e)) (err ERR-INVALID-STATUS))
          (asserts! (not (get disputed e)) (err ERR-DISPUTE-NOT-ALLOWED))
          (let (
                (refund-amount (get amount e))
                (depositor (get depositor e))
              )
            (if (is-eq (get currency e) "STX")
                (as-contract (try! (stx-transfer? refund-amount depositor tx-sender)))
                (as-contract (try! (contract-call? .token-trait transfer refund-amount depositor tx-sender none)))
            )
            (map-set escrows escrow-id
              (merge e
                {
                  status: "refunded",
                  refunded: true,
                  timestamp: block-height
                }
              )
            )
            (map-set escrow-updates escrow-id
              {
                update-amount: refund-amount,
                update-status: "refunded",
                update-timestamp: block-height,
                updater: caller
              }
            )
            (print { event: "escrow-refunded", id: escrow-id })
            (ok true)
          )
        )
      (err ERR-ESCROW-NOT-FOUND)
    )
  )
)

(define-public (dispute (escrow-id uint) (caller principal))
  (let ((escrow (map-get? escrows escrow-id)))
    (match escrow
      e
        (begin
          (asserts! (is-eq (get status e) "active") (err ERR-INVALID-STATUS))
          (asserts! (or (is-eq caller (get technician e)) (is-eq caller (get depositor e))) (err ERR-NOT-AUTHORIZED))
          (asserts! (not (get disputed e)) (err ERR-DISPUTE-NOT-ALLOWED))
          (map-set escrows escrow-id
            (merge e
              {
                status: "disputed",
                disputed: true,
                timestamp: block-height
              }
            )
          )
          (map-set escrow-updates escrow-id
            {
              update-amount: (get amount e),
              update-status: "disputed",
              update-timestamp: block-height,
              updater: caller
            }
          )
          (print { event: "escrow-disputed", id: escrow-id })
          (ok true)
        )
      (err ERR-ESCROW-NOT-FOUND)
    )
  )
)

(define-public (resolve-dispute (escrow-id uint) (to-technician bool))
  (asserts! (is-some (var-get authority-contract)) (err ERR-AUTHORITY-NOT-VERIFIED))
  (let ((escrow (map-get? escrows escrow-id)))
    (match escrow
      e
        (begin
          (asserts! (is-eq (get status e) "disputed") (err ERR-INVALID-STATUS))
          (if to-technician
              (try! (release escrow-id (get technician e)))
              (try! (refund escrow-id (get depositor e)))
          )
          (ok true)
        )
      (err ERR-ESCROW-NOT-FOUND)
    )
  )
)

(define-read-only (get-escrow-count)
  (var-get next-escrow-id)
)

(define-public (check-escrow-existence (complaint-id uint))
  (ok (is-escrow-registered complaint-id))
)