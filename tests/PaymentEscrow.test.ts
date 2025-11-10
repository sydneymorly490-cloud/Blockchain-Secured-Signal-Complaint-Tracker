import { describe, it, expect, beforeEach } from "vitest";
import { stringAsciiCV, uintCV } from "@stacks/transactions";

const ERR_NOT_AUTHORIZED = 100;
const ERR_INVALID_AMOUNT = 101;
const ERR_INVALID_COMPLAINT_ID = 102;
const ERR_ESCROW_ALREADY_EXISTS = 103;
const ERR_ESCROW_NOT_FOUND = 104;
const ERR_INVALID_STATUS = 105;
const ERR_INSUFFICIENT_BALANCE = 106;
const ERR_RELEASE_NOT_AUTHORIZED = 107;
const ERR_REFUND_NOT_AUTHORIZED = 108;
const ERR_DISPUTE_NOT_ALLOWED = 109;
const ERR_INVALID_TIMESTAMP = 110;
const ERR_MAX_ESCROWS_EXCEEDED = 111;
const ERR_INVALID_PENALTY_RATE = 112;
const ERR_INVALID_GRACE_PERIOD = 113;
const ERR_AUTHORITY_NOT_VERIFIED = 114;
const ERR_INVALID_CURRENCY = 115;

interface Escrow {
  complaintId: number;
  amount: number;
  depositor: string;
  technician: string;
  status: string;
  timestamp: number;
  released: boolean;
  refunded: boolean;
  disputed: boolean;
  penaltyRate: number;
  gracePeriod: number;
  currency: string;
}

interface EscrowUpdate {
  updateAmount: number;
  updateStatus: string;
  updateTimestamp: number;
  updater: string;
}

interface Result<T> {
  ok: boolean;
  value: T;
}

class PaymentEscrowMock {
  state: {
    nextEscrowId: number;
    maxEscrows: number;
    creationFee: number;
    authorityContract: string | null;
    defaultPenaltyRate: number;
    defaultGracePeriod: number;
    escrows: Map<number, Escrow>;
    escrowsByComplaint: Map<number, number>;
    escrowUpdates: Map<number, EscrowUpdate>;
  } = {
    nextEscrowId: 0,
    maxEscrows: 500,
    creationFee: 500,
    authorityContract: null,
    defaultPenaltyRate: 5,
    defaultGracePeriod: 7,
    escrows: new Map(),
    escrowsByComplaint: new Map(),
    escrowUpdates: new Map(),
  };
  blockHeight: number = 0;
  caller: string = "ST1TEST";
  authorities: Set<string> = new Set(["ST1TEST"]);
  stxTransfers: Array<{ amount: number; from: string; to: string | null }> = [];
  tokenTransfers: Array<{ amount: number; from: string; to: string | null; memo: any }> = [];

  constructor() {
    this.reset();
  }

  reset() {
    this.state = {
      nextEscrowId: 0,
      maxEscrows: 500,
      creationFee: 500,
      authorityContract: null,
      defaultPenaltyRate: 5,
      defaultGracePeriod: 7,
      escrows: new Map(),
      escrowsByComplaint: new Map(),
      escrowUpdates: new Map(),
    };
    this.blockHeight = 0;
    this.caller = "ST1TEST";
    this.authorities = new Set(["ST1TEST"]);
    this.stxTransfers = [];
    this.tokenTransfers = [];
  }

  isVerifiedAuthority(principal: string): Result<boolean> {
    return { ok: true, value: this.authorities.has(principal) };
  }

  setAuthorityContract(contractPrincipal: string): Result<boolean> {
    if (contractPrincipal === "SP000000000000000000002Q6VF78") {
      return { ok: false, value: false };
    }
    if (this.state.authorityContract !== null) {
      return { ok: false, value: false };
    }
    this.state.authorityContract = contractPrincipal;
    return { ok: true, value: true };
  }

  setCreationFee(newFee: number): Result<boolean> {
    if (!this.state.authorityContract) return { ok: false, value: false };
    this.state.creationFee = newFee;
    return { ok: true, value: true };
  }

  setDefaultPenaltyRate(newRate: number): Result<boolean> {
    if (newRate > 20) return { ok: false, value: false };
    if (!this.state.authorityContract) return { ok: false, value: false };
    this.state.defaultPenaltyRate = newRate;
    return { ok: true, value: true };
  }

  setDefaultGracePeriod(newPeriod: number): Result<boolean> {
    if (newPeriod > 14) return { ok: false, value: false };
    if (!this.state.authorityContract) return { ok: false, value: false };
    this.state.defaultGracePeriod = newPeriod;
    return { ok: true, value: true };
  }

