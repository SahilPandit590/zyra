import { describe, expect, it } from "vitest";
import {
  computeNextEmployeeId,
  extractEmployeeIdSequence,
  formatEmployeeId,
  normalizeEmployeeIdPrefix,
} from "@/lib/employee-id";

describe("employee-id helpers", () => {
  it("normalizes standard first and last names to UPPERCASE", () => {
    expect(normalizeEmployeeIdPrefix("Sahil Pandit")).toBe("SAHIL-PANDIT");
    expect(normalizeEmployeeIdPrefix("  rahul   sharma  ")).toBe("RAHUL-SHARMA");
    expect(normalizeEmployeeIdPrefix("Priya Reddy")).toBe("PRIYA-REDDY");
  });

  it("handles accents, punctuation, apostrophes, and multiple spaces safely", () => {
    expect(normalizeEmployeeIdPrefix("José   Álvarez-Pérez")).toBe("JOSE-PEREZ");
    expect(normalizeEmployeeIdPrefix("Siobhan O'Connor!")).toBe("SIOBHAN-OCONNOR");
    expect(normalizeEmployeeIdPrefix("Priya.Reddy")).toBe("PRIYA-REDDY");
    expect(normalizeEmployeeIdPrefix("Mary Jane Watson")).toBe("MARY-WATSON");
  });

  it("handles single-word and non-alphanumeric fallback names safely", () => {
    expect(normalizeEmployeeIdPrefix("Cher")).toBe("CHER-USER");
    expect(normalizeEmployeeIdPrefix("   ---   ")).toBe("EMPLOYEE-USER");
  });

  it("formats zero-padded 4-digit suffixes", () => {
    expect(formatEmployeeId("JOHN-DOE", 1)).toBe("JOHN-DOE-0001");
    expect(formatEmployeeId("JOHN-DOE", 12)).toBe("JOHN-DOE-0012");
    expect(formatEmployeeId("JOHN-DOE", 1000)).toBe("JOHN-DOE-1000");
    expect(formatEmployeeId("JOHN-DOE", 10000)).toBe("JOHN-DOE-10000");
  });

  it("computes sequential unique IDs for duplicate names", () => {
    expect(computeNextEmployeeId("John Doe", [])).toBe("JOHN-DOE-0001");
    expect(computeNextEmployeeId("John Doe", ["JOHN-DOE-0001"])).toBe(
      "JOHN-DOE-0002"
    );
    expect(
      computeNextEmployeeId("John Doe", [
        "JOHN-DOE-0001",
        "JOHN-DOE-0003",
        "JOHN-DOE-SMITH-0009",
      ])
    ).toBe("JOHN-DOE-0004");
  });

  it("extracts only numeric suffixes matching the exact prefix", () => {
    expect(extractEmployeeIdSequence("JOHN-DOE-0005", "JOHN-DOE")).toBe(5);
    expect(extractEmployeeIdSequence("JOHN-DOE-EXTRA-0005", "JOHN-DOE")).toBeNull();
    expect(extractEmployeeIdSequence("JANE-DOE-0001", "JOHN-DOE")).toBeNull();
  });
});
