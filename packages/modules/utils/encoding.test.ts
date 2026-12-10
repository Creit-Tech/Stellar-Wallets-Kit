import { expect } from "vitest";
import { decodeHex, encodeBase64, encodeHex } from "./encoding.js";

it("encodeHex: encodes bytes and strings to lowercase hex", () => {
  expect(encodeHex(new Uint8Array([0x00, 0x0f, 0xa0, 0xff]))).toEqual("000fa0ff");
  expect(encodeHex("hi")).toEqual("6869");
  expect(encodeHex(new Uint8Array(0))).toEqual("");
});

it("decodeHex: round-trips encodeHex, accepting upper and lowercase input", () => {
  const bytes = new Uint8Array([0xde, 0xad, 0xbe, 0xef, 0x01]);
  expect([...decodeHex(encodeHex(bytes))]).toEqual([...bytes]);
  expect([...decodeHex("DEADBEEF01")]).toEqual([...bytes]);
});

it("decodeHex: rejects odd-length and invalid input", () => {
  expect(() => decodeHex("abc")).toThrow(RangeError);
  expect(() => decodeHex("zz")).toThrow(RangeError);
});

it("encodeBase64: matches known vectors and round-trips through atob", () => {
  expect(encodeBase64("hi")).toEqual("aGk=");
  expect(encodeBase64(new Uint8Array([0xfb, 0xff, 0xbe]))).toEqual("+/++");
  const bytes = new Uint8Array(4096).map((_, i) => i % 251);
  const encoded = encodeBase64(bytes);
  const decoded = atob(encoded);
  const roundTripped = new Uint8Array(decoded.length);
  for (let i = 0; i < decoded.length; i++) roundTripped[i] = decoded.charCodeAt(i);
  expect([...roundTripped]).toEqual([...bytes]);
});
