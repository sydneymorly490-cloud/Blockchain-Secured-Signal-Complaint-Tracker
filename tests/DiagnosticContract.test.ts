// diagnostic.test.ts

import { describe, it, expect, beforeEach } from "vitest";
import { stringUtf8CV, uintCV, principalCV, boolCV, bufferCV, asciiCV } from "@stacks/transactions";

const ERR_NOT_AUTHORIZED = 100;
const ERR_INVALID_COMPLAINT_ID = 101;
const ERR_INVALID_DIAGNOSTIC_TYPE = 102;
const ERR_INVALID_PROVIDER = 103;
const ERR_INVALID_CONFIDENCE = 104;
const ERR_INVALID_DETAILS = 105;
const ERR_DIAGNOSTIC_ALREADY_EXISTS = 106;
const ERR_DIAGNOSTIC_NOT_FOUND = 107;
const ERR_INVALID_STATUS = 112;
const ERR_ORACLE_NOT_VERIFIED = 113;
const ERR_SIGNATURE_MISMATCH = 114;
const ERR_MAX_DIAGNOSTICS_EXCEEDED = 111;
const ERR_AUTHORITY_NOT_VERIFIED = 109;

interface Diagnostic {
  id: number;
  complaintId: number;
  provider: string;
  diagnosticType: string;
  result: boolean;
  confidence: number;
  details: string;
  timestamp: number;
  status: string;
  verified: boolean;
}

interface Provider {
  name: string;
  isActive: boolean;
  registrationTimestamp: number;
}

interface DiagnosticUpdate {
  updateId: number;
  updateConfidence: number;
  updateDetails: string;
  updateTimestamp: number;
  updater: string;
}

interface Result<T> {
  ok: boolean;
  value: T;
}

class DiagnosticMock {
  state: {
    nextDiagnosticId: number;
    maxDiagnostics: number;
    diagnosticFee: number;
    authorityContract: string | null;
    oracleContract: string | null;
    diagnostics: Map<number, Diagnostic>;
    providers: Map<string, Provider>;
    diagnosticUpdates: Map<number, DiagnosticUpdate>;
  } = {
    nextDiagnosticId: 0,
    maxDiagnostics: 500,
    diagnosticFee: 500,
    authorityContract: null,
    oracleContract: null,
    diagnostics: new Map(),
    providers: new Map(),
    diagnosticUpdates: new Map(),
  };
  blockHeight: number = 0;
  caller: string = "ST1TEST";
  authorities: Set<string> = new Set(["ST1TEST"]);
  stxTransfers: Array<{ amount: number; from: string; to: string | null }> = [];

  constructor() {
    this.reset();
  }

