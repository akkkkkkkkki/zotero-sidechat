import { describe, expect, it } from "vitest";
import { readPDFPosition } from "../../src/selection/pdf-position.js";

describe("PDF selection coordinates", () => {
  it("retains page-space rectangles across pages without sharing mutable reader state", () => {
    const input = { pageIndex: 0, rects: [[10, 20, 100, 40]], nextPageRects: [[2, 3, 4, 5]] };
    const output = readPDFPosition(input);
    expect(output).toEqual(input);
    input.rects[0]?.splice(0, 1, 99);
    expect(output?.rects[0]?.[0]).toBe(10);
  });
  it("copies coordinates without calling methods of a foreign iframe array", () => {
    const rect = [12, 24, 160, 42];
    const rects = [rect];
    for (const array of [rect, rects]) {
      for (const name of ["every", "map", Symbol.iterator]) {
        Object.defineProperty(array, name, {
          value: () => {
            throw new Error("Permission denied to pass object to privileged code");
          }
        });
      }
    }
    const output = readPDFPosition({ pageIndex: 0, rects });
    expect(output).toEqual({ pageIndex: 0, rects: [[12, 24, 160, 42]] });
    expect(Object.getPrototypeOf(output?.rects)).toBe(Array.prototype);
  });
  it.each([
    null,
    {},
    { pageIndex: 0 },
    { pageIndex: -1, rects: [[1, 2, 3, 4]] },
    { pageIndex: 0, rects: [[1, 2, NaN, 4]] },
    { pageIndex: 0, rects: [[3, 2, 1, 4]] },
    { pageIndex: 0, rects: [[1, 2, 3, 4]], nextPageRects: [[1, 2]] }
  ])("rejects unavailable or malformed geometry: %j", (input) => {
    expect(readPDFPosition(input)).toBeUndefined();
  });
});
