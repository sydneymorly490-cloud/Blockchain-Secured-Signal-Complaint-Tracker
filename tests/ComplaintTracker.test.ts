import { describe, it, expect, beforeEach } from "vitest";
import { stringUtf8CV, uintCV, stringAsciiCV, OptionalCV, principalCV, bufferCV } from "@stacks/transactions";

const ERR_NOT_AUTHORIZED = 100;
const ERR_INVALID_DESCRIPTION = 101;
const ERR_INVALID_LOCATION = 102;
const ERR_INVALID_SIGNAL_STRENGTH = 103;
const ERR_INVALID_DEVICE_TYPE = 104;
const ERR_INVALID_NETWORK_PROVIDER = 105;
const ERR_COMPLAINT_NOT_FOUND = 107;
const ERR_AUTHORITY_NOT_VERIFIED = 109;
const ERR_INVALID_PRIORITY = 111;
const ERR_INVALID_UPDATE_PARAM = 113;
const ERR_MAX_COMPLAINTS_EXCEEDED = 114;
const ERR_INVALID_COMPLAINT_TYPE = 115;
const ERR_INVALID_RESOLUTION_NOTES = 116;
const ERR_INVALID_CATEGORY = 118;
const ERR_INVALID_EVIDENCE = 119;
const ERR_INVALID_URGENCY = 120;

type Result<T> = 
  | { ok: true; value: T }
  | { ok: false; value: number };

interface Complaint {
  submitter: string;
  description: string;
  location: string;
  signalStrength: number;
  deviceType: string;
  networkProvider: string;
  status: string;
  timestamp: number;
  priority: number;
  complaintType: string;
  resolutionNotes: string;
  assignedTech: string | null;
  category: string;
  evidence: Uint8Array | null;
  urgency: number;
}

interface ComplaintUpdate {
  updateDescription: string;
  updateLocation: string;
  updateTimestamp: number;
  updater: string;
}

class ComplaintTrackerMock {
  state: {
    nextComplaintId: number;
    maxComplaints: number;
    submissionFee: number;
    authorityContract: string | null;
    complaints: Map<number, Complaint>;
    complaintUpdates: Map<number, ComplaintUpdate>;
    complaintsBySubmitter: Map<string, number[]>;
  } = {
    nextComplaintId: 0,
    maxComplaints: 10000,
    submissionFee: 500,
    authorityContract: null,
    complaints: new Map(),
    complaintUpdates: new Map(),
    complaintsBySubmitter: new Map(),
  };
  blockHeight: number = 0;
  caller: string = "ST1TEST";
  stxTransfers: Array<{ amount: number; from: string; to: string | null }> = [];

  constructor() {
    this.reset();
  }

  reset() {
    this.state = {
      nextComplaintId: 0,
      maxComplaints: 10000,
      submissionFee: 500,
      authorityContract: null,
      complaints: new Map(),
      complaintUpdates: new Map(),
      complaintsBySubmitter: new Map(),
    };
    this.blockHeight = 0;
    this.caller = "ST1TEST";
    this.stxTransfers = [];
  }

  setAuthorityContract(contractPrincipal: string): Result<boolean> {
    if (contractPrincipal === "SP000000000000000000002Q6VF78") {
      return { ok: false, value: ERR_NOT_AUTHORIZED };
    }
    if (this.state.authorityContract !== null) {
      return { ok: false, value: ERR_AUTHORITY_NOT_VERIFIED };
    }
    this.state.authorityContract = contractPrincipal;
    return { ok: true, value: true };
  }

  setSubmissionFee(newFee: number): Result<boolean> {
    if (newFee < 0) return { ok: false, value: ERR_INVALID_UPDATE_PARAM };
    if (!this.state.authorityContract) return { ok: false, value: ERR_AUTHORITY_NOT_VERIFIED };
    this.state.submissionFee = newFee;
    return { ok: true, value: true };
  }

  setMaxComplaints(newMax: number): Result<boolean> {
    if (newMax <= 0) return { ok: false, value: ERR_MAX_COMPLAINTS_EXCEEDED };
    if (!this.state.authorityContract) return { ok: false, value: ERR_AUTHORITY_NOT_VERIFIED };
    this.state.maxComplaints = newMax;
    return { ok: true, value: true };
  }