  reset() {
    this.state = {
      nextDiagnosticId: 0,
      maxDiagnostics: 500,
      diagnosticFee: 500,
      authorityContract: null,
      oracleContract: null,
      diagnostics: new Map(),
      providers: new Map(),
      diagnosticUpdates: new Map(),
    };
    this.blockHeight = 0;
    this.caller = "ST1TEST";
    this.authorities = new Set(["ST1TEST"]);
    this.stxTransfers = [];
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

  setOracleContract(oraclePrincipal: string): Result<boolean> {
    if (!this.state.authorityContract) return { ok: false, value: false };
    this.state.oracleContract = oraclePrincipal;
    return { ok: true, value: true };
  }

  setDiagnosticFee(newFee: number): Result<boolean> {
    if (!this.state.authorityContract) return { ok: false, value: false };
    if (newFee < 0) return { ok: false, value: false };
    this.state.diagnosticFee = newFee;
    return { ok: true, value: true };
  }

  registerProvider(provName: string): Result<boolean> {
    if (!this.state.authorityContract) return { ok: false, value: false };
    if (!provName || provName.length > 100) return { ok: false, value: false };
    this.state.providers.set(this.caller, {
      name: provName,
      isActive: true,
      registrationTimestamp: this.blockHeight,
    });
    return { ok: true, value: true };
  }

  deactivateProvider(targetProvider: string): Result<boolean> {
    if (!this.state.authorityContract) return { ok: false, value: false };
    const provider = this.state.providers.get(targetProvider);
    if (!provider) return { ok: false, value: false };
    this.state.providers.set(targetProvider, { ...provider, isActive: false });
    return { ok: true, value: true };
  }

  requestDiagnostic(
    complaintId: number,
    diagnosticType: string,
    provider: string
  ): Result<number> {
    if (this.state.nextDiagnosticId >= this.state.maxDiagnostics) return { ok: false, value: ERR_MAX_DIAGNOSTICS_EXCEEDED };
    if (complaintId <= 0) return { ok: false, value: ERR_INVALID_COMPLAINT_ID };
    if (!["signal", "network", "device"].includes(diagnosticType)) return { ok: false, value: ERR_INVALID_DIAGNOSTIC_TYPE };
    if (!this.state.providers.has(provider) || !this.state.providers.get(provider)?.isActive) return { ok: false, value: ERR_INVALID_PROVIDER };
    if (this.state.diagnostics.has(this.state.nextDiagnosticId)) return { ok: false, value: ERR_DIAGNOSTIC_ALREADY_EXISTS };
    if (!this.state.authorityContract) return { ok: false, value: ERR_AUTHORITY_NOT_VERIFIED };
    this.stxTransfers.push({ amount: this.state.diagnosticFee, from: this.caller, to: this.state.authorityContract });

    const id = this.state.nextDiagnosticId;
    const diagnostic: Diagnostic = {
      id,
      complaintId,
      provider,
      diagnosticType,
      result: false,
      confidence: 0,
      details: "",
      timestamp: this.blockHeight,
      status: "pending",
      verified: false,
    };
    this.state.diagnostics.set(id, diagnostic);
    this.state.nextDiagnosticId++;
    return { ok: true, value: id };
  }

  submitResult(
    diagnosticId: number,
    result: boolean,
    confidence: number,
    details: string,
    signature: Buffer
  ): Result<boolean> {
    if (!this.state.oracleContract) return { ok: false, value: ERR_ORACLE_NOT_VERIFIED };
    const expectedSig = Buffer.from("mock-sig");
    if (!signature.equals(expectedSig)) return { ok: false, value: ERR_SIGNATURE_MISMATCH };
    const diagnostic = this.state.diagnostics.get(diagnosticId);
    if (!diagnostic) return { ok: false, value: ERR_DIAGNOSTIC_NOT_FOUND };
    if (confidence <= 0 || confidence > 100) return { ok: false, value: ERR_INVALID_CONFIDENCE };
    if (!details || details.length > 256) return { ok: false, value: ERR_INVALID_DETAILS };
    if (diagnostic.status !== "pending") return { ok: false, value: ERR_INVALID_STATUS };

    const updated: Diagnostic = {
      ...diagnostic,
      result,
      confidence,
      details,
      timestamp: this.blockHeight,
      status: "completed",
    };
    this.state.diagnostics.set(diagnosticId, updated);
    this.state.diagnosticUpdates.set(diagnosticId, {
      updateId: diagnosticId,
      updateConfidence: confidence,
      updateDetails: details,
      updateTimestamp: this.blockHeight,
      updater: this.caller,
    });
    return { ok: true, value: true };
  }

  verifyResult(diagnosticId: number, verifier: string): Result<boolean> {
    const diagnostic = this.state.diagnostics.get(diagnosticId);
    if (!diagnostic) return { ok: false, value: ERR_DIAGNOSTIC_NOT_FOUND };
    if (diagnostic.status !== "completed") return { ok: false, value: ERR_INVALID_STATUS };

    const verified: Diagnostic = {
      ...diagnostic,
      verified: true,
      status: "verified",
    };
    this.state.diagnostics.set(diagnosticId, verified);
    return { ok: true, value: true };
  }

  getDiagnostic(id: number): Diagnostic | null {
    return this.state.diagnostics.get(id) || null;
  }

  getDiagnosticCount(): Result<number> {
    return { ok: true, value: this.state.nextDiagnosticId };
  }

  isDiagnosticPending(id: number): boolean {
    const diagnostic = this.state.diagnostics.get(id);
    return diagnostic ? diagnostic.status === "pending" : false;
  }
}

describe("DiagnosticContract", () => {
  let contract: DiagnosticMock;

  beforeEach(() => {
    contract = new DiagnosticMock();
    contract.reset();
  });

  it("sets authority contract successfully", () => {
    const result = contract.setAuthorityContract("ST2TEST");
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    expect(contract.state.authorityContract).toBe("ST2TEST");
  });

  it("rejects invalid authority contract", () => {
    const result = contract.setAuthorityContract("SP000000000000000000002Q6VF78");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(false);
  });

  it("sets oracle contract successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    const result = contract.setOracleContract("ST3ORACLE");
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    expect(contract.state.oracleContract).toBe("ST3ORACLE");
  });

  it("rejects oracle contract without authority", () => {
    const result = contract.setOracleContract("ST3ORACLE");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(false);
  });

  it("sets diagnostic fee successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    const result = contract.setDiagnosticFee(1000);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    expect(contract.state.diagnosticFee).toBe(1000);
  });

  it("rejects diagnostic fee change without authority", () => {
    const result = contract.setDiagnosticFee(1000);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(false);
  });