  deposit(
    complaintId: number,
    amount: number,
    technician: string,
    penaltyRate?: number,
    gracePeriod?: number,
    currency: string = "STX"
  ): Result<number> {
    if (this.state.nextEscrowId >= this.state.maxEscrows) return { ok: false, value: ERR_MAX_ESCROWS_EXCEEDED };
    if (complaintId <= 0) return { ok: false, value: ERR_INVALID_COMPLAINT_ID };
    if (amount <= 0) return { ok: false, value: ERR_INVALID_AMOUNT };
    if (!["STX", "sBTC"].includes(currency)) return { ok: false, value: ERR_INVALID_CURRENCY };
    if (this.state.escrowsByComplaint.has(complaintId)) return { ok: false, value: ERR_ESCROW_ALREADY_EXISTS };
    if (!this.state.authorityContract) return { ok: false, value: ERR_AUTHORITY_NOT_VERIFIED };

    const finalPenalty = penaltyRate ?? this.state.defaultPenaltyRate;
    const finalGrace = gracePeriod ?? this.state.defaultGracePeriod;
    if (finalPenalty > 20) return { ok: false, value: ERR_INVALID_PENALTY_RATE };
    if (finalGrace > 14) return { ok: false, value: ERR_INVALID_GRACE_PERIOD };

    if (currency === "STX") {
      this.stxTransfers.push({ amount, from: this.caller, to: "contract" });
    } else {
      this.tokenTransfers.push({ amount, from: this.caller, to: "contract", memo: null });
    }
    this.stxTransfers.push({ amount: this.state.creationFee, from: this.caller, to: this.state.authorityContract });

    const id = this.state.nextEscrowId;
    const escrow: Escrow = {
      complaintId,
      amount,
      depositor: this.caller,
      technician,
      status: "active",
      timestamp: this.blockHeight,
      released: false,
      refunded: false,
      disputed: false,
      penaltyRate: finalPenalty,
      gracePeriod: finalGrace,
      currency,
    };
    this.state.escrows.set(id, escrow);
    this.state.escrowsByComplaint.set(complaintId, id);
    this.state.nextEscrowId++;
    return { ok: true, value: id };
  }

  getEscrow(id: number): Escrow | null {
    return this.state.escrows.get(id) ?? null;
  }

  release(escrowId: number, caller: string): Result<boolean> {
    const escrow = this.state.escrows.get(escrowId);
    if (!escrow) return { ok: false, value: ERR_ESCROW_NOT_FOUND };
    if (!["active", "disputed"].includes(escrow.status) || escrow.released) return { ok: false, value: ERR_INVALID_STATUS };
    if (escrow.disputed) return { ok: false, value: ERR_DISPUTE_NOT_ALLOWED };
    if (caller !== escrow.technician && caller !== escrow.depositor) return { ok: false, value: ERR_RELEASE_NOT_AUTHORIZED };

    if (escrow.currency === "STX") {
      this.stxTransfers.push({ amount: escrow.amount, from: "contract", to: escrow.technician });
    } else {
      this.tokenTransfers.push({ amount: escrow.amount, from: "contract", to: escrow.technician, memo: null });
    }

    escrow.status = "released";
    escrow.released = true;
    escrow.timestamp = this.blockHeight;
    this.state.escrows.set(escrowId, escrow);
    this.state.escrowUpdates.set(escrowId, {
      updateAmount: escrow.amount,
      updateStatus: "released",
      updateTimestamp: this.blockHeight,
      updater: caller,
    });
    return { ok: true, value: true };
  }

  refund(escrowId: number, caller: string): Result<boolean> {
    const escrow = this.state.escrows.get(escrowId);
    if (!escrow) return { ok: false, value: ERR_ESCROW_NOT_FOUND };
    if (!["active", "disputed"].includes(escrow.status) || escrow.refunded) return { ok: false, value: ERR_INVALID_STATUS };
    if (escrow.disputed) return { ok: false, value: ERR_DISPUTE_NOT_ALLOWED };
    if (caller !== escrow.depositor) return { ok: false, value: ERR_REFUND_NOT_AUTHORIZED };

    if (escrow.currency === "STX") {
      this.stxTransfers.push({ amount: escrow.amount, from: "contract", to: escrow.depositor });
    } else {
      this.tokenTransfers.push({ amount: escrow.amount, from: "contract", to: escrow.depositor, memo: null });
    }

    escrow.status = "refunded";
    escrow.refunded = true;
    escrow.timestamp = this.blockHeight;
    this.state.escrows.set(escrowId, escrow);
    this.state.escrowUpdates.set(escrowId, {
      updateAmount: escrow.amount,
      updateStatus: "refunded",
      updateTimestamp: this.blockHeight,
      updater: caller,
    });
    return { ok: true, value: true };
  }