  submitComplaint(
    description: string,
    location: string,
    signalStrength: number,
    deviceType: string,
    networkProvider: string,
    complaintType: string,
    priority: number,
    category: string,
    evidence: Uint8Array | null,
    urgency: number
  ): Result<number> {
    if (this.state.nextComplaintId >= this.state.maxComplaints) return { ok: false, value: ERR_MAX_COMPLAINTS_EXCEEDED };
    if (!description || description.length > 256) return { ok: false, value: ERR_INVALID_DESCRIPTION };
    if (!location || location.length > 64) return { ok: false, value: ERR_INVALID_LOCATION };
    if (signalStrength < 0 || signalStrength > 100) return { ok: false, value: ERR_INVALID_SIGNAL_STRENGTH };
    if (!deviceType || deviceType.length > 50) return { ok: false, value: ERR_INVALID_DEVICE_TYPE };
    if (!networkProvider || networkProvider.length > 50) return { ok: false, value: ERR_INVALID_NETWORK_PROVIDER };
    if (!["signal-loss", "interference", "coverage-gap"].includes(complaintType)) return { ok: false, value: ERR_INVALID_COMPLAINT_TYPE };
    if (priority < 1 || priority > 5) return { ok: false, value: ERR_INVALID_PRIORITY };
    if (!["residential", "commercial", "public"].includes(category)) return { ok: false, value: ERR_INVALID_CATEGORY };
    if (evidence && evidence.length > 1024) return { ok: false, value: ERR_INVALID_EVIDENCE };
    if (urgency < 1 || urgency > 10) return { ok: false, value: ERR_INVALID_URGENCY };
    if (!this.state.authorityContract) return { ok: false, value: ERR_AUTHORITY_NOT_VERIFIED };

    this.stxTransfers.push({ amount: this.state.submissionFee, from: this.caller, to: this.state.authorityContract });

    const id = this.state.nextComplaintId;
    const complaint: Complaint = {
      submitter: this.caller,
      description,
      location,
      signalStrength,
      deviceType,
      networkProvider,
      status: "pending",
      timestamp: this.blockHeight,
      priority,
      complaintType,
      resolutionNotes: "",
      assignedTech: null,
      category,
      evidence,
      urgency,
    };
    this.state.complaints.set(id, complaint);
    const currentList = this.state.complaintsBySubmitter.get(this.caller) || [];
    this.state.complaintsBySubmitter.set(this.caller, [...currentList, id]);
    this.state.nextComplaintId++;
    return { ok: true, value: id };
  }

  getComplaint(id: number): Complaint | null {
    return this.state.complaints.get(id) || null;
  }

  updateComplaint(id: number, updateDescription: string, updateLocation: string): Result<boolean> {
    const complaint = this.state.complaints.get(id);
    if (!complaint) return { ok: false, value: ERR_COMPLAINT_NOT_FOUND };
    if (complaint.submitter !== this.caller) return { ok: false, value: ERR_NOT_AUTHORIZED };
    if (!updateDescription || updateDescription.length > 256) return { ok: false, value: ERR_INVALID_DESCRIPTION };
    if (!updateLocation || updateLocation.length > 64) return { ok: false, value: ERR_INVALID_LOCATION };

    const updated: Complaint = {
      ...complaint,
      description: updateDescription,
      location: updateLocation,
      timestamp: this.blockHeight,
    };
    this.state.complaints.set(id, updated);
    this.state.complaintUpdates.set(id, {
      updateDescription,
      updateLocation,
      updateTimestamp: this.blockHeight,
      updater: this.caller,
    });
    return { ok: true, value: true };
  }

  updateStatus(id: number, newStatus: string): Result<boolean> {
    const complaint = this.state.complaints.get(id);
    if (!complaint) return { ok: false, value: ERR_COMPLAINT_NOT_FOUND };
    if (!this.state.authorityContract) return { ok: false, value: ERR_AUTHORITY_NOT_VERIFIED };
    const updated: Complaint = { ...complaint, status: newStatus };
    this.state.complaints.set(id, updated);
    return { ok: true, value: true };
  }

