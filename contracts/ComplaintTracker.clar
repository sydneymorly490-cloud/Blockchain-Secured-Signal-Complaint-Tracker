(define-constant ERR-NOT-AUTHORIZED u100)
(define-constant ERR-INVALID-DESCRIPTION u101)
(define-constant ERR-INVALID-LOCATION u102)
(define-constant ERR-INVALID-SIGNAL-STRENGTH u103)
(define-constant ERR-INVALID-DEVICE-TYPE u104)
(define-constant ERR-INVALID-NETWORK-PROVIDER u105)
(define-constant ERR-COMPLAINT-ALREADY-EXISTS u106)
(define-constant ERR-COMPLAINT-NOT-FOUND u107)
(define-constant ERR-INVALID-TIMESTAMP u108)
(define-constant ERR-AUTHORITY-NOT-VERIFIED u109)
(define-constant ERR-INVALID-STATUS u110)
(define-constant ERR-INVALID-PRIORITY u111)
(define-constant ERR-COMPLAINT-UPDATE-NOT-ALLOWED u112)
(define-constant ERR-INVALID-UPDATE-PARAM u113)
(define-constant ERR-MAX-COMPLAINTS-EXCEEDED u114)
(define-constant ERR-INVALID-COMPLAINT-TYPE u115)
(define-constant ERR-INVALID-RESOLUTION_NOTES u116)
(define-constant ERR-INVALID-ASSIGNED_TECH u117)
(define-constant ERR-INVALID-CATEGORY u118)
(define-constant ERR-INVALID-EVIDENCE u119)
(define-constant ERR-INVALID-URGENCY u120)

(define-data-var next-complaint-id uint u0)
(define-data-var max-complaints uint u10000)
(define-data-var submission-fee uint u500)
(define-data-var authority-contract (optional principal) none)

(define-map complaints
  uint
  {
    submitter: principal,
    description: (string-utf8 256),
    location: (string-ascii 64),
    signal-strength: uint,
    device-type: (string-utf8 50),
    network-provider: (string-utf8 50),
    status: (string-ascii 32),
    timestamp: uint,
    priority: uint,
    complaint-type: (string-utf8 50),
    resolution-notes: (string-utf8 512),
    assigned-tech: (optional principal),
    category: (string-utf8 50),
    evidence: (optional (buff 1024)),
    urgency: uint
  }
)

(define-map complaints-by-submitter
  principal
  (list 100 uint))

(define-map complaint-updates
  uint
  {
    update-description: (string-utf8 256),
    update-location: (string-ascii 64),
    update-timestamp: uint,
    updater: principal
  }
)

(define-read-only (get-complaint (id uint))
  (map-get? complaints id)
)

(define-read-only (get-complaint-updates (id uint))
  (map-get? complaint-updates id)
)

(define-read-only (get-complaints-by-submitter (submitter principal))
  (default-to (list) (map-get? complaints-by-submitter submitter))
)

(define-private (validate-description (desc (string-utf8 256)))
  (if (and (> (len desc) u0) (<= (len desc) u256))
      (ok true)
      (err ERR-INVALID-DESCRIPTION))
)

(define-private (validate-location (loc (string-ascii 64)))
  (if (and (> (len loc) u0) (<= (len loc) u64))
      (ok true)
      (err ERR-INVALID-LOCATION))
)

(define-private (validate-signal-strength (strength uint))
  (if (and (>= strength u0) (<= strength u100))
      (ok true)
      (err ERR-INVALID-SIGNAL-STRENGTH))
)

(define-private (validate-device-type (dtype (string-utf8 50)))
  (if (and (> (len dtype) u0) (<= (len dtype) u50))
      (ok true)
      (err ERR-INVALID-DEVICE-TYPE))
)

(define-private (validate-network-provider (provider (string-utf8 50)))
  (if (and (> (len provider) u0) (<= (len provider) u50))
      (ok true)
      (err ERR-INVALID-NETWORK-PROVIDER))
)

(define-private (validate-timestamp (ts uint))
  (if (>= ts block-height)
      (ok true)
      (err ERR-INVALID-TIMESTAMP))
)

(define-private (validate-complaint-type (ctype (string-utf8 50)))
  (if (or (is-eq ctype "signal-loss") (is-eq ctype "interference") (is-eq ctype "coverage-gap"))
      (ok true)
      (err ERR-INVALID-COMPLAINT-TYPE))
)

(define-private (validate-priority (prio uint))
  (if (and (>= prio u1) (<= prio u5))
      (ok true)
      (err ERR-INVALID-PRIORITY))
)

(define-private (validate-resolution-notes (notes (string-utf8 512)))
  (if (<= (len notes) u512)
      (ok true)
      (err ERR-INVALID-RESOLUTION_NOTES))
)

(define-private (validate-assigned-tech (tech (optional principal)))
  (ok true)
)

(define-private (validate-category (cat (string-utf8 50)))
  (if (or (is-eq cat "residential") (is-eq cat "commercial") (is-eq cat "public"))
      (ok true)
      (err ERR-INVALID-CATEGORY))
)

(define-private (validate-evidence (ev (optional (buff 1024))))
  (match ev
    some-ev (if (<= (len some-ev) u1024) (ok true) (err ERR-INVALID-EVIDENCE))
    (ok true))
)

