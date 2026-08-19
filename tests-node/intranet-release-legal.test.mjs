import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { fileURLToPath } from "node:url";

import { isReviewedWinlddLegalSourceIdentity } from "../scripts/intranet-release-cli.mjs";

const productLicensePath = fileURLToPath(
  new URL("../release/legal/product-LICENSE", import.meta.url),
);
const rootLicensePath = fileURLToPath(new URL("../LICENSE", import.meta.url));
const sbomPath = fileURLToPath(
  new URL("../release/sbom.spdx.json", import.meta.url),
);
const packageManifestPath = fileURLToPath(
  new URL("../release/package.json", import.meta.url),
);
const rootPackageManifestPath = fileURLToPath(
  new URL("../package.json", import.meta.url),
);
const rootPackageLockPath = fileURLToPath(
  new URL("../package-lock.json", import.meta.url),
);
const releaseAgentsPath = fileURLToPath(
  new URL("../release/AGENTS.md", import.meta.url),
);
const noticePath = fileURLToPath(
  new URL("../release/NOTICE", import.meta.url),
);
const nodeLicensePath = fileURLToPath(
  new URL("../release/legal/nodejs-24.14.1-LICENSE", import.meta.url),
);
const winlddLicensePath = fileURLToPath(
  new URL("../release/legal/winldd-1007-LICENSE", import.meta.url),
);
const winlddNoticePath = fileURLToPath(
  new URL("../release/legal/winldd-1007-NOTICE", import.meta.url),
);
const dependencyManifestPath = fileURLToPath(
  new URL("../release/dependency-manifest.json", import.meta.url),
);
const releaseNotesPath = fileURLToPath(
  new URL("../RELEASE-NOTES.md", import.meta.url),
);
const rootReadmePath = fileURLToPath(
  new URL("../README.md", import.meta.url),
);
const releaseReadmePath = fileURLToPath(
  new URL("../release/README.md", import.meta.url),
);
const installationGuidePath = fileURLToPath(
  new URL("../release/docs/INSTALLATION.zh-CN.md", import.meta.url),
);
const configurationGuidePath = fileURLToPath(
  new URL("../release/docs/CONFIGURATION.zh-CN.md", import.meta.url),
);
const securityGuidePath = fileURLToPath(
  new URL("../release/docs/SECURITY-AND-OFFLINE.zh-CN.md", import.meta.url),
);
const userGuidePath = fileURLToPath(
  new URL("../release/docs/USER-GUIDE.zh-CN.md", import.meta.url),
);
const operationsGuidePath = fileURLToPath(
  new URL("../release/docs/OPERATIONS.zh-CN.md", import.meta.url),
);
const recoveryGuidePath = fileURLToPath(
  new URL("../release/docs/RECOVERY.zh-CN.md", import.meta.url),
);

const WINLDD_LICENSE_SHA256 =
  "c1ce3f3a3d8e448c92670ac23764695cfe9b5bbeab791c819b7f0a669ea5f213";
const WINLDD_NOTICE_SHA256 =
  "6d602191187b35b9b01d2cffa01c8469c2c8d9de8a96f1bf868e0f264f51c81d";
const EXPECTED_PRODUCT_VERSION = "0.1.0-rc.43";
const EXPECTED_RELEASE_NAME = `intranet-script-core-${EXPECTED_PRODUCT_VERSION}`;
const EXPECTED_SBOM_CREATED = "2026-08-18T20:30:00Z";
const FROZEN_RC42_NOTES_BYTES = 119814;
const FROZEN_RC42_NOTES_SHA256 =
  "23a69d8bb10e3a001532b009c0a87cdbd0fa07a81e56e60c44e59daa25ab3bbc";
const FROZEN_RC41_NOTES_BYTES = 117753;
const FROZEN_RC41_NOTES_SHA256 =
  "6e4327be2d31dc2d429f144193e924d73dd251debe9b7bd01e5f3652b740e87a";
const FROZEN_RC41_CANDIDATE_BODY_BYTES = 2266;
const FROZEN_RC41_CANDIDATE_BODY_SHA256 =
  "468b8aaabd16741fd23a27bcb33a3576ad39eb33d064e22cf36ed14ab2af2876";
const FROZEN_RC40_NOTES_BYTES = 114366;
const FROZEN_RC40_NOTES_SHA256 =
  "e75328dac443715b28b48e4b2ebf9701be9c359c73e0bbf00f0a0632506a0c73";
const FROZEN_RC39_NOTES_BYTES = 111620;
const FROZEN_RC39_NOTES_SHA256 =
  "8bdc2921378ca9574ccc21602e93103c170b36526327f3e76f38fc0906d796b4";
const FROZEN_RC38_NOTES_BYTES = 108985;
const FROZEN_RC38_NOTES_SHA256 =
  "748f5d6cd22e8f2b7ef0ac543338cb63b80e6aabf24bb4bcbb094fb5a82e8651";
const FROZEN_RC37_NOTES_BYTES = 105477;
const FROZEN_RC37_NOTES_SHA256 =
  "a9a40d2b47e0b8ced197b8502006bca0ad35a5dd6fb33993483c9412c4b4203a";
const FROZEN_RC36_NOTES_BYTES = 103303;
const FROZEN_RC36_NOTES_SHA256 =
  "dee3a23cc5ae62da12d758fbd6ad463bd5e455f274150d410db282a07b9a50a5";
const FROZEN_RC35_NOTES_BYTES = 97609;
const FROZEN_RC35_NOTES_SHA256 =
  "cd37177f573ecb8657960568c8134b6936f06972d79ef8797b50de72a9a6f57f";
const FROZEN_RC34_NOTES_BYTES = 88375;
const FROZEN_RC34_NOTES_SHA256 =
  "01f5200e8eeba8ca419fdaf88224fea585686490478684e326c48d439b843500";
const FROZEN_RC33_NOTES_BYTES = 84661;
const FROZEN_RC33_NOTES_SHA256 =
  "7edc4f5b4464a058e7fbb13d0d88129e529f13e0e150abdbc5fe141a18fbaf0f";
const FROZEN_RC32_NOTES_BYTES = 80206;
const FROZEN_RC32_NOTES_SHA256 =
  "277555e49b769dde78d785ec77652a50a7eb298f1e022f858a0ddd4fd44ccd05";
const FROZEN_RC32_NOTES_ASCII_BYTES = 79518;
const FROZEN_RC32_NOTES_ASCII_SHA256 =
  "9fa6995ddd6c20ebcbb9900ffb6f4f9e808313cedffe18405949d27c4d645677";
const FROZEN_RC31_NOTES_BYTES = 75714;
const FROZEN_RC31_NOTES_SHA256 =
  "29c564c4fc3aad141a3865293c44e18ed1abae7be0b867d323397e0d5dffe47a";
const FROZEN_RC31_NOTES_ASCII_BYTES = 75056;
const FROZEN_RC31_NOTES_ASCII_SHA256 =
  "c630777d45352738dacc12b2c93de2ae1aae8c07c62221e9d6421dbb4f8f8509";
const FROZEN_RC7_NOTES_BYTES = 3402;
const FROZEN_RC7_NOTES_SHA256 =
  "3ed87a22356e5117e99ab6fc4a2ed209f2f77231d65dbe1d63bd0ead04ca525f";