  it("registers provider successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    const result = contract.registerProvider("TestProvider");
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    const provider = contract.state.providers.get("ST1TEST");
    expect(provider?.name).toBe("TestProvider");
    expect(provider?.isActive).toBe(true);
  });

  it("rejects provider registration without authority", () => {
    const result = contract.registerProvider("TestProvider");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(false);
  });

  it("deactivates provider successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.registerProvider("TestProvider");
    const result = contract.deactivateProvider("ST1TEST");
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    const provider = contract.state.providers.get("ST1TEST");
    expect(provider?.isActive).toBe(false);
  });

  it("requests diagnostic successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.registerProvider("Prov1");
    const result = contract.requestDiagnostic(1, "signal", "ST1TEST");
    expect(result.ok).toBe(true);
    expect(result.value).toBe(0);

    const diagnostic = contract.getDiagnostic(0);
    expect(diagnostic?.complaintId).toBe(1);
    expect(diagnostic?.diagnosticType).toBe("signal");
    expect(diagnostic?.provider).toBe("ST1TEST");
    expect(diagnostic?.status).toBe("pending");
    expect(contract.stxTransfers).toEqual([{ amount: 500, from: "ST1TEST", to: "ST2TEST" }]);
  });

  it("rejects request with invalid complaint id", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.registerProvider("Prov1");
    const result = contract.requestDiagnostic(0, "signal", "ST1TEST");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_COMPLAINT_ID);
  });

  it("rejects request with invalid diagnostic type", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.registerProvider("Prov1");
    const result = contract.requestDiagnostic(1, "invalid", "ST1TEST");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_DIAGNOSTIC_TYPE);
  });

  it("rejects request with invalid provider", () => {
    contract.setAuthorityContract("ST2TEST");
    const result = contract.requestDiagnostic(1, "signal", "ST2INVALID");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_PROVIDER);
  });


  it("submits result successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.setOracleContract("ST3ORACLE");
    contract.registerProvider("Prov1");
    contract.requestDiagnostic(1, "signal", "ST1TEST");
    const mockSig = Buffer.from("mock-sig");
    const result = contract.submitResult(0, true, 85, "Signal weak due to tower distance", mockSig);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);

    const diagnostic = contract.getDiagnostic(0);
    expect(diagnostic?.result).toBe(true);
    expect(diagnostic?.confidence).toBe(85);
    expect(diagnostic?.details).toBe("Signal weak due to tower distance");
    expect(diagnostic?.status).toBe("completed");
  });

  it("rejects submit without oracle", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.registerProvider("Prov1");
    contract.requestDiagnostic(1, "signal", "ST1TEST");
    const mockSig = Buffer.from("mock-sig");
    const result = contract.submitResult(0, true, 85, "Details", mockSig);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_ORACLE_NOT_VERIFIED);
  });

  it("rejects submit with invalid signature", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.setOracleContract("ST3ORACLE");
    contract.registerProvider("Prov1");
    contract.requestDiagnostic(1, "signal", "ST1TEST");
    const invalidSig = Buffer.from("invalid-sig");
    const result = contract.submitResult(0, true, 85, "Details", invalidSig);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_SIGNATURE_MISMATCH);
  });

  it("verifies result successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.setOracleContract("ST3ORACLE");
    contract.registerProvider("Prov1");
    contract.requestDiagnostic(1, "signal", "ST1TEST");
    const mockSig = Buffer.from("mock-sig");
    contract.submitResult(0, true, 85, "Details", mockSig);
    const result = contract.verifyResult(0, "ST1TEST");
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);

    const diagnostic = contract.getDiagnostic(0);
    expect(diagnostic?.verified).toBe(true);
    expect(diagnostic?.status).toBe("verified");
  });

  it("rejects verify for non-completed diagnostic", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.setOracleContract("ST3ORACLE");
    contract.registerProvider("Prov1");
    contract.requestDiagnostic(1, "signal", "ST1TEST");
    const result = contract.verifyResult(0, "ST1TEST");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_STATUS);
  });

  it("returns correct diagnostic count", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.registerProvider("Prov1");
    contract.requestDiagnostic(1, "signal", "ST1TEST");
    contract.requestDiagnostic(2, "network", "ST1TEST");
    const result = contract.getDiagnosticCount();
    expect(result.ok).toBe(true);
    expect(result.value).toBe(2);
  });

  it("rejects request with max diagnostics exceeded", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.registerProvider("Prov1");
    contract.state.maxDiagnostics = 1;
    contract.requestDiagnostic(1, "signal", "ST1TEST");
    const result = contract.requestDiagnostic(2, "network", "ST1TEST");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_MAX_DIAGNOSTICS_EXCEEDED);
  });
});