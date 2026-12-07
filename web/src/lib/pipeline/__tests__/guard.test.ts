import { describe, expect, it } from "vitest";
import { validateInput, validateVin, isForbiddenHost } from "../guard";

describe("validateInput", () => {
  it("accepts an https URL", () => {
    expect(validateInput("https://www.autotrader.com/cars-for-sale/vehicle/700000003")).toEqual({ ok: true });
  });

  it("accepts an http URL", () => {
    expect(validateInput("http://example.com/x")).toEqual({ ok: true });
  });

  it("accepts a 17-char VIN", () => {
    expect(validateInput("1M8GDM9AXKP042788")).toEqual({ ok: true });
  });

  it("rejects non-strings", () => {
    expect(validateInput(42)).toEqual({ ok: false, error: "input_not_string" });
  });

  it("rejects empty input", () => {
    expect(validateInput("")).toEqual({ ok: false, error: "input_empty" });
    expect(validateInput("   ")).toEqual({ ok: false, error: "input_empty" });
  });

  it("rejects over-long input", () => {
    expect(validateInput("a".repeat(2049))).toEqual({ ok: false, error: "input_too_long" });
  });

  it("rejects non-http(s) schemes", () => {
    expect(validateInput("ftp://example.com/x")).toEqual({ ok: false, error: "input_protocol_not_allowed" });
    expect(validateInput("file:///etc/passwd")).toEqual({ ok: false, error: "input_protocol_not_allowed" });
    expect(validateInput("javascript:alert(1)")).toEqual({ ok: false, error: "input_protocol_not_allowed" });
    expect(validateInput("data:text/html,<html>")).toEqual({ ok: false, error: "input_protocol_not_allowed" });
  });

  it("rejects localhost and private IPs", () => {
    expect(validateInput("http://localhost/x")).toEqual({ ok: false, error: "input_host_not_allowed" });
    expect(validateInput("http://127.0.0.1/x")).toEqual({ ok: false, error: "input_host_not_allowed" });
    expect(validateInput("http://10.0.0.1/x")).toEqual({ ok: false, error: "input_host_not_allowed" });
    expect(validateInput("http://192.168.1.1/x")).toEqual({ ok: false, error: "input_host_not_allowed" });
    expect(validateInput("http://169.254.169.254/latest/meta-data")).toEqual({ ok: false, error: "input_host_not_allowed" });
    expect(validateInput("http://172.16.0.5/x")).toEqual({ ok: false, error: "input_host_not_allowed" });
    expect(validateInput("http://0.0.0.0/x")).toEqual({ ok: false, error: "input_host_not_allowed" });
    expect(validateInput("http://[::1]/x")).toEqual({ ok: false, error: "input_host_not_allowed" });
  });

  it("rejects malformed URLs", () => {
    expect(validateInput("not a url")).toEqual({ ok: false, error: "input_not_url_or_vin" });
  });

  it("isForbiddenHost known cases", () => {
    expect(isForbiddenHost("www.autotrader.com")).toBe(false);
    expect(isForbiddenHost("localhost")).toBe(true);
    expect(isForbiddenHost("10.1.2.3")).toBe(true);
    expect(isForbiddenHost("100.64.0.1")).toBe(true);
  });
});

describe("validateVin", () => {
  it("accepts an empty / absent vin", () => {
    expect(validateVin(undefined)).toEqual({ ok: true, vin: "" });
    expect(validateVin("")).toEqual({ ok: true, vin: "" });
  });

  it("uppercases and accepts a valid VIN format", () => {
    expect(validateVin("1m8gdm9axkp042788")).toEqual({ ok: true, vin: "1M8GDM9AXKP042788" });
  });

  it("rejects wrong length and forbidden letters", () => {
    expect(validateVin("abc")).toEqual({ ok: false, error: "vin_format" });
    expect(validateVin("1m8gdm9aIkp042788")).toEqual({ ok: false, error: "vin_format" });
    expect(validateVin("a".repeat(18))).toEqual({ ok: false, error: "vin_too_long" });
  });
});