(define-private (validate-urgency (urg uint))
  (if (and (>= urg u1) (<= urg u10))
      (ok true)
      (err ERR-INVALID-URGENCY))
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

(define-public (set-max-complaints (new-max uint))
  (begin
    (asserts! (> new-max u0) (err ERR-MAX_COMPLAINTS-EXCEEDED))
    (asserts! (is-some (var-get authority-contract)) (err ERR-AUTHORITY-NOT-VERIFIED))
    (var-set max-complaints new-max)
    (ok true)
  )
)

(define-public (set-submission-fee (new-fee uint))
  (begin
    (asserts! (>= new-fee u0) (err ERR-INVALID-UPDATE-PARAM))
    (asserts! (is-some (var-get authority-contract)) (err ERR-AUTHORITY-NOT-VERIFIED))
    (var-set submission-fee new-fee)
    (ok true)
  )
)

(define-public (submit-complaint
  (description (string-utf8 256))
  (location (string-ascii 64))
  (signal-strength uint)
  (device-type (string-utf8 50))
  (network-provider (string-utf8 50))
  (complaint-type (string-utf8 50))
  (priority uint)
  (category (string-utf8 50))
  (evidence (optional (buff 1024)))
  (urgency uint)
)
  (let (
        (next-id (var-get next-complaint-id))
        (current-max (var-get max-complaints))
        (authority (var-get authority-contract))
        (submitter tx-sender)
        (current-list (get-complaints-by-submitter submitter))
      )
    (asserts! (< next-id current-max) (err ERR-MAX_COMPLAINTS-EXCEEDED))
    (try! (validate-description description))
    (try! (validate-location location))
    (try! (validate-signal-strength signal-strength))
    (try! (validate-device-type device-type))
    (try! (validate-network-provider network-provider))
    (try! (validate-complaint-type complaint-type))
    (try! (validate-priority priority))
    (try! (validate-category category))
    (try! (validate-evidence evidence))
    (try! (validate-urgency urgency))
    (let ((authority-recipient (unwrap! authority (err ERR-AUTHORITY-NOT-VERIFIED))))
      (try! (stx-transfer? (var-get submission-fee) tx-sender authority-recipient))
    )
    (map-set complaints next-id
      {
        submitter: submitter,
        description: description,
        location: location,
        signal-strength: signal-strength,
        device-type: device-type,
        network-provider: network-provider,
        status: "pending",
        timestamp: block-height,
        priority: priority,
        complaint-type: complaint-type,
        resolution-notes: "",
        assigned-tech: none,
        category: category,
        evidence: evidence,
        urgency: urgency
      }
    )
    (map-set complaints-by-submitter submitter (unwrap-panic (as-max-len? (append current-list next-id) u100)))
    (var-set next-complaint-id (+ next-id u1))
    (print { event: "complaint-submitted", id: next-id })
    (ok next-id)
  )
)

(define-public (update-complaint
  (complaint-id uint)
  (update-description (string-utf8 256))
  (update-location (string-ascii 64))
)
  (let ((complaint (map-get? complaints complaint-id)))
    (match complaint
      c
        (begin
          (asserts! (is-eq (get submitter c) tx-sender) (err ERR-NOT-AUTHORIZED))
          (try! (validate-description update-description))
          (try! (validate-location update-location))
          (map-set complaints complaint-id
            (merge c
              {
                description: update-description,
                location: update-location,
                timestamp: block-height
              }
            )
          )
          (map-set complaint-updates complaint-id
            {
              update-description: update-description,
              update-location: update-location,
              update-timestamp: block-height,
              updater: tx-sender
            }
          )
          (print { event: "complaint-updated", id: complaint-id })
          (ok true)
        )
      (err ERR-COMPLAINT-NOT-FOUND)
    )
  )
)

(define-public (update-status (id uint) (new-status (string-ascii 32)))
  (let ((complaint (map-get? complaints id)))
    (match complaint
      c
        (begin
          (asserts! (is-some (var-get authority-contract)) (err ERR-AUTHORITY-NOT-VERIFIED))
          (map-set complaints id (merge c { status: new-status }))
          (ok true)
        )
      (err ERR-COMPLAINT-NOT-FOUND)
    )
  )
)

(define-public (assign-tech (id uint) (tech principal))
  (let ((complaint (map-get? complaints id)))
    (match complaint
      c
        (begin
          (asserts! (is-some (var-get authority-contract)) (err ERR-AUTHORITY-NOT-VERIFIED))
          (map-set complaints id (merge c { assigned-tech: (some tech) }))
          (ok true)
        )
      (err ERR-COMPLAINT-NOT-FOUND)
    )
  )
)

(define-public (add-resolution-notes (id uint) (notes (string-utf8 512)))
  (let ((complaint (map-get? complaints id)))
    (match complaint
      c
        (begin
          (asserts! (or (is-eq (get submitter c) tx-sender) (is-eq (unwrap-panic (get assigned-tech c)) tx-sender)) (err ERR-NOT-AUTHORIZED))
          (try! (validate-resolution-notes notes))
          (map-set complaints id (merge c { resolution-notes: notes }))
          (ok true)
        )
      (err ERR-COMPLAINT-NOT-FOUND)
    )
  )
)

(define-public (get-complaint-count)
  (ok (var-get next-complaint-id))
)

(define-public (get-complaint-status (id uint))
  (match (map-get? complaints id)
    some-c (ok (get status some-c))
    (err ERR-COMPLAINT-NOT-FOUND)
  )
)