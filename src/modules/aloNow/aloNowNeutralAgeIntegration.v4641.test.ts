import assert from "node:assert/strict";
import test from "node:test";
import {
  decideAgeAtHandoffV1623 as decide
} from "./aloNowAgeDecision.v1623.js";

const base = {
  requirement: "AGE_18" as const,
  todaySwissDate: "2026-12-06",
  birthDate: "1995-06-15",
  originalDocumentChecked: true,
  identityMatchesRecipient: true,
  documentValid: true
};

test("Neutral pilot: adult recipient", () => {
  assert.equal(decide(base).allowed, true);
});

test("Neutral pilot: underage recipient", () => {
  assert.equal(decide({
    ...base,
    birthDate: "2010-06-15"
  }).allowed, false);
});

test("Neutral pilot: missing original", () => {
  assert.equal(decide({
    ...base,
    originalDocumentChecked: false
  }).allowed, false);
});

test("Neutral pilot: wrong recipient", () => {
  assert.equal(decide({
    ...base,
    identityMatchesRecipient: false
  }).allowed, false);
});

test("Neutral pilot: invalid document", () => {
  assert.equal(decide({
    ...base,
    documentValid: false
  }).allowed, false);
});