  assignTech(id: number, tech: string): Result<boolean> {
    const complaint = this.state.complaints.get(id);
    if (!complaint) return { ok: false, value: ERR_COMPLAINT_NOT_FOUND };
    if (!this.state.authorityContract) return { ok: false, value: ERR_AUTHORITY_NOT_VERIFIED };
    const updated: Complaint = { ...complaint, assignedTech: tech };
    this.state.complaints.set(id, updated);
    return { ok: true, value: true };
  }

  addResolutionNotes(id: number, notes: string): Result<boolean> {
    const complaint = this.state.complaints.get(id);
    if (!complaint) return { ok: false, value: ERR_COMPLAINT_NOT_FOUND };
    if (complaint.submitter !== this.caller && complaint.assignedTech !== this.caller) return { ok: false, value: ERR_NOT_AUTHORIZED };
    if (notes.length > 512) return { ok: false, value: ERR_INVALID_RESOLUTION_NOTES };
    const updated: Complaint = { ...complaint, resolutionNotes: notes };
    this.state.complaints.set(id, updated);
    return { ok: true, value: true };
  }

  getComplaintCount(): Result<number> {
    return { ok: true, value: this.state.nextComplaintId };
  }

  getComplaintStatus(id: number): Result<string> {
    const complaint = this.state.complaints.get(id);
    if (!complaint) return { ok: false, value: ERR_COMPLAINT_NOT_FOUND };
    return { ok: true, value: complaint.status };
  }

  getComplaintsBySubmitter(submitter: string): number[] {
    return this.state.complaintsBySubmitter.get(submitter) || [];
  }
}