  dispute(escrowId: number, caller: string): Result<boolean> {
    const escrow = this.state.escrows.get(escrowId);
    if (!escrow) return { ok: false, value: ERR_ESCROW_NOT_FOUND };
    if (escrow.status !== "active") return { ok: false, value: ERR_INVALID_STATUS };
    if (escrow.disputed) return { ok: false, value: ERR_DISPUTE_NOT_ALLOWED };
    if (caller !== escrow.technician && caller !== escrow.depositor) return { ok: false, value: ERR_NOT_AUTHORIZED };

    escrow.status = "disputed";
    escrow.disputed = true;
    escrow.timestamp = this.blockHeight;
    this.state.escrows.set(escrowId, escrow);
    this.state.escrowUpdates.set(escrowId, {
      updateAmount: escrow.amount,
      updateStatus: "disputed",
      updateTimestamp: this.blockHeight,
      updater: caller,
    });
    return { ok: true, value: true };
  }

  resolveDispute(escrowId: number, toTechnician: boolean): Result<boolean> {
    if (!this.state.authorityContract) return { ok: false, value: ERR_AUTHORITY_NOT_VERIFIED };
    const escrow = this.state.escrows.get(escrowId);
    if (!escrow) return { ok: false, value: ERR_ESCROW_NOT_FOUND };
    if (escrow.status !== "disputed") return { ok: false, value: ERR_INVALID_STATUS };

    const recipient = toTechnician ? escrow.technician : escrow.depositor;
    if (escrow.currency === "STX") {
      this.stxTransfers.push({ amount: escrow.amount, from: "contract", to: recipient });
    } else {
      this.tokenTransfers.push({ amount: escrow.amount, from: "contract", to: recipient, memo: null });
    }

    escrow.status = toTechnician ? "released" : "refunded";
    escrow.released = toTechnician;
    escrow.refunded = !toTechnician;
    escrow.disputed = false;
    escrow.timestamp = this.blockHeight;
    this.state.escrows.set(escrowId, escrow);
    this.state.escrowUpdates.set(escrowId, {
      updateAmount: escrow.amount,
      updateStatus: toTechnician ? "released" : "refunded",
      updateTimestamp: this.blockHeight,
      updater: this.state.authorityContract ?? "authority",
    });
    return { ok: true, value: true };
  }

  getEscrowCount(): Result<number> {
    return { ok: true, value: this.state.nextEscrowId };
  }

  checkEscrowExistence(complaintId: number): Result<boolean> {
    return { ok: true, value: this.state.escrowsByComplaint.has(complaintId) };
  }
}

