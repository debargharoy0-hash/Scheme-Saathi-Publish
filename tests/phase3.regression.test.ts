import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { getAllSchemes, getSchemeBySlug } from "../server/schemeLoader.ts";
import { APP_NAME, formatSourceDisplay, formatVerifiedDate } from "../src/utils/urls.ts";

let passed = 0;
let failed = 0;

function test(name: string, fn: () => void) {
  try {
    fn();
    passed += 1;
    console.log(`PASS: ${name}`);
  } catch (err) {
    failed += 1;
    console.error(`FAIL: ${name}`);
    console.error("  ", err instanceof Error ? err.message : err);
  }
}

const allSchemes = getAllSchemes();

// ==========================================================
// TEST GROUP A — BUG-17: CATEGORISATION
// ==========================================================
test("BUG-17: svmcms, csss-cus, aiideals, ai-rtf are education; pm-kisan is agriculture; ahs is housing", () => {
  assert.equal(getSchemeBySlug("svmcms")?.category, "education");
  assert.equal((getSchemeBySlug("svmcms")?.explore_categories || []).includes("women_and_child"), false);
  assert.equal(getSchemeBySlug("csss-cus")?.category, "education");
  assert.equal(getSchemeBySlug("aiideals")?.category, "education");
  assert.equal(getSchemeBySlug("ai-rtf")?.category, "education");
  assert.equal(getSchemeBySlug("pm-kisan")?.category, "agriculture");
  assert.equal(getSchemeBySlug("ahs")?.category, "housing");
});

test("BUG-17: zero explicit scholarship/fellowship title schemes misclassified outside education", () => {
  const wrong = allSchemes.filter(
    (s) =>
      /\b(scholarship|fellowship)\b/i.test(s.title?.en || "") &&
      s.category !== "education"
  );
  assert.equal(wrong.length, 0, `Misclassified scholarships: ${wrong.map((s) => `${s.slug}:${s.category}`).join(", ")}`);
});

test("BUG-17: ICAR/agricultural scholarships stay primary education with secondary agriculture tag", () => {
  const icar = getSchemeBySlug("icar-jrf-pgs");
  assert.ok(icar, "icar-jrf-pgs missing");
  assert.equal(icar.category, "education");
  assert.ok((icar.explore_categories || []).includes("agriculture_rural_environment"));

  const asmcfc = getSchemeBySlug("asmcfc");
  assert.ok(asmcfc, "asmcfc missing");
  assert.equal(asmcfc.category, "education");
  assert.ok((asmcfc.explore_categories || []).includes("agriculture_rural_environment"));
});

test("BUG-17: women/child violence, victim compensation, and ICDS are NOT misclassified as education", () => {
  for (const slug of ["osc", "tmvcs", "facvv-nfch", "icps", "cmgcpsi"]) {
    const s = getSchemeBySlug(slug);
    assert.ok(s, `${slug} missing`);
    assert.equal(s.category, "social_welfare", `${slug} expected social_welfare, got ${s.category}`);
  }
  for (const slug of ["icdss", "icds-chandigarh"]) {
    const s = getSchemeBySlug(slug);
    assert.ok(s, `${slug} missing`);
    assert.equal(s.category, "health", `${slug} expected health, got ${s.category}`);
    assert.ok((s.explore_categories || []).includes("women_and_child"));
  }
});

test("BUG-17: agricultural labourer, land purchase, and prosthetic/hearing aid schemes are correctly classified", () => {
  assert.equal(getSchemeBySlug("rggbkmny")?.category, "agriculture");
  assert.equal(getSchemeBySlug("faspalscf")?.category, "agriculture");
  assert.equal(getSchemeBySlug("wrflsncs-fbps")?.category, "agriculture");
  assert.equal(getSchemeBySlug("fapsdhacbocwwb")?.category, "health");
  assert.equal(getSchemeBySlug("hag-sw")?.category, "health");
  assert.equal(getSchemeBySlug("spadap")?.category, "health");
});