describe("ComplaintTracker", () => {
  let contract: ComplaintTrackerMock;

  beforeEach(() => {
    contract = new ComplaintTrackerMock();
    contract.reset();
  });

  it("submits a complaint successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    const result = contract.submitComplaint(
      "Poor signal in area",
      "123 Main St",
      20,
      "iPhone",
      "Verizon",
      "signal-loss",
      3,
      "residential",
      null,
      5
    );
    expect(result.ok).toBe(true);
    expect(result.value).toBe(0);

    const complaint = contract.getComplaint(0);
    expect(complaint?.description).toBe("Poor signal in area");
    expect(complaint?.location).toBe("123 Main St");
    expect(complaint?.signalStrength).toBe(20);
    expect(complaint?.deviceType).toBe("iPhone");
    expect(complaint?.networkProvider).toBe("Verizon");
    expect(complaint?.status).toBe("pending");
    expect(complaint?.priority).toBe(3);
    expect(complaint?.complaintType).toBe("signal-loss");
    expect(complaint?.category).toBe("residential");
    expect(complaint?.urgency).toBe(5);
    expect(contract.stxTransfers).toEqual([{ amount: 500, from: "ST1TEST", to: "ST2TEST" }]);
  });

  it("rejects submission without authority contract", () => {
    const result = contract.submitComplaint(
      "Poor signal",
      "123 Main St",
      20,
      "iPhone",
      "Verizon",
      "signal-loss",
      3,
      "residential",
      null,
      5
    );
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_AUTHORITY_NOT_VERIFIED);
  });

  it("rejects invalid description", () => {
    contract.setAuthorityContract("ST2TEST");
    const longDesc = "a".repeat(257);
    const result = contract.submitComplaint(
      longDesc,
      "123 Main St",
      20,
      "iPhone",
      "Verizon",
      "signal-loss",
      3,
      "residential",
      null,
      5
    );
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_DESCRIPTION);
  });

  it("updates a complaint successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.submitComplaint(
      "Old desc",
      "Old loc",
      20,
      "iPhone",
      "Verizon",
      "signal-loss",
      3,
      "residential",
      null,
      5
    );
    const result = contract.updateComplaint(0, "New desc", "New loc");
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    const complaint = contract.getComplaint(0);
    expect(complaint?.description).toBe("New desc");
    expect(complaint?.location).toBe("New loc");
    const update = contract.state.complaintUpdates.get(0);
    expect(update?.updateDescription).toBe("New desc");
    expect(update?.updateLocation).toBe("New loc");
    expect(update?.updater).toBe("ST1TEST");
  });

  it("rejects update by non-submitter", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.submitComplaint(
      "Desc",
      "Loc",
      20,
      "iPhone",
      "Verizon",
      "signal-loss",
      3,
      "residential",
      null,
      5
    );
    contract.caller = "ST3FAKE";
    const result = contract.updateComplaint(0, "New desc", "New loc");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_NOT_AUTHORIZED);
  });

  it("updates status successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.submitComplaint(
      "Desc",
      "Loc",
      20,
      "iPhone",
      "Verizon",
      "signal-loss",
      3,
      "residential",
      null,
      5
    );
    const result = contract.updateStatus(0, "in-progress");
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    const complaint = contract.getComplaint(0);
    expect(complaint?.status).toBe("in-progress");
  });

  it("assigns tech successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.submitComplaint(
      "Desc",
      "Loc",
      20,
      "iPhone",
      "Verizon",
      "signal-loss",
      3,
      "residential",
      null,
      5
    );
    const result = contract.assignTech(0, "ST4TECH");
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    const complaint = contract.getComplaint(0);
    expect(complaint?.assignedTech).toBe("ST4TECH");
  });

  it("adds resolution notes successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.submitComplaint(
      "Desc",
      "Loc",
      20,
      "iPhone",
      "Verizon",
      "signal-loss",
      3,
      "residential",
      null,
      5
    );
    contract.assignTech(0, "ST4TECH");
    contract.caller = "ST4TECH";
    const result = contract.addResolutionNotes(0, "Fixed by resetting tower");
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    const complaint = contract.getComplaint(0);
    expect(complaint?.resolutionNotes).toBe("Fixed by resetting tower");
  });

  it("rejects add notes by unauthorized", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.submitComplaint(
      "Desc",
      "Loc",
      20,
      "iPhone",
      "Verizon",
      "signal-loss",
      3,
      "residential",
      null,
      5
    );
    contract.caller = "ST5UNAUTH";
    const result = contract.addResolutionNotes(0, "Notes");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_NOT_AUTHORIZED);
  });

  it("gets complaint count correctly", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.submitComplaint(
      "Desc1",
      "Loc1",
      20,
      "iPhone",
      "Verizon",
      "signal-loss",
      3,
      "residential",
      null,
      5
    );
    contract.submitComplaint(
      "Desc2",
      "Loc2",
      30,
      "Android",
      "AT&T",
      "interference",
      4,
      "commercial",
      null,
      6
    );
    const result = contract.getComplaintCount();
    expect(result.ok).toBe(true);
    expect(result.value).toBe(2);
  });

  it("gets complaint status correctly", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.submitComplaint(
      "Desc",
      "Loc",
      20,
      "iPhone",
      "Verizon",
      "signal-loss",
      3,
      "residential",
      null,
      5
    );
    const result = contract.getComplaintStatus(0);
    expect(result.ok).toBe(true);
    expect(result.value).toBe("pending");
  });

  it("gets complaints by submitter correctly", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.submitComplaint(
      "Desc1",
      "Loc1",
      20,
      "iPhone",
      "Verizon",
      "signal-loss",
      3,
      "residential",
      null,
      5
    );
    contract.submitComplaint(
      "Desc2",
      "Loc2",
      30,
      "Android",
      "AT&T",
      "interference",
      4,
      "commercial",
      null,
      6
    );
    const list = contract.getComplaintsBySubmitter("ST1TEST");
    expect(list).toEqual([0, 1]);
  });

  it("sets submission fee successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    const result = contract.setSubmissionFee(1000);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    expect(contract.state.submissionFee).toBe(1000);
    contract.submitComplaint(
      "Desc",
      "Loc",
      20,
      "iPhone",
      "Verizon",
      "signal-loss",
      3,
      "residential",
      null,
      5
    );
    expect(contract.stxTransfers).toEqual([{ amount: 1000, from: "ST1TEST", to: "ST2TEST" }]);
  });

  it("rejects max complaints exceeded", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.state.maxComplaints = 1;
    contract.submitComplaint(
      "Desc1",
      "Loc1",
      20,
      "iPhone",
      "Verizon",
      "signal-loss",
      3,
      "residential",
      null,
      5
    );
    const result = contract.submitComplaint(
      "Desc2",
      "Loc2",
      30,
      "Android",
      "AT&T",
      "interference",
      4,
      "commercial",
      null,
      6
    );
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_MAX_COMPLAINTS_EXCEEDED);
  });
});