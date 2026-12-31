import assert from "node:assert/strict";
import fs from "node:fs";
import { getAllSchemes, getSchemeBySlug } from "../server/schemeLoader.ts";
import { evaluateEligibility } from "../server/eligibility.ts";
import { analyzeSchemeCompatibility } from "../server/comparator.ts";
import { generateSchemeChecklist } from "../server/smartChecklist.ts";
import { diagnoseRejectionLocally } from "../server/localFallback.ts";

let passed = 0;
let failed = 0;
function check(name: string, fn: () => void) {
  try {
    fn();
    console.log("PASS ", name);
    passed += 1;
  } catch (err) {
    console.error("FAIL ", name, "->", err instanceof Error ? err.message : err);
    failed += 1;
  }
}

const schemes = getAllSchemes();
const student = {
  age: 19,
  gender: "female" as const,
  occupation: "student" as const,
  residence: "urban" as const,
  state: "West Bengal",
  annual_income: 200000,
};

check("S1: Blank profile yields 0 eligible across all 2,063 schemes", () => {
  const elig = schemes.filter((s) => evaluateEligibility(s, {}).status === "eligible");
  assert.equal(elig.length, 0);
});

check("S1: aiideals, ahs, ai-rtf (unknown nationality) are NOT eligible for urban WB student", () => {
  assert.equal(evaluateEligibility(getSchemeBySlug("aiideals")!, student).status, "ineligible");
  assert.equal(evaluateEligibility(getSchemeBySlug("ahs")!, student).status, "ineligible");
  const airtf = evaluateEligibility(getSchemeBySlug("ai-rtf")!, student);
  assert.equal(airtf.status, "needs_info");
});

check("S1: ai-rtf handles Indian vs foreign nationality semantically", () => {
  const airtf = getSchemeBySlug("ai-rtf")!;
  const ind = evaluateEligibility(airtf, { ...student, nationality: "Indian" } as any);
  assert.equal(ind.status, "ineligible");
  const asean = evaluateEligibility(airtf, { ...student, nationality: "ASEAN" } as any);
  assert.notEqual(asean.status, "ineligible");
  const natCrit = asean.criteria.find((c) => c.field === "nationality");
  assert.equal(natCrit?.status, "met");
});

check("S1: manual_review_required scheme (asyadcf) never marked eligible from age alone", () => {
  const res = evaluateEligibility(getSchemeBySlug("asyadcf")!, student);
  assert.equal(res.status, "needs_info");
  assert.equal(res.match_label, "potential_match");
});

check("S2: svmcms vs csss-cus separates apply vs receive and leaves application unresolved", () => {
  const svm = getSchemeBySlug("svmcms")!;
  const css = getSchemeBySlug("csss-cus")!;
  const compat = analyzeSchemeCompatibility({ schemes: [svm, css], useProfile: false, lang: "en" });
  assert.equal(compat.application_submission?.status, "insufficient_information");
  assert.equal(compat.benefit_receipt?.status, "restricted");
});

check("S3: svmcms checklist extracts Admission receipt; csss-cus keeps all 6 docs", () => {
  const svmDocs = generateSchemeChecklist({ scheme: getSchemeBySlug("svmcms")!, useProfile: false, lang: "en" }).documents;
  assert.ok(svmDocs.some((d) => /admission receipt/i.test(d.name)));
  const cssDocs = generateSchemeChecklist({ scheme: getSchemeBySlug("csss-cus")!, useProfile: false, lang: "en" }).documents;
  assert.equal(cssDocs.length, 6);
});

check("S4: unnamed unreadable income certificate notice never guesses a scheme", () => {
  const diag = diagnoseRejectionLocally({
    noticeText: "Application on hold. Uploaded income certificate is unreadable. Please upload a clear copy.",
    lang: "en",
    schemes,
  });
  assert.equal(diag.matched_scheme_slug, undefined);
  assert.equal(diag.official_link, "https://www.myscheme.gov.in");
  assert.equal(diag.official_link_label, "general_portal");
  assert.ok(/\[Enter Scheme Name\]/.test(diag.appeal_draft));
});

check("S4/S6: EN/HI/BN rejection.form_sub includes WebP and removes ready-to-submit", () => {
  for (const lang of ["en", "hi", "bn"]) {
    const j = JSON.parse(fs.readFileSync(`src/translations/${lang}.json`, "utf8"));
    assert.ok(/WebP/i.test(j.rejection.form_sub), `${lang} missing WebP`);
    assert.ok(!/ready-to-submit/i.test(j.rejection.form_sub), `${lang} still has ready-to-submit`);
    assert.ok(Boolean(j.rejection.copy_disclaimer), `${lang} missing copy_disclaimer`);
  }
});

check("S6: zero malformed trailing rs, or bare currency benefit_amount across 2,063 schemes", () => {
  const bad = schemes.filter((s) => {
    const b = String(s.benefit_amount || "").trim();
    return /\brs\s*[,.;:]\s*$/i.test(b) || /^[₹$£€,\s.;:-]+$/.test(b) || /₹\s*[,.;:]/.test(b);
  });
  assert.equal(bad.length, 0);
});

console.log(`Phase 4 Summary: ${passed} passed, ${failed} failed (total ${passed + failed})`);
if (failed > 0) process.exit(1);