test("the rc.28 notes block preserves the immutable published rc.27 suffix and documents the bounded OpenCode export fix", async () => {
  const releaseNotes = await readFile(releaseNotesPath);
  assert.equal(
    releaseNotes.subarray(0, releaseNotes.indexOf(Buffer.from("\n", "utf8"))).toString("utf8"),
    `# intranet-script-core ${EXPECTED_PRODUCT_VERSION}`,
  );

  const rc27Heading = Buffer.from("# intranet-script-core 0.1.0-rc.27", "utf8");
  const rc27Offset = releaseNotes.indexOf(rc27Heading);
  assert.notEqual(rc27Offset, -1);
  const frozenRc27Suffix = releaseNotes.subarray(rc27Offset);
  assert.equal(frozenRc27Suffix.byteLength, 59234);
  assert.equal(
    createHash("sha256").update(frozenRc27Suffix).digest("hex"),
    "0e0fb90f1b758386f62e6b48729c50c47275073e5908b92edc903e3d699720a9",
  );

  const rc28Notes = releaseNotes.subarray(0, rc27Offset).toString("utf8").replace(/\s+/gu, " ");
  assert.match(rc28Notes, /public `pending`, `running`, `completed`, and `error` variants/iu);
  assert.match(
    rc28Notes,
    /at most five total export attempts.*does not dispatch or rerun the Planner, Generator, or Healer/isu,
  );
  assert.match(
    rc28Notes,
    /not-settled error.*structurally valid `error` variant.*role-tool execution failure/isu,
  );
  assert.match(
    rc28Notes,
    /role, event index, status category, and an allowlisted structural predicate/iu,
  );
  assert.match(
    rc28Notes,
    /commit `ed0594b6a8b08abb75a2d9b851f87842d720365d`.*tree `48bb135cc57b4874ce70109ed3a886ca4528ee3f`.*sole parent `d00c5af0ae833975abe5c7f79951a95b4c2abcdd`.*annotated tag object `6c7ee3ff4b6bf597dacc2e7586ef0dfbc0e11c3d`/isu,
  );
  assert.match(
    rc28Notes,
    /GitHub Release `369443665`.*created at `2026-08-12T16:51:15Z`.*published at `2026-08-12T18:24:28Z`.*targets `main`.*59,234 bytes.*`0e0fb90f1b758386f62e6b48729c50c47275073e5908b92edc903e3d699720a9`.*release digest.*`83c507f60894d5f856148a4ee0706b95f951c8b02b82228643f2d9c1e8026933`/isu,
  );
  for (const assetPattern of [
    /build receipt `511917058` \(1,151 bytes, SHA-256 `97b0b66d943d10436d8b498c3b4845f8cc7aa422e6dfe5741323bcada79bc3dd`/u,
    /ZIP `511917059` \(397,060,722 bytes, SHA-256 `813d2b705ef9c773ddbb0b0f3d27718441b24aa7145d58fa2d83f09b1b1a5370`/u,
    /checksum `511917062` \(103 bytes, SHA-256 `d20892f21c690a41ba4e6957d3381fb6aa18b2b7fc6141a3366ae9e8a1bcf2ec`/u,
  ]) assert.match(rc28Notes, assetPattern);
  assert.match(rc28Notes, /No rc\.28 publication claim is made here/iu);
});

test("the rc.29 release notes freeze the failed rc.28 canary identity and preserve its exact suffix", async () => {
  const releaseNotes = await readFile(releaseNotesPath);
  const rc28Heading = Buffer.from("# intranet-script-core 0.1.0-rc.28", "utf8");
  const rc28Offset = releaseNotes.indexOf(rc28Heading);
  assert.notEqual(rc28Offset, -1);
  const frozenRc28Suffix = releaseNotes.subarray(rc28Offset);
  assert.equal(frozenRc28Suffix.byteLength, 63154);
  assert.equal(
    createHash("sha256").update(frozenRc28Suffix).digest("hex"),
    "bcbb54845da30109ad1db097fa3802a8b3265a7574ab4b040cc306bb0ebfeee5",
  );
  const rc29Notes = releaseNotes.subarray(0, rc28Offset).toString("utf8").replace(/\s+/gu, " ");
  assert.match(rc29Notes, /canary.*false-negative.*private staged/iu);
  assert.match(rc29Notes, /installed source launcher.*payload.*supported-combination.*digest/iu);
  assert.match(rc29Notes, /stage.*exact copy.*private `TEMP` root.*owner PID/iu);
  assert.match(rc29Notes, /`RELEASE_SMOKE_GENERATION_FAILED`.*`GENERATION_PROCESS_EXIT_NONZERO`/iu);
  assert.match(rc29Notes, /`0a5948bb485c08d0ffa9e86d53e882ae9a55dae4b4833c6996f7a13611f4d1bf`/u);
  assert.match(rc29Notes, /commit `90efccc28a5ade03fcda9691e625c81df29ca0c2`.*tree `078de194b8d9864da91a1b271a947cf3e0532b85`.*sole parent `ed0594b6a8b08abb75a2d9b851f87842d720365d`.*candidate-mirror annotated tag object `4b78795122c32e5620bdce30ce2f7bbc3edec611`/isu);
  assert.match(rc29Notes, /release digest `3f95dc63da72ba5bb4ae1ada66c41c034913a74a315c7e3f5fc4f3c8a965e886`.*397,072,262 bytes.*`a7c33c08fdb87966fa47163633e97bdefdc6fb2c3fee808939c48fab8392fafc`/isu);
  assert.match(rc29Notes, /no authoritative rc\.28 tag.*no push.*no GitHub Release/iu);
  assert.match(rc29Notes, /No rc\.29 publication claim is made here/iu);
});

test("the rc.30 release notes freeze the failed rc.29 pre-candidate and preserve its exact suffix", async () => {
  const releaseNotes = await readFile(releaseNotesPath);
  const rc29Heading = Buffer.from("# intranet-script-core 0.1.0-rc.29", "utf8");
  const rc29Offset = releaseNotes.indexOf(rc29Heading);
  assert.notEqual(rc29Offset, -1);
  const frozenRc29Suffix = releaseNotes.subarray(rc29Offset);
  assert.equal(frozenRc29Suffix.byteLength, 67146);
  assert.equal(
    createHash("sha256").update(frozenRc29Suffix).digest("hex"),
    "9dccb19829bfa616de923378d13d667928652551ec0ec0cf75d3b8c5214ed68d",
  );
  const rc30Notes = releaseNotes.subarray(0, rc29Offset).toString("utf8").replace(/\s+/gu, " ");
  assert.match(
    rc30Notes,
    /commit `705bd35e44fdb9a0a7d00c62249472fc91fe2535`.*tree `41f8516e02e1bad643d8b8fc2df74884369a1a13`.*sole parent `90efccc28a5ade03fcda9691e625c81df29ca0c2`/isu,
  );
  assert.match(rc30Notes, /`npm run gate`.*4,536\.1 seconds.*exited 1/isu);
  assert.match(
    rc30Notes,
    /23 commits.*24-commit pre-candidate history.*`HISTORY_COMMIT_COUNT_MISMATCH`.*`expected: 24`.*`actual: 23`/isu,
  );
  assert.match(
    rc30Notes,
    /no candidate-mirror tag object.*no build.*no release digest.*no release assets.*no authoritative rc\.29 tag.*no push.*no GitHub Release/isu,
  );
  assert.match(rc30Notes, /rc\.30 is the single direct child of the failed rc\.29 commit/iu);
  assert.match(rc30Notes, /No rc\.30 publication claim is made here/iu);
});

test("the rc.31 release notes freeze the failed rc.30 candidate and preserve its exact suffix", async () => {
  const releaseNotes = await readFile(releaseNotesPath);
  const rc30Heading = Buffer.from("# intranet-script-core 0.1.0-rc.30", "utf8");
  const rc30Offset = releaseNotes.indexOf(rc30Heading);
  assert.notEqual(rc30Offset, -1);
  const frozenRc30Suffix = releaseNotes.subarray(rc30Offset);
  assert.equal(frozenRc30Suffix.byteLength, 70347);
  assert.equal(
    createHash("sha256").update(frozenRc30Suffix).digest("hex"),
    "f9b21746e0d8095e4b1586449c86875cf4eb887ea2cce5250231c13e895bb688",
  );

  const rc31Notes = releaseNotes.subarray(0, rc30Offset).toString("utf8").replace(/\s+/gu, " ");
  assert.match(
    rc31Notes,
    /commit `69b16d9bb80c3291c48199d9d5c4359f6f4ee37d`.*tree `f9b2b51b510738f3493d1754e78273316d1707e9`.*sole parent `705bd35e44fdb9a0a7d00c62249472fc91fe2535`.*candidate-mirror annotated tag object `6ff387d546b8131ae93be6ca79a5946b650b6068`.*26 commits/isu,
  );
  assert.match(
    rc31Notes,
    /`npm run gate`.*PASS.*4,529\.6 seconds.*`3219da45fb89a5fde843d3281c70646f61239cffa0b21fbda5a91570dfc84daa`/isu,
  );
  assert.match(
    rc31Notes,
    /first actual artifact smoke.*release-blocking.*HTTP `502`.*`GENERATION_PROCESS_EXIT_NONZERO`.*Planner.*`fc2e93558cb773f9de1f1020e0956b43b90c5dbecbc5a3893571405c37b3cf03`/isu,
  );
  assert.match(
    rc31Notes,
    /product.*`stage\/\.playwright-mcp`.*canary expected.*`stage\/\.playwright-mcp-output`/isu,
  );
  assert.match(rc31Notes, /`mcp-failed`.*fail closed/isu);
  assert.match(
    rc31Notes,
    /three MCP connections.*happy-path generation.*HTTP `409`.*`GENERATION_SPEC_STATIC_VALIDATION_FAILED`.*`HARDCODED_DATA_VALUE`.*`fill\(String\(rec\.data\.value\)\)`/isu,
  );
  assert.match(
    rc31Notes,
    /unchanged rc\.30 artifact.*diagnostic PASS.*`a536956abbd2ff97678e98397990d66784a713c977d0d55d945ed15d158981d0`/isu,
  );
  assert.match(rc31Notes, /no authoritative local or remote rc\.30 tag.*no GitHub Release/isu);
  assert.match(rc31Notes, /rc\.31 is the single direct child of the failed rc\.30 commit/iu);
  assert.match(rc31Notes, /No rc\.31 publication claim is made here/iu);
});

test("the rc.32 release notes preserve the published rc.31 suffix and document the generation recovery candidate", async () => {
  const releaseNotes = await readFile(releaseNotesPath);
  const rc31Heading = Buffer.from("# intranet-script-core 0.1.0-rc.31", "utf8");
  const rc31Offset = releaseNotes.indexOf(rc31Heading);
  assert.notEqual(rc31Offset, -1);

  const frozenRc31Suffix = releaseNotes.subarray(rc31Offset);
  assert.equal(frozenRc31Suffix.byteLength, FROZEN_RC31_NOTES_BYTES);
  assert.equal(
    createHash("sha256").update(frozenRc31Suffix).digest("hex"),
    FROZEN_RC31_NOTES_SHA256,
  );
  const frozenRc31Ascii = Buffer.from(
    frozenRc31Suffix.toString("utf8").replace(/[^\x00-\x7f]/gu, "?"),
    "ascii",
  );
  assert.equal(frozenRc31Ascii.byteLength, FROZEN_RC31_NOTES_ASCII_BYTES);
  assert.equal(
    createHash("sha256").update(frozenRc31Ascii).digest("hex"),
    FROZEN_RC31_NOTES_ASCII_SHA256,
  );

  const rc32Notes = releaseNotes.subarray(0, rc31Offset).toString("utf8").replace(/\s+/gu, " ");
  assert.match(rc32Notes, /seed.*`AIAUTOTEST_TARGET_BASE_URL`.*automatically navigates/iu);
  assert.match(rc32Notes, /transcript.*audited immediately after (?:each|that) role/iu);
  assert.match(rc32Notes, /legal `error` ToolPart.*fresh isolated stage.*at most once for that failing role/iu);
  assert.match(rc32Notes, /different role.*own one-attempt recovery budget.*original request deadline.*cleanup/iu);
  assert.match(rc32Notes, /negative assertion.*non-throwing observation/iu);
  assert.match(rc32Notes, /allowlisted.*tool class.*error class.*no raw tool name.*error text/iu);
  assert.match(rc32Notes, /settings doctor.*yellow.*基础连接已验证.*instead of.*green.*可以生成脚本/iu);
  assert.match(rc32Notes, /model-off release smoke.*fake OpenCode/iu);
  assert.match(
    rc32Notes,
    /Real OpenCode\/provider\/model interoperability and external SUT execution were not run/iu,
  );
  assert.match(
    rc32Notes,
    /commit `dffc954474db4ec050760b83a2a990a93d5149a9`.*tree `feee2f57754fa2a6664c91b041d881fd0acd3f13`.*sole parent `69b16d9bb80c3291c48199d9d5c4359f6f4ee37d`.*annotated tag object (?:is )?`668018a6f80ee676f8580d6217a5dd45430474a4`/isu,
  );
  assert.match(
    rc32Notes,
    /GitHub Release `370350100`.*published at `2026-08-14T06:08:58Z`.*75,056 characters.*75,714 UTF-8 bytes.*`29c564c4fc3aad141a3865293c44e18ed1abae7be0b867d323397e0d5dffe47a`.*ASCII-canonical fingerprint.*75,056 bytes.*`c630777d45352738dacc12b2c93de2ae1aae8c07c62221e9d6421dbb4f8f8509`/isu,
  );
  assert.match(
    rc32Notes,
    /release digest (?:is )?`2a9f7feaa66969e60d20a064541e5e9b7da7d0c7eb74b2b69ca8735bb934bde8`.*archive SHA-256 (?:is )?`c7fd0403156d2f40da2e7c30c34f084b65b1775a9a3f1af394d9772180f14aca`.*purity digest (?:is )?`28c7a2f1e4a3a52d05d59965ce02549f1324f5a9dd11a6c48c122f70369b2e38`/isu,
  );
  assert.match(rc32Notes, /No rc\.32 publication claim is made here/iu);
});

test("the rc.33 release notes preserve the published rc.32 suffix and document the governed assertion recovery candidate", async () => {
  const releaseNotes = await readFile(releaseNotesPath);
  const rc32Heading = Buffer.from("# intranet-script-core 0.1.0-rc.32", "utf8");
  const rc32Offset = releaseNotes.indexOf(rc32Heading);
  assert.notEqual(rc32Offset, -1);

  const frozenRc32Suffix = releaseNotes.subarray(rc32Offset);
  assert.equal(frozenRc32Suffix.byteLength, FROZEN_RC32_NOTES_BYTES);
  assert.equal(
    createHash("sha256").update(frozenRc32Suffix).digest("hex"),
    FROZEN_RC32_NOTES_SHA256,
  );
  const frozenRc32Ascii = Buffer.from(
    frozenRc32Suffix.toString("utf8").replace(/[^\x00-\x7f]/gu, "?"),
    "ascii",
  );
  assert.equal(frozenRc32Ascii.byteLength, FROZEN_RC32_NOTES_ASCII_BYTES);
  assert.equal(
    createHash("sha256").update(frozenRc32Ascii).digest("hex"),
    FROZEN_RC32_NOTES_ASCII_SHA256,
  );

  const rc33Notes = releaseNotes.subarray(0, rc32Offset).toString("utf8").replace(/\s+/gu, " ");
  assert.match(rc33Notes, /AUD-000036.*OpenCode.*Playwright/iu);
  assert.match(rc33Notes, /negative assertion.*positive `browser_verify_\*`/iu);
  assert.match(rc33Notes, /safe failure classification.*`toolClass`.*`errorClass`.*fresh isolated stage/iu);
  assert.match(
    rc33Notes,
    /v3 transcript receipt.*same generate request.*`observedErrorToolPartCount`.*final governed subset.*`provisionalErrorToolPartCount`.*counts only.*legacy v2.*accepted unchanged/iu,
  );
  assert.match(rc33Notes, /browser assertion.*Healer.*final Playwright spec verification/iu);
  assert.match(
    rc33Notes,
    /original test case unchanged.*five consecutive real runs.*both error-tool-part counts equal to zero/iu,
  );
  assert.match(
    rc33Notes,
    /commit `205a085568c511e3d127b84a3e9ed110d4bc925e`.*tree `0fd0a0fe8c7650d6a761472d429e8cd0b46a4b51`.*sole parent `dffc954474db4ec050760b83a2a990a93d5149a9`.*annotated tag object (?:is )?`f2775946490380c5252cbd362d5350f56b2c70cb`/isu,
  );
  assert.match(
    rc33Notes,
    /GitHub Release `370808275`.*published at `2026-08-14T20:30:21Z`.*79,518 characters.*80,206 UTF-8 bytes.*`277555e49b769dde78d785ec77652a50a7eb298f1e022f858a0ddd4fd44ccd05`.*ASCII-canonical fingerprint.*79,518 bytes.*`9fa6995ddd6c20ebcbb9900ffb6f4f9e808313cedffe18405949d27c4d645677`/isu,
  );
  assert.match(
    rc33Notes,
    /release digest (?:is )?`95ec81d413c14c5acb6b16c1d92df53ec35c24560af71d160e5f498f7586bd66`.*archive SHA-256 (?:is )?`a0ca256a05006d6221bf71d6db095ef575683204716177b094d440c2008a96ba`.*purity digest (?:is )?`b5c27c12772b3161ce90e97b9dd3669757fddc9f392d7d263c63d4ee5064b7fa`/isu,
  );
  assert.match(
    rc33Notes,
    /source block itself does not authorize publication.*actual publication state.*exact annotated tag.*GitHub Release.*three custom assets.*publication verifier/iu,
  );
});

test("the rc.34 release notes freeze the failed rc.33 candidate and preserve its exact suffix", async () => {
  const releaseNotes = await readFile(releaseNotesPath);
  const rc33Heading = Buffer.from("# intranet-script-core 0.1.0-rc.33", "utf8");
  const rc33Offset = releaseNotes.indexOf(rc33Heading);
  assert.notEqual(rc33Offset, -1);

  const frozenRc33Suffix = releaseNotes.subarray(rc33Offset);
  assert.equal(frozenRc33Suffix.byteLength, FROZEN_RC33_NOTES_BYTES);
  assert.equal(
    createHash("sha256").update(frozenRc33Suffix).digest("hex"),
    FROZEN_RC33_NOTES_SHA256,
  );

  const rc34Notes = releaseNotes.subarray(0, rc33Offset).toString("utf8").replace(/\s+/gu, " ");
  assert.match(
    rc34Notes,
    /Rc\.33 tombstone status: `LOCAL_FAILED_CLEAN_TAGGED_NPM_GATE`\./u,
  );
  assert.match(
    rc34Notes,
    /commit `773b6c730a6a98f2eef5e9b41ad2947c6c9f17b6`.*tree `e5763992f85a7399f82505fa3afaabdf88ce4ae2`.*sole parent `205a085568c511e3d127b84a3e9ed110d4bc925e`.*29-commit history.*isolated candidate annotated tag object `728362710b3b580e3ec80b6a67b1825cd3ce78bc`/isu,
  );
  assert.match(
    rc34Notes,
    /actual-repository.*hard-coded `pre-candidate`.*actual lifecycle stage was `candidate-sealed`/isu,
  );
  assert.match(
    rc34Notes,
    /completed clean tagged full gate.*`tests=1349`.*`pass=1348`.*`fail=1`.*`cancelled=0`.*`skipped=0`.*`todo=0`.*`duration_ms=5139941\.1713`.*process exit `1`/isu,
  );
  assert.match(
    rc34Notes,
    /tests-node\/intranet-publication-repository-guard\.test\.mjs:2005.*`the current production repository is the frozen rc\.32 pre-candidate for rc\.33`.*actual `candidate-sealed`.*expected `pre-candidate`/isu,
  );
  assert.match(
    rc34Notes,
    /retained gate log is 237,624 bytes; its SHA-256 is\s*`989e18e38600e4f3e5c78449ede5358851204042bfdd8b68d4a5b700beec2c9f`/isu,
  );
  assert.match(
    rc34Notes,
    /no authoritative rc\.33 tag.*no push.*no GitHub Release/isu,
  );
  assert.match(
    rc34Notes,
    /rc\.34 is the single direct child of the failed rc\.33 commit.*unique 30th commit/isu,
  );
  assert.match(rc34Notes, /58.*59.*60 GitHub Core API requests/isu);
  assert.match(rc34Notes, /No rc\.34 publication claim is made here/iu);
});

test("the rc.35 release notes freeze the failed rc.34 canary and preserve its exact suffix", async () => {
  const releaseNotes = await readFile(releaseNotesPath);
  const rc34Heading = Buffer.from("# intranet-script-core 0.1.0-rc.34", "utf8");
  const rc34Offset = releaseNotes.indexOf(rc34Heading);
  assert.notEqual(rc34Offset, -1);

  const frozenRc34Suffix = releaseNotes.subarray(rc34Offset);
  assert.equal(frozenRc34Suffix.byteLength, FROZEN_RC34_NOTES_BYTES);
  assert.equal(
    createHash("sha256").update(frozenRc34Suffix).digest("hex"),
    FROZEN_RC34_NOTES_SHA256,
  );

  const rc35Notes = releaseNotes.subarray(0, rc34Offset).toString("utf8").replace(/\s+/gu, " ");
  assert.match(
    rc35Notes,
    /Rc\.34 tombstone status: `LOCAL_FAILED_POST_BUILD_REAL_GENERATION_CANARY`\./u,
  );
  assert.match(
    rc35Notes,
    /commit `c429bf69ea24a3a5325789701fca52faae9b0568`.*tree `49f81200864566686f01abf9a209671483aeff51`.*sole parent `773b6c730a6a98f2eef5e9b41ad2947c6c9f17b6`.*30-commit history.*isolated candidate annotated tag object `9475247804a232d4f7e5867f8cd01a2d77ef8a25`/isu,
  );
  assert.match(rc35Notes, /three.*full candidate gates.*`1358\/1358`.*deterministic builds/isu);
  assert.match(
    rc35Notes,
    /user-selected external model.*caller-controlled proxy inheritance.*preflight.*PASS/isu,
  );
  assert.match(
    rc35Notes,
    /formal run 1.*42,075 ms.*`AUD-000037`.*`AUT-000009`.*`GEN-2FE421F3F8E6BAAF1CFEF5AE`.*`GENERATION_OPENCODE_STAGE_MANIFEST_INVALID`.*`agent-flow`.*`failureDetails`.*`null`/isu,
  );
  assert.match(
    rc35Notes,
    /no ScriptVersion.*runs 2 through 5 were not executed.*no standalone canary log or receipt/isu,
  );
  assert.match(
    rc35Notes,
    /no authoritative rc\.34 tag.*no push.*no GitHub Release.*origin remained rc\.32/isu,
  );
  assert.match(
    rc35Notes,
    /official OpenCode `read`.*absolute.*`filePath`.*optional.*`offset`.*`limit`.*rejected/isu,
  );
  assert.match(
    rc35Notes,
    /legal slice.*does not.*satisfy.*plan-read anchor.*first line.*`offset`.*absent.*`0`.*`1`.*non-empty.*`limit`.*absent.*at least `1`.*`offset` greater than `1`.*`limit` of `0`.*cannot.*prove.*anchor/isu,
  );
  assert.match(
    rc35Notes,
    /outer CLI.*idle.*completed governed task.*protocol events.*complete transcript export.*lifecycle verification.*final Playwright validation/isu,
  );
  assert.match(
    rc35Notes,
    /five unique Generator setup errors.*`malformed-tool-input-json`.*model.*full Planner plan.*tool JSON.*direct MCP.*three.*PASS/isu,
  );
  assert.match(
    rc35Notes,
    /product-owned MCP boundary.*`plan:"product-bound"`.*verified Planner plan.*seed.*project.*official `tools\/list`.*unchanged/isu,
  );
  assert.match(
    rc35Notes,
    /v4 transcript receipt.*`setupBinding`.*launcher.*Job Runner manifest.*plan.*seed.*project.*schema downgrade.*v2\/v3.*historical/isu,
  );
  assert.match(
    rc35Notes,
    /Windows Job Object.*first-party Job Runner.*Windows 10.*14393.*Server 2016.*process tree.*doctor.*before.*OpenCode.*model/isu,
  );
  assert.match(
    rc35Notes,
    /external prerequisite.*`PATH`.*caller.*provider\/model.*does not.*hard-code.*executable path.*OpenCode version.*provider.*model.*target.*proxy/isu,
  );
  assert.match(rc35Notes, /five consecutive real runs.*not yet/iu);
  assert.match(rc35Notes, /No rc\.35 publication claim is made here/iu);
});

test("the rc.36 release notes freeze the failed rc.35 canary and preserve its exact suffix", async () => {
  const releaseNotes = await readFile(releaseNotesPath);
  const rc36Heading = Buffer.from("# intranet-script-core 0.1.0-rc.36\n", "utf8");
  const rc36Offset = releaseNotes.indexOf(rc36Heading);
  assert.notEqual(rc36Offset, -1);
  assert.equal(releaseNotes.lastIndexOf(rc36Heading), rc36Offset);
  const rc35Heading = Buffer.from("# intranet-script-core 0.1.0-rc.35", "utf8");
  const rc35Offset = releaseNotes.indexOf(rc35Heading);
  assert.notEqual(rc35Offset, -1);
  assert.ok(rc36Offset < rc35Offset);

  const frozenRc35Suffix = releaseNotes.subarray(rc35Offset);
  assert.equal(frozenRc35Suffix.byteLength, FROZEN_RC35_NOTES_BYTES);
  assert.equal(
    createHash("sha256").update(frozenRc35Suffix).digest("hex"),
    FROZEN_RC35_NOTES_SHA256,
  );

  const rc36Notes = releaseNotes.subarray(rc36Offset, rc35Offset).toString("utf8").replace(/\s+/gu, " ");
  assert.match(rc36Notes, /request `GEN-09BF7CD132E508B05A3F2A88`/iu);
  assert.match(rc36Notes, /preflightReady=`true`.*stage `develop`.*developAttempts=`1`.*176,729 ms/isu);
  assert.match(
    rc36Notes,
    /`GENERATION_OPENCODE_EXPORT_TOOL_SEQUENCE_INVALID`.*role `generator`.*predicate `ROLE_EVIDENCE_INVALID`/isu,
  );
  assert.match(rc36Notes, /no ScriptVersion.*state and last-good.*unchanged/isu);
  assert.match(
    rc36Notes,
    /source aggregate.*`1161bc2d4ea15e26ad86089f2d23cff1af047b94680bcd7a0ece14323ad18b0a`/u,
  );
  assert.match(rc36Notes, /staging.*empty after cleanup.*no retry or top-up/isu);
  assert.match(rc36Notes, /caller-selected external model.*no product model default/isu);
  assert.match(
    rc36Notes,
    /commit `08d4ca928d4eec5e96506cdaf726c64f14837924`.*tree `b2d7f3c2a5fe53bc69c56ed7d3eee1f17b85ef55`.*sole parent `c429bf69ea24a3a5325789701fca52faae9b0568`.*31-commit history/isu,
  );
  assert.match(rc36Notes, /no authoritative rc\.35 tag.*no push.*no GitHub Release/isu);
  assert.match(rc36Notes, /58.*59.*60 GitHub Core API requests/isu);
  assert.match(
    rc36Notes,
    /before the Healer.*full static and execution-policy gate.*exactly one.*clean-stage regeneration.*original deadline.*cleanup/isu,
  );
  assert.match(
    rc36Notes,
    /final Healer spec.*full static and execution-policy gate.*before official Playwright validation/isu,
  );
  assert.match(
    rc36Notes,
    /runtime-internal.*authenticated broker.*canonical JSONL.*HMAC.*launcher.*prepare.*before.*spawn.*stage-external.*private execution mirror/isu,
  );
  assert.match(
    rc36Notes,
    /stable-reads.*current governed spec.*frozen stage manifest.*full static policy.*digest-named.*validated snapshot.*Healer-only.*config.*`test_run`.*exact governed spec.*project binding/isu,
  );
  assert.match(
    rc36Notes,
    /`test_list`.*disabled.*tool.*permission.*role harness.*launcher.*reject/isu,
  );
  assert.match(
    rc36Notes,
    /one.*`test_[*]`.*in flight.*matching.*response id.*release.*same.*pending id.*reject.*batch.*malformed.*duplicate.*fail-closed/isu,
  );
  assert.match(
    rc36Notes,
    /owner marker.*mirror.*stage.*PID.*token.*orphan.*expired.*dead.*inactive/isu,
  );
  assert.match(
    rc36Notes,
    /`target-independent-official-v8`.*`playwright-1\.61\.0-opencode-governed-v2`.*`playwright-1\.61\.0-official-pgh-v6`/isu,
  );
  assert.match(
    rc36Notes,
    /does not claim.*separate malicious process.*same OS user/isu,
  );
  assert.doesNotMatch(
    rc36Notes,
    /(?:external|boundary) module.{0,120}digest|digest-bound pre-forward full-static gate covers.{0,120}`test_list`/isu,
  );
  assert.match(
    rc36Notes,
    /`setupBinding`.*plan authority.*zero explicit plan reads.*late or sliced.*plan-like alias.*validated/isu,
  );
  assert.match(rc36Notes, /bounded safe diagnostic.*predicate.*counts.*no raw role content/isu);
  assert.match(
    rc36Notes,
    /OpenCode.*external prerequisite.*`PATH`.*caller-selected.*no executable location.*version.*model selection.*target configuration.*embedded/isu,
  );
  assert.match(rc36Notes, /No rc\.36 publication claim is made here/iu);
});

test("the rc.37 release notes freeze the failed rc.36 source canary and preserve the entire exact rc.36 suffix", async () => {
  const releaseNotes = await readFile(releaseNotesPath);
  const rc37Heading = Buffer.from("# intranet-script-core 0.1.0-rc.37\n", "utf8");
  const rc37Offset = releaseNotes.indexOf(rc37Heading);
  assert.notEqual(rc37Offset, -1);
  assert.equal(releaseNotes.lastIndexOf(rc37Heading), rc37Offset);
  const rc36Heading = Buffer.from("# intranet-script-core 0.1.0-rc.36\n", "utf8");
  const rc36Offset = releaseNotes.indexOf(rc36Heading);
  assert.notEqual(rc36Offset, -1);
  assert.equal(releaseNotes.lastIndexOf(rc36Heading), rc36Offset);
  assert.ok(rc37Offset < rc36Offset);

  const frozenRc36Suffix = releaseNotes.subarray(rc36Offset);
  assert.equal(frozenRc36Suffix.byteLength, FROZEN_RC36_NOTES_BYTES);
  assert.equal(
    createHash("sha256").update(frozenRc36Suffix).digest("hex"),
    FROZEN_RC36_NOTES_SHA256,
  );

  const rc37Notes = releaseNotes.subarray(rc37Offset, rc36Offset).toString("utf8").replace(/\s+/gu, " ");
  assert.match(rc37Notes, /^# intranet-script-core 0\.1\.0-rc\.37 /u);
  assert.match(
    rc37Notes,
    /exactly one source-canary attempt.*`FAIL`.*`GENERATION_PLAYWRIGHT_VALIDATION_MISSING`.*196,268 ms/isu,
  );
  assert.match(rc37Notes, /no ScriptVersion.*source, state, and stage identities.*no drift/isu);
  assert.match(
    rc37Notes,
    /commit `d22ac9fdce1144f8b67bfee3b365559ee92f5b9b`.*tree `748bd9a1df0c92e70a59c3bf2d898ac98121e578`.*sole parent `08d4ca928d4eec5e96506cdaf726c64f14837924`.*32-commit history/isu,
  );
  assert.match(rc37Notes, /no authoritative rc\.36 tag.*no push.*no GitHub Release/isu);
  assert.match(rc37Notes, /rc\.37.*unique 33rd-commit sole child/isu);
  assert.match(rc37Notes, /58.*59.*60 GitHub Core API requests/isu);
  assert.match(
    rc37Notes,
    /final direct Playwright child.*Windows bootstrap environment keys.*case-insensitive.*canonical allowlist/isu,
  );
  assert.match(
    rc37Notes,
    /same logical key.*different values.*fails closed.*unapproved environment.*not forwarded/isu,
  );
  assert.match(
    rc37Notes,
    /`processOutcome`.*`spawn-failed`.*`exit-nonzero`.*`exit-zero`.*`other-managed-failure`.*`reportOutcome`.*`absent`.*`invalid`/isu,
  );
  assert.match(
    rc37Notes,
    /`other-managed-failure`.*only.*`PROCESS_OUTPUT_LIMIT`.*`PROCESS_STDIN_FAILED`.*`PROCESS_TREE_CLEANUP_FAILED`.*arbitrary `PROCESS_\*`.*rejected/isu,
  );
  assert.match(
    rc37Notes,
    /fixed role and stage.*stdout.*8 MiB.*stderr.*1 MiB.*no raw output.*executable arguments.*identifiers/isu,
  );
  assert.match(rc37Notes, /No rc\.37 publication claim is made here/iu);
  assert.doesNotMatch(
    rc37Notes,
    /request id|role `|predicate `|provider|model|transcript|proxy|file path|systemroot|windir|raw stderr|raw stdout/iu,
  );
});

test("the rc.40 release notes freeze the failed rc.39 source canary and preserve the entire exact rc.39 suffix", async () => {
  const releaseNotes = await readFile(releaseNotesPath);
  const rc39Heading = Buffer.from("# intranet-script-core 0.1.0-rc.39\n", "utf8");
  const rc39Offset = releaseNotes.indexOf(rc39Heading);
  assert.notEqual(rc39Offset, -1);
  assert.equal(releaseNotes.lastIndexOf(rc39Heading), rc39Offset);

  const frozenRc39Suffix = releaseNotes.subarray(rc39Offset);
  assert.equal(frozenRc39Suffix.byteLength, FROZEN_RC39_NOTES_BYTES);
  assert.equal(
    createHash("sha256").update(frozenRc39Suffix).digest("hex"),
    FROZEN_RC39_NOTES_SHA256,
  );

  const rc40Heading = Buffer.from("# intranet-script-core 0.1.0-rc.40\n", "utf8");
  const rc40Offset = releaseNotes.indexOf(rc40Heading);
  assert.notEqual(rc40Offset, -1);
  assert.equal(releaseNotes.lastIndexOf(rc40Heading), rc40Offset);
  const rc40Source = releaseNotes.subarray(rc40Offset, rc39Offset).toString("utf8");
  const rc40Notes = rc40Source.replace(/\s+/gu, " ");
  assert.match(rc40Notes, /^# intranet-script-core 0\.1\.0-rc\.40 /u);
  assert.match(
    rc40Notes,
    /rc\.39.*immutable failed version.*commit `04082eb7ad7b0488fd814e13daaacfc66babe713`.*tree `388a7e6e3e9fe467355e0fbef64290a6185fc20a`.*sole parent `f9a79c6dfe4d914ad9bb849bb923f91d2caa800d`.*35-commit history/isu,
  );
  assert.match(
    rc40Notes,
    /exactly one rc\.39 source-canary attempt.*`FAIL`.*`GENERATION_OPENCODE_EXPORT_TOOL_UNAUTHORIZED`.*stage `develop`.*209,572 ms.*develop attempts.*`1`/isu,
  );
  assert.match(
    rc40Notes,
    /ScriptVersion.*before and after.*`0`.*state and last-good bytes.*source snapshot.*bound input identities.*unchanged.*runtime staging.*`0`/isu,
  );
  assert.match(
    rc40Notes,
    /model-backed develop attempt ran.*whether the SUT was reached.*unknown.*exact role.*underlying tool.*unknown/isu,
  );
  assert.match(
    rc40Notes,
    /synthetic `invalid` tool part.*leading hypothesis.*not.*fact/isu,
  );
  assert.match(
    rc40Notes,
    /strictly narrow.*official OpenCode `invalid` wrapper.*exact schema.*underlying tool.*current role allowlist/isu,
  );
  assert.match(
    rc40Notes,
    /malformed.*unbound.*unauthorized.*fail closed/isu,
  );
  assert.match(
    rc40Notes,
    /dedicated.*allowlisted safe-detail serializers.*raw error.*raw output.*exact tool name.*not retained/isu,
  );
  assert.match(rc40Notes, /no rc\.39 tag.*no push.*no GitHub Release.*no assets/isu);
  assert.match(rc40Notes, /no rc\.40 publication claim/iu);
  assert.doesNotMatch(
    rc40Source,
    /https?:\/\/|[A-Za-z]:[\\/]|\b(?:HTTP_PROXY|HTTPS_PROXY|ALL_PROXY|NO_PROXY)\b|proxy (?:URL|endpoint|value)|model (?:selection|identifier|value)\s*[:=]/iu,
  );
});

test("the rc.42 release notes freeze failed rc.41 and preserve the entire exact rc.41 suffix", async () => {
  const releaseNotes = await readFile(releaseNotesPath);
  const rc42Heading = Buffer.from("# intranet-script-core 0.1.0-rc.42\n", "utf8");
  const rc42Offset = releaseNotes.indexOf(rc42Heading);
  assert.notEqual(rc42Offset, -1);
  assert.equal(releaseNotes.lastIndexOf(rc42Heading), rc42Offset);

  const rc41Heading = Buffer.from("# intranet-script-core 0.1.0-rc.41\n", "utf8");
  const rc41Offset = releaseNotes.indexOf(rc41Heading);
  assert.ok(rc41Offset > rc42Heading.byteLength);
  assert.equal(releaseNotes.lastIndexOf(rc41Heading), rc41Offset);

  const frozenRc41Suffix = releaseNotes.subarray(rc41Offset);
  assert.equal(frozenRc41Suffix.byteLength, FROZEN_RC41_NOTES_BYTES);
  assert.equal(
    createHash("sha256").update(frozenRc41Suffix).digest("hex"),
    FROZEN_RC41_NOTES_SHA256,
  );

  const rc42Source = releaseNotes.subarray(rc42Offset, rc41Offset).toString("utf8");
  const rc42Notes = rc42Source.replace(/\s+/gu, " ");
  assert.match(
    rc42Notes,
    /rc\.41.*immutable failed version.*commit `51e31037a997df6ff50cfca015234c384e4ba23f`.*tree `ca19c37ae99dfd53d6a648bc161202d8a5a2708d`.*sole parent `1a3a670ba0a2663116f933b1731e7a391d60c139`.*37-commit history/isu,
  );
  assert.match(
    rc42Notes,
    /rc\.41 tombstone status.*`LOCAL_FAILED_SOURCE_CANARY_DEVELOP_ROLE_TOOL`.*exactly one rc\.41 source-canary invocation.*will not be rerun/isu,
  );
  assert.match(rc42Notes, /no rc\.41 tag.*no push.*no GitHub Release.*no published asset/isu);
  assert.match(
    rc42Notes,
    /strict same-session official invalid-marker reconciliation.*exact official synthetic completed marker.*tool.*authorized for the current role.*unknown, malformed, cross-session, and non-allowlisted.*rejected/isu,
  );
  assert.match(
    rc42Notes,
    /safe diagnostic propagation.*bounded role, predicate, recovery, and attempt fields.*end to end.*raw output.*private configuration.*outside/isu,
  );
  for (const asset of [
    "intranet-script-core-0.1.0-rc.42.zip",
    "intranet-script-core-0.1.0-rc.42.zip.sha256",
    "intranet-script-core-0.1.0-rc.42.build-receipt.json",
  ]) {
    assert.equal(rc42Source.split(`\`${asset}\``).length - 1, 1);
  }
  assert.match(
    rc42Notes,
    /no successful rc\.42 source canary, artifact build, downloaded offline transition, real 5\/5 validation, push, tag, GitHub Release, or asset publication.*no rc\.42 publication claim/isu,
  );
  assert.doesNotMatch(
    rc42Source,
    /https?:\/\/|[A-Za-z]:[\\/]|\b(?:HTTP_PROXY|HTTPS_PROXY|ALL_PROXY|NO_PROXY)\b|proxy (?:URL|endpoint|value)|model (?:selection|identifier|value)\s*[:=]|target (?:configuration|identifier|URL|value)\s*[:=]/iu,
  );
});

test("the rc.43 release notes freeze failed rc.42 and preserve the entire exact rc.42 suffix", async () => {
  const releaseNotes = await readFile(releaseNotesPath);
  const rc43Heading = Buffer.from("# intranet-script-core 0.1.0-rc.43\n", "utf8");
  const rc43Offset = releaseNotes.indexOf(rc43Heading);
  assert.equal(rc43Offset, 0);
  assert.equal(releaseNotes.lastIndexOf(rc43Heading), rc43Offset);

  const rc42Heading = Buffer.from("# intranet-script-core 0.1.0-rc.42\n", "utf8");
  const rc42Offset = releaseNotes.indexOf(rc42Heading);
  assert.ok(rc42Offset > rc43Heading.byteLength);
  assert.equal(releaseNotes.lastIndexOf(rc42Heading), rc42Offset);

  const frozenRc42Suffix = releaseNotes.subarray(rc42Offset);
  assert.equal(frozenRc42Suffix.byteLength, FROZEN_RC42_NOTES_BYTES);
  assert.equal(
    createHash("sha256").update(frozenRc42Suffix).digest("hex"),
    FROZEN_RC42_NOTES_SHA256,
  );

  const rc43Source = releaseNotes.subarray(0, rc42Offset).toString("utf8");
  const rc43Notes = rc43Source.replace(/\s+/gu, " ");
  assert.match(
    rc43Notes,
    /rc\.42.*immutable failed version.*commit `e95fd44c8706a4a774986ddffe007ee600d85a44`.*tree `b35baf0917bbcae065e48ef89e1b62aaee5e9228`.*sole parent `51e31037a997df6ff50cfca015234c384e4ba23f`.*38-commit history/isu,
  );
  assert.match(
    rc43Notes,
    /exactly two rc\.42 D-main-path Generation invocations.*will not be rerun.*300-second.*cancelled.*423459 ms.*three static blockers.*attempt 2.*recovery true/isu,
  );
  assert.match(
    rc43Notes,
    /annotated tag object `1fa1a69e0f1ff48e2cba5e50c7c39b24ca237bbc`.*isolated candidate.*no authoritative local rc\.42 tag.*no push.*no remote rc\.42 tag.*no GitHub Release.*no published asset/isu,
  );
  assert.match(
    rc43Notes,
    /safe data iteration.*`forEach`.*Playwright multi-match action.*still.*fail closed/isu,
  );
  for (const asset of [
    "intranet-script-core-0.1.0-rc.43.zip",
    "intranet-script-core-0.1.0-rc.43.zip.sha256",
    "intranet-script-core-0.1.0-rc.43.build-receipt.json",
  ]) {
    assert.equal(rc43Source.split(`\`${asset}\``).length - 1, 1);
  }
  assert.match(rc43Notes, /no rc\.43 publication claim/iu);
  assert.doesNotMatch(
    rc43Source,
    /https?:\/\/|[A-Za-z]:[\\/]|\b(?:HTTP_PROXY|HTTPS_PROXY|ALL_PROXY|NO_PROXY)\b|proxy (?:URL|endpoint|value)|model (?:selection|identifier|value)\s*[:=]|target (?:configuration|identifier|URL|value)\s*[:=]/iu,
  );
});

test("the rc.41 release notes freeze the failed rc.40 artifact canary and preserve the entire exact rc.40 suffix", async () => {
  const releaseNotes = await readFile(releaseNotesPath);
  const rc41Heading = Buffer.from("# intranet-script-core 0.1.0-rc.41\n", "utf8");
  const rc41Offset = releaseNotes.indexOf(rc41Heading);
  assert.notEqual(rc41Offset, -1);
  assert.equal(releaseNotes.lastIndexOf(rc41Heading), rc41Offset);
  const rc40Heading = Buffer.from("# intranet-script-core 0.1.0-rc.40\n", "utf8");
  const rc40Offset = releaseNotes.indexOf(rc40Heading);
  assert.notEqual(rc40Offset, -1);
  assert.equal(releaseNotes.lastIndexOf(rc40Heading), rc40Offset);

  const frozenRc40Suffix = releaseNotes.subarray(rc40Offset);
  assert.equal(frozenRc40Suffix.byteLength, FROZEN_RC40_NOTES_BYTES);
  assert.equal(
    createHash("sha256").update(frozenRc40Suffix).digest("hex"),
    FROZEN_RC40_NOTES_SHA256,
  );

  const rc41Source = releaseNotes.subarray(rc41Offset, rc40Offset).toString("utf8");
  const rc41Notes = rc41Source.replace(/\s+/gu, " ");
  assert.match(rc41Notes, /^# intranet-script-core 0\.1\.0-rc\.41 /u);
  assert.match(
    rc41Notes,
    /rc\.40.*immutable failed version.*commit `1a3a670ba0a2663116f933b1731e7a391d60c139`.*tree `036367028847ab8a1819f0534898deaf276c1c4a`.*sole parent `04082eb7ad7b0488fd814e13daaacfc66babe713`.*36-commit history/isu,
  );
  assert.match(
    rc41Notes,
    /exactly one rc\.40 artifact-canary attempt.*`FAIL`.*`RC40_ARTIFACT_CANARY_ARTIFACT_DRIFT`.*stage `deep-verify`/isu,
  );
  assert.match(
    rc41Notes,
    /model-backed generation attempt count.*`0`.*consecutive.*`0`.*no model.*no SUT/isu,
  );
  assert.match(
    rc41Notes,
    /three.*assets.*valid.*external validation harness.*incorrectly required.*build-time release CLI.*modules.*runtime payload/isu,
  );
  assert.match(rc41Notes, /no rc\.40 tag.*no push.*no GitHub Release.*no published assets/isu);
  assert.match(rc41Notes, /rc\.40 artifact canary.*will not be rerun/iu);
  assert.match(rc41Notes, /no rc\.41 publication claim/iu);
  const privateDiagnosticPattern = /https?:\/\/|[A-Za-z]:[\\/]|\b(?:HTTP_PROXY|HTTPS_PROXY|ALL_PROXY|NO_PROXY)\b|proxy (?:URL|endpoint|value)|model (?:selection|identifier|value)\s*[:=]/iu;
  assert.match(String.raw`D:\private\artifact-canary`, privateDiagnosticPattern);
  assert.doesNotMatch(rc41Source, privateDiagnosticPattern);
});

test("the rc.41 release notes tombstone the consumed source canary without rewriting its frozen candidate body", async () => {
  const releaseNotes = await readFile(releaseNotesPath);
  const rc41Heading = Buffer.from("# intranet-script-core 0.1.0-rc.41\n", "utf8");
  const rc41Offset = releaseNotes.indexOf(rc41Heading);
  assert.notEqual(rc41Offset, -1);
  assert.equal(releaseNotes.lastIndexOf(rc41Heading), rc41Offset);

  const frozenCandidateBodyStart = Buffer.from(
    "`0.1.0-rc.41` is the sole fix-forward successor to rc.40.",
    "utf8",
  );
  const frozenCandidateBodyOffset = releaseNotes.indexOf(frozenCandidateBodyStart);
  assert.ok(frozenCandidateBodyOffset > rc41Heading.byteLength);
  const rc40Heading = Buffer.from("# intranet-script-core 0.1.0-rc.40\n", "utf8");
  const rc40Offset = releaseNotes.indexOf(rc40Heading);
  assert.ok(rc40Offset > frozenCandidateBodyOffset);

  const frozenCandidateBody = releaseNotes.subarray(frozenCandidateBodyOffset, rc40Offset);
  assert.equal(frozenCandidateBody.byteLength, FROZEN_RC41_CANDIDATE_BODY_BYTES);
  assert.equal(
    createHash("sha256").update(frozenCandidateBody).digest("hex"),
    FROZEN_RC41_CANDIDATE_BODY_SHA256,
  );

  const tombstoneSource = releaseNotes
    .subarray(rc41Offset + rc41Heading.byteLength, frozenCandidateBodyOffset)
    .toString("utf8");
  const tombstoneNotes = tombstoneSource.replace(/\s+/gu, " ");
  assert.match(
    tombstoneSource,
    /^\nRc\.41 tombstone status: `LOCAL_FAILED_SOURCE_CANARY_DEVELOP_ROLE_TOOL`\./u,
  );
  assert.match(
    tombstoneNotes,
    /exactly one rc\.41 source-canary invocation.*`FAIL`.*`GENERATION_OPENCODE_ROLE_TOOL_FAILED`.*stage `develop`.*397,822 ms/isu,
  );
  assert.match(
    tombstoneNotes,
    /develop attempts.*`1`.*ScriptVersion.*`0`.*`0`.*runtime staging.*`0`.*source, state, and last-good bytes.*unchanged/isu,
  );
  assert.match(
    tombstoneNotes,
    /safe stdout.*1,332 bytes.*SHA-256 `d4d5a84077652f59dc8e48b0c595c69f011db1f4142a3f3966978e84a858db27`.*stderr bytes.*`0`/isu,
  );
  assert.match(tombstoneNotes, /no retry.*no top-up/iu);
  assert.match(
    tombstoneNotes,
    /no model or SUT result.*persisted.*model-backed develop.*invoked.*cannot reconstruct whether the SUT was accessed/isu,
  );
  assert.match(
    tombstoneNotes,
    /outer wrapper.*irreversibly dropped.*role, predicate, recovery, and attempt fields.*unknown.*no role or tool attribution/isu,
  );
  assert.match(
    tombstoneNotes,
    /root cause.*under diagnosis.*not asserted.*rc\.41.*will not be published, tagged, or released.*rc\.42 fix-forward/isu,
  );
  const rc41Source = releaseNotes.subarray(rc41Offset, rc40Offset).toString("utf8");
  assert.doesNotMatch(rc41Source, /\bNo rc\.41 source canary\b/iu);
  assert.match(
    rc41Source,
    /No successful rc\.41 source canary.*No rc\.41 publication claim/isu,
  );
  assert.doesNotMatch(
    tombstoneSource,
    /https?:\/\/|[A-Za-z]:[\\/]|\b(?:HTTP_PROXY|HTTPS_PROXY|ALL_PROXY|NO_PROXY)\b|\bproxy\b|\braw\b|model (?:selection|identifier|value)\s*[:=]|target (?:configuration|identifier|URL|value)\s*[:=]/iu,
  );
});

test("the rc.39 release notes freeze the failed rc.38 source canary and preserve the entire exact rc.38 suffix", async () => {
  const releaseNotes = await readFile(releaseNotesPath);
  const rc39Heading = Buffer.from("# intranet-script-core 0.1.0-rc.39\n", "utf8");
  const rc39Offset = releaseNotes.indexOf(rc39Heading);
  assert.notEqual(rc39Offset, -1);
  const rc38Heading = Buffer.from("# intranet-script-core 0.1.0-rc.38\n", "utf8");
  const rc38Offset = releaseNotes.indexOf(rc38Heading);
  assert.notEqual(rc38Offset, -1);
  assert.equal(releaseNotes.lastIndexOf(rc38Heading), rc38Offset);

  const frozenRc38Suffix = releaseNotes.subarray(rc38Offset);
  assert.equal(frozenRc38Suffix.byteLength, FROZEN_RC38_NOTES_BYTES);
  assert.equal(
    createHash("sha256").update(frozenRc38Suffix).digest("hex"),
    FROZEN_RC38_NOTES_SHA256,
  );

  const rc39Source = releaseNotes.subarray(rc39Offset, rc38Offset).toString("utf8");
  const rc39Notes = rc39Source.replace(/\s+/gu, " ");
  assert.match(rc39Notes, /^# intranet-script-core 0\.1\.0-rc\.39 /u);
  assert.match(
    rc39Notes,
    /rc\.38.*immutable failed version.*commit `f9a79c6dfe4d914ad9bb849bb923f91d2caa800d`.*tree `347164fd98766ba32fb229fb155e7881b2e9546c`.*sole parent `6e092da2ab2c27ffc0153e47c9f4d14bf7bf66ec`.*34-commit history/isu,
  );
  assert.match(
    rc39Notes,
    /source canary.*proxy inheritance mode `0`.*`GENERATION_OPENCODE_REGION_UNAVAILABLE`.*preflight.*develop attempts.*`0`.*no model or SUT calls/isu,
  );
  assert.match(
    rc39Notes,
    /rc\.39.*proxy inheritance mode `1`.*model-off preflight.*before.*single source canary/isu,
  );
  assert.match(
    rc39Notes,
    /Rc\.39 tombstone status: `LOCAL_FAILED_SOURCE_CANARY_DEVELOP_EXPORT_VALIDATION`\./u,
  );
  assert.match(
    rc39Notes,
    /exactly one rc\.39 source-canary attempt.*`FAIL`.*`GENERATION_OPENCODE_EXPORT_TOOL_UNAUTHORIZED`.*stage `develop`.*209,572 ms.*develop attempts.*`1`/isu,
  );
  assert.match(
    rc39Notes,
    /ScriptVersion.*before and after.*`0`.*state and last-good bytes.*source snapshot.*unchanged.*runtime staging.*`0`/isu,
  );
  assert.match(
    rc39Notes,
    /model-backed develop attempt ran.*safe receipt cannot prove whether the SUT was reached.*exact role.*underlying tool.*not retained/isu,
  );
  assert.match(
    rc39Notes,
    /synthetic `invalid` tool part.*leading hypothesis.*not recorded as fact/isu,
  );
  assert.match(rc39Notes, /rc\.39 canary will not be rerun/iu);
  assert.match(rc39Notes, /no rc\.38 tag.*no push.*no GitHub Release/isu);
  assert.match(rc39Notes, /no rc\.39 tag.*no push.*no GitHub Release/isu);
  assert.doesNotMatch(
    rc39Source,
    /https?:\/\/|[A-Za-z]:[\\/]|\b(?:HTTP_PROXY|HTTPS_PROXY|ALL_PROXY|NO_PROXY)\b|proxy (?:URL|endpoint|value)|model (?:selection|identifier|value)\s*[:=]/iu,
  );
});

test("the rc.38 release notes freeze the failed rc.37 transition and preserve the entire exact rc.37 suffix", async () => {
  const releaseNotes = await readFile(releaseNotesPath);
  const rc38Heading = Buffer.from("# intranet-script-core 0.1.0-rc.38\n", "utf8");
  const rc38Offset = releaseNotes.indexOf(rc38Heading);
  assert.notEqual(rc38Offset, -1);
  const rc37Heading = Buffer.from("# intranet-script-core 0.1.0-rc.37\n", "utf8");
  const rc37Offset = releaseNotes.indexOf(rc37Heading);
  assert.notEqual(rc37Offset, -1);
  assert.equal(releaseNotes.lastIndexOf(rc37Heading), rc37Offset);

  const frozenRc37Suffix = releaseNotes.subarray(rc37Offset);
  assert.equal(frozenRc37Suffix.byteLength, FROZEN_RC37_NOTES_BYTES);
  assert.equal(
    createHash("sha256").update(frozenRc37Suffix).digest("hex"),
    FROZEN_RC37_NOTES_SHA256,
  );

  const rc38Notes = releaseNotes.subarray(rc38Offset, rc37Offset).toString("utf8").replace(/\s+/gu, " ");
  assert.match(rc38Notes, /^# intranet-script-core 0\.1\.0-rc\.38 /u);
  assert.match(
    rc38Notes,
    /Rc\.37 tombstone status: `LOCAL_FAILED_POST_BUILD_OFFLINE_TRANSITION_COMPATIBILITY`\./u,
  );
  assert.match(
    rc38Notes,
    /commit `6e092da2ab2c27ffc0153e47c9f4d14bf7bf66ec`.*tree `1fab8a7b5b6e355ee0bb72b6490e864b4fdc1267`.*sole parent `d22ac9fdce1144f8b67bfee3b365559ee92f5b9b`.*33-commit history/isu,
  );
  assert.match(
    rc38Notes,
    /single source canary.*`PASS`.*full repository gate.*two byte-identical builds.*release smoke.*`PASS`/isu,
  );
  assert.match(
    rc38Notes,
    /`rollback-baseline-to-candidate-pass`.*`OFFLINE_TRANSITION_DISPATCHER_FAILED`.*`LIFECYCLE_ROLLBACK_RELEASE_INVALID`/isu,
  );
  assert.match(rc38Notes, /installed current.*rc\.32.*real 5\/5 validation.*did not start/isu);
  assert.match(
    rc38Notes,
    /mirror-only annotated tag object `feb2c1e547f7b7788088b3c2fde3d2314f2614b6`.*local audit evidence only.*not.*authoritative.*tag.*push.*Release/isu,
  );
  assert.match(rc38Notes, /no authoritative rc\.37 tag.*no push.*no GitHub Release/isu);
});

test("the rc.38 release notes record the failed source canary without exposing configuration", async () => {
  const releaseNotes = await readFile(releaseNotesPath);
  const rc38Offset = releaseNotes.indexOf(Buffer.from("# intranet-script-core 0.1.0-rc.38\n", "utf8"));
  assert.notEqual(rc38Offset, -1);
  const rc37Heading = Buffer.from("# intranet-script-core 0.1.0-rc.37\n", "utf8");
  const rc37Offset = releaseNotes.indexOf(rc37Heading);
  assert.notEqual(rc37Offset, -1);

  const rc38Source = releaseNotes.subarray(rc38Offset, rc37Offset).toString("utf8");
  const rc38Notes = rc38Source.replace(/\s+/gu, " ");
  assert.match(
    rc38Notes,
    /Rc\.38 tombstone status: `LOCAL_FAILED_SOURCE_CANARY_PREFLIGHT`\./u,
  );
  assert.match(
    rc38Notes,
    /exactly one source-canary attempt.*`FAIL`.*safe code `CANARY_PREFLIGHT_NOT_READY`.*underlying blocker `GENERATION_OPENCODE_REGION_UNAVAILABLE`.*stage `preflight`.*proxy inheritance mode `0`/isu,
  );
  assert.match(
    rc38Notes,
    /develop attempts remained `0`.*No model or SUT calls occurred/isu,
  );
  assert.match(
    rc38Notes,
    /state and last-good bytes remained unchanged.*No runtime staging entries remained after cleanup/isu,
  );
  assert.doesNotMatch(
    rc38Source,
    /https?:\/\/|[A-Za-z]:[\\/]|\b(?:HTTP_PROXY|HTTPS_PROXY|ALL_PROXY|NO_PROXY)\b|proxy (?:URL|endpoint|value)|model (?:selection|identifier|value)\s*[:=]/iu,
  );
});

test("the rc.38 release notes describe the legacy-compatible carrier and private execution boundary", async () => {
  const releaseNotes = await readFile(releaseNotesPath);
  const rc38Offset = releaseNotes.indexOf(Buffer.from("# intranet-script-core 0.1.0-rc.38\n", "utf8"));
  assert.notEqual(rc38Offset, -1);
  const rc37Offset = releaseNotes.indexOf(Buffer.from("# intranet-script-core 0.1.0-rc.37\n", "utf8"));
  assert.notEqual(rc37Offset, -1);
  const rc38Notes = releaseNotes.subarray(rc38Offset, rc37Offset).toString("utf8").replace(/\s+/gu, " ");

  assert.match(
    rc38Notes,
    /product-asset.*lowercase hexadecimal.*exactly one terminal LF.*raw PE.*absent.*Git.*release payload/isu,
  );
  assert.match(
    rc38Notes,
    /manifest v2.*protocol v1.*carrier.*bytes.*SHA-256.*decoded executable.*bytes.*SHA-256/isu,
  );
  assert.match(
    rc38Notes,
    /MZ.*PE signature.*AMD64.*PE32\+.*executable.*non-DLL.*COFF timestamp.*zero/isu,
  );
  assert.match(
    rc38Notes,
    /carrier bytes.*decoded.*verified in memory.*owner marker.*before.*raw executable write.*owner-bound private stage.*raw-only/isu,
  );
  assert.match(
    rc38Notes,
    /explicit supervisor binding.*exact two-file.*before and after.*no sidecars.*no.*working directory.*product root.*environment fallback/isu,
  );
  assert.match(
    rc38Notes,
    /cleanup.*success.*failure.*timeout.*cancellation.*bounded.*dead-owner reaper.*live.*unowned.*linked.*extra.*preserved/isu,
  );
  assert.match(rc38Notes, /no target compiler.*decoded.*reviewed carrier/isu);
  assert.match(rc38Notes, /offline transition compatibility gate.*not weakened/isu);
});

test("the rc.38 release notes name only the expected assets without claiming publication or real validation", async () => {
  const releaseNotes = await readFile(releaseNotesPath);
  const rc38Offset = releaseNotes.indexOf(Buffer.from("# intranet-script-core 0.1.0-rc.38\n", "utf8"));
  assert.notEqual(rc38Offset, -1);
  const rc37Offset = releaseNotes.indexOf(Buffer.from("# intranet-script-core 0.1.0-rc.37\n", "utf8"));
  assert.notEqual(rc37Offset, -1);
  const rc38Source = releaseNotes.subarray(rc38Offset, rc37Offset).toString("utf8");
  const expectedAssets = [
    "intranet-script-core-0.1.0-rc.38.zip",
    "intranet-script-core-0.1.0-rc.38.zip.sha256",
    "intranet-script-core-0.1.0-rc.38.build-receipt.json",
  ];
  for (const asset of expectedAssets) {
    assert.equal(
      rc38Source.split(`\`${asset}\``).length - 1,
      1,
      `${asset} must be named exactly once`,
    );
  }
  const namedAssets = rc38Source.match(
    /intranet-script-core-0\.1\.0-rc\.38\.(?:zip\.sha256|build-receipt\.json|zip)/gu,
  ) || [];
  assert.deepEqual(namedAssets.sort(), [...expectedAssets].sort());

  const normalized = rc38Source.replace(/\s+/gu, " ");
  assert.match(normalized, /expected publication set.*exactly three assets/iu);
  assert.match(normalized, /real 5\/5 validation.*has not yet run/iu);
  assert.match(normalized, /No rc\.38 publication claim is made here/iu);

  const changesOffset = normalized.indexOf("What changes in rc.38:");
  assert.ok(changesOffset > 0);
  const tombstone = normalized.slice(0, changesOffset);
  assert.doesNotMatch(
    tombstone,
    /root cause|provider|transcript|raw std(?:out|err)|https?:\/\/|[A-Za-z]:[\\/]|\b(?:HTTP_PROXY|HTTPS_PROXY|ALL_PROXY|NO_PROXY)\b|proxy (?:URL|endpoint|value)|model (?:selection|identifier|value)\s*[:=]/iu,
  );
});

test("the rc.27 release notes preserve the immutable published rc.26 suffix and document the bounded Playwright fixes", async () => {
  const releaseNotes = await readFile(releaseNotesPath);
  const rc27Heading = Buffer.from("# intranet-script-core 0.1.0-rc.27", "utf8");
  const rc27Offset = releaseNotes.indexOf(rc27Heading);
  assert.notEqual(rc27Offset, -1);

  const rc26Heading = Buffer.from("# intranet-script-core 0.1.0-rc.26", "utf8");
  const rc26Offset = releaseNotes.indexOf(rc26Heading);
  assert.notEqual(rc26Offset, -1);
  const frozenRc26Suffix = releaseNotes.subarray(rc26Offset);
  assert.equal(frozenRc26Suffix.byteLength, 56563);
  assert.equal(
    createHash("sha256").update(frozenRc26Suffix).digest("hex"),
    "97b225372e5343dd17c3ee89675a60b4642a062b36d742dacfe64c761969b659",
  );

  const rc27Notes = releaseNotes.subarray(rc27Offset, rc26Offset).toString("utf8").replace(/\s+/gu, " ");
  assert.match(
    rc27Notes,
    /launcher.*safely passes.*lifecycle-fixed `PLAYWRIGHT_BROWSERS_PATH`.*Playwright 1\.61.*MCP.*`--headless`/isu,
  );
  assert.match(
    rc27Notes,
    /strict decimal worker index.*at most 64.*empty.*not be a link.*real path/isu,
  );
  assert.match(rc27Notes, /non-recursive.*fresh re-inventory/isu);
  assert.match(rc27Notes, /`error-context\.md`.*nonempty.*pseudo-named.*rejected/isu);
  assert.match(
    rc27Notes,
    /commit `d00c5af0ae833975abe5c7f79951a95b4c2abcdd`.*tree `e52660f5b7b92fc7a4667fbb2b63a47c04964ae3`.*sole parent `04912110a77752bdcaf5a72e0f8da641e1a7481a`.*annotated tag object `adb03a05a0c41532245ba04c16e26ae8ffa0c2c1`/isu,
  );
  assert.match(
    rc27Notes,
    /GitHub Release `368882000`.*created at `2026-08-11T20:46:53Z`.*published at `2026-08-11T22:11:22Z`.*normalized LF body.*56,563 bytes.*`97b225372e5343dd17c3ee89675a60b4642a062b36d742dacfe64c761969b659`.*release digest.*`9ff1ac5b78a37a16954f9e1bccfa2e39368bedfd90791a9b64140981657b13ee`/isu,
  );
  for (const assetPattern of [
    /build receipt `510700492` \(1,151 bytes, SHA-256 `8051473799af8417ecbb4c043c7ea60fc9902931664ab3ee269289a9f165b0c4`\)/u,
    /ZIP `510700493` \(397,059,118 bytes, SHA-256 `4783c5fed495b1b39142ac5b5076c3f35e102b882f74dec47a83508598792f18`\)/u,
    /checksum `510700494` \(103 bytes, SHA-256 `a4c707654721235725b63528149527c872048359a5ef4cc4e91707ffb6b65f60`\)/u,
  ]) assert.match(rc27Notes, assetPattern);
  assert.match(rc27Notes, /does not call a real model or an external SUT/iu);
  assert.match(rc27Notes, /No rc\.27 publication claim is made here/iu);
  assert.doesNotMatch(rc27Notes, /GitHub Core API requests/iu);
});

test("the rc.26 release notes preserve the immutable published rc.25 suffix and freeze its audit identity", async () => {
  const releaseNotes = await readFile(releaseNotesPath);
  const rc26Heading = Buffer.from("# intranet-script-core 0.1.0-rc.26", "utf8");
  const rc26Offset = releaseNotes.indexOf(rc26Heading);
  assert.notEqual(rc26Offset, -1);

  const rc25Heading = Buffer.from("# intranet-script-core 0.1.0-rc.25", "utf8");
  const rc25Offset = releaseNotes.indexOf(rc25Heading);
  assert.notEqual(rc25Offset, -1);
  const frozenRc25Suffix = releaseNotes.subarray(rc25Offset);
  assert.equal(frozenRc25Suffix.byteLength, 52963);
  assert.equal(
    createHash("sha256").update(frozenRc25Suffix).digest("hex"),
    "ddd8f349555e69b47e6517ead2198d1a6b5cb6172a23e856287f0ceb127c32ff",
  );

  const rc26Notes = releaseNotes.subarray(rc26Offset, rc25Offset).toString("utf8").replace(/\s+/gu, " ");
  assert.match(rc26Notes, /Planner.*Generator.*Healer.*same root session/isu);
  assert.match(rc26Notes, /provider and model unset.*explicit selection is inherited/isu);
  assert.match(rc26Notes, /Luna-only.*DeepSeek-only.*OpenCode-version branch/isu);
  assert.match(rc26Notes, /Playwright.*prompts, tools, and MCP configuration remain unchanged/isu);
  assert.match(
    rc26Notes,
    /commit `04912110a77752bdcaf5a72e0f8da641e1a7481a`.*tree `6fda1e4c018ea9c0e06fce558043e31561569a05`.*sole parent `3ced4b16e6bd4c160b15491679ae0c934612b8b8`.*annotated tag object `edced85a7ad467bb7d514e5a39f021da2fd6f489`/isu,
  );
  assert.match(rc26Notes, /GitHub Release `368040650`.*52,963-byte body.*`ddd8f349555e69b47e6517ead2198d1a6b5cb6172a23e856287f0ceb127c32ff`.*release digest.*`ea1eaea395d9ed52f077acb0516c3687751df3bc975d0de89caed36321f47ea1`/isu);
  for (const assetSha256 of [
    "e2e2e40cbbba579cca6a48eddc5ac26379bd1d199a39d335511712bf0b7480ba",
    "cb9786e47394206d0ae2ee4e15c3b384e836a4eaae9f9dab6fd48cf6e99f6dcf",
    "90b6e7a9834f8c4965b2858835acbff3fd80aa55fbb5157563cc28c0c106a3ef",
  ]) assert.match(rc26Notes, new RegExp(assetSha256, "u"));
  assert.match(rc26Notes, /55 GitHub Core API requests.*56.*60/isu);
  assert.match(rc26Notes, /rc\.15 and rc\.16 small assets.*metadata-only.*rc\.25.*receipt and checksum.*downloaded and byte-checked.*ZIP.*metadata/isu);
});

test("the rc.25 release notes preserve rc.24 and document the pre-publication full-gate fix-forward", async () => {
  const releaseNotes = await readFile(releaseNotesPath);
  const rc25Heading = Buffer.from("# intranet-script-core 0.1.0-rc.25", "utf8");
  const rc25Offset = releaseNotes.indexOf(rc25Heading);
  assert.notEqual(rc25Offset, -1);

  const rc24Heading = Buffer.from("# intranet-script-core 0.1.0-rc.24", "utf8");
  const rc24Offset = releaseNotes.indexOf(rc24Heading);
  assert.notEqual(rc24Offset, -1);
  const frozenRc24Suffix = releaseNotes.subarray(rc24Offset);
  assert.equal(frozenRc24Suffix.byteLength, 49382);
  assert.equal(
    createHash("sha256").update(frozenRc24Suffix).digest("hex"),
    "e309465d001cffc3a3c50cbcb73d9d3d1365024b1d0f0da831ee972eab770bb5",
  );

  const rc25Notes = releaseNotes.subarray(rc25Offset, rc24Offset).toString("utf8").replace(/\s+/gu, " ");
  assert.match(rc25Notes, /PRE_PUBLICATION_FULL_GATE_FAILED/u);
  assert.match(
    rc25Notes,
    /authoritative full gate.*(?:exit|exited with) code `1`.*3,869,703\.6883 ms/isu,
  );
  assert.match(rc25Notes, /1,163 tests.*1,160 passed.*3 failed/isu);
  assert.match(
    rc25Notes,
    /repository-guard test.*hard-coded `pre-candidate`.*committed rc\.24.*`candidate-draft`/isu,
  );
  assert.match(
    rc25Notes,
    /`path-ads`.*nested subtest.*parent aggregation.*other two/isu,
  );
  assert.match(rc25Notes, /actual error.*`ROLE_PROCESS_FAILED`.*expected `ROLE_PATH_FORBIDDEN`/isu);
  assert.match(
    rc25Notes,
    /50 targeted repetitions.*50 of 50.*all nine.*0 failures/isu,
  );
  assert.match(rc25Notes, /relevant product code.*byte-identical to rc\.23/iu);
  assert.match(rc25Notes, /environment-specific process-cleanup race/iu);
  assert.match(
    rc25Notes,
    /test-only fixture.*bounded linger.*complete rejection protocol.*managed policy boundary.*does not change product logic/isu,
  );
  assert.match(
    rc25Notes,
    /repository-guard assertion.*computed committed lifecycle phase.*instead of a hard-coded phase/isu,
  );
  assert.match(
    rc25Notes,
    /repository-contained.*`\.mjs` launcher.*stdout and stderr.*`--use-env-proxy`.*token.*unchanged/isu,
  );
  assert.match(
    rc25Notes,
    /commit `3ced4b16e6bd4c160b15491679ae0c934612b8b8`.*tree `fa265f7a36ad88bc0626d46bae73b09b7160bf72`.*sole parent `4d8a5c52cf86347ced4bb402a6b81056f7939abb`/isu,
  );
  assert.match(
    rc25Notes,
    /rc\.24 has no sealed candidate, annotated tag, build assets, push, or GitHub Release.*origin `main` remains.*`4d8a5c52cf86347ced4bb402a6b81056f7939abb`/isu,
  );
  assert.match(rc25Notes, /rc\.24 must not be downloaded, installed, or presented as published/iu);
  assert.match(
    rc25Notes,
    /rc\.25 is the single direct child of the failed rc\.24 commit `3ced4b16e6bd4c160b15491679ae0c934612b8b8`/iu,
  );
});

test("the rc.24 release notes preserve rc.23 and document the output-invalid fix-forward", async () => {
  const releaseNotes = await readFile(releaseNotesPath);
  const rc24Heading = Buffer.from("# intranet-script-core 0.1.0-rc.24", "utf8");
  const rc24Offset = releaseNotes.indexOf(rc24Heading);
  assert.notEqual(rc24Offset, -1);
  const rc23Heading = Buffer.from("# intranet-script-core 0.1.0-rc.23", "utf8");
  const rc23Offset = releaseNotes.indexOf(rc23Heading);
  assert.notEqual(rc23Offset, -1);
  const frozenRc23Suffix = releaseNotes.subarray(rc23Offset);
  assert.equal(frozenRc23Suffix.byteLength, 44006);
  assert.equal(
    createHash("sha256").update(frozenRc23Suffix).digest("hex"),
    "f7f46867496d9bb716afba2890e20346eb2a72ae87caa648d2acb4bd846d561b",
  );

  const rc24Notes = releaseNotes.subarray(rc24Offset, rc23Offset).toString("utf8").replace(/\s+/gu, " ");
  assert.match(rc24Notes, /POST_PUBLICATION_VERIFIER_OUTPUT_INVALID/u);
  assert.match(
    rc24Notes,
    /sole formal invocation.*outer process exited with code `1`.*`outputParsed=false`.*12 captured output items/isu,
  );
  assert.match(
    rc24Notes,
    /did not obtain an acceptable, parseable `canonical-production` report/iu,
  );
  assert.match(rc24Notes, /was not rerun/iu);
  assert.doesNotMatch(rc24Notes, /canonical-production.*returned `FAIL`/isu);
  assert.doesNotMatch(rc24Notes, /publicationVerdict|violations?/iu);
  assert.match(rc24Notes, /high-confidence diagnosis.*independently reproduced/iu);
  assert.match(
    rc24Notes,
    /Windows PowerShell 5\.1.*`node -e`.*inline JavaScript quoting/isu,
  );
  assert.match(
    rc24Notes,
    /repository-contained, test-covered `\.mjs` launcher.*avoids PowerShell inline JavaScript/isu,
  );
  assert.match(rc24Notes, /keeps child stdout and stderr separate/iu);
  assert.match(rc24Notes, /child Node process.*`--use-env-proxy`/iu);
  assert.match(
    rc24Notes,
    /token.*memory.*not printed, persisted, or forwarded to the release-asset CDN/isu,
  );
  assert.match(
    rc24Notes,
    /anonymous.*normal path.*55 GitHub Core API requests.*one.*`?Range`? resume.*56.*strict maximum.*60/isu,
  );
  assert.match(
    rc24Notes,
    /rc\.8 and rc\.14.*build receipt.*checksum sidecar.*metadata-only.*not downloaded or content-parsed/isu,
  );
  assert.match(
    rc24Notes,
    /exact.*`id`.*`name`.*`size`.*`digest`.*`state`.*timestamps.*fails closed/isu,
  );
  assert.match(
    rc24Notes,
    /rc\.15 through rc\.18 and rc\.21 through rc\.23.*full-download path.*downloaded and byte-checked.*receipt.*parsed.*source identity/isu,
  );
  assert.match(rc24Notes, /does not claim canonical publication success/iu);
  assert.match(
    rc24Notes,
    /commit `4d8a5c52cf86347ced4bb402a6b81056f7939abb`.*tree `920a1a1122f5bb3997b4571f79b34933bad00fa4`.*sole parent `7609627ee01c675e66c479915a8aae4ff7a66dad`.*annotated tag object `2a79d5c79ba065ac605e36ee32bed688e8947f25`/isu,
  );
  assert.match(
    rc24Notes,
    /GitHub Release `367443848`.*created at `2026-08-09T07:48:27Z`.*published at `2026-08-09T10:15:24Z`.*44,006 bytes.*`f7f46867496d9bb716afba2890e20346eb2a72ae87caa648d2acb4bd846d561b`.*release digest.*`6c8b09380c971ce372532b64fc0fa19c40504b1c68270e15bf5de8eebcf34f17`/isu,
  );
  assert.match(
    rc24Notes,
    /GitHub Release `367443848`.*name `intranet-script-core 0\.1\.0-rc\.23`.*tag `intranet-script-core-0\.1\.0-rc\.23`.*target `main`.*`draft=false`.*`prerelease=true`/isu,
  );
  for (const assetPattern of [
    /build receipt asset `507382131`: 1,151 bytes, SHA-256 `da41d594721d3469f0ed6bd9b23ceb60e36bb6b76b62f5a6b111532ca71cbdcd`/u,
    /ZIP asset `507382130`: 397,048,785 bytes, SHA-256 `22cc350827338e99caa0239e71a52c4c3e7381cd1e5f4312a973f5eff483cd07`/u,
    /checksum asset `507382132`: 103 bytes, SHA-256 `372df445b597342e68f98248ebd27c21c7a11394d2177b887d324f791f21a4c2`/u,
  ]) {
    assert.match(rc24Notes, assetPattern);
  }
  assert.match(
    rc24Notes,
    /rc\.24 is the single direct child of the published rc\.23 commit `4d8a5c52cf86347ced4bb402a6b81056f7939abb`/u,
  );
});

test("the rc.23 release notes preserve rc.22 and document the publication-verifier fix-forward", async () => {
  const releaseNotes = await readFile(releaseNotesPath);
  const rc23Heading = Buffer.from("# intranet-script-core 0.1.0-rc.23", "utf8");
  const rc23Offset = releaseNotes.indexOf(rc23Heading);
  assert.notEqual(rc23Offset, -1);
  const rc22Heading = Buffer.from("# intranet-script-core 0.1.0-rc.22", "utf8");
  const rc22Offset = releaseNotes.indexOf(rc22Heading);
  assert.notEqual(rc22Offset, -1);
  const frozenRc22Suffix = releaseNotes.subarray(rc22Offset);
  assert.equal(frozenRc22Suffix.byteLength, 40096);
  assert.equal(
    createHash("sha256").update(frozenRc22Suffix).digest("hex"),
    "a73d8f1d0bacebd0da27b3c009aa32eed4e99c8e2861ce40111a7c3b7aac1e17",
  );

  const rc23Notes = releaseNotes.subarray(rc23Offset, rc22Offset).toString("utf8").replace(/\s+/gu, " ");
  assert.match(rc23Notes, /POST_PUBLICATION_VERIFIER_ASSET_STREAM_READ_FAILURE/u);
  assert.match(
    rc23Notes,
    /canonical-production.*returned `FAIL`.*2,095\.5 seconds.*sole violation was `VERIFICATION_ERROR`.*message `GitHub release asset response failed`/isu,
  );
  assert.match(
    rc23Notes,
    /commit `7609627ee01c675e66c479915a8aae4ff7a66dad`.*tree `8d0687c0683c11ba288410d1a12d4b6b3d4ff474`.*sole parent `25228c1375cb818a5c27a76306c5a0826bf4928d`.*annotated tag object `5f28ce8efe09a4958e7c4d54f33d1e82084004e5`/isu,
  );
  assert.match(
    rc23Notes,
    /GitHub Release `367377458`.*created at `2026-08-09T02:55:46Z`.*published at `2026-08-09T04:30:58Z`.*40,096 bytes.*`a73d8f1d0bacebd0da27b3c009aa32eed4e99c8e2861ce40111a7c3b7aac1e17`.*release digest.*`4949d3b7bb715f70068421854c1e268d0700b1d13f1ae69f245bc3bc784f2070`/isu,
  );
  for (const assetPattern of [
    /build receipt asset `507108703`: 1,151 bytes, SHA-256 `adf41a1f754d5e66e6145f0b85951414c7f9831ec0a215fb26dca12891816b51`/u,
    /ZIP asset `507108704`: 397,048,785 bytes, SHA-256 `0055cc883f5ce391db16cb325bd107a7cd849671493eb9193fb2170468e8be10`/u,
    /checksum asset `507108701`: 103 bytes, SHA-256 `becb46d3b826b436f4075fd8475469faf47922142ffa2fe6e42b2c6804c70ba7`/u,
  ]) {
    assert.match(rc23Notes, assetPattern);
  }
  assert.match(
    rc23Notes,
    /independent direct ZIP download.*57 seconds.*`0055cc883f5ce391db16cb325bd107a7cd849671493eb9193fb2170468e8be10`/isu,
  );
  assert.match(rc23Notes, /remote asset was not corrupted/iu);
  assert.match(rc23Notes, /`Response\.arrayBuffer\(\)`.*high peak memory/isu);
  assert.match(rc23Notes, /stream.*to disk.*incremental SHA-256/isu);
  assert.match(rc23Notes, /controlled HTTP `Range` resume/iu);
  assert.match(
    rc23Notes,
    /formal publication.*publisher explicitly launches.*canonical verifier with Node `--use-env-proxy`/isu,
  );
  assert.match(
    rc23Notes,
    /verifier code does not read, persist, or output proxy environment variables or proxy credentials/iu,
  );
  assert.match(
    rc23Notes,
    /proxy transport does not change the token boundary.*`Authorization`.*only.*canonical `api\.github\.com`.*never.*release-asset CDN/isu,
  );
  assert.match(rc23Notes, /does not affect.*product model.*SUT proxy/isu);
  assert.doesNotMatch(rc23Notes, /proxy environment is admitted/iu);
  assert.match(rc23Notes, /does not change the product runtime/iu);
  assert.match(
    rc23Notes,
    /rc\.23 is the single direct child of the published rc\.22 commit `7609627ee01c675e66c479915a8aae4ff7a66dad`/u,
  );
});

test("the rc.43 candidate declares one product identity and preserves frozen rc.42 plus prior release notes", async () => {
  const expectedVersion = "0.1.0-rc.43";
  const [
    rootPackageManifest,
    rootPackageLock,
    packageManifest,
    dependencyManifest,
    sbom,
    rootReadme,
    releaseReadme,
    releaseNotes,
  ] = await Promise.all([
    readFile(rootPackageManifestPath, "utf8").then(JSON.parse),
    readFile(rootPackageLockPath, "utf8").then(JSON.parse),
    readFile(packageManifestPath, "utf8").then(JSON.parse),
    readFile(dependencyManifestPath, "utf8").then(JSON.parse),
    readFile(sbomPath, "utf8").then(JSON.parse),
    readFile(rootReadmePath, "utf8"),
    readFile(releaseReadmePath, "utf8"),
    readFile(releaseNotesPath),
  ]);

  assert.equal(rootPackageManifest.version, expectedVersion);
  assert.equal(rootPackageLock.version, expectedVersion);
  assert.equal(rootPackageLock.packages[""].version, expectedVersion);
  assert.equal(packageManifest.version, expectedVersion);
  assert.equal(dependencyManifest.product.version, expectedVersion);
  assert.equal(sbom.name, `intranet-script-core-${expectedVersion}`);
  assert.equal(sbom.documentNamespace, `urn:aiautotest:sbom:intranet-script-core:${expectedVersion}`);
  assert.equal(sbom.creationInfo.created, EXPECTED_SBOM_CREATED);
  assert.equal(
    sbom.packages.find(({ SPDXID }) => SPDXID === "SPDXRef-Package-Product")?.versionInfo,
    expectedVersion,
  );

  for (const assetName of [
    "intranet-script-core-<VERSION>.zip",
    "intranet-script-core-<VERSION>.zip.sha256",
    "intranet-script-core-<VERSION>.build-receipt.json",
  ]) {
    assert.ok(rootReadme.includes(assetName), `README must name ${assetName}`);
  }
  assert.match(releaseReadme, /^# intranet-script-core（Windows Release）$/mu);
  assert.equal(
    releaseNotes.subarray(0, releaseNotes.indexOf(Buffer.from("\n", "utf8"))).toString("utf8"),
    "# intranet-script-core 0.1.0-rc.43",
  );

  const rc42Heading = Buffer.from("# intranet-script-core 0.1.0-rc.42\n", "utf8");
  const rc42Offset = releaseNotes.indexOf(rc42Heading);
  assert.notEqual(rc42Offset, -1);
  const frozenRc42Suffix = releaseNotes.subarray(rc42Offset);
  assert.equal(frozenRc42Suffix.byteLength, FROZEN_RC42_NOTES_BYTES);
  assert.equal(
    createHash("sha256").update(frozenRc42Suffix).digest("hex"),
    FROZEN_RC42_NOTES_SHA256,
  );

  const rc41Heading = Buffer.from("# intranet-script-core 0.1.0-rc.41\n", "utf8");
  const rc41Offset = releaseNotes.indexOf(rc41Heading);
  assert.notEqual(rc41Offset, -1);
  const frozenRc41Suffix = releaseNotes.subarray(rc41Offset);
  assert.equal(frozenRc41Suffix.byteLength, FROZEN_RC41_NOTES_BYTES);
  assert.equal(
    createHash("sha256").update(frozenRc41Suffix).digest("hex"),
    FROZEN_RC41_NOTES_SHA256,
  );

  const rc40Heading = Buffer.from("# intranet-script-core 0.1.0-rc.40\n", "utf8");
  const rc40Offset = releaseNotes.indexOf(rc40Heading);
  assert.notEqual(rc40Offset, -1);
  const frozenRc40Suffix = releaseNotes.subarray(rc40Offset);
  assert.equal(frozenRc40Suffix.byteLength, FROZEN_RC40_NOTES_BYTES);
  assert.equal(
    createHash("sha256").update(frozenRc40Suffix).digest("hex"),
    FROZEN_RC40_NOTES_SHA256,
  );

  const rc39Heading = Buffer.from("# intranet-script-core 0.1.0-rc.39\n", "utf8");
  const rc39Offset = releaseNotes.indexOf(rc39Heading);
  assert.notEqual(rc39Offset, -1);
  const frozenRc39Suffix = releaseNotes.subarray(rc39Offset);
  assert.equal(frozenRc39Suffix.byteLength, FROZEN_RC39_NOTES_BYTES);
  assert.equal(
    createHash("sha256").update(frozenRc39Suffix).digest("hex"),
    FROZEN_RC39_NOTES_SHA256,
  );

  const rc38Heading = Buffer.from("# intranet-script-core 0.1.0-rc.38\n", "utf8");
  const rc38Offset = releaseNotes.indexOf(rc38Heading);
  assert.notEqual(rc38Offset, -1);
  const frozenRc38Suffix = releaseNotes.subarray(rc38Offset);
  assert.equal(frozenRc38Suffix.byteLength, FROZEN_RC38_NOTES_BYTES);
  assert.equal(
    createHash("sha256").update(frozenRc38Suffix).digest("hex"),
    FROZEN_RC38_NOTES_SHA256,
  );

  const rc37Heading = Buffer.from("# intranet-script-core 0.1.0-rc.37\n", "utf8");
  const rc37Offset = releaseNotes.indexOf(rc37Heading);
  assert.notEqual(rc37Offset, -1);
  const frozenRc37Suffix = releaseNotes.subarray(rc37Offset);
  assert.equal(frozenRc37Suffix.byteLength, FROZEN_RC37_NOTES_BYTES);
  assert.equal(
    createHash("sha256").update(frozenRc37Suffix).digest("hex"),
    FROZEN_RC37_NOTES_SHA256,
  );

  const rc21Heading = Buffer.from("# intranet-script-core 0.1.0-rc.21", "utf8");
  const rc21Offset = releaseNotes.indexOf(rc21Heading);
  assert.notEqual(rc21Offset, -1);
  const frozenRc21Suffix = releaseNotes.subarray(rc21Offset);
  assert.equal(frozenRc21Suffix.byteLength, 36500);
  assert.equal(
    createHash("sha256").update(frozenRc21Suffix).digest("hex"),
    "dd943159b4719c0166aff7508cf2109034dbb7d0de5a5c927c86f16487ef7cfc",
  );

  const rc20Heading = Buffer.from("# intranet-script-core 0.1.0-rc.20", "utf8");
  const rc20Offset = releaseNotes.indexOf(rc20Heading);
  assert.notEqual(rc20Offset, -1);
  const frozenRc20Suffix = releaseNotes.subarray(rc20Offset);
  assert.equal(frozenRc20Suffix.byteLength, 31744);
  assert.equal(
    createHash("sha256").update(frozenRc20Suffix).digest("hex"),
    "289dde0e53544db764acc23417e4eb59780bf794276506a7ef12a5665941ce60",
  );

  const rc18Heading = Buffer.from("# intranet-script-core 0.1.0-rc.18", "utf8");
  const rc18Offset = releaseNotes.indexOf(rc18Heading);
  assert.notEqual(rc18Offset, -1);
  const frozenRc18Suffix = releaseNotes.subarray(rc18Offset);
  assert.equal(frozenRc18Suffix.byteLength, 28159);
  assert.equal(
    createHash("sha256").update(frozenRc18Suffix).digest("hex"),
    "b1fc49d56defca60992f9970c9b4d6f3f1914bde27d0ebe6e9e0606c4018d285",
  );

  const rc17Heading = Buffer.from("# intranet-script-core 0.1.0-rc.17", "utf8");
  const rc17Offset = releaseNotes.indexOf(rc17Heading);
  assert.notEqual(rc17Offset, -1);
  const frozenRc17Suffix = releaseNotes.subarray(rc17Offset);
  assert.equal(frozenRc17Suffix.byteLength, 25315);
  assert.equal(
    createHash("sha256").update(frozenRc17Suffix).digest("hex"),
    "e73941a0cca176041b7f1f08d017d62d7e4744fa5835721c5cd39ce88a94c7a9",
  );

  const rc16Heading = Buffer.from("# intranet-script-core 0.1.0-rc.16", "utf8");
  const rc16Offset = releaseNotes.indexOf(rc16Heading);
  assert.notEqual(rc16Offset, -1);
  const frozenRc16Suffix = releaseNotes.subarray(rc16Offset);
  assert.equal(frozenRc16Suffix.byteLength, 22091);
  assert.equal(
    createHash("sha256").update(frozenRc16Suffix).digest("hex"),
    "3669bd5304ae07a3cc1b6e00696e7425d28053468aae6e2e1dab92909d17ca5f",
  );

  const rc15Heading = Buffer.from("# intranet-script-core 0.1.0-rc.15", "utf8");
  const rc15Offset = releaseNotes.indexOf(rc15Heading);
  assert.notEqual(rc15Offset, -1);
  const frozenRc15Suffix = releaseNotes.subarray(rc15Offset);
  assert.equal(frozenRc15Suffix.byteLength, 20085);
  assert.equal(
    createHash("sha256").update(frozenRc15Suffix).digest("hex"),
    "809df7dc873cc126c3d40a0d058a3a12218500f6902d49d6a0ff90479fedf4d3",
  );

  const rc14Heading = Buffer.from("# intranet-script-core 0.1.0-rc.14", "utf8");
  const rc14Offset = releaseNotes.indexOf(rc14Heading);
  assert.notEqual(rc14Offset, -1);
  const frozenRc14Suffix = releaseNotes.subarray(rc14Offset);
  assert.equal(frozenRc14Suffix.byteLength, 18081);
  assert.equal(
    createHash("sha256").update(frozenRc14Suffix).digest("hex"),
    "d71f739b6083503a4dc20def6021a320fac01c056b18163f576187c5b9ff3676",
  );

  const rc8Heading = Buffer.from("# intranet-script-core 0.1.0-rc.8", "utf8");
  const rc8Offset = releaseNotes.indexOf(rc8Heading);
  assert.notEqual(rc8Offset, -1);
  const frozenRc8Suffix = releaseNotes.subarray(rc8Offset);
  assert.equal(frozenRc8Suffix.byteLength, 5071);
  assert.equal(
    createHash("sha256").update(frozenRc8Suffix).digest("hex"),
    "a9ffd931c17c704b336e8e77260508e6f26c8db59f58f3d318c9362063682cd1",
  );

  const currentNotes = releaseNotes.subarray(0, rc8Offset).toString("utf8").replace(/\s+/gu, " ");
  assert.doesNotMatch(
    currentNotes,
    /https:\/\/opencode\.ai\/docs\/go\//u,
    "the one allowed documentation URL literal must not escape the packaged user guide",
  );
  assert.match(currentNotes, /rc\.9.*immutable failed candidate/iu);
  assert.match(
    currentNotes,
    /rc\.9 frozen local identity is commit `526ed145314c3261e7876567c06b3c90de5afead`, tree `134d83408fd263d8e0adf2d129ce173cfb42cb12`, and annotated tag object `311d214bd65ed194880630bfff39a458ae7f095f`\./u,
  );
  assert.match(currentNotes, /rc\.9 has no GitHub Release, published assets, or installable release digest\./u);
  assert.match(currentNotes, /rc\.10.*immutable failed candidate/iu);
  assert.match(
    currentNotes,
    /rc\.10 frozen local identity is commit `2c1965768958b2f8b4a78656f8096e49e1259c01`, tree `882b7e4e5a4f06d1a0cce9cc0bab6807d88cba03`, and annotated tag object `b7db19306174ecd41f4907f680acbacfb2ed89c0`\./u,
  );
  assert.match(currentNotes, /rc\.10 has no GitHub Release or published assets and must not be downloaded or installed\./u);
  assert.match(currentNotes, /rc\.11.*immutable failed candidate/iu);
  assert.match(
    currentNotes,
    /rc\.11 frozen local identity is commit `4e21ae65318d9e9695a68b9aa6efec3616cad8af`, tree `09efe6ea3b5d7cc72592460a7e6eb41670ddc861`, and annotated tag object `46dc6cd6f69e8e7f89be265526022e9adaea979e`\./u,
  );
  assert.match(currentNotes, /rc\.11 has no GitHub Release or published assets and must not be downloaded or installed\./u);
  assert.match(currentNotes, /rc\.12.*immutable unpublished failed candidate/iu);
  assert.match(
    currentNotes,
    /rc\.12.*source identity is commit `cf3202aadc3226d9f6d09e807c541b9c6fbf1119`, tree `19eafc1bafe2130c2465f9731865109cf1d5d857`, and sole parent `4e21ae65318d9e9695a68b9aa6efec3616cad8af`/iu,
  );
  assert.match(currentNotes, /annotated tag object `9d8711fb859e06e41f28f309516adfe60f674d50`/u);
  assert.match(currentNotes, /rc\.12 has no GitHub tag, Release, or published assets and must not be downloaded or installed\./u);
  assert.match(currentNotes, /rc\.13.*immutable unpublished failed candidate/iu);
  assert.match(
    currentNotes,
    /rc\.13.*source identity is commit `f90958016e2e8c9da7b88843ba9ec2ea911aaa62`, tree `6c54ae04f53377dd36dadbfa16e998ed463114aa`, and sole parent `cf3202aadc3226d9f6d09e807c541b9c6fbf1119`/iu,
  );
  assert.match(currentNotes, /annotated tag object `885d9c1e81f9517e68ed47efd48de8b8902af71a`/u);
  assert.match(
    currentNotes,
    /shipped LF bytes.*`51778e893ee12b6dcfd4aeb202ca665ab6251aa31529352f237c25bcec115831`.*stale CRLF working-tree digest.*`826f5d817343f525080a46e295c898b21dfd49c681a3e951ad46f828e651f79a`/iu,
  );
  assert.match(
    currentNotes,
    /release digest `e8b476a92cab9d0d41823c1265fa960e4cd7885cc053a107218ea9e1c8246a7c` and archive SHA-256 `faa567ce83eee90914028433d20fd372ef02200bd1dc2afcb8dfb96326d47485`/u,
  );
  assert.match(currentNotes, /rc\.13 has no GitHub tag, Release, or published assets and must not be downloaded or installed\./u);
  assert.match(currentNotes, /rc\.20.*immutable unpublished failed version/iu);
  for (const identity of [
    "cb6948a1a525af853e9bf34057046e967668f72e.*3ec523bcb1924f75f5f7f5a7685ce48f37c79d3c.*8be46a17c51c58a59b37c6ee11ac1d04f4bfa8c4",
    "dfd750e1927bdf2a7ed3da88bf4bb8c8a88a6028.*44f52e9b915a1b02059ecd39bae0914c8743c107.*3ce58112bb1192ab4fd5029b3e7fad1f0cbc5a3d",
    "c90a902e3071db4058f5c2c0794ca895af96a564.*6c7b87571b4695a65165c6e5b5e1d139edb25d34.*252ee54a5c3d74851aea455f26bc975d73b9fbeb",
    "2cdf0206d29122b1eccf6b54d1f30d7b378b92b8.*7ff80fd69df90d129e86b8042ba431d74ccb3a00.*cc2ff0db51e2337644dc19ddbfa0c3769dd0fdce",
  ]) {
    assert.match(currentNotes, new RegExp(identity, "iu"));
  }
  assert.match(currentNotes, /LOCAL_FAILED_POST_BUILD_OFFLINE_TRANSITION_COMPATIBILITY/u);
  assert.match(currentNotes, /rc\.20 has no GitHub tag, Release, or published assets/u);
  assert.match(
    currentNotes,
    /rc\.21 is the single direct child of the canonical failed rc\.20 commit `2cdf0206d29122b1eccf6b54d1f30d7b378b92b8`/u,
  );
  assert.match(currentNotes, /rc\.21.*immutable published failed version/isu);
  assert.match(currentNotes, /POST_PUBLICATION_VERIFIER_API_RATE_LIMIT/u);
  assert.match(
    currentNotes,
    /rc\.21.*commit `25228c1375cb818a5c27a76306c5a0826bf4928d`.*tree `21dc4c58a568e2220a823e9a0f3597216e07d72e`.*annotated tag object `3644ac34e934d6e7d34053e59d9bba5bb876aeb0`/isu,
  );
  assert.match(
    currentNotes,
    /GitHub Release `367259721`.*release body SHA-256 is `dd943159b4719c0166aff7508cf2109034dbb7d0de5a5c927c86f16487ef7cfc`.*release digest is `570baada1f4a222ab08cddb2fdd1046868e9a451d6876794be87301ad86f2b87`/isu,
  );
  for (const rc21AssetSha256 of [
    "671906f2ec65eedb032704d26da9cb07fc15b8b7f2893b1cce0d949cb9a174a7",
    "999401cda5217b7d894b0717a0fbb7b5a4b3cb2f497a31583423d7405512cc13",
    "ff2f24f4cdbd9bb36ade47e6fc48c0227669091dc55385f4578a17bca52153af",
  ]) {
    assert.match(currentNotes, new RegExp(rc21AssetSha256, "u"));
  }
  assert.match(currentNotes, /68 unauthenticated GitHub Core API requests.*60 requests per hour/isu);
  assert.match(
    currentNotes,
    /rc\.22 is the single direct child of the published rc\.21 commit `25228c1375cb818a5c27a76306c5a0826bf4928d`/u,
  );
  assert.match(currentNotes, /POST_PUBLICATION_VERIFIER_ASSET_STREAM_READ_FAILURE/u);
  assert.match(
    currentNotes,
    /rc\.23 is the single direct child of the published rc\.22 commit `7609627ee01c675e66c479915a8aae4ff7a66dad`/u,
  );
});

test("the source and distributable metadata declare one rc.43 product identity", async () => {
  const rootPackageManifest = JSON.parse(await readFile(rootPackageManifestPath, "utf8"));
  const rootPackageLock = JSON.parse(await readFile(rootPackageLockPath, "utf8"));
  const packageManifest = JSON.parse(await readFile(packageManifestPath, "utf8"));
  const dependencyManifest = JSON.parse(await readFile(dependencyManifestPath, "utf8"));
  const sbom = JSON.parse(await readFile(sbomPath, "utf8"));
  const product = sbom.packages.find(({ SPDXID }) => SPDXID === "SPDXRef-Package-Product");

  assert.equal(rootPackageManifest.version, EXPECTED_PRODUCT_VERSION);
  assert.equal(rootPackageLock.version, EXPECTED_PRODUCT_VERSION);
  assert.equal(rootPackageLock.packages[""].version, EXPECTED_PRODUCT_VERSION);
  assert.equal(packageManifest.version, EXPECTED_PRODUCT_VERSION);
  assert.equal(dependencyManifest.product.version, EXPECTED_PRODUCT_VERSION);
  assert.equal(sbom.name, EXPECTED_RELEASE_NAME);
  assert.equal(sbom.creationInfo.created, EXPECTED_SBOM_CREATED);
  assert.equal(
    sbom.documentNamespace,
    `urn:aiautotest:sbom:intranet-script-core:${EXPECTED_PRODUCT_VERSION}`,
  );
  assert.equal(product.versionInfo, EXPECTED_PRODUCT_VERSION);
  assert.equal(
    rootPackageManifest.description,
    "Turn a test case into a Playwright script with OpenCode.",
  );
});

test("the public release surfaces use version-neutral install examples and preserve release history", async () => {
  const [rootReadme, releaseReadme, releaseNotes] = await Promise.all([
    readFile(rootReadmePath, "utf8"),
    readFile(releaseReadmePath, "utf8"),
    readFile(releaseNotesPath, "utf8"),
  ]);
  const normalizedReleaseNotes = releaseNotes.replace(/\s+/gu, " ");

  for (const assetName of [
    "intranet-script-core-<VERSION>.zip",
    "intranet-script-core-<VERSION>.zip.sha256",
    "intranet-script-core-<VERSION>.build-receipt.json",
  ]) {
    assert.ok(rootReadme.includes(assetName), `README must name ${assetName}`);
  }
  assert.doesNotMatch(
    rootReadme,
    /intranet-script-core-0\.1\.0-rc\.(?:5|6|9|10|11|12|13)\.(?:zip|build-receipt\.json)/u,
  );
  assert.match(releaseReadme, /^# intranet-script-core（Windows Release）$/mu);
  assert.equal(releaseNotes.split(/\r?\n/u)[0], "# intranet-script-core 0.1.0-rc.43");
  assert.match(releaseNotes, /^# intranet-script-core 0\.1\.0-rc\.22$/mu);
  assert.match(releaseNotes, /^# intranet-script-core 0\.1\.0-rc\.21$/mu);
  assert.match(releaseNotes, /^# intranet-script-core 0\.1\.0-rc\.20$/mu);
  assert.match(releaseNotes, /^# intranet-script-core 0\.1\.0-rc\.18$/mu);
  assert.match(releaseNotes, /^# intranet-script-core 0\.1\.0-rc\.17$/mu);
  assert.match(releaseNotes, /^# intranet-script-core 0\.1\.0-rc\.16$/mu);
  assert.match(releaseNotes, /^# intranet-script-core 0\.1\.0-rc\.15$/mu);
  assert.match(releaseNotes, /^# intranet-script-core 0\.1\.0-rc\.14$/mu);
  assert.match(releaseNotes, /^# intranet-script-core 0\.1\.0-rc\.8$/mu);
  assert.match(releaseNotes, /^# intranet-script-core 0\.1\.0-rc\.7$/mu);
  assert.match(
    normalizedReleaseNotes,
    /rc\.8 remains immutable: commit `d9f0fecc5244d8738b773212f953f1a0992a6938`, tree `08cf2a38b6b8480a4caeec8a74c423fdb4eeedbf`, annotated tag object `d77cc75cf51f6e479430df7ea0b9caebefa85736`, and release digest `b2f0945f883b96ffeb658cb9b13006997523b9e7974cd5a0384d5c003e7b880d`\./u,
  );
  assert.match(
    normalizedReleaseNotes,
    /rc\.7 remains immutable: commit `6492d7386e31e956b2ba031d80e911464d847e52`, annotated tag object `622f6a663d1e5d1ce08077810ce94cb2edc5f80b`, and release digest `b4c226481705f1fd7a4342ca4fa856b3db1ee212846f0d6513b72bb3b5761507`\./u,
  );
  assert.match(normalizedReleaseNotes, /rc\.5.*LOCAL_FAILED_PRE_BUILD_SOURCE_CLOSURE/isu);
  assert.match(
    normalizedReleaseNotes,
    /rc\.5 frozen local identity is commit `ee16f4d379e439f75633f1f5f7b8c0205e60d025`, tree `50d8f43e3a60cfe7d8fd7a4f24fa341c3ee12940`, and annotated tag object `87938284b08a122a989bf282a92e1c9412e4de6b`\./u,
  );
  assert.match(normalizedReleaseNotes, /No rc\.5 build assets were produced; no push or GitHub Release occurred\./u);
  assert.match(normalizedReleaseNotes, /rc\.6.*LOCAL_FAILED_POST_BUILD_CUSTOMER_GUIDE_VERSION_DRIFT/isu);
  assert.match(
    normalizedReleaseNotes,
    /rc\.6 frozen local identity is commit `00eb67d62263348ac825caa285067fac7922ace5`, tree `3b1285464205f56bfc1f98176c150aea131591a2`, and annotated tag object `5a9dc2dab879a0f161bd60f45b63db4872c0a425`\./u,
  );
  assert.match(
    normalizedReleaseNotes,
    /All repository gates, source closure, runtime staging, two fresh builds, and public verification passed locally\./u,
  );
  assert.match(
    normalizedReleaseNotes,
    /The candidate stopped before offline lifecycle, push, or GitHub Release because post-build review found that USER-GUIDE\.zh-CN\.md still named rc\.5 assets\./u,
  );
  assert.match(
    normalizedReleaseNotes,
    /The rc\.5 and rc\.6 annotated tags remain unchanged as local audit evidence\./u,
  );
  assert.match(normalizedReleaseNotes, /rc\.9.*LOCAL_FAILED_POST_TAG_SOURCE_CLOSURE/isu);
  assert.match(
    normalizedReleaseNotes,
    /rc\.9 frozen local identity is commit `526ed145314c3261e7876567c06b3c90de5afead`, tree `134d83408fd263d8e0adf2d129ce173cfb42cb12`, and annotated tag object `311d214bd65ed194880630bfff39a458ae7f095f`\./u,
  );
  assert.match(
    normalizedReleaseNotes,
    /rc\.9 has no GitHub Release, published assets, or installable release digest\./u,
  );
  assert.match(normalizedReleaseNotes, /rc\.10.*RC10-BUILD-LIFECYCLE-FAILED-CLOSED-20260804T1658\+0800/isu);
  assert.match(
    normalizedReleaseNotes,
    /rc\.10 frozen local identity is commit `2c1965768958b2f8b4a78656f8096e49e1259c01`, tree `882b7e4e5a4f06d1a0cce9cc0bab6807d88cba03`, and annotated tag object `b7db19306174ecd41f4907f680acbacfb2ed89c0`\./u,
  );
  assert.match(
    normalizedReleaseNotes,
    /rc\.10 has no GitHub Release or published assets and must not be downloaded or installed\./u,
  );
  assert.match(normalizedReleaseNotes, /rc\.11.*RC11-BUILD-LIFECYCLE-FAILED-CLOSED-20260804T2102\+0800/isu);
  assert.match(
    normalizedReleaseNotes,
    /rc\.11 frozen local identity is commit `4e21ae65318d9e9695a68b9aa6efec3616cad8af`, tree `09efe6ea3b5d7cc72592460a7e6eb41670ddc861`, and annotated tag object `46dc6cd6f69e8e7f89be265526022e9adaea979e`\./u,
  );
  assert.match(
    normalizedReleaseNotes,
    /rc\.11 has no GitHub Release or published assets and must not be downloaded or installed\./u,
  );
  assert.match(normalizedReleaseNotes, /rc\.12.*LOCAL_FAILED_POST_BUILD_LONG_PATH_RUNTIME_START/isu);
  assert.match(
    normalizedReleaseNotes,
    /rc\.12.*source identity is commit `cf3202aadc3226d9f6d09e807c541b9c6fbf1119`, tree `19eafc1bafe2130c2465f9731865109cf1d5d857`, and sole parent `4e21ae65318d9e9695a68b9aa6efec3616cad8af`/isu,
  );
  assert.match(
    normalizedReleaseNotes,
    /annotated tag object `9d8711fb859e06e41f28f309516adfe60f674d50`; it was never promoted into the authoritative repository/u,
  );
  assert.match(normalizedReleaseNotes, /rc\.13.*LOCAL_FAILED_POST_BUILD_PRODUCT_ASSET_CONTRACT/isu);
  assert.match(
    normalizedReleaseNotes,
    /rc\.13.*source identity is commit `f90958016e2e8c9da7b88843ba9ec2ea911aaa62`, tree `6c54ae04f53377dd36dadbfa16e998ed463114aa`, and sole parent `cf3202aadc3226d9f6d09e807c541b9c6fbf1119`/isu,
  );
  assert.match(
    normalizedReleaseNotes,
    /annotated tag object `885d9c1e81f9517e68ed47efd48de8b8902af71a`; it was never promoted into the authoritative repository/u,
  );
});

test("the public guides require a deployment-owned OpenCode selection and preserve the authentication boundary", async () => {
  const [
    rootReadme,
    releaseAgents,
    releaseReadme,
    installationGuide,
    configurationGuide,
    securityGuide,
    userGuide,
    operationsGuide,
    recoveryGuide,
    releaseNotes,
  ] = await Promise.all([
    readFile(rootReadmePath, "utf8"),
    readFile(releaseAgentsPath, "utf8"),
    readFile(releaseReadmePath, "utf8"),
    readFile(installationGuidePath, "utf8"),
    readFile(configurationGuidePath, "utf8"),
    readFile(securityGuidePath, "utf8"),
    readFile(userGuidePath, "utf8"),
    readFile(operationsGuidePath, "utf8"),
    readFile(recoveryGuidePath, "utf8"),
    readFile(releaseNotesPath, "utf8"),
  ]);
  const rc18Offset = releaseNotes.indexOf("# intranet-script-core 0.1.0-rc.18");
  assert.notEqual(rc18Offset, -1);
  const currentNotes = releaseNotes.slice(0, rc18Offset);

  for (const guide of [rootReadme, releaseReadme, configurationGuide, userGuide]) {
    assert.match(guide, /`OPENCODE_MODEL=<provider\/model>`/u);
    assert.match(guide, /`OPENCODE_VARIANT`/u);
    assert.match(guide, /可选/u);
  }
  assert.match(releaseAgents, /`OPENCODE_MODEL=<provider\/model>`/u);
  assert.match(releaseAgents, /`OPENCODE_VARIANT`/u);
  assert.match(releaseAgents, /optional/u);
  assert.match(releaseAgents, /`network\.inheritProxyEnvironment` to `false`/u);
  assert.match(configurationGuide, /"schemaVersion": "intranet-runtime-config\.v4"/u);
  assert.match(configurationGuide, /"inheritProxyEnvironment": true/u);
  assert.match(configurationGuide, /只允许 `HTTP_PROXY`、`HTTPS_PROXY`、`NO_PROXY`、`ALL_PROXY`/u);
  assert.match(configurationGuide, /Playwright 不继承上述四个变量/u);
  assert.match(securityGuide, /代理 URL.*userinfo.*敏感/isu);
  assert.match(
    rootReadme,
    /官方.*prompts.*tools.*MCP 配置.*保持不变.*产品侧受信任的 MCP 边界.*`plan:"product-bound"`.*已验证的.*Planner 计划.*seed.*project/isu,
  );
  assert.match(
    configurationGuide,
    /v4 transcript receipt.*`setupBinding`.*launcher.*plan.*seed.*project.*旧 v2\/v3.*历史/isu,
  );
  assert.match(
    configurationGuide,
    /Generator.*六项.*角色.*计划路径.*计划摘要.*seed 路径.*seed 摘要.*project.*不会.*Playwright child/isu,
  );

  for (const currentSurface of [
    rootReadme,
    releaseAgents,
    releaseReadme,
    installationGuide,
    configurationGuide,
    securityGuide,
    userGuide,
    operationsGuide,
    recoveryGuide,
    currentNotes,
  ]) {
    assert.doesNotMatch(currentSurface, /\bopencode-go\b|gpt-5\.6-luna|`max`/iu);
    assert.doesNotMatch(currentSurface, /\bOpenCode\s+v?\d+\.\d+(?:\.\d+)?\b/iu);
  }

  assert.match(rootReadme, /OpenCode 作为 Playwright 脚本生成宿主/u);
  assert.match(releaseAgents, /opencode auth list/u);
  assert.match(releaseAgents, /opencode models/u);
  assert.match(releaseAgents, /\$env:OPENCODE_MODEL = "<provider\/model>"/u);
  assert.match(userGuide, /opencode auth list/u);
  assert.match(userGuide, /opencode models/u);

  assert.match(
    installationGuide,
    /不使用 `opencode --version`\s*作为准入条件/u,
  );
  assert.match(
    installationGuide,
    /实际命令、参数与 JSON 输出能力/u,
  );
  assert.match(
    securityGuide,
    /isolated stage 只保留 OpenCode 自己读取认证存储所需的宿主目录/u,
  );
  assert.match(
    securityGuide,
    /绝不读取、复制、持久化、记录或打印 `auth\.json` 或任何\s*其他 OpenCode\s*认证文件/u,
  );
  assert.match(operationsGuide, /unknown option/u);
  assert.match(operationsGuide, /缺少所需的命令、参数或 JSON 能力/u);
  assert.match(operationsGuide, /建议升级 OpenCode/u);

  const packagedGuides = [
    releaseReadme,
    installationGuide,
    configurationGuide,
    securityGuide,
    userGuide,
    operationsGuide,
    recoveryGuide,
  ].join("\n");
  assert.doesNotMatch(packagedGuides, /(?:^|[\s"'`(])[A-Za-z]:[\\/]/mu);
  assert.doesNotMatch(packagedGuides, /\/(?:Users|home)\/[A-Za-z0-9._-]+/u);
  const currentUsername = String(process.env.USERNAME || "").trim();
  if (currentUsername.length >= 3) {
    assert.doesNotMatch(packagedGuides, new RegExp(currentUsername.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&"), "iu"));
  }
});

test("the rc.8 release notes preserve the published rc.7 notes byte for byte", async () => {
  const releaseNotes = await readFile(releaseNotesPath);
  const rc7Heading = Buffer.from("# intranet-script-core 0.1.0-rc.7", "utf8");
  const rc7Offset = releaseNotes.indexOf(rc7Heading);

  assert.notEqual(rc7Offset, -1);
  const frozenRc7Suffix = releaseNotes.subarray(rc7Offset);
  assert.equal(frozenRc7Suffix.byteLength, FROZEN_RC7_NOTES_BYTES);
  assert.equal(
    createHash("sha256").update(frozenRc7Suffix).digest("hex"),
    FROZEN_RC7_NOTES_SHA256,
  );
});

test("the rc.8 release notes state the capability contract and sealed profile handoff", async () => {
  const releaseNotes = await readFile(releaseNotesPath, "utf8");
  const rc8Offset = releaseNotes.indexOf("# intranet-script-core 0.1.0-rc.8");
  const rc7Offset = releaseNotes.indexOf("# intranet-script-core 0.1.0-rc.7");
  assert.notEqual(rc8Offset, -1);
  assert.notEqual(rc7Offset, -1);
  const rc8Notes = releaseNotes.slice(rc8Offset, rc7Offset).replace(/\s+/gu, " ");

  assert.match(rc8Notes, /explicit OpenCode capability contract/u);
  assert.match(rc8Notes, /OpenCode 1\.18\.9 as verified-reference provenance/u);
  assert.match(rc8Notes, /native executable, required CLI argument shapes, JSON\/JSONL events/u);
  assert.match(rc8Notes, /isolated session export and cleanup/u);
  assert.match(rc8Notes, /validates every declared runtime environment reference before it spawns the detached service/u);
  assert.match(rc8Notes, /missing sealed Generation profile fails closed with only symbolic reference names and an exact recovery action/u);
  assert.match(rc8Notes, /profile handoff\/load state/u);
  assert.match(rc8Notes, /model-off refresh actions/u);
  assert.match(
    rc8Notes,
    /Real OpenCode\/provider\/model interoperability, external SUTs, external ticketing systems, OS canary, and target deployment were not run/u,
  );
  assert.doesNotMatch(rc8Notes, /Jira/iu);
});

test("the rc.7 release notes state the implemented network-policy binding contract", async () => {
  const releaseNotes = (await readFile(releaseNotesPath, "utf8")).replace(/\s+/gu, " ");

  assert.doesNotMatch(
    releaseNotes,
    /later\s+(?:sealing|seal|verification|verify).{0,80}fail(?:s|ed)?\s+closed\s+on\s+policy\s+(?:file\s+)?drift/iu,
  );
  assert.doesNotMatch(
    releaseNotes,
    /(?:re-?read|monitor|watch)(?:s|ed|ing)?.{0,100}(?:external\s+)?policy\s+(?:path|file)/iu,
  );
  assert.doesNotMatch(
    releaseNotes,
    /(?:external\s+)?policy\s+(?:path|file).{0,100}(?:re-?read|monitor|watch)(?:s|ed|ing)?/iu,
  );
  assert.match(
    releaseNotes,
    /generation-init computes a SHA-256 digest from the actual bytes of the canonical policy it generates and commits that digest and reference into the reviewed plan\./u,
  );
  assert.match(
    releaseNotes,
    /Seal and runtime enforce the operator-approved hostname rule and fail closed on environment value\/HMAC, plan, profile, or reference drift\./u,
  );
});

test("the product release declares Apache-2.0 and carries the exact license text", async () => {
  const licenseBytes = await readFile(productLicensePath);
  assert.deepEqual(await readFile(rootLicensePath), licenseBytes);
  const canonicalLicenseText = licenseBytes.toString("utf8")
    .replaceAll("\r\n", "\n")
    .replaceAll("\r", "\n");
  assert.equal(
    createHash("sha256").update(canonicalLicenseText).digest("hex"),
    "c71d239df91726fc519c6eb72d318ec65820627232b2f796219e87dcf35d0ab4",
  );
  assert.match(canonicalLicenseText, /^\s*Apache License\n\s*Version 2\.0, January 2004\n/u);
  assert.match(canonicalLicenseText, /Copyright \[yyyy\] \[name of copyright owner\]/u);
  assert.doesNotMatch(canonicalLicenseText, /Microsoft Corporation|Google Inc\./u);

  const sbom = JSON.parse(await readFile(sbomPath, "utf8"));
  const product = sbom.packages.find(({ SPDXID }) => SPDXID === "SPDXRef-Package-Product");
  assert.equal(product.licenseDeclared, "Apache-2.0");
  assert.equal(product.licenseConcluded, "Apache-2.0");

  const packageManifest = JSON.parse(await readFile(packageManifestPath, "utf8"));
  assert.equal(packageManifest.license, "Apache-2.0");

  const notice = await readFile(noticePath, "utf8");
  assert.match(notice, /The product is distributed under the Apache License, Version 2\.0\./u);
  assert.match(notice, /Node\.js 24\.14\.1 license text is\s+included/u);
  assert.doesNotMatch(notice, /This file neither supplies those missing materials/u);
});

test("the fixed Node.js 24.14.1 runtime carries its installer-bound license text", async () => {
  const licenseText = (await readFile(nodeLicensePath, "utf8"))
    .replaceAll("\r\n", "\n")
    .replaceAll("\r", "\n");
  assert.equal(
    createHash("sha256").update(licenseText).digest("hex"),
    "b77fe41e384a263ff9be655f8aa63f3705b90af3b3a226a8683a10c916a6af9d",
  );
  assert.match(licenseText, /^Node\.js is licensed for use as follows:\n/u);
});

test("the dependency manifest binds reviewed product, Node.js, and winldd legal bytes", async () => {
  const manifest = JSON.parse(await readFile(dependencyManifestPath, "utf8"));
  const externalOpenCode = manifest.components.find(
    ({ id }) => id === "opencode-external-prerequisite",
  );
  assert.equal(
    externalOpenCode.capabilitySource,
    "config/intranet-opencode-supported-combinations.json",
  );
  assert.equal(Object.hasOwn(externalOpenCode, "versionSource"), false);
  const required = new Map(
    manifest.legalMaterialPolicy.requiredExternalInputs.map((entry) => [entry.id, entry]),
  );
  assert.deepEqual(required.get("product-license"), {
    id: "product-license",
    payloadRole: "product-license",
    payloadLocation: "LICENSE",
    reviewStatus: "reviewed",
    sha256: "c71d239df91726fc519c6eb72d318ec65820627232b2f796219e87dcf35d0ab4",
    sourceIdentity: {
      kind: "product-license-decision",
      subject: `intranet-script-core@${EXPECTED_PRODUCT_VERSION}`,
      decisionId: "INTRA-4-PRODUCT-LICENSE-APACHE-2.0-20260801",
      licenseExpression: "Apache-2.0",
      canonicalTextSha256: "c71d239df91726fc519c6eb72d318ec65820627232b2f796219e87dcf35d0ab4",
    },
  });
  assert.deepEqual(required.get("node-runtime-license"), {
    id: "node-runtime-license",
    payloadRole: "third-party-license-supplement",
    payloadLocation: "LICENSES/nodejs-24.14.1/LICENSE",
    reviewStatus: "reviewed",
    sha256: "b77fe41e384a263ff9be655f8aa63f3705b90af3b3a226a8683a10c916a6af9d",
    sourceIdentity: {
      kind: "reviewed-container-member-transformation",
      subject: "Node.js@24.14.1",
      reviewDecisionId: "INTRA-4-NODEJS-24.14.1-LICENSE-REVIEW-20260801",
      container: {
        artifact: "msi:Node.js@24.14.1:{1B257839-6CC3-4882-B2C2-E4C0E70B97EF}",
        productCode: "{1B257839-6CC3-4882-B2C2-E4C0E70B97EF}",
        sha256: "fd8ba3e8262738959cad50e6f6e71d689eab7dd09fc7231b51d78abe7852d4ec",
      },
      member: {
        selector: "Control[Dialog_=LicenseAgreementDlg,Control=LicenseText].Text",
        format: "RTF",
        encoding: "UTF-8",
        sha256: "cf9daffc2f47ec83c5216ef505d2942a19149b10a69dcfa0919b512ef383d362",
      },
      transformation: {
        id: "dotnet-system-windows-forms-richtextbox-rtf-to-utf8-lf.v1",
        outputSha256: "b77fe41e384a263ff9be655f8aa63f3705b90af3b3a226a8683a10c916a6af9d",
      },
    },
  });
  const winlddComponent = manifest.components.find(({ id }) => id === "playwright-winldd");
  assert.equal(winlddComponent.version, "1007");
  assert.equal(winlddComponent.revision, "1007");
  assert.equal(
    winlddComponent.integrity.value,
    "c9d2b50cf739a15b22c46769b85b42d79b7cce4011b328cdd2804e44abc7b729",
  );

  const winlddLicenseBytes = await readFile(winlddLicensePath);
  assert.equal(createHash("sha256").update(winlddLicenseBytes).digest("hex"), WINLDD_LICENSE_SHA256);
  const winlddLicenseText = winlddLicenseBytes.toString("utf8");
  assert.match(winlddLicenseText, /^MIT License\n\nCopyright \(c\) 2020 Julien Waechter\n/u);
  assert.match(
    winlddLicenseText,
    /Copyright Microsoft Corporation\. All rights reserved\.\n\nLicensed under the Apache License, Version 2\.0/u,
  );

  const winlddNoticeBytes = await readFile(winlddNoticePath);
  assert.equal(createHash("sha256").update(winlddNoticeBytes).digest("hex"), WINLDD_NOTICE_SHA256);
  assert.match(winlddNoticeBytes.toString("utf8"), /^Playwright\nCopyright \(c\) Microsoft Corporation\n/u);

  for (const [id, expectedSha256] of [
    ["winldd-license", WINLDD_LICENSE_SHA256],
    ["winldd-notice", WINLDD_NOTICE_SHA256],
  ]) {
    const declaration = required.get(id);
    assert.equal(declaration.reviewStatus, "reviewed");
    assert.equal(declaration.sha256, expectedSha256);
    assert.equal(declaration.sourceIdentity.subject, "Playwright winldd@revision.1007");
    assert.equal(declaration.sourceIdentity.mapping.releaseTag, "v1.61.0");
    assert.equal(
      declaration.sourceIdentity.mapping.releaseCommit,
      "1cc5a90cfa3eaa430b1a991963100f95126caa47",
    );
    assert.equal(
      declaration.sourceIdentity.mapping.revisionIntroductionCommit,
      "6a99f3a39a63589b178725188e0275c55c99aedc",
    );
    assert.equal(declaration.sourceIdentity.mapping.browserPatchesRollReference, "9ad8c4d334");
    assert.equal(declaration.sourceIdentity.mapping.buildNumber.value, "1007");
    assert.equal(
      declaration.sourceIdentity.artifact.sha256,
      "0069f0d11d4ad6df068a068c003d22fe7dbec192a47bba64b2e115e9c8ce41d8",
    );
    assert.deepEqual(declaration.sourceIdentity.artifact.member, {
      path: "PrintDeps.exe",
      sizeBytes: 258560,
      sha256: "020bac54c953c65a0940b314c8afadd2854de2d83125e7b1393054fafd21f330",
    });
    assert.deepEqual(declaration.sourceIdentity.limitations, {
      artifactContainsLegalFiles: false,
      publishedSourceArtifactChecksumBinding: false,
    });
    assert.equal(
      isReviewedWinlddLegalSourceIdentity({
        declarationId: id,
        sourceIdentity: declaration.sourceIdentity,
        components: manifest.components,
        payloadSha256: declaration.sha256,
      }),
      true,
    );
  }

  const drifted = structuredClone(required.get("winldd-license").sourceIdentity);
  drifted.artifact.member.sha256 = "d".repeat(64);
  assert.equal(
    isReviewedWinlddLegalSourceIdentity({
      declarationId: "winldd-license",
      sourceIdentity: drifted,
      components: manifest.components,
      payloadSha256: WINLDD_LICENSE_SHA256,
    }),
    false,
  );
  assert.doesNotMatch(JSON.stringify(manifest.legalMaterialPolicy), /[A-Za-z]:\\/u);

  const sbom = JSON.parse(await readFile(sbomPath, "utf8"));
  const winlddPackage = sbom.packages.find(({ SPDXID }) => (
    SPDXID === "SPDXRef-Package-Playwright-WinLDD"
  ));
  assert.equal(winlddPackage.licenseDeclared, "MIT AND Apache-2.0");
  assert.equal(winlddPackage.licenseConcluded, "MIT AND Apache-2.0");
  assert.match(winlddPackage.copyrightText, /Julien Waechter/u);
  assert.match(winlddPackage.copyrightText, /Microsoft Corporation/u);
});