test("BUG-17: catalog integrity — 2,063 unique slugs, 0 empty or duplicate explore_categories", () => {
  const uniqueSlugs = new Set(allSchemes.map((s) => s.slug));
  assert.equal(allSchemes.length, 2063);
  assert.equal(uniqueSlugs.size, 2063);
  for (const s of allSchemes) {
    const exp = s.explore_categories || [];
    assert.ok(exp.length >= 1, `${s.slug} has empty explore_categories`);
    assert.equal(
      exp.length,
      new Set(exp).size,
      `${s.slug} has duplicate explore_categories`
    );
  }
});

// ==========================================================
// TEST GROUP B — BUG-18: MOBILE COMPARATOR STRUCTURE
// ==========================================================
test("BUG-18: SmartComparatorView has mobile overflow menu, collapsed default sections, and >=44px jump targets", () => {
  const src = fs.readFileSync("src/components/SmartComparatorView.tsx", "utf8");
  assert.ok(src.includes('aria-haspopup="menu"'), "Missing mobile More overflow menu trigger");
  assert.ok(src.includes('role="menuitem"'), "Missing accessible menu items");
  assert.ok(src.includes("min-h-[44px]"), "Missing >=44px mobile touch targets on jump bar");
  assert.ok(src.includes("A: !isMobile"), "Sections A-H must collapse by default on mobile");
  assert.ok(src.includes("I: true"), "Section I (Key Diffs) must remain open");
  assert.ok(src.includes('aria-expanded={open}'), "Accordion must expose aria-expanded");
  assert.ok(src.includes('aria-controls={`compare-panel-${id}`}'), "Accordion must expose aria-controls");
});

test("BUG-18: CompatibilityCheckerPanel defaults official excerpts to collapsed and separates both decisions", () => {
  const src = fs.readFileSync("src/components/comparator/CompatibilityCheckerPanel.tsx", "utf8");
  assert.ok(src.includes("useState(false)"), "showRules should default to false");
  assert.ok(src.includes("result.application_submission && result.benefit_receipt"));
});

// ==========================================================
// TEST GROUP C — BUG-19: PUBLIC & ADMIN NAVIGATION
// ==========================================================
test("BUG-19: Admin Console button removed from TopBar and placed in GlobalFooter only", () => {
  const topBar = fs.readFileSync("src/components/TopBar.tsx", "utf8");
  assert.ok(!topBar.includes("admin.title"), "TopBar must not render Admin Console button");
  assert.ok(!topBar.includes("onOpenAdminLogin"), "TopBar must not accept onOpenAdminLogin");

  const app = fs.readFileSync("src/App.tsx", "utf8");
  assert.ok(app.includes("onOpenAdminLogin={() => {"), "GlobalFooter must provide Admin Console entry point");
  assert.ok(
    app.includes(`if (view === "admin")`),
    "Direct ?view=admin entry point must remain preserved for legitimate administrators"
  );
});

// ==========================================================
// TEST GROUP D — BUG-20: VERIFICATION METADATA
// ==========================================================
test("BUG-20: formatVerifiedDate rejects missing, placeholder, invalid, and future timestamps", () => {
  assert.equal(formatVerifiedDate("", "en"), null);
  assert.equal(formatVerifiedDate(null, "hi"), null);
  assert.equal(formatVerifiedDate("Not yet verified", "bn"), null);
  assert.equal(formatVerifiedDate("Invalid Date", "en"), null);
  assert.equal(formatVerifiedDate("2099-01-01T00:00:00Z", "en"), null);
  const validEn = formatVerifiedDate("2025-11-15T00:00:00Z", "en");
  const validHi = formatVerifiedDate("2025-11-15T00:00:00Z", "hi");
  const validBn = formatVerifiedDate("2025-11-15T00:00:00Z", "bn");
  assert.ok(validEn && !validEn.includes("Invalid"), `Unexpected en date: ${validEn}`);
  assert.ok(validHi && !validHi.includes("Invalid"), `Unexpected hi date: ${validHi}`);
  assert.ok(validBn && !validBn.includes("Invalid"), `Unexpected bn date: ${validBn}`);
});