describe("PaymentEscrow", () => {
  let contract: PaymentEscrowMock;

  beforeEach(() => {
    contract = new PaymentEscrowMock();
    contract.reset();
  });

  it("deposits an escrow successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    const result = contract.deposit(1, 1000, "ST3TECH", 10, 5, "STX");
    expect(result.ok).toBe(true);
    expect(result.value).toBe(0);

    const escrow = contract.getEscrow(0);
    expect(escrow?.complaintId).toBe(1);
    expect(escrow?.amount).toBe(1000);
    expect(escrow?.depositor).toBe("ST1TEST");
    expect(escrow?.technician).toBe("ST3TECH");
    expect(escrow?.status).toBe("active");
    expect(escrow?.penaltyRate).toBe(10);
    expect(escrow?.gracePeriod).toBe(5);
    expect(escrow?.currency).toBe("STX");
    expect(contract.stxTransfers).toEqual([
      { amount: 1000, from: "ST1TEST", to: "contract" },
      { amount: 500, from: "ST1TEST", to: "ST2TEST" }
    ]);
  });

  it("rejects duplicate complaint ids", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.deposit(1, 1000, "ST3TECH", undefined, undefined, "STX");
    const result = contract.deposit(1, 2000, "ST4TECH", undefined, undefined, "STX");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_ESCROW_ALREADY_EXISTS);
  });

  it("rejects deposit without authority", () => {
    const result = contract.deposit(1, 1000, "ST3TECH", undefined, undefined, "STX");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_AUTHORITY_NOT_VERIFIED);
  });

  it("releases escrow successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.deposit(1, 1000, "ST3TECH", undefined, undefined, "STX");
    const result = contract.release(0, "ST3TECH");
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);

    const escrow = contract.getEscrow(0);
    expect(escrow?.status).toBe("released");
    expect(escrow?.released).toBe(true);
    expect(contract.stxTransfers).toEqual([
      { amount: 1000, from: "ST1TEST", to: "contract" },
      { amount: 500, from: "ST1TEST", to: "ST2TEST" },
      { amount: 1000, from: "contract", to: "ST3TECH" }
    ]);
  });

  it("refunds escrow successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.deposit(1, 1000, "ST3TECH", undefined, undefined, "STX");
    const result = contract.refund(0, "ST1TEST");
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);

    const escrow = contract.getEscrow(0);
    expect(escrow?.status).toBe("refunded");
    expect(escrow?.refunded).toBe(true);
    expect(contract.stxTransfers).toEqual([
      { amount: 1000, from: "ST1TEST", to: "contract" },
      { amount: 500, from: "ST1TEST", to: "ST2TEST" },
      { amount: 1000, from: "contract", to: "ST1TEST" }
    ]);
  });

  it("disputes escrow successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.deposit(1, 1000, "ST3TECH", undefined, undefined, "STX");
    const result = contract.dispute(0, "ST1TEST");
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);

    const escrow = contract.getEscrow(0);
    expect(escrow?.status).toBe("disputed");
    expect(escrow?.disputed).toBe(true);
  });

  it("resolves dispute to technician", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.deposit(1, 1000, "ST3TECH", undefined, undefined, "STX");
    contract.dispute(0, "ST1TEST");
    const result = contract.resolveDispute(0, true);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);

    const escrow = contract.getEscrow(0);
    expect(escrow?.status).toBe("released");
  });

  it("resolves dispute to depositor", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.deposit(1, 1000, "ST3TECH", undefined, undefined, "STX");
    contract.dispute(0, "ST1TEST");
    const result = contract.resolveDispute(0, false);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);

    const escrow = contract.getEscrow(0);
    expect(escrow?.status).toBe("refunded");
  });

  it("rejects release by unauthorized", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.deposit(1, 1000, "ST3TECH", undefined, undefined, "STX");
    const result = contract.release(0, "ST5FAKE");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_RELEASE_NOT_AUTHORIZED);
  });

  it("rejects release on disputed", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.deposit(1, 1000, "ST3TECH", undefined, undefined, "STX");
    contract.dispute(0, "ST1TEST");
    const result = contract.release(0, "ST3TECH");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_DISPUTE_NOT_ALLOWED);
  });

  it("handles token transfers for sBTC", () => {
    contract.setAuthorityContract("ST2TEST");
    const result = contract.deposit(1, 1000, "ST3TECH", undefined, undefined, "sBTC");
    expect(result.ok).toBe(true);
    expect(result.value).toBe(0);

    const escrow = contract.getEscrow(0);
    expect(escrow?.currency).toBe("sBTC");
    expect(contract.tokenTransfers).toEqual([
      { amount: 1000, from: "ST1TEST", to: "contract", memo: null }
    ]);
    expect(contract.stxTransfers).toEqual([
      { amount: 500, from: "ST1TEST", to: "ST2TEST" }
    ]);
  });

  it("uses default penalty and grace", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.setDefaultPenaltyRate(8);
    contract.setDefaultGracePeriod(10);
    const result = contract.deposit(1, 1000, "ST3TECH");
    expect(result.ok).toBe(true);

    const escrow = contract.getEscrow(0);
    expect(escrow?.penaltyRate).toBe(8);
    expect(escrow?.gracePeriod).toBe(10);
  });

  it("returns correct escrow count", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.deposit(1, 1000, "ST3TECH");
    contract.deposit(2, 2000, "ST4TECH");
    const count = contract.getEscrowCount();
    expect(count.value).toBe(2);
  });

  it("checks escrow existence correctly", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.deposit(1, 1000, "ST3TECH");
    let exists = contract.checkEscrowExistence(1);
    expect(exists.value).toBe(true);
    exists = contract.checkEscrowExistence(2);
    expect(exists.value).toBe(false);
  });

  it("rejects invalid currency", () => {
    contract.setAuthorityContract("ST2TEST");
    const result = contract.deposit(1, 1000, "ST3TECH", undefined, undefined, "INVALID");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_CURRENCY);
  });

  it("rejects max escrows exceeded", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.state.maxEscrows = 1;
    contract.deposit(1, 1000, "ST3TECH");
    const result = contract.deposit(2, 2000, "ST4TECH");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_MAX_ESCROWS_EXCEEDED);
  });

  it("parses parameters with Clarity types", () => {
    const status = stringAsciiCV("active");
    const amount = uintCV(1000);
    expect(status.value).toBe("active");
    expect(amount.value).toEqual(BigInt(1000));
  });
});