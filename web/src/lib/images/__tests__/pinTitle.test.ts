import { describe, expect, it } from "vitest";
import { normalizePinTitle } from "../pinTitle";

describe("normalizePinTitle", () => {
  it("returns empty on empty / whitespace", () => {
    expect(normalizePinTitle("")).toBe("");
    expect(normalizePinTitle("   ")).toBe("");
  });

  it("passes through a canonical File: title", () => {
    expect(normalizePinTitle("File:Example.jpg")).toBe("File:Example.jpg");
  });

  it("normalizes the file: prefix case", () => {
    expect(normalizePinTitle("file:example.jpg")).toBe("File:example.jpg");
  });

  it("parses a /wiki/File:... URL", () => {
    expect(normalizePinTitle("https://commons.wikimedia.org/wiki/File:Example.jpg"))
      .toBe("File:Example.jpg");
  });

  it("parses a Special:FilePath/... URL", () => {
    expect(normalizePinTitle("https://commons.wikimedia.org/wiki/Special:FilePath/Example.jpg"))
      .toBe("File:Example.jpg");
  });

  it("decodes percent-encoded names", () => {
    expect(normalizePinTitle("https://commons.wikimedia.org/wiki/File:2007%E2%80%932009_Ford_Mustang.jpg"))
      .toBe("File:2007–2009_Ford_Mustang.jpg");
  });

  it("treats a bare filename as a File: title", () => {
    expect(normalizePinTitle("example.jpg")).toBe("File:example.jpg");
  });
});