test("BUG-20: unsupported 'verified catalog' / 'verified guidance' / hardcoded date claims removed", () => {
  const checklist = fs.readFileSync("src/components/SmartChecklistView.tsx", "utf8");
  assert.ok(!checklist.includes("our verified catalog"), "Remove unsupported 'verified catalog' claim");
  assert.ok(!checklist.includes("view its verified guidance"), "Remove unsupported 'verified guidance' claim");
  for (const lang of ["en", "hi", "bn"]) {
    const tr = JSON.parse(fs.readFileSync(`src/translations/${lang}.json`, "utf8"));
    const serialized = JSON.stringify(tr);
    assert.ok(!serialized.includes("28 Dec 2026"), `${lang}.json contains hardcoded 28 Dec 2026`);
  }
  const en = JSON.parse(fs.readFileSync("src/translations/en.json", "utf8"));
  assert.ok(!/verified official/i.test(en.footer.useful_links_sub), "footer.useful_links_sub overclaims verified");
});

// ==========================================================
// TEST GROUP E — BUG-21: OFFICIAL SOURCE LINKS
// ==========================================================
test("BUG-21: formatSourceDisplay never produces empty brackets across valid, missing, and invalid URLs", () => {
  const missing = formatSourceDisplay({ url: "", lang: "en" });
  assert.equal(missing.isAvailable, false);
  assert.equal(missing.href, null);
  assert.ok(!missing.label.includes("()"));
  assert.equal(missing.metaSuffix, "");

  const invalid = formatSourceDisplay({ url: "not-a-url", lang: "hi" });
  assert.equal(invalid.isInvalid, true);
  assert.equal(invalid.href, null);
  assert.ok(!invalid.label.includes("()"));

  const myScheme = formatSourceDisplay({
    url: "https://www.myscheme.gov.in/schemes/svmcms",
    lang: "bn",
  });
  assert.equal(myScheme.isMyScheme, true);
  assert.equal(myScheme.host, "myscheme.gov.in");
  assert.ok(myScheme.metaSuffix.includes("myscheme.gov.in"));
  assert.ok(!myScheme.metaSuffix.includes("()"));

  const withDate = formatSourceDisplay({
    url: "https://scholarships.gov.in/",
    verifiedDate: "2025-10-01T00:00:00Z",
    lang: "en",
  });
  assert.ok(withDate.metaSuffix.includes("scholarships.gov.in"));
  assert.ok(withDate.metaSuffix.includes("2025"));

  const whitespaceLabel = formatSourceDisplay({
    url: "https://pmkisan.gov.in/",
    label: "   ",
    lang: "en",
  });
  assert.ok(whitespaceLabel.label.trim().length > 0);
});

test("BUG-21: checklist.view_source has no empty () template in EN/HI/BN", () => {
  for (const lang of ["en", "hi", "bn"]) {
    const tr = JSON.parse(fs.readFileSync(`src/translations/${lang}.json`, "utf8"));
    assert.ok(!tr.checklist.view_source.includes("("), `${lang} view_source must not force brackets`);
    assert.ok(tr.checklist.view_source_dated.includes("{{date}}"), `${lang} view_source_dated must include {{date}}`);
  }
});

// ==========================================================
// TEST GROUP F — BUG-22: BRAND CONSISTENCY
// ==========================================================
test("BUG-22: APP_NAME is exactly SchemeSaathi and zero inconsistent visible spellings exist", () => {
  assert.equal(APP_NAME, "SchemeSaathi");
  const badRe = /scheme[\s-]+s[a]{1,2}th[iy]|scheme\s+saathi|schemesathi/i;
  const targets = [
    "index.html",
    "metadata.json",
    "src/components/AdminView.tsx",
    "src/components/admin/AdminDashboard.tsx",
    "src/utils/checklistPdf.ts",
    "src/utils/comparatorPdf.ts",
    "src/translations/en.json",
    "src/translations/hi.json",
    "src/translations/bn.json",
  ];
  for (const rel of targets) {
    const content = fs.readFileSync(path.resolve(rel), "utf8");
    const match = content.match(badRe);
    assert.equal(match, null, `${rel} has inconsistent branding: ${match?.[0]}`);
  }
});

console.log(`Phase 3 Summary: ${passed} passed, ${failed} failed (total ${passed + failed})`);
if (failed > 0) {
  process.exit(1);
}
