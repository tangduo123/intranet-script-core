#!/usr/bin/env node

import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const withdrawnHostName = ["co", "dex"].join("");
const withdrawnTrackerName = ["ji", "ra"].join("");
const withdrawnQueryName = ["j", "ql"].join("");
const withdrawnVendorName = ["at", "lassian"].join("");

export const PRODUCTION_FROZEN_RC4 = Object.freeze({
  commit: "eb7c9965947a789f1893c9cef39d34ace3256792",
  tagObject: "d26e41a66313ccaba65b011a650597fb1fcb9e38",
  tree: "e63a7c39e68c4fa42c1f7358873b0097c5eb299d",
});

export const PRODUCTION_FROZEN_RC5 = Object.freeze({
  commit: "ee16f4d379e439f75633f1f5f7b8c0205e60d025",
  tagObject: "87938284b08a122a989bf282a92e1c9412e4de6b",
  tree: "50d8f43e3a60cfe7d8fd7a4f24fa341c3ee12940",
});

export const PRODUCTION_FROZEN_RC6 = Object.freeze({
  commit: "00eb67d62263348ac825caa285067fac7922ace5",
  tagObject: "5a9dc2dab879a0f161bd60f45b63db4872c0a425",
  tree: "3b1285464205f56bfc1f98176c150aea131591a2",
});

export const PRODUCTION_FROZEN_RC7 = Object.freeze({
  commit: "6492d7386e31e956b2ba031d80e911464d847e52",
  tagObject: "622f6a663d1e5d1ce08077810ce94cb2edc5f80b",
  tree: "244bf39d1effe13e34a5a3ef8aa3cc9dca36bcf7",
});

export const PRODUCTION_FROZEN_RC8 = Object.freeze({
  commit: "d9f0fecc5244d8738b773212f953f1a0992a6938",
  tagObject: "d77cc75cf51f6e479430df7ea0b9caebefa85736",
  tree: "08cf2a38b6b8480a4caeec8a74c423fdb4eeedbf",
});

export const PRODUCTION_FROZEN_RC9 = Object.freeze({
  commit: "526ed145314c3261e7876567c06b3c90de5afead",
  tagObject: "311d214bd65ed194880630bfff39a458ae7f095f",
  tree: "134d83408fd263d8e0adf2d129ce173cfb42cb12",
});

export const PRODUCTION_FROZEN_RC10 = Object.freeze({
  commit: "2c1965768958b2f8b4a78656f8096e49e1259c01",
  tagObject: "b7db19306174ecd41f4907f680acbacfb2ed89c0",
  tree: "882b7e4e5a4f06d1a0cce9cc0bab6807d88cba03",
});

export const PRODUCTION_FROZEN_RC11 = Object.freeze({
  commit: "4e21ae65318d9e9695a68b9aa6efec3616cad8af",
  tagObject: "46dc6cd6f69e8e7f89be265526022e9adaea979e",
  tree: "09efe6ea3b5d7cc72592460a7e6eb41670ddc861",
});

export const PRODUCTION_FROZEN_RC12 = Object.freeze({
  candidateMirrorTagObject: "9d8711fb859e06e41f28f309516adfe60f674d50",
  commit: "cf3202aadc3226d9f6d09e807c541b9c6fbf1119",
  parent: PRODUCTION_FROZEN_RC11.commit,
  tree: "19eafc1bafe2130c2465f9731865109cf1d5d857",
});

export const PRODUCTION_FROZEN_RC13 = Object.freeze({
  candidateMirrorTagObject: "885d9c1e81f9517e68ed47efd48de8b8902af71a",
  commit: "f90958016e2e8c9da7b88843ba9ec2ea911aaa62",
  parent: PRODUCTION_FROZEN_RC12.commit,
  tree: "6c54ae04f53377dd36dadbfa16e998ed463114aa",
});

export const PRODUCTION_FROZEN_RC14 = Object.freeze({
  commit: "969a6cf3d62d9d70d759511964099a607b788fc0",
  parent: PRODUCTION_FROZEN_RC13.commit,
  tagObject: "57914213f0891869bc89b00d89638dc02bb84317",
  tree: "669621e38ba255fe13c29ec699c1f674432d05cc",
});

export const PRODUCTION_FROZEN_RC15 = Object.freeze({
  commit: "fb53468ece6419d9fca6aaac06a909b536800105",
  parent: PRODUCTION_FROZEN_RC14.commit,
  tagObject: "5ebb95f9faf5bc42841795d6aa9451de09a47896",
  tree: "af7c57743e8323764f198899bed41666c47f33a5",
});

export const PRODUCTION_FROZEN_RC16 = Object.freeze({
  commit: "93517497e2964be85d3493c66235d2e64850b9a2",
  parent: PRODUCTION_FROZEN_RC15.commit,
  tagObject: "664fed989b66b782ceef741b44459848a320724b",
  tree: "b8153a4694ad8bc01380df9b96720ee78305857b",
});

export const PRODUCTION_FROZEN_RC17 = Object.freeze({
  commit: "823bb55b28c8dae455eb3738e91ecc139fd499d9",
  parent: PRODUCTION_FROZEN_RC16.commit,
  tagObject: "cd42fb4b3af79a0434ba37c7874be9daaf9f31cd",
  tree: "7936256ab41d38d7cb20e023ab4be118f9924873",
});

export const PRODUCTION_FROZEN_RC18 = Object.freeze({
  commit: "5cfcc53d218fcbf7d61a4af8c63cefed11012394",
  parent: PRODUCTION_FROZEN_RC17.commit,
  tagObject: "c35f274cb64c2619c5ecb801e133d47f4330b25b",
  tree: "12e7b96052c563a32d45a004b51cb3350a84248d",
});

export const PRODUCTION_FROZEN_RC20 = Object.freeze({
  candidateMirrorTagObject: "cc2ff0db51e2337644dc19ddbfa0c3769dd0fdce",
  commit: "2cdf0206d29122b1eccf6b54d1f30d7b378b92b8",
  parent: PRODUCTION_FROZEN_RC18.commit,
  tree: "7ff80fd69df90d129e86b8042ba431d74ccb3a00",
});

export const PRODUCTION_FROZEN_RC21 = Object.freeze({
  commit: "25228c1375cb818a5c27a76306c5a0826bf4928d",
  parent: PRODUCTION_FROZEN_RC20.commit,
  tagObject: "3644ac34e934d6e7d34053e59d9bba5bb876aeb0",
  tree: "21dc4c58a568e2220a823e9a0f3597216e07d72e",
});

export const PRODUCTION_FROZEN_RC22 = Object.freeze({
  commit: "7609627ee01c675e66c479915a8aae4ff7a66dad",
  parent: PRODUCTION_FROZEN_RC21.commit,
  tagObject: "5f28ce8efe09a4958e7c4d54f33d1e82084004e5",
  tree: "8d0687c0683c11ba288410d1a12d4b6b3d4ff474",
});

export const PRODUCTION_FROZEN_RC23 = Object.freeze({
  commit: "4d8a5c52cf86347ced4bb402a6b81056f7939abb",
  parent: PRODUCTION_FROZEN_RC22.commit,
  tagObject: "2a79d5c79ba065ac605e36ee32bed688e8947f25",
  tree: "920a1a1122f5bb3997b4571f79b34933bad00fa4",
});

export const PRODUCTION_FROZEN_RC24 = Object.freeze({
  commit: "3ced4b16e6bd4c160b15491679ae0c934612b8b8",
  parent: PRODUCTION_FROZEN_RC23.commit,
  tree: "fa265f7a36ad88bc0626d46bae73b09b7160bf72",
});

export const PRODUCTION_FROZEN_RC25 = Object.freeze({
  commit: "04912110a77752bdcaf5a72e0f8da641e1a7481a",
  parent: PRODUCTION_FROZEN_RC24.commit,
  tagObject: "edced85a7ad467bb7d514e5a39f021da2fd6f489",
  tree: "6fda1e4c018ea9c0e06fce558043e31561569a05",
});

export const PRODUCTION_FROZEN_RC26 = Object.freeze({
  commit: "d00c5af0ae833975abe5c7f79951a95b4c2abcdd",
  parent: PRODUCTION_FROZEN_RC25.commit,
  tagObject: "adb03a05a0c41532245ba04c16e26ae8ffa0c2c1",
  tree: "e52660f5b7b92fc7a4667fbb2b63a47c04964ae3",
});

export const PRODUCTION_FROZEN_RC27 = Object.freeze({
  commit: "ed0594b6a8b08abb75a2d9b851f87842d720365d",
  parent: PRODUCTION_FROZEN_RC26.commit,
  tagObject: "6c7ee3ff4b6bf597dacc2e7586ef0dfbc0e11c3d",
  tree: "48bb135cc57b4874ce70109ed3a886ca4528ee3f",
});

export const PRODUCTION_FROZEN_RC28 = Object.freeze({
  candidateMirrorTagObject: "4b78795122c32e5620bdce30ce2f7bbc3edec611",
  commit: "90efccc28a5ade03fcda9691e625c81df29ca0c2",
  parent: PRODUCTION_FROZEN_RC27.commit,
  tree: "078de194b8d9864da91a1b271a947cf3e0532b85",
});

export const PRODUCTION_FROZEN_RC29 = Object.freeze({
  commit: "705bd35e44fdb9a0a7d00c62249472fc91fe2535",
  parent: PRODUCTION_FROZEN_RC28.commit,
  tree: "41f8516e02e1bad643d8b8fc2df74884369a1a13",
});

export const PRODUCTION_FROZEN_RC30 = Object.freeze({
  candidateMirrorTagObject: "6ff387d546b8131ae93be6ca79a5946b650b6068",
  commit: "69b16d9bb80c3291c48199d9d5c4359f6f4ee37d",
  parent: PRODUCTION_FROZEN_RC29.commit,
  tree: "f9b2b51b510738f3493d1754e78273316d1707e9",
});

export const PRODUCTION_FROZEN_RC31 = Object.freeze({
  commit: "dffc954474db4ec050760b83a2a990a93d5149a9",
  parent: PRODUCTION_FROZEN_RC30.commit,
  tagObject: "668018a6f80ee676f8580d6217a5dd45430474a4",
  tree: "feee2f57754fa2a6664c91b041d881fd0acd3f13",
});

export const PRODUCTION_FROZEN_RC32 = Object.freeze({
  commit: "205a085568c511e3d127b84a3e9ed110d4bc925e",
  parent: PRODUCTION_FROZEN_RC31.commit,
  tagObject: "f2775946490380c5252cbd362d5350f56b2c70cb",
  tree: "0fd0a0fe8c7650d6a761472d429e8cd0b46a4b51",
});

export const PRODUCTION_FROZEN_RC33 = Object.freeze({
  candidateMirrorTagObject: "728362710b3b580e3ec80b6a67b1825cd3ce78bc",
  commit: "773b6c730a6a98f2eef5e9b41ad2947c6c9f17b6",
  parent: PRODUCTION_FROZEN_RC32.commit,
  tree: "e5763992f85a7399f82505fa3afaabdf88ce4ae2",
});

export const PRODUCTION_FROZEN_RC34 = Object.freeze({
  candidateMirrorTagObject: "9475247804a232d4f7e5867f8cd01a2d77ef8a25",
  commit: "c429bf69ea24a3a5325789701fca52faae9b0568",
  parent: PRODUCTION_FROZEN_RC33.commit,
  tree: "49f81200864566686f01abf9a209671483aeff51",
});

export const PRODUCTION_FROZEN_RC35 = Object.freeze({
  commit: "08d4ca928d4eec5e96506cdaf726c64f14837924",
  commitCount: 31,
  parent: PRODUCTION_FROZEN_RC34.commit,
  tree: "b2d7f3c2a5fe53bc69c56ed7d3eee1f17b85ef55",
});

export const PRODUCTION_FROZEN_RC36 = Object.freeze({
  commit: "d22ac9fdce1144f8b67bfee3b365559ee92f5b9b",
  commitCount: 32,
  parent: PRODUCTION_FROZEN_RC35.commit,
  tree: "748bd9a1df0c92e70a59c3bf2d898ac98121e578",
});

export const PRODUCTION_FROZEN_RC37 = Object.freeze({
  commit: "6e092da2ab2c27ffc0153e47c9f4d14bf7bf66ec",
  commitCount: 33,
  parent: PRODUCTION_FROZEN_RC36.commit,
  tree: "1fab8a7b5b6e355ee0bb72b6490e864b4fdc1267",
});

export const PRODUCTION_FROZEN_RC38 = Object.freeze({
  commit: "f9a79c6dfe4d914ad9bb849bb923f91d2caa800d",
  commitCount: 34,
  parent: PRODUCTION_FROZEN_RC37.commit,
  tree: "347164fd98766ba32fb229fb155e7881b2e9546c",
});

export const PRODUCTION_FROZEN_RC39 = Object.freeze({
  commit: "04082eb7ad7b0488fd814e13daaacfc66babe713",
  commitCount: 35,
  parent: PRODUCTION_FROZEN_RC38.commit,
  tree: "388a7e6e3e9fe467355e0fbef64290a6185fc20a",
});

export const PRODUCTION_FROZEN_RC40 = Object.freeze({
  commit: "1a3a670ba0a2663116f933b1731e7a391d60c139",
  commitCount: 36,
  parent: PRODUCTION_FROZEN_RC39.commit,
  tree: "036367028847ab8a1819f0534898deaf276c1c4a",
});

export const PRODUCTION_FROZEN_RC41 = Object.freeze({
  commit: "51e31037a997df6ff50cfca015234c384e4ba23f",
  commitCount: 37,
  parent: PRODUCTION_FROZEN_RC40.commit,
  tree: "ca19c37ae99dfd53d6a648bc161202d8a5a2708d",
});

export const PRODUCTION_FROZEN_RC42 = Object.freeze({
  commit: "e95fd44c8706a4a774986ddffe007ee600d85a44",
  commitCount: 38,
  parent: PRODUCTION_FROZEN_RC41.commit,
  tree: "b35baf0917bbcae065e48ef89e1b62aaee5e9228",
});

export const PRODUCTION_SUPERSEDED_RC20_ATTEMPTS = Object.freeze([
  Object.freeze({
    attempt: "r1",
    candidateMirrorTagObject: "8be46a17c51c58a59b37c6ee11ac1d04f4bfa8c4",
    commit: "cb6948a1a525af853e9bf34057046e967668f72e",
    parent: PRODUCTION_FROZEN_RC18.commit,
    tree: "3ec523bcb1924f75f5f7f5a7685ce48f37c79d3c",
  }),
  Object.freeze({
    attempt: "r2",
    candidateMirrorTagObject: "3ce58112bb1192ab4fd5029b3e7fad1f0cbc5a3d",
    commit: "dfd750e1927bdf2a7ed3da88bf4bb8c8a88a6028",
    parent: PRODUCTION_FROZEN_RC18.commit,
    tree: "44f52e9b915a1b02059ecd39bae0914c8743c107",
  }),
  Object.freeze({
    attempt: "r3",
    candidateMirrorTagObject: "252ee54a5c3d74851aea455f26bc975d73b9fbeb",
    commit: "c90a902e3071db4058f5c2c0794ca895af96a564",
    parent: PRODUCTION_FROZEN_RC18.commit,
    tree: "6c7b87571b4695a65165c6e5b5e1d139edb25d34",
  }),
]);

const PRE_CANDIDATE_TAGS = Object.freeze([
  "intranet-script-core-0.1.0-rc.4",
  "intranet-script-core-0.1.0-rc.5",
  "intranet-script-core-0.1.0-rc.6",
  "intranet-script-core-0.1.0-rc.7",
  "intranet-script-core-0.1.0-rc.8",
  "intranet-script-core-0.1.0-rc.9",
  "intranet-script-core-0.1.0-rc.10",
  "intranet-script-core-0.1.0-rc.11",
  "intranet-script-core-0.1.0-rc.14",
  "intranet-script-core-0.1.0-rc.15",
  "intranet-script-core-0.1.0-rc.16",
  "intranet-script-core-0.1.0-rc.17",
  "intranet-script-core-0.1.0-rc.18",
  "intranet-script-core-0.1.0-rc.21",
  "intranet-script-core-0.1.0-rc.22",
  "intranet-script-core-0.1.0-rc.23",
  "intranet-script-core-0.1.0-rc.25",
  "intranet-script-core-0.1.0-rc.26",
  "intranet-script-core-0.1.0-rc.27",
  "intranet-script-core-0.1.0-rc.31",
  "intranet-script-core-0.1.0-rc.32",
]);
const FROZEN_RC12_TAG = "intranet-script-core-0.1.0-rc.12";
const FROZEN_RC13_TAG = "intranet-script-core-0.1.0-rc.13";
const FROZEN_RC11_TAG = "intranet-script-core-0.1.0-rc.11";
const FROZEN_RC14_TAG = "intranet-script-core-0.1.0-rc.14";
const FROZEN_RC15_TAG = "intranet-script-core-0.1.0-rc.15";
const FROZEN_RC16_TAG = "intranet-script-core-0.1.0-rc.16";
const FROZEN_RC17_TAG = "intranet-script-core-0.1.0-rc.17";
const FROZEN_RC18_TAG = "intranet-script-core-0.1.0-rc.18";
const FROZEN_RC20_TAG = "intranet-script-core-0.1.0-rc.20";
const FROZEN_RC21_TAG = "intranet-script-core-0.1.0-rc.21";
const FROZEN_RC22_TAG = "intranet-script-core-0.1.0-rc.22";
const FROZEN_RC23_TAG = "intranet-script-core-0.1.0-rc.23";
const FROZEN_RC24_TAG = "intranet-script-core-0.1.0-rc.24";
const FROZEN_RC25_TAG = "intranet-script-core-0.1.0-rc.25";
const FROZEN_RC26_TAG = "intranet-script-core-0.1.0-rc.26";
const FROZEN_RC27_TAG = "intranet-script-core-0.1.0-rc.27";
const FROZEN_RC28_TAG = "intranet-script-core-0.1.0-rc.28";
const FROZEN_RC29_TAG = "intranet-script-core-0.1.0-rc.29";
const FROZEN_RC30_TAG = "intranet-script-core-0.1.0-rc.30";
const FROZEN_RC31_TAG = "intranet-script-core-0.1.0-rc.31";
const FROZEN_RC32_TAG = "intranet-script-core-0.1.0-rc.32";
const FROZEN_RC33_TAG = "intranet-script-core-0.1.0-rc.33";
const FROZEN_RC34_TAG = "intranet-script-core-0.1.0-rc.34";
const FROZEN_RC35_TAG = "intranet-script-core-0.1.0-rc.35";
const FROZEN_RC36_TAG = "intranet-script-core-0.1.0-rc.36";
const FROZEN_RC37_TAG = "intranet-script-core-0.1.0-rc.37";
const FROZEN_RC38_TAG = "intranet-script-core-0.1.0-rc.38";
const FROZEN_RC39_TAG = "intranet-script-core-0.1.0-rc.39";
const FROZEN_RC40_TAG = "intranet-script-core-0.1.0-rc.40";
const FROZEN_RC41_TAG = "intranet-script-core-0.1.0-rc.41";
const FROZEN_RC42_TAG = "intranet-script-core-0.1.0-rc.42";
const CURRENT_CANDIDATE_TAG = "intranet-script-core-0.1.0-rc.43";
const CANDIDATE_TAGS = Object.freeze([
  ...PRE_CANDIDATE_TAGS,
  CURRENT_CANDIDATE_TAG,
]);

const BASE_POLICY = Object.freeze({
  forbiddenAncestors: Object.freeze(["83dd080d70fec5dc66fb12921a5c1ee40ba252ec"]),
  allowedRootEntries: Object.freeze([
    ".gitattributes",
    ".gitignore",
    "AGENTS.md",
    "LICENSE",
    "NOTICE",
    "README.md",
    "RELEASE-NOTES.md",
    "config",
    "package-lock.json",
    "package.json",
    "release",
    "scripts",
    "src",
    "tests-node",
    "web",
  ]),
  forbiddenRootEntries: Object.freeze([
    ".agents",
    ".claude",
    `.${withdrawnHostName}`,
    ".mcp.json",
    "CLAUDE.md",
    "data",
    "legacy",
    `mock-${withdrawnTrackerName}`,
    "specs",
    "test-data",
    "tests",
  ]),
  forbiddenNamedPathRule: Object.freeze({
    id: "host-or-mother-repository-name",
    fragments: Object.freeze([
      withdrawnVendorName,
      "claude",
      withdrawnHostName,
      withdrawnTrackerName,
      withdrawnQueryName,
    ]),
  }),
});

function optionValue(name) {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : "";
}

function git(root, args, allowedStatuses = [0]) {
  const execution = spawnSync("git", ["-C", root, ...args], {
    encoding: "utf8",
    windowsHide: true,
  });
  if (execution.error) throw execution.error;
  if (!allowedStatuses.includes(execution.status)) {
    throw new Error(execution.stderr.trim() || `git ${args.join(" ")} exited ${execution.status}`);
  }
  return execution;
}

function inspectAnnotatedTagObject(root, objectId) {
  const lines = git(root, ["cat-file", "-p", objectId]).stdout.split(/\r?\n/u);
  const headerEnd = lines.indexOf("");
  const headers = headerEnd >= 0 ? lines.slice(0, headerEnd) : lines;
  const value = (name) => {
    const prefix = `${name} `;
    return headers.find((line) => line.startsWith(prefix))?.slice(prefix.length) ?? "";
  };
  return {
    embeddedTagName: value("tag"),
    targetObjectType: value("type"),
    targetObjectId: value("object").toLowerCase(),
  };
}

function inspectRepository(root, policy) {
  const head = git(root, ["rev-parse", "--verify", "HEAD"]).stdout.trim();
  const commitCount = Number(git(root, ["rev-list", "--count", "HEAD"]).stdout.trim());
  const headAndParents = git(root, ["rev-list", "--parents", "--max-count=1", "HEAD"])
    .stdout.trim()
    .split(/\s+/u);
  const headParents = headAndParents.slice(1);
  const rootCommits = git(root, ["rev-list", "--max-parents=0", "HEAD"])
    .stdout.split(/\r?\n/u)
    .filter(Boolean)
    .sort();
  const rootCommit = rootCommits.length === 1 ? rootCommits[0] : "";
  const rootTree = rootCommit
    ? git(root, ["rev-parse", `${rootCommit}^{tree}`]).stdout.trim()
    : "";
  const frozenRc5Exists = git(root, ["cat-file", "-e", `${policy.frozenRc5.commit}^{commit}`], [0, 128])
    .status === 0;
  const frozenRc5AndParents = frozenRc5Exists
    ? git(root, ["rev-list", "--parents", "--max-count=1", policy.frozenRc5.commit])
      .stdout.trim()
      .split(/\s+/u)
    : [];
  const frozenRc5Parents = frozenRc5AndParents.slice(1);
  const frozenRc5Tree = frozenRc5Exists
    ? git(root, ["rev-parse", `${policy.frozenRc5.commit}^{tree}`]).stdout.trim()
    : "";
  const frozenRc6Exists = git(root, ["cat-file", "-e", `${policy.frozenRc6.commit}^{commit}`], [0, 128])
    .status === 0;
  const frozenRc6AndParents = frozenRc6Exists
    ? git(root, ["rev-list", "--parents", "--max-count=1", policy.frozenRc6.commit])
      .stdout.trim()
      .split(/\s+/u)
    : [];
  const frozenRc6Parents = frozenRc6AndParents.slice(1);
  const frozenRc6Tree = frozenRc6Exists
    ? git(root, ["rev-parse", `${policy.frozenRc6.commit}^{tree}`]).stdout.trim()
    : "";
  const frozenRc7Exists = git(root, ["cat-file", "-e", `${policy.frozenRc7.commit}^{commit}`], [0, 128])
    .status === 0;
  const frozenRc7AndParents = frozenRc7Exists
    ? git(root, ["rev-list", "--parents", "--max-count=1", policy.frozenRc7.commit])
      .stdout.trim()
      .split(/\s+/u)
    : [];
  const frozenRc7Parents = frozenRc7AndParents.slice(1);
  const frozenRc7Tree = frozenRc7Exists
    ? git(root, ["rev-parse", `${policy.frozenRc7.commit}^{tree}`]).stdout.trim()
    : "";
  const frozenRc8Exists = git(root, ["cat-file", "-e", `${policy.frozenRc8.commit}^{commit}`], [0, 128])
    .status === 0;
  const frozenRc8AndParents = frozenRc8Exists
    ? git(root, ["rev-list", "--parents", "--max-count=1", policy.frozenRc8.commit])
      .stdout.trim()
      .split(/\s+/u)
    : [];
  const frozenRc8Parents = frozenRc8AndParents.slice(1);
  const frozenRc8Tree = frozenRc8Exists
    ? git(root, ["rev-parse", `${policy.frozenRc8.commit}^{tree}`]).stdout.trim()
    : "";
  const frozenRc9Exists = git(root, ["cat-file", "-e", `${policy.frozenRc9.commit}^{commit}`], [0, 128])
    .status === 0;
  const frozenRc9AndParents = frozenRc9Exists
    ? git(root, ["rev-list", "--parents", "--max-count=1", policy.frozenRc9.commit])
      .stdout.trim()
      .split(/\s+/u)
    : [];
  const frozenRc9Parents = frozenRc9AndParents.slice(1);
  const frozenRc9Tree = frozenRc9Exists
    ? git(root, ["rev-parse", `${policy.frozenRc9.commit}^{tree}`]).stdout.trim()
    : "";
  const frozenRc10Exists = git(root, ["cat-file", "-e", `${policy.frozenRc10.commit}^{commit}`], [0, 128])
    .status === 0;
  const frozenRc10AndParents = frozenRc10Exists
    ? git(root, ["rev-list", "--parents", "--max-count=1", policy.frozenRc10.commit])
      .stdout.trim()
      .split(/\s+/u)
    : [];
  const frozenRc10Parents = frozenRc10AndParents.slice(1);
  const frozenRc10Tree = frozenRc10Exists
    ? git(root, ["rev-parse", `${policy.frozenRc10.commit}^{tree}`]).stdout.trim()
    : "";
  const frozenRc11Exists = git(root, ["cat-file", "-e", `${policy.frozenRc11.commit}^{commit}`], [0, 128])
    .status === 0;
  const frozenRc11AndParents = frozenRc11Exists
    ? git(root, ["rev-list", "--parents", "--max-count=1", policy.frozenRc11.commit])
      .stdout.trim()
      .split(/\s+/u)
    : [];
  const frozenRc11Parents = frozenRc11AndParents.slice(1);
  const frozenRc11Tree = frozenRc11Exists
    ? git(root, ["rev-parse", `${policy.frozenRc11.commit}^{tree}`]).stdout.trim()
    : "";
  const frozenRc12Exists = git(root, ["cat-file", "-e", `${policy.frozenRc12.commit}^{commit}`], [0, 128])
    .status === 0;
  const frozenRc12AndParents = frozenRc12Exists
    ? git(root, ["rev-list", "--parents", "--max-count=1", policy.frozenRc12.commit])
      .stdout.trim()
      .split(/\s+/u)
    : [];
  const frozenRc12Parents = frozenRc12AndParents.slice(1);
  const frozenRc12Tree = frozenRc12Exists
    ? git(root, ["rev-parse", `${policy.frozenRc12.commit}^{tree}`]).stdout.trim()
    : "";
  const frozenRc13Exists = git(root, ["cat-file", "-e", `${policy.frozenRc13.commit}^{commit}`], [0, 128])
    .status === 0;
  const frozenRc13AndParents = frozenRc13Exists
    ? git(root, ["rev-list", "--parents", "--max-count=1", policy.frozenRc13.commit])
      .stdout.trim()
      .split(/\s+/u)
    : [];
  const frozenRc13Parents = frozenRc13AndParents.slice(1);
  const frozenRc13Tree = frozenRc13Exists
    ? git(root, ["rev-parse", `${policy.frozenRc13.commit}^{tree}`]).stdout.trim()
    : "";
  const frozenRc14Exists = git(root, ["cat-file", "-e", `${policy.frozenRc14.commit}^{commit}`], [0, 128])
    .status === 0;
  const frozenRc14AndParents = frozenRc14Exists
    ? git(root, ["rev-list", "--parents", "--max-count=1", policy.frozenRc14.commit])
      .stdout.trim()
      .split(/\s+/u)
    : [];
  const frozenRc14Parents = frozenRc14AndParents.slice(1);
  const frozenRc14Tree = frozenRc14Exists
    ? git(root, ["rev-parse", `${policy.frozenRc14.commit}^{tree}`]).stdout.trim()
    : "";
  const frozenRc15Exists = git(root, ["cat-file", "-e", `${policy.frozenRc15.commit}^{commit}`], [0, 128])
    .status === 0;
  const frozenRc15AndParents = frozenRc15Exists
    ? git(root, ["rev-list", "--parents", "--max-count=1", policy.frozenRc15.commit])
      .stdout.trim()
      .split(/\s+/u)
    : [];
  const frozenRc15Parents = frozenRc15AndParents.slice(1);
  const frozenRc15Tree = frozenRc15Exists
    ? git(root, ["rev-parse", `${policy.frozenRc15.commit}^{tree}`]).stdout.trim()
    : "";
  const frozenRc16Exists = git(root, ["cat-file", "-e", `${policy.frozenRc16.commit}^{commit}`], [0, 128])
    .status === 0;
  const frozenRc16AndParents = frozenRc16Exists
    ? git(root, ["rev-list", "--parents", "--max-count=1", policy.frozenRc16.commit])
      .stdout.trim()
      .split(/\s+/u)
    : [];
  const frozenRc16Parents = frozenRc16AndParents.slice(1);
  const frozenRc16Tree = frozenRc16Exists
    ? git(root, ["rev-parse", `${policy.frozenRc16.commit}^{tree}`]).stdout.trim()
    : "";
  const frozenRc17Exists = git(root, ["cat-file", "-e", `${policy.frozenRc17.commit}^{commit}`], [0, 128])
    .status === 0;
  const frozenRc17AndParents = frozenRc17Exists
    ? git(root, ["rev-list", "--parents", "--max-count=1", policy.frozenRc17.commit])
      .stdout.trim()
      .split(/\s+/u)
    : [];
  const frozenRc17Parents = frozenRc17AndParents.slice(1);
  const frozenRc17Tree = frozenRc17Exists
    ? git(root, ["rev-parse", `${policy.frozenRc17.commit}^{tree}`]).stdout.trim()
    : "";
  const frozenRc18Exists = git(root, ["cat-file", "-e", `${policy.frozenRc18.commit}^{commit}`], [0, 128])
    .status === 0;
  const frozenRc18AndParents = frozenRc18Exists
    ? git(root, ["rev-list", "--parents", "--max-count=1", policy.frozenRc18.commit])
      .stdout.trim()
      .split(/\s+/u)
    : [];
  const frozenRc18Parents = frozenRc18AndParents.slice(1);
  const frozenRc18Tree = frozenRc18Exists
    ? git(root, ["rev-parse", `${policy.frozenRc18.commit}^{tree}`]).stdout.trim()
    : "";
  const frozenRc20Exists = git(root, ["cat-file", "-e", `${policy.frozenRc20.commit}^{commit}`], [0, 128])
    .status === 0;
  const frozenRc20AndParents = frozenRc20Exists
    ? git(root, ["rev-list", "--parents", "--max-count=1", policy.frozenRc20.commit])
      .stdout.trim()
      .split(/\s+/u)
    : [];
  const frozenRc20Parents = frozenRc20AndParents.slice(1);
  const frozenRc20Tree = frozenRc20Exists
    ? git(root, ["rev-parse", `${policy.frozenRc20.commit}^{tree}`]).stdout.trim()
    : "";
  const frozenRc21Exists = git(root, ["cat-file", "-e", `${policy.frozenRc21.commit}^{commit}`], [0, 128])
    .status === 0;
  const frozenRc21AndParents = frozenRc21Exists
    ? git(root, ["rev-list", "--parents", "--max-count=1", policy.frozenRc21.commit])
      .stdout.trim()
      .split(/\s+/u)
    : [];
  const frozenRc21Parents = frozenRc21AndParents.slice(1);
  const frozenRc21Tree = frozenRc21Exists
    ? git(root, ["rev-parse", `${policy.frozenRc21.commit}^{tree}`]).stdout.trim()
    : "";
  const frozenRc22Exists = git(root, ["cat-file", "-e", `${policy.frozenRc22.commit}^{commit}`], [0, 128])
    .status === 0;
  const frozenRc22AndParents = frozenRc22Exists
    ? git(root, ["rev-list", "--parents", "--max-count=1", policy.frozenRc22.commit])
      .stdout.trim()
      .split(/\s+/u)
    : [];
  const frozenRc22Parents = frozenRc22AndParents.slice(1);
  const frozenRc22Tree = frozenRc22Exists
    ? git(root, ["rev-parse", `${policy.frozenRc22.commit}^{tree}`]).stdout.trim()
    : "";
  const frozenRc23Exists = git(root, ["cat-file", "-e", `${policy.frozenRc23.commit}^{commit}`], [0, 128])
    .status === 0;
  const frozenRc23AndParents = frozenRc23Exists
    ? git(root, ["rev-list", "--parents", "--max-count=1", policy.frozenRc23.commit])
      .stdout.trim()
      .split(/\s+/u)
    : [];
  const frozenRc23Parents = frozenRc23AndParents.slice(1);
  const frozenRc23Tree = frozenRc23Exists
    ? git(root, ["rev-parse", `${policy.frozenRc23.commit}^{tree}`]).stdout.trim()
    : "";
  const frozenRc24Exists = git(root, ["cat-file", "-e", `${policy.frozenRc24.commit}^{commit}`], [0, 128])
    .status === 0;
  const frozenRc24AndParents = frozenRc24Exists
    ? git(root, ["rev-list", "--parents", "--max-count=1", policy.frozenRc24.commit])
      .stdout.trim()
      .split(/\s+/u)
    : [];
  const frozenRc24Parents = frozenRc24AndParents.slice(1);
  const frozenRc24Tree = frozenRc24Exists
    ? git(root, ["rev-parse", `${policy.frozenRc24.commit}^{tree}`]).stdout.trim()
    : "";
  const frozenRc25Exists = git(root, ["cat-file", "-e", `${policy.frozenRc25.commit}^{commit}`], [0, 128])
    .status === 0;
  const frozenRc25AndParents = frozenRc25Exists
    ? git(root, ["rev-list", "--parents", "--max-count=1", policy.frozenRc25.commit])
      .stdout.trim()
      .split(/\s+/u)
    : [];
  const frozenRc25Parents = frozenRc25AndParents.slice(1);
  const frozenRc25Tree = frozenRc25Exists
    ? git(root, ["rev-parse", `${policy.frozenRc25.commit}^{tree}`]).stdout.trim()
    : "";
  const frozenRc26Exists = git(root, ["cat-file", "-e", `${policy.frozenRc26.commit}^{commit}`], [0, 128])
    .status === 0;
  const frozenRc26AndParents = frozenRc26Exists
    ? git(root, ["rev-list", "--parents", "--max-count=1", policy.frozenRc26.commit])
      .stdout.trim()
      .split(/\s+/u)
    : [];
  const frozenRc26Parents = frozenRc26AndParents.slice(1);
  const frozenRc26Tree = frozenRc26Exists
    ? git(root, ["rev-parse", `${policy.frozenRc26.commit}^{tree}`]).stdout.trim()
    : "";
  const frozenRc27Exists = git(root, ["cat-file", "-e", `${policy.frozenRc27.commit}^{commit}`], [0, 128])
    .status === 0;
  const frozenRc27AndParents = frozenRc27Exists
    ? git(root, ["rev-list", "--parents", "--max-count=1", policy.frozenRc27.commit])
      .stdout.trim()
      .split(/\s+/u)
    : [];
  const frozenRc27Parents = frozenRc27AndParents.slice(1);
  const frozenRc27Tree = frozenRc27Exists
    ? git(root, ["rev-parse", `${policy.frozenRc27.commit}^{tree}`]).stdout.trim()
    : "";
  const frozenRc28Exists = git(root, ["cat-file", "-e", `${policy.frozenRc28.commit}^{commit}`], [0, 128])
    .status === 0;
  const frozenRc28AndParents = frozenRc28Exists
    ? git(root, ["rev-list", "--parents", "--max-count=1", policy.frozenRc28.commit])
      .stdout.trim()
      .split(/\s+/u)
    : [];
  const frozenRc28Parents = frozenRc28AndParents.slice(1);
  const frozenRc28Tree = frozenRc28Exists
    ? git(root, ["rev-parse", `${policy.frozenRc28.commit}^{tree}`]).stdout.trim()
    : "";
  const frozenRc29Exists = git(root, ["cat-file", "-e", `${policy.frozenRc29.commit}^{commit}`], [0, 128])
    .status === 0;
  const frozenRc29AndParents = frozenRc29Exists
    ? git(root, ["rev-list", "--parents", "--max-count=1", policy.frozenRc29.commit])
      .stdout.trim()
      .split(/\s+/u)
    : [];
  const frozenRc29Parents = frozenRc29AndParents.slice(1);
  const frozenRc29Tree = frozenRc29Exists
    ? git(root, ["rev-parse", `${policy.frozenRc29.commit}^{tree}`]).stdout.trim()
    : "";
  const frozenRc30Exists = git(root, ["cat-file", "-e", `${policy.frozenRc30.commit}^{commit}`], [0, 128])
    .status === 0;
  const frozenRc30AndParents = frozenRc30Exists
    ? git(root, ["rev-list", "--parents", "--max-count=1", policy.frozenRc30.commit])
      .stdout.trim()
      .split(/\s+/u)
    : [];
  const frozenRc30Parents = frozenRc30AndParents.slice(1);
  const frozenRc30Tree = frozenRc30Exists
    ? git(root, ["rev-parse", `${policy.frozenRc30.commit}^{tree}`]).stdout.trim()
    : "";
  const frozenRc31Exists = git(root, ["cat-file", "-e", `${policy.frozenRc31.commit}^{commit}`], [0, 128])
    .status === 0;
  const frozenRc31AndParents = frozenRc31Exists
    ? git(root, ["rev-list", "--parents", "--max-count=1", policy.frozenRc31.commit])
      .stdout.trim()
      .split(/\s+/u)
    : [];
  const frozenRc31Parents = frozenRc31AndParents.slice(1);
  const frozenRc31Tree = frozenRc31Exists
    ? git(root, ["rev-parse", `${policy.frozenRc31.commit}^{tree}`]).stdout.trim()
    : "";
  const frozenRc32Exists = git(root, ["cat-file", "-e", `${policy.frozenRc32.commit}^{commit}`], [0, 128])
    .status === 0;
  const frozenRc32AndParents = frozenRc32Exists
    ? git(root, ["rev-list", "--parents", "--max-count=1", policy.frozenRc32.commit])
      .stdout.trim()
      .split(/\s+/u)
    : [];
  const frozenRc32Parents = frozenRc32AndParents.slice(1);
  const frozenRc32Tree = frozenRc32Exists
    ? git(root, ["rev-parse", `${policy.frozenRc32.commit}^{tree}`]).stdout.trim()
    : "";
  const frozenRc33Exists = git(root, ["cat-file", "-e", `${policy.frozenRc33.commit}^{commit}`], [0, 128])
    .status === 0;
  const frozenRc33AndParents = frozenRc33Exists
    ? git(root, ["rev-list", "--parents", "--max-count=1", policy.frozenRc33.commit])
      .stdout.trim()
      .split(/\s+/u)
    : [];
  const frozenRc33Parents = frozenRc33AndParents.slice(1);
  const frozenRc33Tree = frozenRc33Exists
    ? git(root, ["rev-parse", `${policy.frozenRc33.commit}^{tree}`]).stdout.trim()
    : "";
  const frozenRc34Exists = git(root, ["cat-file", "-e", `${policy.frozenRc34.commit}^{commit}`], [0, 128])
    .status === 0;
  const frozenRc34AndParents = frozenRc34Exists
    ? git(root, ["rev-list", "--parents", "--max-count=1", policy.frozenRc34.commit])
      .stdout.trim()
      .split(/\s+/u)
    : [];
  const frozenRc34Parents = frozenRc34AndParents.slice(1);
  const frozenRc34Tree = frozenRc34Exists
    ? git(root, ["rev-parse", `${policy.frozenRc34.commit}^{tree}`]).stdout.trim()
    : "";
  const frozenRc35Exists = git(root, ["cat-file", "-e", `${policy.frozenRc35.commit}^{commit}`], [0, 128])
    .status === 0;
  const frozenRc35AndParents = frozenRc35Exists
    ? git(root, ["rev-list", "--parents", "--max-count=1", policy.frozenRc35.commit])
      .stdout.trim()
      .split(/\s+/u)
    : [];
  const frozenRc35Parents = frozenRc35AndParents.slice(1);
  const frozenRc35Tree = frozenRc35Exists
    ? git(root, ["rev-parse", `${policy.frozenRc35.commit}^{tree}`]).stdout.trim()
    : "";
  const frozenRc36Exists = git(root, ["cat-file", "-e", `${policy.frozenRc36.commit}^{commit}`], [0, 128])
    .status === 0;
  const frozenRc36AndParents = frozenRc36Exists
    ? git(root, ["rev-list", "--parents", "--max-count=1", policy.frozenRc36.commit])
      .stdout.trim()
      .split(/\s+/u)
    : [];
  const frozenRc36Parents = frozenRc36AndParents.slice(1);
  const frozenRc36Tree = frozenRc36Exists
    ? git(root, ["rev-parse", `${policy.frozenRc36.commit}^{tree}`]).stdout.trim()
    : "";
  const frozenRc37Exists = git(root, ["cat-file", "-e", `${policy.frozenRc37.commit}^{commit}`], [0, 128])
    .status === 0;
  const frozenRc37AndParents = frozenRc37Exists
    ? git(root, ["rev-list", "--parents", "--max-count=1", policy.frozenRc37.commit])
      .stdout.trim()
      .split(/\s+/u)
    : [];
  const frozenRc37Parents = frozenRc37AndParents.slice(1);
  const frozenRc37Tree = frozenRc37Exists
    ? git(root, ["rev-parse", `${policy.frozenRc37.commit}^{tree}`]).stdout.trim()
    : "";
  const frozenRc38Exists = git(root, ["cat-file", "-e", `${policy.frozenRc38.commit}^{commit}`], [0, 128])
    .status === 0;
  const frozenRc38AndParents = frozenRc38Exists
    ? git(root, ["rev-list", "--parents", "--max-count=1", policy.frozenRc38.commit])
      .stdout.trim()
      .split(/\s+/u)
    : [];
  const frozenRc38Parents = frozenRc38AndParents.slice(1);
  const frozenRc38Tree = frozenRc38Exists
    ? git(root, ["rev-parse", `${policy.frozenRc38.commit}^{tree}`]).stdout.trim()
    : "";
  const frozenRc39Exists = git(root, ["cat-file", "-e", `${policy.frozenRc39.commit}^{commit}`], [0, 128])
    .status === 0;
  const frozenRc39AndParents = frozenRc39Exists
    ? git(root, ["rev-list", "--parents", "--max-count=1", policy.frozenRc39.commit])
      .stdout.trim()
      .split(/\s+/u)
    : [];
  const frozenRc39Parents = frozenRc39AndParents.slice(1);
  const frozenRc39Tree = frozenRc39Exists
    ? git(root, ["rev-parse", `${policy.frozenRc39.commit}^{tree}`]).stdout.trim()
    : "";
  const frozenRc40Exists = git(root, ["cat-file", "-e", `${policy.frozenRc40.commit}^{commit}`], [0, 128])
    .status === 0;
  const frozenRc40AndParents = frozenRc40Exists
    ? git(root, ["rev-list", "--parents", "--max-count=1", policy.frozenRc40.commit])
      .stdout.trim()
      .split(/\s+/u)
    : [];
  const frozenRc40Parents = frozenRc40AndParents.slice(1);
  const frozenRc40Tree = frozenRc40Exists
    ? git(root, ["rev-parse", `${policy.frozenRc40.commit}^{tree}`]).stdout.trim()
    : "";
  const frozenRc41Exists = git(root, ["cat-file", "-e", `${policy.frozenRc41.commit}^{commit}`], [0, 128])
    .status === 0;
  const frozenRc41AndParents = frozenRc41Exists
    ? git(root, ["rev-list", "--parents", "--max-count=1", policy.frozenRc41.commit])
      .stdout.trim()
      .split(/\s+/u)
    : [];
  const frozenRc41Parents = frozenRc41AndParents.slice(1);
  const frozenRc41Tree = frozenRc41Exists
    ? git(root, ["rev-parse", `${policy.frozenRc41.commit}^{tree}`]).stdout.trim()
    : "";
  const frozenRc42Exists = git(root, ["cat-file", "-e", `${policy.frozenRc42.commit}^{commit}`], [0, 128])
    .status === 0;
  const frozenRc42AndParents = frozenRc42Exists
    ? git(root, ["rev-list", "--parents", "--max-count=1", policy.frozenRc42.commit])
      .stdout.trim()
      .split(/\s+/u)
    : [];
  const frozenRc42Parents = frozenRc42AndParents.slice(1);
  const frozenRc42Tree = frozenRc42Exists
    ? git(root, ["rev-parse", `${policy.frozenRc42.commit}^{tree}`]).stdout.trim()
    : "";
  const forbiddenAncestors = policy.forbiddenAncestors.filter((ancestor) => {
    const object = git(root, ["cat-file", "-e", `${ancestor}^{commit}`], [0, 128]);
    return object.status === 0
      && git(root, ["merge-base", "--is-ancestor", ancestor, "HEAD"], [0, 1]).status === 0;
  });
  const rootEntries = git(root, ["ls-tree", "--name-only", "-z", "HEAD"])
    .stdout.split("\0")
    .filter(Boolean)
    .sort();
  const trackedPaths = git(root, ["ls-tree", "-r", "--name-only", "-z", "HEAD"])
    .stdout.split("\0")
    .filter(Boolean)
    .sort();
  const tags = git(root, [
    "for-each-ref",
    "--format=%(refname:short)%00%(objecttype)%00%(objectname)",
    "refs/tags",
  ]).stdout
    .split(/\r?\n/u)
    .filter(Boolean)
    .map((record) => {
      const [name, objectType, objectId] = record.split("\0");
      const tagObject = objectType === "tag"
        ? inspectAnnotatedTagObject(root, objectId)
        : { embeddedTagName: "", targetObjectType: "", targetObjectId: "" };
      return { name, objectType, objectId, ...tagObject };
    })
    .sort((left, right) => left.name.localeCompare(right.name, "en", { numeric: true }));

  return {
    root,
    head,
    commitCount,
    headHasParent: headParents.length > 0,
    headParents,
    rootCommits,
    rootCommit,
    rootTree,
    frozenRc5Exists,
    frozenRc5Parents,
    frozenRc5Tree,
    frozenRc6Exists,
    frozenRc6Parents,
    frozenRc6Tree,
    frozenRc7Exists,
    frozenRc7Parents,
    frozenRc7Tree,
    frozenRc8Exists,
    frozenRc8Parents,
    frozenRc8Tree,
    frozenRc9Exists,
    frozenRc9Parents,
    frozenRc9Tree,
    frozenRc10Exists,
    frozenRc10Parents,
    frozenRc10Tree,
    frozenRc11Exists,
    frozenRc11Parents,
    frozenRc11Tree,
    frozenRc12Exists,
    frozenRc12Parents,
    frozenRc12Tree,
    frozenRc13Exists,
    frozenRc13Parents,
    frozenRc13Tree,
    frozenRc14Exists,
    frozenRc14Parents,
    frozenRc14Tree,
    frozenRc15Exists,
    frozenRc15Parents,
    frozenRc15Tree,
    frozenRc16Exists,
    frozenRc16Parents,
    frozenRc16Tree,
    frozenRc17Exists,
    frozenRc17Parents,
    frozenRc17Tree,
    frozenRc18Exists,
    frozenRc18Parents,
    frozenRc18Tree,
    frozenRc20Exists,
    frozenRc20Parents,
    frozenRc20Tree,
    frozenRc21Exists,
    frozenRc21Parents,
    frozenRc21Tree,
    frozenRc22Exists,
    frozenRc22Parents,
    frozenRc22Tree,
    frozenRc23Exists,
    frozenRc23Parents,
    frozenRc23Tree,
    frozenRc24Exists,
    frozenRc24Parents,
    frozenRc24Tree,
    frozenRc25Exists,
    frozenRc25Parents,
    frozenRc25Tree,
    frozenRc26Exists,
    frozenRc26Parents,
    frozenRc26Tree,
    frozenRc27Exists,
    frozenRc27Parents,
    frozenRc27Tree,
    frozenRc28Exists,
    frozenRc28Parents,
    frozenRc28Tree,
    frozenRc29Exists,
    frozenRc29Parents,
    frozenRc29Tree,
    frozenRc30Exists,
    frozenRc30Parents,
    frozenRc30Tree,
    frozenRc31Exists,
    frozenRc31Parents,
    frozenRc31Tree,
    frozenRc32Exists,
    frozenRc32Parents,
    frozenRc32Tree,
    frozenRc33Exists,
    frozenRc33Parents,
    frozenRc33Tree,
    frozenRc34Exists,
    frozenRc34Parents,
    frozenRc34Tree,
    frozenRc35Exists,
    frozenRc35Parents,
    frozenRc35Tree,
    frozenRc36Exists,
    frozenRc36Parents,
    frozenRc36Tree,
    frozenRc37Exists,
    frozenRc37Parents,
    frozenRc37Tree,
    frozenRc38Exists,
    frozenRc38Parents,
    frozenRc38Tree,
    frozenRc39Exists,
    frozenRc39Parents,
    frozenRc39Tree,
    frozenRc40Exists,
    frozenRc40Parents,
    frozenRc40Tree,
    frozenRc41Exists,
    frozenRc41Parents,
    frozenRc41Tree,
    frozenRc42Exists,
    frozenRc42Parents,
    frozenRc42Tree,
    forbiddenAncestors,
    rootEntries,
    trackedPaths,
    tags,
  };
}

function validateRepository(repository, policy) {
  const violations = [];
  if (repository.commitCount !== policy.expectedCommitCount) {
    violations.push({
      code: policy.stage.startsWith("candidate-") && repository.commitCount > policy.expectedCommitCount
        ? "RC43_EXTRA_COMMIT"
        : "HISTORY_COMMIT_COUNT_MISMATCH",
      expected: policy.expectedCommitCount,
      actual: repository.commitCount,
    });
  }
  if (repository.rootCommits.length !== 1) {
    violations.push({
      code: "ROOT_COMMIT_COUNT_MISMATCH",
      expected: 1,
      actual: repository.rootCommits.length,
    });
  }
  if (repository.headParents.length !== 1) {
    violations.push({
      code: "HEAD_PARENT_COUNT_MISMATCH",
      expected: 1,
      actual: repository.headParents.length,
    });
  }
  for (const ancestor of repository.forbiddenAncestors) {
    violations.push({ code: "FORBIDDEN_ANCESTOR", ancestor });
  }

  if (violations.length === 0) {
    if (repository.rootCommit !== policy.frozenRc4.commit) {
      violations.push({
        code: "RC4_COMMIT_MISMATCH",
        expected: policy.frozenRc4.commit,
        actual: repository.rootCommit,
      });
    }
    if (repository.rootTree !== policy.frozenRc4.tree) {
      violations.push({
        code: "RC4_TREE_MISMATCH",
        expected: policy.frozenRc4.tree,
        actual: repository.rootTree,
      });
    }
    if (!repository.frozenRc5Exists) {
      violations.push({ code: "RC5_COMMIT_MISSING", expected: policy.frozenRc5.commit });
    } else {
      if (repository.frozenRc5Tree !== policy.frozenRc5.tree) {
        violations.push({
          code: "RC5_TREE_MISMATCH",
          expected: policy.frozenRc5.tree,
          actual: repository.frozenRc5Tree,
        });
      }
      if (
        repository.frozenRc5Parents.length !== 1
        || repository.frozenRc5Parents[0] !== policy.frozenRc4.commit
      ) {
        violations.push({
          code: "RC5_PARENT_COMMIT_MISMATCH",
          expected: [policy.frozenRc4.commit],
          actual: repository.frozenRc5Parents,
        });
      }
    }
    if (!repository.frozenRc6Exists) {
      violations.push({ code: "RC6_COMMIT_MISSING", expected: policy.frozenRc6.commit });
    } else {
      if (repository.frozenRc6Tree !== policy.frozenRc6.tree) {
        violations.push({
          code: "RC6_TREE_MISMATCH",
          expected: policy.frozenRc6.tree,
          actual: repository.frozenRc6Tree,
        });
      }
      if (
        repository.frozenRc6Parents.length !== 1
        || repository.frozenRc6Parents[0] !== policy.frozenRc5.commit
      ) {
        violations.push({
          code: "RC6_PARENT_COMMIT_MISMATCH",
          expected: [policy.frozenRc5.commit],
          actual: repository.frozenRc6Parents,
        });
      }
    }
    if (!repository.frozenRc7Exists) {
      violations.push({ code: "RC7_COMMIT_MISSING", expected: policy.frozenRc7.commit });
    } else {
      if (repository.frozenRc7Tree !== policy.frozenRc7.tree) {
        violations.push({
          code: "RC7_TREE_MISMATCH",
          expected: policy.frozenRc7.tree,
          actual: repository.frozenRc7Tree,
        });
      }
      if (
        repository.frozenRc7Parents.length !== 1
        || repository.frozenRc7Parents[0] !== policy.frozenRc6.commit
      ) {
        violations.push({
          code: "RC7_PARENT_COMMIT_MISMATCH",
          expected: [policy.frozenRc6.commit],
          actual: repository.frozenRc7Parents,
        });
      }
    }
    if (!repository.frozenRc8Exists) {
      violations.push({ code: "RC8_COMMIT_MISSING", expected: policy.frozenRc8.commit });
    } else {
      if (repository.frozenRc8Tree !== policy.frozenRc8.tree) {
        violations.push({
          code: "RC8_TREE_MISMATCH",
          expected: policy.frozenRc8.tree,
          actual: repository.frozenRc8Tree,
        });
      }
      if (
        repository.frozenRc8Parents.length !== 1
        || repository.frozenRc8Parents[0] !== policy.frozenRc7.commit
      ) {
        violations.push({
          code: "RC8_PARENT_COMMIT_MISMATCH",
          expected: [policy.frozenRc7.commit],
          actual: repository.frozenRc8Parents,
        });
      }
    }
    if (!repository.frozenRc9Exists) {
      violations.push({ code: "RC9_COMMIT_MISSING", expected: policy.frozenRc9.commit });
    } else {
      if (repository.frozenRc9Tree !== policy.frozenRc9.tree) {
        violations.push({
          code: "RC9_TREE_MISMATCH",
          expected: policy.frozenRc9.tree,
          actual: repository.frozenRc9Tree,
        });
      }
      if (
        repository.frozenRc9Parents.length !== 1
        || repository.frozenRc9Parents[0] !== policy.frozenRc8.commit
      ) {
        violations.push({
          code: "RC9_PARENT_COMMIT_MISMATCH",
          expected: [policy.frozenRc8.commit],
          actual: repository.frozenRc9Parents,
        });
      }
    }
    if (!repository.frozenRc10Exists) {
      violations.push({ code: "RC10_COMMIT_MISSING", expected: policy.frozenRc10.commit });
    } else {
      if (repository.frozenRc10Tree !== policy.frozenRc10.tree) {
        violations.push({
          code: "RC10_TREE_MISMATCH",
          expected: policy.frozenRc10.tree,
          actual: repository.frozenRc10Tree,
        });
      }
      if (
        repository.frozenRc10Parents.length !== 1
        || repository.frozenRc10Parents[0] !== policy.frozenRc9.commit
      ) {
        violations.push({
          code: "RC10_PARENT_COMMIT_MISMATCH",
          expected: [policy.frozenRc9.commit],
          actual: repository.frozenRc10Parents,
        });
      }
    }
    if (!repository.frozenRc11Exists) {
      violations.push({ code: "RC11_COMMIT_MISSING", expected: policy.frozenRc11.commit });
    } else {
      if (repository.frozenRc11Tree !== policy.frozenRc11.tree) {
        violations.push({
          code: "RC11_TREE_MISMATCH",
          expected: policy.frozenRc11.tree,
          actual: repository.frozenRc11Tree,
        });
      }
      if (
        repository.frozenRc11Parents.length !== 1
        || repository.frozenRc11Parents[0] !== policy.frozenRc10.commit
      ) {
        violations.push({
          code: "RC11_PARENT_COMMIT_MISMATCH",
          expected: [policy.frozenRc10.commit],
          actual: repository.frozenRc11Parents,
        });
      }
    }
    if (!repository.frozenRc12Exists) {
      violations.push({ code: "RC12_COMMIT_MISSING", expected: policy.frozenRc12.commit });
    } else {
      if (repository.frozenRc12Tree !== policy.frozenRc12.tree) {
        violations.push({
          code: "RC12_TREE_MISMATCH",
          expected: policy.frozenRc12.tree,
          actual: repository.frozenRc12Tree,
        });
      }
      if (
        repository.frozenRc12Parents.length !== 1
        || repository.frozenRc12Parents[0] !== policy.frozenRc12.parent
        || policy.frozenRc12.parent !== policy.frozenRc11.commit
      ) {
        violations.push({
          code: "RC12_PARENT_COMMIT_MISMATCH",
          expected: [policy.frozenRc11.commit],
          actual: repository.frozenRc12Parents,
        });
      }
    }
    if (!repository.frozenRc13Exists) {
      violations.push({ code: "RC13_COMMIT_MISSING", expected: policy.frozenRc13.commit });
    } else {
      if (repository.frozenRc13Tree !== policy.frozenRc13.tree) {
        violations.push({
          code: "RC13_TREE_MISMATCH",
          expected: policy.frozenRc13.tree,
          actual: repository.frozenRc13Tree,
        });
      }
      if (
        repository.frozenRc13Parents.length !== 1
        || repository.frozenRc13Parents[0] !== policy.frozenRc13.parent
        || policy.frozenRc13.parent !== policy.frozenRc12.commit
      ) {
        violations.push({
          code: "RC13_PARENT_COMMIT_MISMATCH",
          expected: [policy.frozenRc12.commit],
          actual: repository.frozenRc13Parents,
        });
      }
    }
    if (!repository.frozenRc14Exists) {
      violations.push({ code: "RC14_COMMIT_MISSING", expected: policy.frozenRc14.commit });
    } else {
      if (repository.frozenRc14Tree !== policy.frozenRc14.tree) {
        violations.push({
          code: "RC14_TREE_MISMATCH",
          expected: policy.frozenRc14.tree,
          actual: repository.frozenRc14Tree,
        });
      }
      if (
        repository.frozenRc14Parents.length !== 1
        || repository.frozenRc14Parents[0] !== policy.frozenRc14.parent
        || policy.frozenRc14.parent !== policy.frozenRc13.commit
      ) {
        violations.push({
          code: "RC14_PARENT_COMMIT_MISMATCH",
          expected: [policy.frozenRc13.commit],
          actual: repository.frozenRc14Parents,
        });
      }
    }
    if (!repository.frozenRc15Exists) {
      violations.push({ code: "RC15_COMMIT_MISSING", expected: policy.frozenRc15.commit });
    } else {
      if (repository.frozenRc15Tree !== policy.frozenRc15.tree) {
        violations.push({
          code: "RC15_TREE_MISMATCH",
          expected: policy.frozenRc15.tree,
          actual: repository.frozenRc15Tree,
        });
      }
      if (
        repository.frozenRc15Parents.length !== 1
        || repository.frozenRc15Parents[0] !== policy.frozenRc15.parent
        || policy.frozenRc15.parent !== policy.frozenRc14.commit
      ) {
        violations.push({
          code: "RC15_PARENT_COMMIT_MISMATCH",
          expected: [policy.frozenRc14.commit],
          actual: repository.frozenRc15Parents,
        });
      }
    }
    if (!repository.frozenRc16Exists) {
      violations.push({ code: "RC16_COMMIT_MISSING", expected: policy.frozenRc16.commit });
    } else {
      if (repository.frozenRc16Tree !== policy.frozenRc16.tree) {
        violations.push({
          code: "RC16_TREE_MISMATCH",
          expected: policy.frozenRc16.tree,
          actual: repository.frozenRc16Tree,
        });
      }
      if (
        repository.frozenRc16Parents.length !== 1
        || repository.frozenRc16Parents[0] !== policy.frozenRc16.parent
        || policy.frozenRc16.parent !== policy.frozenRc15.commit
      ) {
        violations.push({
          code: "RC16_PARENT_COMMIT_MISMATCH",
          expected: [policy.frozenRc15.commit],
          actual: repository.frozenRc16Parents,
        });
      }
    }
    if (!repository.frozenRc17Exists) {
      violations.push({ code: "RC17_COMMIT_MISSING", expected: policy.frozenRc17.commit });
    } else {
      if (repository.frozenRc17Tree !== policy.frozenRc17.tree) {
        violations.push({
          code: "RC17_TREE_MISMATCH",
          expected: policy.frozenRc17.tree,
          actual: repository.frozenRc17Tree,
        });
      }
      if (
        repository.frozenRc17Parents.length !== 1
        || repository.frozenRc17Parents[0] !== policy.frozenRc17.parent
        || policy.frozenRc17.parent !== policy.frozenRc16.commit
      ) {
        violations.push({
          code: "RC17_PARENT_COMMIT_MISMATCH",
          expected: [policy.frozenRc16.commit],
          actual: repository.frozenRc17Parents,
        });
      }
    }
    if (!repository.frozenRc18Exists) {
      violations.push({ code: "RC18_COMMIT_MISSING", expected: policy.frozenRc18.commit });
    } else {
      if (repository.frozenRc18Tree !== policy.frozenRc18.tree) {
        violations.push({
          code: "RC18_TREE_MISMATCH",
          expected: policy.frozenRc18.tree,
          actual: repository.frozenRc18Tree,
        });
      }
      if (
        repository.frozenRc18Parents.length !== 1
        || repository.frozenRc18Parents[0] !== policy.frozenRc18.parent
        || policy.frozenRc18.parent !== policy.frozenRc17.commit
      ) {
        violations.push({
          code: "RC18_PARENT_COMMIT_MISMATCH",
          expected: [policy.frozenRc17.commit],
          actual: repository.frozenRc18Parents,
        });
      }
    }
    if (!repository.frozenRc20Exists) {
      violations.push({ code: "RC20_COMMIT_MISSING", expected: policy.frozenRc20.commit });
    } else {
      if (repository.frozenRc20Tree !== policy.frozenRc20.tree) {
        violations.push({
          code: "RC20_TREE_MISMATCH",
          expected: policy.frozenRc20.tree,
          actual: repository.frozenRc20Tree,
        });
      }
      if (
        repository.frozenRc20Parents.length !== 1
        || repository.frozenRc20Parents[0] !== policy.frozenRc20.parent
        || policy.frozenRc20.parent !== policy.frozenRc18.commit
      ) {
        violations.push({
          code: "RC20_PARENT_COMMIT_MISMATCH",
          expected: [policy.frozenRc18.commit],
          actual: repository.frozenRc20Parents,
        });
      }
    }
    if (!repository.frozenRc21Exists) {
      violations.push({ code: "RC21_COMMIT_MISSING", expected: policy.frozenRc21.commit });
    } else {
      if (repository.frozenRc21Tree !== policy.frozenRc21.tree) {
        violations.push({
          code: "RC21_TREE_MISMATCH",
          expected: policy.frozenRc21.tree,
          actual: repository.frozenRc21Tree,
        });
      }
      if (
        repository.frozenRc21Parents.length !== 1
        || repository.frozenRc21Parents[0] !== policy.frozenRc21.parent
        || policy.frozenRc21.parent !== policy.frozenRc20.commit
      ) {
        violations.push({
          code: "RC21_PARENT_COMMIT_MISMATCH",
          expected: [policy.frozenRc20.commit],
          actual: repository.frozenRc21Parents,
        });
      }
    }
    if (!repository.frozenRc22Exists) {
      violations.push({ code: "RC22_COMMIT_MISSING", expected: policy.frozenRc22.commit });
    } else {
      if (repository.frozenRc22Tree !== policy.frozenRc22.tree) {
        violations.push({
          code: "RC22_TREE_MISMATCH",
          expected: policy.frozenRc22.tree,
          actual: repository.frozenRc22Tree,
        });
      }
      if (
        repository.frozenRc22Parents.length !== 1
        || repository.frozenRc22Parents[0] !== policy.frozenRc22.parent
        || policy.frozenRc22.parent !== policy.frozenRc21.commit
      ) {
        violations.push({
          code: "RC22_PARENT_COMMIT_MISMATCH",
          expected: [policy.frozenRc21.commit],
          actual: repository.frozenRc22Parents,
        });
      }
    }
    if (!repository.frozenRc23Exists) {
      violations.push({ code: "RC23_COMMIT_MISSING", expected: policy.frozenRc23.commit });
    } else {
      if (repository.frozenRc23Tree !== policy.frozenRc23.tree) {
        violations.push({
          code: "RC23_TREE_MISMATCH",
          expected: policy.frozenRc23.tree,
          actual: repository.frozenRc23Tree,
        });
      }
      if (
        repository.frozenRc23Parents.length !== 1
        || repository.frozenRc23Parents[0] !== policy.frozenRc23.parent
        || policy.frozenRc23.parent !== policy.frozenRc22.commit
      ) {
        violations.push({
          code: "RC23_PARENT_COMMIT_MISMATCH",
          expected: [policy.frozenRc22.commit],
          actual: repository.frozenRc23Parents,
        });
      }
    }
    if (!repository.frozenRc24Exists) {
      violations.push({ code: "RC24_COMMIT_MISSING", expected: policy.frozenRc24.commit });
    } else {
      if (repository.frozenRc24Tree !== policy.frozenRc24.tree) {
        violations.push({
          code: "RC24_TREE_MISMATCH",
          expected: policy.frozenRc24.tree,
          actual: repository.frozenRc24Tree,
        });
      }
      if (
        repository.frozenRc24Parents.length !== 1
        || repository.frozenRc24Parents[0] !== policy.frozenRc24.parent
        || policy.frozenRc24.parent !== policy.frozenRc23.commit
      ) {
        violations.push({
          code: "RC24_PARENT_COMMIT_MISMATCH",
          expected: [policy.frozenRc23.commit],
          actual: repository.frozenRc24Parents,
        });
      }
    }
    if (!repository.frozenRc25Exists) {
      violations.push({ code: "RC25_COMMIT_MISSING", expected: policy.frozenRc25.commit });
    } else {
      if (repository.frozenRc25Tree !== policy.frozenRc25.tree) {
        violations.push({
          code: "RC25_TREE_MISMATCH",
          expected: policy.frozenRc25.tree,
          actual: repository.frozenRc25Tree,
        });
      }
      if (
        repository.frozenRc25Parents.length !== 1
        || repository.frozenRc25Parents[0] !== policy.frozenRc25.parent
        || policy.frozenRc25.parent !== policy.frozenRc24.commit
      ) {
        violations.push({
          code: "RC25_PARENT_COMMIT_MISMATCH",
          expected: [policy.frozenRc24.commit],
          actual: repository.frozenRc25Parents,
        });
      }
    }
    if (!repository.frozenRc26Exists) {
      violations.push({ code: "RC26_COMMIT_MISSING", expected: policy.frozenRc26.commit });
    } else {
      if (repository.frozenRc26Tree !== policy.frozenRc26.tree) {
        violations.push({
          code: "RC26_TREE_MISMATCH",
          expected: policy.frozenRc26.tree,
          actual: repository.frozenRc26Tree,
        });
      }
      if (
        repository.frozenRc26Parents.length !== 1
        || repository.frozenRc26Parents[0] !== policy.frozenRc26.parent
        || policy.frozenRc26.parent !== policy.frozenRc25.commit
      ) {
        violations.push({
          code: "RC26_PARENT_COMMIT_MISMATCH",
          expected: [policy.frozenRc25.commit],
          actual: repository.frozenRc26Parents,
        });
      }
    }
    if (!repository.frozenRc27Exists) {
      violations.push({ code: "RC27_COMMIT_MISSING", expected: policy.frozenRc27.commit });
    } else {
      if (repository.frozenRc27Tree !== policy.frozenRc27.tree) {
        violations.push({
          code: "RC27_TREE_MISMATCH",
          expected: policy.frozenRc27.tree,
          actual: repository.frozenRc27Tree,
        });
      }
      if (
        repository.frozenRc27Parents.length !== 1
        || repository.frozenRc27Parents[0] !== policy.frozenRc27.parent
        || policy.frozenRc27.parent !== policy.frozenRc26.commit
      ) {
        violations.push({
          code: "RC27_PARENT_COMMIT_MISMATCH",
          expected: [policy.frozenRc26.commit],
          actual: repository.frozenRc27Parents,
        });
      }
    }
    if (!repository.frozenRc28Exists) {
      violations.push({ code: "RC28_COMMIT_MISSING", expected: policy.frozenRc28.commit });
    } else {
      if (repository.frozenRc28Tree !== policy.frozenRc28.tree) {
        violations.push({
          code: "RC28_TREE_MISMATCH",
          expected: policy.frozenRc28.tree,
          actual: repository.frozenRc28Tree,
        });
      }
      if (
        repository.frozenRc28Parents.length !== 1
        || repository.frozenRc28Parents[0] !== policy.frozenRc28.parent
        || policy.frozenRc28.parent !== policy.frozenRc27.commit
      ) {
        violations.push({
          code: "RC28_PARENT_COMMIT_MISMATCH",
          expected: [policy.frozenRc27.commit],
          actual: repository.frozenRc28Parents,
        });
      }
    }
    if (!repository.frozenRc29Exists) {
      violations.push({ code: "RC29_COMMIT_MISSING", expected: policy.frozenRc29.commit });
    } else {
      if (repository.frozenRc29Tree !== policy.frozenRc29.tree) {
        violations.push({
          code: "RC29_TREE_MISMATCH",
          expected: policy.frozenRc29.tree,
          actual: repository.frozenRc29Tree,
        });
      }
      if (
        repository.frozenRc29Parents.length !== 1
        || repository.frozenRc29Parents[0] !== policy.frozenRc29.parent
        || policy.frozenRc29.parent !== policy.frozenRc28.commit
      ) {
        violations.push({
          code: "RC29_PARENT_COMMIT_MISMATCH",
          expected: [policy.frozenRc28.commit],
          actual: repository.frozenRc29Parents,
        });
      }
    }
    if (!repository.frozenRc30Exists) {
      violations.push({ code: "RC30_COMMIT_MISSING", expected: policy.frozenRc30.commit });
    } else {
      if (repository.frozenRc30Tree !== policy.frozenRc30.tree) {
        violations.push({
          code: "RC30_TREE_MISMATCH",
          expected: policy.frozenRc30.tree,
          actual: repository.frozenRc30Tree,
        });
      }
      if (
        repository.frozenRc30Parents.length !== 1
        || repository.frozenRc30Parents[0] !== policy.frozenRc30.parent
        || policy.frozenRc30.parent !== policy.frozenRc29.commit
      ) {
        violations.push({
          code: "RC30_PARENT_COMMIT_MISMATCH",
          expected: [policy.frozenRc29.commit],
          actual: repository.frozenRc30Parents,
        });
      }
    }
    if (!repository.frozenRc31Exists) {
      violations.push({ code: "RC31_COMMIT_MISSING", expected: policy.frozenRc31.commit });
    } else {
      if (repository.frozenRc31Tree !== policy.frozenRc31.tree) {
        violations.push({
          code: "RC31_TREE_MISMATCH",
          expected: policy.frozenRc31.tree,
          actual: repository.frozenRc31Tree,
        });
      }
      if (
        repository.frozenRc31Parents.length !== 1
        || repository.frozenRc31Parents[0] !== policy.frozenRc31.parent
        || policy.frozenRc31.parent !== policy.frozenRc30.commit
      ) {
        violations.push({
          code: "RC31_PARENT_COMMIT_MISMATCH",
          expected: [policy.frozenRc30.commit],
          actual: repository.frozenRc31Parents,
        });
      }
    }
    if (!repository.frozenRc32Exists) {
      violations.push({ code: "RC32_COMMIT_MISSING", expected: policy.frozenRc32.commit });
    } else {
      if (repository.frozenRc32Tree !== policy.frozenRc32.tree) {
        violations.push({
          code: "RC32_TREE_MISMATCH",
          expected: policy.frozenRc32.tree,
          actual: repository.frozenRc32Tree,
        });
      }
      if (
        repository.frozenRc32Parents.length !== 1
        || repository.frozenRc32Parents[0] !== policy.frozenRc32.parent
        || policy.frozenRc32.parent !== policy.frozenRc31.commit
      ) {
        violations.push({
          code: "RC32_PARENT_COMMIT_MISMATCH",
          expected: [policy.frozenRc31.commit],
          actual: repository.frozenRc32Parents,
        });
      }
    }
    if (!repository.frozenRc33Exists) {
      violations.push({ code: "RC33_COMMIT_MISSING", expected: policy.frozenRc33.commit });
    } else {
      if (repository.frozenRc33Tree !== policy.frozenRc33.tree) {
        violations.push({
          code: "RC33_TREE_MISMATCH",
          expected: policy.frozenRc33.tree,
          actual: repository.frozenRc33Tree,
        });
      }
      if (
        repository.frozenRc33Parents.length !== 1
        || repository.frozenRc33Parents[0] !== policy.frozenRc33.parent
        || policy.frozenRc33.parent !== policy.frozenRc32.commit
      ) {
        violations.push({
          code: "RC33_PARENT_COMMIT_MISMATCH",
          expected: [policy.frozenRc32.commit],
          actual: repository.frozenRc33Parents,
        });
      }
    }
    if (!repository.frozenRc34Exists) {
      violations.push({ code: "RC34_COMMIT_MISSING", expected: policy.frozenRc34.commit });
    } else {
      if (repository.frozenRc34Tree !== policy.frozenRc34.tree) {
        violations.push({
          code: "RC34_TREE_MISMATCH",
          expected: policy.frozenRc34.tree,
          actual: repository.frozenRc34Tree,
        });
      }
      if (
        repository.frozenRc34Parents.length !== 1
        || repository.frozenRc34Parents[0] !== policy.frozenRc34.parent
        || policy.frozenRc34.parent !== policy.frozenRc33.commit
      ) {
        violations.push({
          code: "RC34_PARENT_COMMIT_MISMATCH",
          expected: [policy.frozenRc33.commit],
          actual: repository.frozenRc34Parents,
        });
      }
    }
    if (!repository.frozenRc35Exists) {
      violations.push({ code: "RC35_COMMIT_MISSING", expected: policy.frozenRc35.commit });
    } else {
      if (repository.frozenRc35Tree !== policy.frozenRc35.tree) {
        violations.push({
          code: "RC35_TREE_MISMATCH",
          expected: policy.frozenRc35.tree,
          actual: repository.frozenRc35Tree,
        });
      }
      if (
        repository.frozenRc35Parents.length !== 1
        || repository.frozenRc35Parents[0] !== policy.frozenRc35.parent
        || policy.frozenRc35.parent !== policy.frozenRc34.commit
      ) {
        violations.push({
          code: "RC35_PARENT_COMMIT_MISMATCH",
          expected: [policy.frozenRc34.commit],
          actual: repository.frozenRc35Parents,
        });
      }
    }
    if (!repository.frozenRc36Exists) {
      violations.push({ code: "RC36_COMMIT_MISSING", expected: policy.frozenRc36.commit });
    } else {
      if (repository.frozenRc36Tree !== policy.frozenRc36.tree) {
        violations.push({
          code: "RC36_TREE_MISMATCH",
          expected: policy.frozenRc36.tree,
          actual: repository.frozenRc36Tree,
        });
      }
      if (
        repository.frozenRc36Parents.length !== 1
        || repository.frozenRc36Parents[0] !== policy.frozenRc35.commit
      ) {
        violations.push({
          code: "RC36_PARENT_COMMIT_MISMATCH",
          expected: [policy.frozenRc35.commit],
          actual: repository.frozenRc36Parents,
        });
      }
      if (policy.frozenRc36.parent !== policy.frozenRc35.commit) {
        violations.push({
          code: "RC36_PARENT_POLICY_MISMATCH",
          expected: policy.frozenRc35.commit,
          actual: policy.frozenRc36.parent,
        });
      }
    }
    if (!repository.frozenRc37Exists) {
      violations.push({ code: "RC37_COMMIT_MISSING", expected: policy.frozenRc37.commit });
    } else {
      if (repository.frozenRc37Tree !== policy.frozenRc37.tree) {
        violations.push({
          code: "RC37_TREE_MISMATCH",
          expected: policy.frozenRc37.tree,
          actual: repository.frozenRc37Tree,
        });
      }
      if (
        repository.frozenRc37Parents.length !== 1
        || repository.frozenRc37Parents[0] !== policy.frozenRc36.commit
      ) {
        violations.push({
          code: "RC37_PARENT_COMMIT_MISMATCH",
          expected: [policy.frozenRc36.commit],
          actual: repository.frozenRc37Parents,
        });
      }
      if (policy.frozenRc37.parent !== policy.frozenRc36.commit) {
        violations.push({
          code: "RC37_PARENT_POLICY_MISMATCH",
          expected: policy.frozenRc36.commit,
          actual: policy.frozenRc37.parent,
        });
      }
    }
    if (!repository.frozenRc38Exists) {
      violations.push({ code: "RC38_COMMIT_MISSING", expected: policy.frozenRc38.commit });
    } else {
      if (repository.frozenRc38Tree !== policy.frozenRc38.tree) {
        violations.push({
          code: "RC38_TREE_MISMATCH",
          expected: policy.frozenRc38.tree,
          actual: repository.frozenRc38Tree,
        });
      }
      if (
        repository.frozenRc38Parents.length !== 1
        || repository.frozenRc38Parents[0] !== policy.frozenRc37.commit
      ) {
        violations.push({
          code: "RC38_PARENT_COMMIT_MISMATCH",
          expected: [policy.frozenRc37.commit],
          actual: repository.frozenRc38Parents,
        });
      }
      if (policy.frozenRc38.parent !== policy.frozenRc37.commit) {
        violations.push({
          code: "RC38_PARENT_POLICY_MISMATCH",
          expected: policy.frozenRc37.commit,
          actual: policy.frozenRc38.parent,
        });
      }
    }
    if (!repository.frozenRc39Exists) {
      violations.push({ code: "RC39_COMMIT_MISSING", expected: policy.frozenRc39.commit });
    } else {
      if (repository.frozenRc39Tree !== policy.frozenRc39.tree) {
        violations.push({
          code: "RC39_TREE_MISMATCH",
          expected: policy.frozenRc39.tree,
          actual: repository.frozenRc39Tree,
        });
      }
      if (
        repository.frozenRc39Parents.length !== 1
        || repository.frozenRc39Parents[0] !== policy.frozenRc38.commit
      ) {
        violations.push({
          code: "RC39_PARENT_COMMIT_MISMATCH",
          expected: [policy.frozenRc38.commit],
          actual: repository.frozenRc39Parents,
        });
      }
      if (policy.frozenRc39.parent !== policy.frozenRc38.commit) {
        violations.push({
          code: "RC39_PARENT_POLICY_MISMATCH",
          expected: policy.frozenRc38.commit,
          actual: policy.frozenRc39.parent,
        });
      }
    }
    if (!repository.frozenRc40Exists) {
      violations.push({ code: "RC40_COMMIT_MISSING", expected: policy.frozenRc40.commit });
    } else {
      if (repository.frozenRc40Tree !== policy.frozenRc40.tree) {
        violations.push({
          code: "RC40_TREE_MISMATCH",
          expected: policy.frozenRc40.tree,
          actual: repository.frozenRc40Tree,
        });
      }
      if (
        repository.frozenRc40Parents.length !== 1
        || repository.frozenRc40Parents[0] !== policy.frozenRc39.commit
      ) {
        violations.push({
          code: "RC40_PARENT_COMMIT_MISMATCH",
          expected: [policy.frozenRc39.commit],
          actual: repository.frozenRc40Parents,
        });
      }
      if (policy.frozenRc40.parent !== policy.frozenRc39.commit) {
        violations.push({
          code: "RC40_PARENT_POLICY_MISMATCH",
          expected: policy.frozenRc39.commit,
          actual: policy.frozenRc40.parent,
        });
      }
    }
    if (!repository.frozenRc41Exists) {
      violations.push({ code: "RC41_COMMIT_MISSING", expected: policy.frozenRc41.commit });
    } else {
      if (repository.frozenRc41Tree !== policy.frozenRc41.tree) {
        violations.push({
          code: "RC41_TREE_MISMATCH",
          expected: policy.frozenRc41.tree,
          actual: repository.frozenRc41Tree,
        });
      }
      if (
        repository.frozenRc41Parents.length !== 1
        || repository.frozenRc41Parents[0] !== policy.frozenRc40.commit
      ) {
        violations.push({
          code: "RC41_PARENT_COMMIT_MISMATCH",
          expected: [policy.frozenRc40.commit],
          actual: repository.frozenRc41Parents,
        });
      }
      if (policy.frozenRc41.parent !== policy.frozenRc40.commit) {
        violations.push({
          code: "RC41_PARENT_POLICY_MISMATCH",
          expected: policy.frozenRc40.commit,
          actual: policy.frozenRc41.parent,
        });
      }
    }
    if (!repository.frozenRc42Exists) {
      violations.push({ code: "RC42_COMMIT_MISSING", expected: policy.frozenRc42.commit });
    } else {
      if (repository.frozenRc42Tree !== policy.frozenRc42.tree) {
        violations.push({
          code: "RC42_TREE_MISMATCH",
          expected: policy.frozenRc42.tree,
          actual: repository.frozenRc42Tree,
        });
      }
      if (
        repository.frozenRc42Parents.length !== 1
        || repository.frozenRc42Parents[0] !== policy.frozenRc41.commit
      ) {
        violations.push({
          code: "RC42_PARENT_COMMIT_MISMATCH",
          expected: [policy.frozenRc41.commit],
          actual: repository.frozenRc42Parents,
        });
      }
      if (policy.frozenRc42.parent !== policy.frozenRc41.commit) {
        violations.push({
          code: "RC42_PARENT_POLICY_MISMATCH",
          expected: policy.frozenRc41.commit,
          actual: policy.frozenRc42.parent,
        });
      }
    }
    if (policy.stage === "pre-candidate") {
      if (repository.head !== policy.frozenRc42.commit) {
        violations.push({
          code: "RC42_PRE_CANDIDATE_HEAD_MISMATCH",
          expected: policy.frozenRc42.commit,
          actual: repository.head,
        });
      }
    } else if (repository.headParents[0] !== policy.frozenRc42.commit) {
      violations.push({
        code: "RC43_PARENT_COMMIT_MISMATCH",
        expected: policy.frozenRc42.commit,
        actual: repository.headParents[0],
      });
    }
  }

  if (violations.length === 0) {
    const actualTagNames = repository.tags.map(({ name }) => name);
    if (actualTagNames.includes(FROZEN_RC12_TAG)) {
      violations.push({
        code: "RC12_TAG_REF_FORBIDDEN",
        tag: FROZEN_RC12_TAG,
        candidateMirrorTagObject: policy.frozenRc12.candidateMirrorTagObject,
      });
    }
    if (actualTagNames.includes(FROZEN_RC13_TAG)) {
      violations.push({
        code: "RC13_TAG_REF_FORBIDDEN",
        tag: FROZEN_RC13_TAG,
        candidateMirrorTagObject: policy.frozenRc13.candidateMirrorTagObject,
      });
    }
    if (actualTagNames.includes(FROZEN_RC20_TAG)) {
      violations.push({
        code: "RC20_TAG_REF_FORBIDDEN",
        tag: FROZEN_RC20_TAG,
        candidateMirrorTagObject: policy.frozenRc20.candidateMirrorTagObject,
      });
    }
    if (actualTagNames.includes(FROZEN_RC24_TAG)) {
      violations.push({
        code: "RC24_TAG_REF_FORBIDDEN",
        tag: FROZEN_RC24_TAG,
      });
    }
    if (actualTagNames.includes(FROZEN_RC28_TAG)) {
      violations.push({
        code: "RC28_TAG_REF_FORBIDDEN",
        tag: FROZEN_RC28_TAG,
        candidateMirrorTagObject: policy.frozenRc28.candidateMirrorTagObject,
      });
    }
    if (actualTagNames.includes(FROZEN_RC29_TAG)) {
      violations.push({
        code: "RC29_TAG_REF_FORBIDDEN",
        tag: FROZEN_RC29_TAG,
      });
    }
    if (actualTagNames.includes(FROZEN_RC30_TAG)) {
      violations.push({
        code: "RC30_TAG_REF_FORBIDDEN",
        tag: FROZEN_RC30_TAG,
        candidateMirrorTagObject: policy.frozenRc30.candidateMirrorTagObject,
      });
    }
    if (actualTagNames.includes(FROZEN_RC33_TAG)) {
      violations.push({
        code: "RC33_TAG_REF_FORBIDDEN",
        tag: FROZEN_RC33_TAG,
        candidateMirrorTagObject: policy.frozenRc33.candidateMirrorTagObject,
      });
    }
    if (actualTagNames.includes(FROZEN_RC34_TAG)) {
      violations.push({
        code: "RC34_TAG_REF_FORBIDDEN",
        tag: FROZEN_RC34_TAG,
        candidateMirrorTagObject: policy.frozenRc34.candidateMirrorTagObject,
      });
    }
    if (actualTagNames.includes(FROZEN_RC35_TAG)) {
      violations.push({
        code: "RC35_TAG_REF_FORBIDDEN",
        tag: FROZEN_RC35_TAG,
      });
    }
    if (actualTagNames.includes(FROZEN_RC36_TAG)) {
      violations.push({
        code: "RC36_TAG_REF_FORBIDDEN",
        tag: FROZEN_RC36_TAG,
      });
    }
    if (actualTagNames.includes(FROZEN_RC37_TAG)) {
      violations.push({
        code: "RC37_TAG_REF_FORBIDDEN",
        tag: FROZEN_RC37_TAG,
      });
    }
    if (actualTagNames.includes(FROZEN_RC38_TAG)) {
      violations.push({
        code: "RC38_TAG_REF_FORBIDDEN",
        tag: FROZEN_RC38_TAG,
      });
    }
    if (actualTagNames.includes(FROZEN_RC39_TAG)) {
      violations.push({
        code: "RC39_TAG_REF_FORBIDDEN",
        tag: FROZEN_RC39_TAG,
      });
    }
    if (actualTagNames.includes(FROZEN_RC40_TAG)) {
      violations.push({
        code: "RC40_TAG_REF_FORBIDDEN",
        tag: FROZEN_RC40_TAG,
      });
    }
    if (actualTagNames.includes(FROZEN_RC41_TAG)) {
      violations.push({
        code: "RC41_TAG_REF_FORBIDDEN",
        tag: FROZEN_RC41_TAG,
      });
    }
    if (actualTagNames.includes(FROZEN_RC42_TAG)) {
      violations.push({
        code: "RC42_TAG_REF_FORBIDDEN",
        tag: FROZEN_RC42_TAG,
      });
    }
    const missingTagNames = policy.expectedTags.filter((name) => !actualTagNames.includes(name));
    const unexpectedTagNames = actualTagNames.filter((name) => !policy.expectedTags.includes(name));
    const expectedCurrentCandidateTag = policy.stage === "candidate-sealed"
      ? policy.expectedTags.at(-1)
      : "";
    if (
      violations.length === 0
      && (
        actualTagNames.length !== policy.expectedTags.length
        || actualTagNames.some((name, index) => name !== policy.expectedTags[index])
      )
    ) {
      if (
        missingTagNames.length === 1
        && missingTagNames[0] === FROZEN_RC11_TAG
        && unexpectedTagNames.length === 0
      ) {
        violations.push({ code: "RC11_TAG_MISSING", expected: FROZEN_RC11_TAG });
      } else if (
        missingTagNames.length === 1
        && missingTagNames[0] === FROZEN_RC21_TAG
        && unexpectedTagNames.length === 0
      ) {
        violations.push({ code: "RC21_TAG_MISSING", expected: FROZEN_RC21_TAG });
      } else if (
        missingTagNames.length === 1
        && missingTagNames[0] === FROZEN_RC22_TAG
        && unexpectedTagNames.length === 0
      ) {
        violations.push({ code: "RC22_TAG_MISSING", expected: FROZEN_RC22_TAG });
      } else if (
        missingTagNames.length === 1
        && missingTagNames[0] === FROZEN_RC23_TAG
        && unexpectedTagNames.length === 0
      ) {
        violations.push({ code: "RC23_TAG_MISSING", expected: FROZEN_RC23_TAG });
      } else if (
        missingTagNames.length === 1
        && missingTagNames[0] === FROZEN_RC25_TAG
        && unexpectedTagNames.length === 0
      ) {
        violations.push({ code: "RC25_TAG_MISSING", expected: FROZEN_RC25_TAG });
      } else if (
        missingTagNames.length === 1
        && missingTagNames[0] === FROZEN_RC26_TAG
        && unexpectedTagNames.length === 0
      ) {
        violations.push({ code: "RC26_TAG_MISSING", expected: FROZEN_RC26_TAG });
      } else if (
        missingTagNames.length === 1
        && missingTagNames[0] === FROZEN_RC27_TAG
        && unexpectedTagNames.length === 0
      ) {
        violations.push({ code: "RC27_TAG_MISSING", expected: FROZEN_RC27_TAG });
      } else if (
        missingTagNames.length === 1
        && missingTagNames[0] === FROZEN_RC31_TAG
        && unexpectedTagNames.length === 0
      ) {
        violations.push({ code: "RC31_TAG_MISSING", expected: FROZEN_RC31_TAG });
      } else if (
        missingTagNames.length === 1
        && missingTagNames[0] === FROZEN_RC32_TAG
        && unexpectedTagNames.length === 0
      ) {
        violations.push({ code: "RC32_TAG_MISSING", expected: FROZEN_RC32_TAG });
      } else if (
        policy.stage === "candidate-sealed"
        && missingTagNames.length === 1
        && missingTagNames[0] === expectedCurrentCandidateTag
        && unexpectedTagNames.length === 0
      ) {
        violations.push({ code: "RC43_TAG_MISSING", expected: expectedCurrentCandidateTag });
      } else {
        const mismatchCode = policy.stage.startsWith("candidate-")
          ? "RC43_TAG_SET_MISMATCH"
          : unexpectedTagNames.includes(CANDIDATE_TAGS.at(-1))
            ? "RC43_PRE_CANDIDATE_TAG_SET_MISMATCH"
            : "TAG_SET_MISMATCH";
        violations.push({
          code: mismatchCode,
          expected: policy.expectedTags,
          actual: actualTagNames,
        });
      }
    } else if (violations.length === 0) {
      for (const tag of repository.tags) {
        if (tag.objectType !== "tag") {
          violations.push({
            code: tag.name === expectedCurrentCandidateTag
              ? "RC43_TAG_NOT_ANNOTATED"
              : tag.name === FROZEN_RC11_TAG
                ? "RC11_TAG_NOT_ANNOTATED"
                : tag.name === FROZEN_RC14_TAG
                  ? "RC14_TAG_NOT_ANNOTATED"
                  : tag.name === FROZEN_RC15_TAG
                    ? "RC15_TAG_NOT_ANNOTATED"
                    : tag.name === FROZEN_RC16_TAG
                      ? "RC16_TAG_NOT_ANNOTATED"
                      : tag.name === FROZEN_RC17_TAG
                        ? "RC17_TAG_NOT_ANNOTATED"
                        : tag.name === FROZEN_RC18_TAG
                          ? "RC18_TAG_NOT_ANNOTATED"
                          : tag.name === FROZEN_RC21_TAG
                            ? "RC21_TAG_NOT_ANNOTATED"
                            : tag.name === FROZEN_RC22_TAG
                              ? "RC22_TAG_NOT_ANNOTATED"
                              : tag.name === FROZEN_RC23_TAG
                                ? "RC23_TAG_NOT_ANNOTATED"
                                : tag.name === FROZEN_RC25_TAG
                                  ? "RC25_TAG_NOT_ANNOTATED"
                                  : tag.name === FROZEN_RC26_TAG
                                    ? "RC26_TAG_NOT_ANNOTATED"
                                    : tag.name === FROZEN_RC27_TAG
                                      ? "RC27_TAG_NOT_ANNOTATED"
                                      : tag.name === FROZEN_RC31_TAG
                                        ? "RC31_TAG_NOT_ANNOTATED"
                                        : tag.name === FROZEN_RC32_TAG
                                          ? "RC32_TAG_NOT_ANNOTATED"
                                          : "TAG_NOT_ANNOTATED",
            tag: tag.name,
          });
        }
      }
      const rc4Tag = repository.tags.find(({ name }) => name === policy.expectedTags[0]);
      const rc5Tag = repository.tags.find(({ name }) => name === policy.expectedTags[1]);
      const rc6Tag = repository.tags.find(({ name }) => name === policy.expectedTags[2]);
      const rc7Tag = repository.tags.find(({ name }) => name === policy.expectedTags[3]);
      const rc8Tag = repository.tags.find(({ name }) => name === policy.expectedTags[4]);
      const frozenRc9Tag = repository.tags.find(({ name }) => name === PRE_CANDIDATE_TAGS[5]);
      const frozenRc10Tag = repository.tags.find(({ name }) => name === PRE_CANDIDATE_TAGS[6]);
      const frozenRc11Tag = repository.tags.find(({ name }) => name === PRE_CANDIDATE_TAGS[7]);
      const frozenRc14Tag = repository.tags.find(({ name }) => name === FROZEN_RC14_TAG);
      const frozenRc15Tag = repository.tags.find(({ name }) => name === FROZEN_RC15_TAG);
      const frozenRc16Tag = repository.tags.find(({ name }) => name === FROZEN_RC16_TAG);
      const frozenRc17Tag = repository.tags.find(({ name }) => name === FROZEN_RC17_TAG);
      const frozenRc18Tag = repository.tags.find(({ name }) => name === FROZEN_RC18_TAG);
      const frozenRc21Tag = repository.tags.find(({ name }) => name === FROZEN_RC21_TAG);
      const frozenRc22Tag = repository.tags.find(({ name }) => name === FROZEN_RC22_TAG);
      const frozenRc23Tag = repository.tags.find(({ name }) => name === FROZEN_RC23_TAG);
      const frozenRc25Tag = repository.tags.find(({ name }) => name === FROZEN_RC25_TAG);
      const frozenRc26Tag = repository.tags.find(({ name }) => name === FROZEN_RC26_TAG);
      const frozenRc27Tag = repository.tags.find(({ name }) => name === FROZEN_RC27_TAG);
      const frozenRc31Tag = repository.tags.find(({ name }) => name === FROZEN_RC31_TAG);
      const frozenRc32Tag = repository.tags.find(({ name }) => name === FROZEN_RC32_TAG);
      const rc43Tag = policy.stage === "candidate-sealed"
        ? repository.tags.find(({ name }) => name === expectedCurrentCandidateTag)
        : null;
      if (rc4Tag.objectType === "tag" && rc4Tag.objectId !== policy.frozenRc4.tagObject) {
        violations.push({
          code: "RC4_TAG_OBJECT_MISMATCH",
          tag: rc4Tag.name,
          expected: policy.frozenRc4.tagObject,
          actual: rc4Tag.objectId,
        });
      }
      const rc4Target = git(repository.root, ["rev-parse", `${rc4Tag.name}^{commit}`]).stdout.trim();
      if (rc4Target !== policy.frozenRc4.commit) {
        violations.push({
          code: "TAG_COMMIT_MISMATCH",
          tag: rc4Tag.name,
          expected: policy.frozenRc4.commit,
          actual: rc4Target,
        });
      }
      if (rc5Tag.objectType === "tag" && rc5Tag.objectId !== policy.frozenRc5.tagObject) {
        violations.push({
          code: "RC5_TAG_OBJECT_MISMATCH",
          tag: rc5Tag.name,
          expected: policy.frozenRc5.tagObject,
          actual: rc5Tag.objectId,
        });
      }
      const rc5Target = git(repository.root, ["rev-parse", `${rc5Tag.name}^{commit}`]).stdout.trim();
      if (rc5Target !== policy.frozenRc5.commit) {
        violations.push({
          code: "TAG_COMMIT_MISMATCH",
          tag: rc5Tag.name,
          expected: policy.frozenRc5.commit,
          actual: rc5Target,
        });
      }
      if (rc6Tag.objectType === "tag" && rc6Tag.objectId !== policy.frozenRc6.tagObject) {
        violations.push({
          code: "RC6_TAG_OBJECT_MISMATCH",
          tag: rc6Tag.name,
          expected: policy.frozenRc6.tagObject,
          actual: rc6Tag.objectId,
        });
      }
      const rc6Target = git(repository.root, ["rev-parse", `${rc6Tag.name}^{commit}`]).stdout.trim();
      if (rc6Target !== policy.frozenRc6.commit) {
        violations.push({
          code: "TAG_COMMIT_MISMATCH",
          tag: rc6Tag.name,
          expected: policy.frozenRc6.commit,
          actual: rc6Target,
        });
      }
      if (rc7Tag.objectType === "tag" && rc7Tag.objectId !== policy.frozenRc7.tagObject) {
        violations.push({
          code: "RC7_TAG_OBJECT_MISMATCH",
          tag: rc7Tag.name,
          expected: policy.frozenRc7.tagObject,
          actual: rc7Tag.objectId,
        });
      }
      const rc7Target = git(repository.root, ["rev-parse", `${rc7Tag.name}^{commit}`]).stdout.trim();
      if (rc7Target !== policy.frozenRc7.commit) {
        violations.push({
          code: "TAG_COMMIT_MISMATCH",
          tag: rc7Tag.name,
          expected: policy.frozenRc7.commit,
          actual: rc7Target,
        });
      }
      if (rc8Tag.objectType === "tag" && rc8Tag.objectId !== policy.frozenRc8.tagObject) {
        violations.push({
          code: "RC8_TAG_OBJECT_MISMATCH",
          tag: rc8Tag.name,
          expected: policy.frozenRc8.tagObject,
          actual: rc8Tag.objectId,
        });
      }
      if (rc8Tag?.objectType === "tag" && rc8Tag.embeddedTagName !== rc8Tag.name) {
        violations.push({
          code: "RC8_TAG_NAME_MISMATCH",
          tag: rc8Tag.name,
          expected: rc8Tag.name,
          actual: rc8Tag.embeddedTagName,
        });
      }
      if (rc8Tag?.objectType === "tag" && rc8Tag.targetObjectType !== "commit") {
        violations.push({
          code: "RC8_TAG_TARGET_MISMATCH",
          tag: rc8Tag.name,
          expectedType: "commit",
          actualType: rc8Tag.targetObjectType,
          expectedObject: policy.frozenRc8.commit,
          actualObject: rc8Tag.targetObjectId,
        });
      } else if (
        rc8Tag?.objectType === "tag"
        && rc8Tag.targetObjectId !== policy.frozenRc8.commit
      ) {
        violations.push({
          code: "RC8_TAG_COMMIT_MISMATCH",
          tag: rc8Tag.name,
          expected: policy.frozenRc8.commit,
          actual: rc8Tag.targetObjectId,
        });
      }
      if (
        frozenRc9Tag?.objectType === "tag"
        && frozenRc9Tag.objectId !== policy.frozenRc9.tagObject
      ) {
        violations.push({
          code: "RC9_TAG_OBJECT_MISMATCH",
          tag: frozenRc9Tag.name,
          expected: policy.frozenRc9.tagObject,
          actual: frozenRc9Tag.objectId,
        });
      }
      if (
        frozenRc9Tag?.objectType === "tag"
        && frozenRc9Tag.embeddedTagName !== frozenRc9Tag.name
      ) {
        violations.push({
          code: "RC9_TAG_NAME_MISMATCH",
          tag: frozenRc9Tag.name,
          expected: frozenRc9Tag.name,
          actual: frozenRc9Tag.embeddedTagName,
        });
      }
      if (
        frozenRc9Tag?.objectType === "tag"
        && frozenRc9Tag.targetObjectType !== "commit"
      ) {
        violations.push({
          code: "RC9_TAG_TARGET_MISMATCH",
          tag: frozenRc9Tag.name,
          expectedType: "commit",
          actualType: frozenRc9Tag.targetObjectType,
          expectedObject: policy.frozenRc9.commit,
          actualObject: frozenRc9Tag.targetObjectId,
        });
      } else if (
        frozenRc9Tag?.objectType === "tag"
        && frozenRc9Tag.targetObjectId !== policy.frozenRc9.commit
      ) {
        violations.push({
          code: "RC9_TAG_COMMIT_MISMATCH",
          tag: frozenRc9Tag.name,
          expected: policy.frozenRc9.commit,
          actual: frozenRc9Tag.targetObjectId,
        });
      }
      if (
        frozenRc10Tag?.objectType === "tag"
        && frozenRc10Tag.objectId !== policy.frozenRc10.tagObject
      ) {
        violations.push({
          code: "RC10_TAG_OBJECT_MISMATCH",
          tag: frozenRc10Tag.name,
          expected: policy.frozenRc10.tagObject,
          actual: frozenRc10Tag.objectId,
        });
      }
      if (
        frozenRc10Tag?.objectType === "tag"
        && frozenRc10Tag.embeddedTagName !== frozenRc10Tag.name
      ) {
        violations.push({
          code: "RC10_TAG_NAME_MISMATCH",
          tag: frozenRc10Tag.name,
          expected: frozenRc10Tag.name,
          actual: frozenRc10Tag.embeddedTagName,
        });
      }
      if (
        frozenRc10Tag?.objectType === "tag"
        && frozenRc10Tag.targetObjectType !== "commit"
      ) {
        violations.push({
          code: "RC10_TAG_TARGET_MISMATCH",
          tag: frozenRc10Tag.name,
          expectedType: "commit",
          actualType: frozenRc10Tag.targetObjectType,
          expectedObject: policy.frozenRc10.commit,
          actualObject: frozenRc10Tag.targetObjectId,
        });
      } else if (
        frozenRc10Tag?.objectType === "tag"
        && frozenRc10Tag.targetObjectId !== policy.frozenRc10.commit
      ) {
        violations.push({
          code: "RC10_TAG_COMMIT_MISMATCH",
          tag: frozenRc10Tag.name,
          expected: policy.frozenRc10.commit,
          actual: frozenRc10Tag.targetObjectId,
        });
      }
      if (
        frozenRc11Tag?.objectType === "tag"
        && frozenRc11Tag.objectId !== policy.frozenRc11.tagObject
      ) {
        violations.push({
          code: "RC11_TAG_OBJECT_MISMATCH",
          tag: frozenRc11Tag.name,
          expected: policy.frozenRc11.tagObject,
          actual: frozenRc11Tag.objectId,
        });
      }
      if (
        frozenRc11Tag?.objectType === "tag"
        && frozenRc11Tag.embeddedTagName !== frozenRc11Tag.name
      ) {
        violations.push({
          code: "RC11_TAG_NAME_MISMATCH",
          tag: frozenRc11Tag.name,
          expected: frozenRc11Tag.name,
          actual: frozenRc11Tag.embeddedTagName,
        });
      }
      if (
        frozenRc11Tag?.objectType === "tag"
        && frozenRc11Tag.targetObjectType !== "commit"
      ) {
        violations.push({
          code: "RC11_TAG_TARGET_MISMATCH",
          tag: frozenRc11Tag.name,
          expectedType: "commit",
          actualType: frozenRc11Tag.targetObjectType,
          expectedObject: policy.frozenRc11.commit,
          actualObject: frozenRc11Tag.targetObjectId,
        });
      } else if (
        frozenRc11Tag?.objectType === "tag"
        && frozenRc11Tag.targetObjectId !== policy.frozenRc11.commit
      ) {
        violations.push({
          code: "RC11_TAG_COMMIT_MISMATCH",
          tag: frozenRc11Tag.name,
          expected: policy.frozenRc11.commit,
          actual: frozenRc11Tag.targetObjectId,
        });
      }
      if (
        frozenRc14Tag?.objectType === "tag"
        && frozenRc14Tag.objectId !== policy.frozenRc14.tagObject
      ) {
        violations.push({
          code: "RC14_TAG_OBJECT_MISMATCH",
          tag: frozenRc14Tag.name,
          expected: policy.frozenRc14.tagObject,
          actual: frozenRc14Tag.objectId,
        });
      }
      if (
        frozenRc14Tag?.objectType === "tag"
        && frozenRc14Tag.embeddedTagName !== frozenRc14Tag.name
      ) {
        violations.push({
          code: "RC14_TAG_NAME_MISMATCH",
          tag: frozenRc14Tag.name,
          expected: frozenRc14Tag.name,
          actual: frozenRc14Tag.embeddedTagName,
        });
      }
      if (frozenRc14Tag?.objectType === "tag" && frozenRc14Tag.targetObjectType !== "commit") {
        violations.push({
          code: "RC14_TAG_TARGET_MISMATCH",
          tag: frozenRc14Tag.name,
          expectedType: "commit",
          actualType: frozenRc14Tag.targetObjectType,
          expectedObject: policy.frozenRc14.commit,
          actualObject: frozenRc14Tag.targetObjectId,
        });
      } else if (
        frozenRc14Tag?.objectType === "tag"
        && frozenRc14Tag.targetObjectId !== policy.frozenRc14.commit
      ) {
        violations.push({
          code: "RC14_TAG_COMMIT_MISMATCH",
          tag: frozenRc14Tag.name,
          expected: policy.frozenRc14.commit,
          actual: frozenRc14Tag.targetObjectId,
        });
      }
      if (
        frozenRc15Tag?.objectType === "tag"
        && frozenRc15Tag.objectId !== policy.frozenRc15.tagObject
      ) {
        violations.push({
          code: "RC15_TAG_OBJECT_MISMATCH",
          tag: frozenRc15Tag.name,
          expected: policy.frozenRc15.tagObject,
          actual: frozenRc15Tag.objectId,
        });
      }
      if (
        frozenRc15Tag?.objectType === "tag"
        && frozenRc15Tag.embeddedTagName !== frozenRc15Tag.name
      ) {
        violations.push({
          code: "RC15_TAG_NAME_MISMATCH",
          tag: frozenRc15Tag.name,
          expected: frozenRc15Tag.name,
          actual: frozenRc15Tag.embeddedTagName,
        });
      }
      if (frozenRc15Tag?.objectType === "tag" && frozenRc15Tag.targetObjectType !== "commit") {
        violations.push({
          code: "RC15_TAG_TARGET_MISMATCH",
          tag: frozenRc15Tag.name,
          expectedType: "commit",
          actualType: frozenRc15Tag.targetObjectType,
          expectedObject: policy.frozenRc15.commit,
          actualObject: frozenRc15Tag.targetObjectId,
        });
      } else if (
        frozenRc15Tag?.objectType === "tag"
        && frozenRc15Tag.targetObjectId !== policy.frozenRc15.commit
      ) {
        violations.push({
          code: "RC15_TAG_COMMIT_MISMATCH",
          tag: frozenRc15Tag.name,
          expected: policy.frozenRc15.commit,
          actual: frozenRc15Tag.targetObjectId,
        });
      }
      if (
        frozenRc16Tag?.objectType === "tag"
        && frozenRc16Tag.objectId !== policy.frozenRc16.tagObject
      ) {
        violations.push({
          code: "RC16_TAG_OBJECT_MISMATCH",
          tag: frozenRc16Tag.name,
          expected: policy.frozenRc16.tagObject,
          actual: frozenRc16Tag.objectId,
        });
      }
      if (
        frozenRc16Tag?.objectType === "tag"
        && frozenRc16Tag.embeddedTagName !== frozenRc16Tag.name
      ) {
        violations.push({
          code: "RC16_TAG_NAME_MISMATCH",
          tag: frozenRc16Tag.name,
          expected: frozenRc16Tag.name,
          actual: frozenRc16Tag.embeddedTagName,
        });
      }
      if (frozenRc16Tag?.objectType === "tag" && frozenRc16Tag.targetObjectType !== "commit") {
        violations.push({
          code: "RC16_TAG_TARGET_MISMATCH",
          tag: frozenRc16Tag.name,
          expectedType: "commit",
          actualType: frozenRc16Tag.targetObjectType,
          expectedObject: policy.frozenRc16.commit,
          actualObject: frozenRc16Tag.targetObjectId,
        });
      } else if (
        frozenRc16Tag?.objectType === "tag"
        && frozenRc16Tag.targetObjectId !== policy.frozenRc16.commit
      ) {
        violations.push({
          code: "RC16_TAG_COMMIT_MISMATCH",
          tag: frozenRc16Tag.name,
          expected: policy.frozenRc16.commit,
          actual: frozenRc16Tag.targetObjectId,
        });
      }
      if (
        frozenRc17Tag?.objectType === "tag"
        && frozenRc17Tag.objectId !== policy.frozenRc17.tagObject
      ) {
        violations.push({
          code: "RC17_TAG_OBJECT_MISMATCH",
          tag: frozenRc17Tag.name,
          expected: policy.frozenRc17.tagObject,
          actual: frozenRc17Tag.objectId,
        });
      }
      if (
        frozenRc17Tag?.objectType === "tag"
        && frozenRc17Tag.embeddedTagName !== frozenRc17Tag.name
      ) {
        violations.push({
          code: "RC17_TAG_NAME_MISMATCH",
          tag: frozenRc17Tag.name,
          expected: frozenRc17Tag.name,
          actual: frozenRc17Tag.embeddedTagName,
        });
      }
      if (frozenRc17Tag?.objectType === "tag" && frozenRc17Tag.targetObjectType !== "commit") {
        violations.push({
          code: "RC17_TAG_TARGET_MISMATCH",
          tag: frozenRc17Tag.name,
          expectedType: "commit",
          actualType: frozenRc17Tag.targetObjectType,
          expectedObject: policy.frozenRc17.commit,
          actualObject: frozenRc17Tag.targetObjectId,
        });
      } else if (
        frozenRc17Tag?.objectType === "tag"
        && frozenRc17Tag.targetObjectId !== policy.frozenRc17.commit
      ) {
        violations.push({
          code: "RC17_TAG_COMMIT_MISMATCH",
          tag: frozenRc17Tag.name,
          expected: policy.frozenRc17.commit,
          actual: frozenRc17Tag.targetObjectId,
        });
      }
      if (
        frozenRc18Tag?.objectType === "tag"
        && frozenRc18Tag.objectId !== policy.frozenRc18.tagObject
      ) {
        violations.push({
          code: "RC18_TAG_OBJECT_MISMATCH",
          tag: frozenRc18Tag.name,
          expected: policy.frozenRc18.tagObject,
          actual: frozenRc18Tag.objectId,
        });
      }
      if (
        frozenRc18Tag?.objectType === "tag"
        && frozenRc18Tag.embeddedTagName !== frozenRc18Tag.name
      ) {
        violations.push({
          code: "RC18_TAG_NAME_MISMATCH",
          tag: frozenRc18Tag.name,
          expected: frozenRc18Tag.name,
          actual: frozenRc18Tag.embeddedTagName,
        });
      }
      if (frozenRc18Tag?.objectType === "tag" && frozenRc18Tag.targetObjectType !== "commit") {
        violations.push({
          code: "RC18_TAG_TARGET_MISMATCH",
          tag: frozenRc18Tag.name,
          expectedType: "commit",
          actualType: frozenRc18Tag.targetObjectType,
          expectedObject: policy.frozenRc18.commit,
          actualObject: frozenRc18Tag.targetObjectId,
        });
      } else if (
        frozenRc18Tag?.objectType === "tag"
        && frozenRc18Tag.targetObjectId !== policy.frozenRc18.commit
      ) {
        violations.push({
          code: "RC18_TAG_COMMIT_MISMATCH",
          tag: frozenRc18Tag.name,
          expected: policy.frozenRc18.commit,
          actual: frozenRc18Tag.targetObjectId,
        });
      }
      if (
        frozenRc21Tag?.objectType === "tag"
        && frozenRc21Tag.objectId !== policy.frozenRc21.tagObject
      ) {
        violations.push({
          code: "RC21_TAG_OBJECT_MISMATCH",
          tag: frozenRc21Tag.name,
          expected: policy.frozenRc21.tagObject,
          actual: frozenRc21Tag.objectId,
        });
      }
      if (
        frozenRc21Tag?.objectType === "tag"
        && frozenRc21Tag.embeddedTagName !== frozenRc21Tag.name
      ) {
        violations.push({
          code: "RC21_TAG_NAME_MISMATCH",
          tag: frozenRc21Tag.name,
          expected: frozenRc21Tag.name,
          actual: frozenRc21Tag.embeddedTagName,
        });
      }
      if (frozenRc21Tag?.objectType === "tag" && frozenRc21Tag.targetObjectType !== "commit") {
        violations.push({
          code: "RC21_TAG_TARGET_MISMATCH",
          tag: frozenRc21Tag.name,
          expectedType: "commit",
          actualType: frozenRc21Tag.targetObjectType,
          expectedObject: policy.frozenRc21.commit,
          actualObject: frozenRc21Tag.targetObjectId,
        });
      } else if (
        frozenRc21Tag?.objectType === "tag"
        && frozenRc21Tag.targetObjectId !== policy.frozenRc21.commit
      ) {
        violations.push({
          code: "RC21_TAG_COMMIT_MISMATCH",
          tag: frozenRc21Tag.name,
          expected: policy.frozenRc21.commit,
          actual: frozenRc21Tag.targetObjectId,
        });
      }
      if (
        frozenRc22Tag?.objectType === "tag"
        && frozenRc22Tag.objectId !== policy.frozenRc22.tagObject
      ) {
        violations.push({
          code: "RC22_TAG_OBJECT_MISMATCH",
          tag: frozenRc22Tag.name,
          expected: policy.frozenRc22.tagObject,
          actual: frozenRc22Tag.objectId,
        });
      }
      if (
        frozenRc22Tag?.objectType === "tag"
        && frozenRc22Tag.embeddedTagName !== frozenRc22Tag.name
      ) {
        violations.push({
          code: "RC22_TAG_NAME_MISMATCH",
          tag: frozenRc22Tag.name,
          expected: frozenRc22Tag.name,
          actual: frozenRc22Tag.embeddedTagName,
        });
      }
      if (frozenRc22Tag?.objectType === "tag" && frozenRc22Tag.targetObjectType !== "commit") {
        violations.push({
          code: "RC22_TAG_TARGET_MISMATCH",
          tag: frozenRc22Tag.name,
          expectedType: "commit",
          actualType: frozenRc22Tag.targetObjectType,
          expectedObject: policy.frozenRc22.commit,
          actualObject: frozenRc22Tag.targetObjectId,
        });
      } else if (
        frozenRc22Tag?.objectType === "tag"
        && frozenRc22Tag.targetObjectId !== policy.frozenRc22.commit
      ) {
        violations.push({
          code: "RC22_TAG_COMMIT_MISMATCH",
          tag: frozenRc22Tag.name,
          expected: policy.frozenRc22.commit,
          actual: frozenRc22Tag.targetObjectId,
        });
      }
      if (
        frozenRc23Tag?.objectType === "tag"
        && frozenRc23Tag.objectId !== policy.frozenRc23.tagObject
      ) {
        violations.push({
          code: "RC23_TAG_OBJECT_MISMATCH",
          tag: frozenRc23Tag.name,
          expected: policy.frozenRc23.tagObject,
          actual: frozenRc23Tag.objectId,
        });
      }
      if (
        frozenRc23Tag?.objectType === "tag"
        && frozenRc23Tag.embeddedTagName !== frozenRc23Tag.name
      ) {
        violations.push({
          code: "RC23_TAG_NAME_MISMATCH",
          tag: frozenRc23Tag.name,
          expected: frozenRc23Tag.name,
          actual: frozenRc23Tag.embeddedTagName,
        });
      }
      if (frozenRc23Tag?.objectType === "tag" && frozenRc23Tag.targetObjectType !== "commit") {
        violations.push({
          code: "RC23_TAG_TARGET_MISMATCH",
          tag: frozenRc23Tag.name,
          expectedType: "commit",
          actualType: frozenRc23Tag.targetObjectType,
          expectedObject: policy.frozenRc23.commit,
          actualObject: frozenRc23Tag.targetObjectId,
        });
      } else if (
        frozenRc23Tag?.objectType === "tag"
        && frozenRc23Tag.targetObjectId !== policy.frozenRc23.commit
      ) {
        violations.push({
          code: "RC23_TAG_COMMIT_MISMATCH",
          tag: frozenRc23Tag.name,
          expected: policy.frozenRc23.commit,
          actual: frozenRc23Tag.targetObjectId,
        });
      }
      if (
        frozenRc25Tag?.objectType === "tag"
        && frozenRc25Tag.objectId !== policy.frozenRc25.tagObject
      ) {
        violations.push({
          code: "RC25_TAG_OBJECT_MISMATCH",
          tag: frozenRc25Tag.name,
          expected: policy.frozenRc25.tagObject,
          actual: frozenRc25Tag.objectId,
        });
      }
      if (
        frozenRc25Tag?.objectType === "tag"
        && frozenRc25Tag.embeddedTagName !== frozenRc25Tag.name
      ) {
        violations.push({
          code: "RC25_TAG_NAME_MISMATCH",
          tag: frozenRc25Tag.name,
          expected: frozenRc25Tag.name,
          actual: frozenRc25Tag.embeddedTagName,
        });
      }
      if (frozenRc25Tag?.objectType === "tag" && frozenRc25Tag.targetObjectType !== "commit") {
        violations.push({
          code: "RC25_TAG_TARGET_MISMATCH",
          tag: frozenRc25Tag.name,
          expectedType: "commit",
          actualType: frozenRc25Tag.targetObjectType,
          expectedObject: policy.frozenRc25.commit,
          actualObject: frozenRc25Tag.targetObjectId,
        });
      } else if (
        frozenRc25Tag?.objectType === "tag"
        && frozenRc25Tag.targetObjectId !== policy.frozenRc25.commit
      ) {
        violations.push({
          code: "RC25_TAG_COMMIT_MISMATCH",
          tag: frozenRc25Tag.name,
          expected: policy.frozenRc25.commit,
          actual: frozenRc25Tag.targetObjectId,
        });
      }
      if (
        frozenRc26Tag?.objectType === "tag"
        && frozenRc26Tag.objectId !== policy.frozenRc26.tagObject
      ) {
        violations.push({
          code: "RC26_TAG_OBJECT_MISMATCH",
          tag: frozenRc26Tag.name,
          expected: policy.frozenRc26.tagObject,
          actual: frozenRc26Tag.objectId,
        });
      }
      if (
        frozenRc26Tag?.objectType === "tag"
        && frozenRc26Tag.embeddedTagName !== frozenRc26Tag.name
      ) {
        violations.push({
          code: "RC26_TAG_NAME_MISMATCH",
          tag: frozenRc26Tag.name,
          expected: frozenRc26Tag.name,
          actual: frozenRc26Tag.embeddedTagName,
        });
      }
      if (frozenRc26Tag?.objectType === "tag" && frozenRc26Tag.targetObjectType !== "commit") {
        violations.push({
          code: "RC26_TAG_TARGET_MISMATCH",
          tag: frozenRc26Tag.name,
          expectedType: "commit",
          actualType: frozenRc26Tag.targetObjectType,
          expectedObject: policy.frozenRc26.commit,
          actualObject: frozenRc26Tag.targetObjectId,
        });
      } else if (
        frozenRc26Tag?.objectType === "tag"
        && frozenRc26Tag.targetObjectId !== policy.frozenRc26.commit
      ) {
        violations.push({
          code: "RC26_TAG_COMMIT_MISMATCH",
          tag: frozenRc26Tag.name,
          expected: policy.frozenRc26.commit,
          actual: frozenRc26Tag.targetObjectId,
        });
      }
      if (
        frozenRc27Tag?.objectType === "tag"
        && frozenRc27Tag.objectId !== policy.frozenRc27.tagObject
      ) {
        violations.push({
          code: "RC27_TAG_OBJECT_MISMATCH",
          tag: frozenRc27Tag.name,
          expected: policy.frozenRc27.tagObject,
          actual: frozenRc27Tag.objectId,
        });
      }
      if (
        frozenRc27Tag?.objectType === "tag"
        && frozenRc27Tag.embeddedTagName !== frozenRc27Tag.name
      ) {
        violations.push({
          code: "RC27_TAG_NAME_MISMATCH",
          tag: frozenRc27Tag.name,
          expected: frozenRc27Tag.name,
          actual: frozenRc27Tag.embeddedTagName,
        });
      }
      if (frozenRc27Tag?.objectType === "tag" && frozenRc27Tag.targetObjectType !== "commit") {
        violations.push({
          code: "RC27_TAG_TARGET_MISMATCH",
          tag: frozenRc27Tag.name,
          expectedType: "commit",
          actualType: frozenRc27Tag.targetObjectType,
          expectedObject: policy.frozenRc27.commit,
          actualObject: frozenRc27Tag.targetObjectId,
        });
      } else if (
        frozenRc27Tag?.objectType === "tag"
        && frozenRc27Tag.targetObjectId !== policy.frozenRc27.commit
      ) {
        violations.push({
          code: "RC27_TAG_COMMIT_MISMATCH",
          tag: frozenRc27Tag.name,
          expected: policy.frozenRc27.commit,
          actual: frozenRc27Tag.targetObjectId,
        });
      }
      if (
        frozenRc31Tag?.objectType === "tag"
        && frozenRc31Tag.objectId !== policy.frozenRc31.tagObject
      ) {
        violations.push({
          code: "RC31_TAG_OBJECT_MISMATCH",
          tag: frozenRc31Tag.name,
          expected: policy.frozenRc31.tagObject,
          actual: frozenRc31Tag.objectId,
        });
      }
      if (
        frozenRc31Tag?.objectType === "tag"
        && frozenRc31Tag.embeddedTagName !== frozenRc31Tag.name
      ) {
        violations.push({
          code: "RC31_TAG_NAME_MISMATCH",
          tag: frozenRc31Tag.name,
          expected: frozenRc31Tag.name,
          actual: frozenRc31Tag.embeddedTagName,
        });
      }
      if (frozenRc31Tag?.objectType === "tag" && frozenRc31Tag.targetObjectType !== "commit") {
        violations.push({
          code: "RC31_TAG_TARGET_MISMATCH",
          tag: frozenRc31Tag.name,
          expectedType: "commit",
          actualType: frozenRc31Tag.targetObjectType,
          expectedObject: policy.frozenRc31.commit,
          actualObject: frozenRc31Tag.targetObjectId,
        });
      } else if (
        frozenRc31Tag?.objectType === "tag"
        && frozenRc31Tag.targetObjectId !== policy.frozenRc31.commit
      ) {
        violations.push({
          code: "RC31_TAG_COMMIT_MISMATCH",
          tag: frozenRc31Tag.name,
          expected: policy.frozenRc31.commit,
          actual: frozenRc31Tag.targetObjectId,
        });
      }
      if (
        frozenRc32Tag?.objectType === "tag"
        && frozenRc32Tag.objectId !== policy.frozenRc32.tagObject
      ) {
        violations.push({
          code: "RC32_TAG_OBJECT_MISMATCH",
          tag: frozenRc32Tag.name,
          expected: policy.frozenRc32.tagObject,
          actual: frozenRc32Tag.objectId,
        });
      }
      if (
        frozenRc32Tag?.objectType === "tag"
        && frozenRc32Tag.embeddedTagName !== frozenRc32Tag.name
      ) {
        violations.push({
          code: "RC32_TAG_NAME_MISMATCH",
          tag: frozenRc32Tag.name,
          expected: frozenRc32Tag.name,
          actual: frozenRc32Tag.embeddedTagName,
        });
      }
      if (frozenRc32Tag?.objectType === "tag" && frozenRc32Tag.targetObjectType !== "commit") {
        violations.push({
          code: "RC32_TAG_TARGET_MISMATCH",
          tag: frozenRc32Tag.name,
          expectedType: "commit",
          actualType: frozenRc32Tag.targetObjectType,
          expectedObject: policy.frozenRc32.commit,
          actualObject: frozenRc32Tag.targetObjectId,
        });
      } else if (
        frozenRc32Tag?.objectType === "tag"
        && frozenRc32Tag.targetObjectId !== policy.frozenRc32.commit
      ) {
        violations.push({
          code: "RC32_TAG_COMMIT_MISMATCH",
          tag: frozenRc32Tag.name,
          expected: policy.frozenRc32.commit,
          actual: frozenRc32Tag.targetObjectId,
        });
      }
      if (rc43Tag?.objectType === "tag" && rc43Tag.embeddedTagName !== rc43Tag.name) {
        violations.push({
          code: "RC43_TAG_NAME_MISMATCH",
          tag: rc43Tag.name,
          expected: rc43Tag.name,
          actual: rc43Tag.embeddedTagName,
        });
      }
      if (rc43Tag?.objectType === "tag" && rc43Tag.targetObjectType !== "commit") {
        violations.push({
          code: "RC43_TAG_TARGET_MISMATCH",
          tag: rc43Tag.name,
          expectedType: "commit",
          actualType: rc43Tag.targetObjectType,
          expectedObject: repository.head,
          actualObject: rc43Tag.targetObjectId,
        });
      } else if (
        rc43Tag?.objectType === "tag"
        && rc43Tag.targetObjectId !== repository.head
      ) {
        violations.push({
          code: "RC43_TAG_COMMIT_MISMATCH",
          tag: rc43Tag.name,
          expected: repository.head,
          actual: rc43Tag.targetObjectId,
        });
      }
    }
  }

  if (violations.length === 0) {
    for (const entry of repository.rootEntries.filter((item) => policy.forbiddenRootEntries.includes(item))) {
      violations.push({ code: "FORBIDDEN_ROOT_ENTRY", path: entry });
    }
  }
  if (violations.length === 0) {
    for (const entry of repository.rootEntries.filter((item) => !policy.allowedRootEntries.includes(item))) {
      violations.push({ code: "UNDECLARED_ROOT_ENTRY", path: entry });
    }
  }
  if (violations.length === 0) {
    for (const trackedPath of repository.trackedPaths) {
      const normalizedPath = trackedPath.normalize("NFKC").toLowerCase();
      if (policy.forbiddenNamedPathRule.fragments.some((fragment) => normalizedPath.includes(fragment))) {
        violations.push({
          code: "FORBIDDEN_NAMED_PATH",
          path: trackedPath,
          rule: policy.forbiddenNamedPathRule.id,
        });
      }
    }
  }
  return violations;
}

export function guardRepository(
  repositoryRoot,
  {
    frozenRc4 = PRODUCTION_FROZEN_RC4,
    frozenRc5 = PRODUCTION_FROZEN_RC5,
    frozenRc6 = PRODUCTION_FROZEN_RC6,
    frozenRc7 = PRODUCTION_FROZEN_RC7,
    frozenRc8 = PRODUCTION_FROZEN_RC8,
    frozenRc9 = PRODUCTION_FROZEN_RC9,
    frozenRc10 = PRODUCTION_FROZEN_RC10,
    frozenRc11 = PRODUCTION_FROZEN_RC11,
    frozenRc12 = PRODUCTION_FROZEN_RC12,
    frozenRc13 = PRODUCTION_FROZEN_RC13,
    frozenRc14 = PRODUCTION_FROZEN_RC14,
    frozenRc15 = PRODUCTION_FROZEN_RC15,
    frozenRc16 = PRODUCTION_FROZEN_RC16,
    frozenRc17 = PRODUCTION_FROZEN_RC17,
    frozenRc18 = PRODUCTION_FROZEN_RC18,
    frozenRc20 = PRODUCTION_FROZEN_RC20,
    frozenRc21 = PRODUCTION_FROZEN_RC21,
    frozenRc22 = PRODUCTION_FROZEN_RC22,
    frozenRc23 = PRODUCTION_FROZEN_RC23,
    frozenRc24 = PRODUCTION_FROZEN_RC24,
    frozenRc25 = PRODUCTION_FROZEN_RC25,
    frozenRc26 = PRODUCTION_FROZEN_RC26,
    frozenRc27 = PRODUCTION_FROZEN_RC27,
    frozenRc28 = PRODUCTION_FROZEN_RC28,
    frozenRc29 = PRODUCTION_FROZEN_RC29,
    frozenRc30 = PRODUCTION_FROZEN_RC30,
    frozenRc31 = PRODUCTION_FROZEN_RC31,
    frozenRc32 = PRODUCTION_FROZEN_RC32,
    frozenRc33 = PRODUCTION_FROZEN_RC33,
    frozenRc34 = PRODUCTION_FROZEN_RC34,
    frozenRc35 = PRODUCTION_FROZEN_RC35,
    frozenRc36 = PRODUCTION_FROZEN_RC36,
    frozenRc37 = PRODUCTION_FROZEN_RC37,
    frozenRc38 = PRODUCTION_FROZEN_RC38,
    frozenRc39 = PRODUCTION_FROZEN_RC39,
    frozenRc40 = PRODUCTION_FROZEN_RC40,
    frozenRc41 = PRODUCTION_FROZEN_RC41,
    frozenRc42 = PRODUCTION_FROZEN_RC42,
    supersededRc20Attempts = PRODUCTION_SUPERSEDED_RC20_ATTEMPTS,
  } = {},
) {
  const root = path.resolve(repositoryRoot);
  const basePolicy = {
    ...BASE_POLICY,
    frozenRc4,
    frozenRc5,
    frozenRc6,
    frozenRc7,
    frozenRc8,
    frozenRc9,
    frozenRc10,
    frozenRc11,
    frozenRc12,
    frozenRc13,
    frozenRc14,
    frozenRc15,
    frozenRc16,
    frozenRc17,
    frozenRc18,
    frozenRc20,
    frozenRc21,
    frozenRc22,
    frozenRc23,
    frozenRc24,
    frozenRc25,
    frozenRc26,
    frozenRc27,
    frozenRc28,
    frozenRc29,
    frozenRc30,
    frozenRc31,
    frozenRc32,
    frozenRc33,
    frozenRc34,
    frozenRc35,
    frozenRc36,
    frozenRc37,
    frozenRc38,
    frozenRc39,
    frozenRc40,
    frozenRc41,
    frozenRc42,
    supersededRc20Attempts,
  };
  const repository = inspectRepository(root, basePolicy);
  const hasCurrentCandidateTag = repository.tags.some(({ name }) => name === CURRENT_CANDIDATE_TAG);
  const stage = repository.commitCount <= 38
    ? "pre-candidate"
    : hasCurrentCandidateTag
      ? "candidate-sealed"
      : "candidate-draft";
  const policy = {
    ...basePolicy,
    stage,
    expectedCommitCount: stage === "pre-candidate" ? 38 : 39,
    expectedTags: stage === "candidate-sealed" ? CANDIDATE_TAGS : PRE_CANDIDATE_TAGS,
  };
  const violations = validateRepository(repository, policy);
  const currentRc43Tag = stage === "candidate-sealed"
    ? repository.tags.find(({ name }) => name === CANDIDATE_TAGS.at(-1)) ?? null
    : null;
  return {
    schemaVersion: 1,
    guard: "intranet-publication-repository",
    ok: violations.length === 0,
    repository: {
      root: repository.root,
      stage,
      head: repository.head,
      commitCount: repository.commitCount,
      headHasParent: repository.headHasParent,
      headParents: repository.headParents,
      rootCommits: repository.rootCommits,
      rootCommit: repository.rootCommit,
      rootTree: repository.rootTree,
      frozenRc5Exists: repository.frozenRc5Exists,
      frozenRc5Parents: repository.frozenRc5Parents,
      frozenRc5Tree: repository.frozenRc5Tree,
      frozenRc6Exists: repository.frozenRc6Exists,
      frozenRc6Parents: repository.frozenRc6Parents,
      frozenRc6Tree: repository.frozenRc6Tree,
      frozenRc7Exists: repository.frozenRc7Exists,
      frozenRc7Parents: repository.frozenRc7Parents,
      frozenRc7Tree: repository.frozenRc7Tree,
      frozenRc8Exists: repository.frozenRc8Exists,
      frozenRc8Parents: repository.frozenRc8Parents,
      frozenRc8Tree: repository.frozenRc8Tree,
      frozenRc9Exists: repository.frozenRc9Exists,
      frozenRc9Parents: repository.frozenRc9Parents,
      frozenRc9Tree: repository.frozenRc9Tree,
      frozenRc10Exists: repository.frozenRc10Exists,
      frozenRc10Parents: repository.frozenRc10Parents,
      frozenRc10Tree: repository.frozenRc10Tree,
      frozenRc11Exists: repository.frozenRc11Exists,
      frozenRc11Parents: repository.frozenRc11Parents,
      frozenRc11Tree: repository.frozenRc11Tree,
      frozenRc12Exists: repository.frozenRc12Exists,
      frozenRc12Parents: repository.frozenRc12Parents,
      frozenRc12Tree: repository.frozenRc12Tree,
      frozenRc13Exists: repository.frozenRc13Exists,
      frozenRc13Parents: repository.frozenRc13Parents,
      frozenRc13Tree: repository.frozenRc13Tree,
      frozenRc14Exists: repository.frozenRc14Exists,
      frozenRc14Parents: repository.frozenRc14Parents,
      frozenRc14Tree: repository.frozenRc14Tree,
      frozenRc15Exists: repository.frozenRc15Exists,
      frozenRc15Parents: repository.frozenRc15Parents,
      frozenRc15Tree: repository.frozenRc15Tree,
      frozenRc16Exists: repository.frozenRc16Exists,
      frozenRc16Parents: repository.frozenRc16Parents,
      frozenRc16Tree: repository.frozenRc16Tree,
      frozenRc17Exists: repository.frozenRc17Exists,
      frozenRc17Parents: repository.frozenRc17Parents,
      frozenRc17Tree: repository.frozenRc17Tree,
      frozenRc18Exists: repository.frozenRc18Exists,
      frozenRc18Parents: repository.frozenRc18Parents,
      frozenRc18Tree: repository.frozenRc18Tree,
      frozenRc20Exists: repository.frozenRc20Exists,
      frozenRc20Parents: repository.frozenRc20Parents,
      frozenRc20Tree: repository.frozenRc20Tree,
      frozenRc21Exists: repository.frozenRc21Exists,
      frozenRc21Parents: repository.frozenRc21Parents,
      frozenRc21Tree: repository.frozenRc21Tree,
      frozenRc22Exists: repository.frozenRc22Exists,
      frozenRc22Parents: repository.frozenRc22Parents,
      frozenRc22Tree: repository.frozenRc22Tree,
      frozenRc23Exists: repository.frozenRc23Exists,
      frozenRc23Parents: repository.frozenRc23Parents,
      frozenRc23Tree: repository.frozenRc23Tree,
      frozenRc24Exists: repository.frozenRc24Exists,
      frozenRc24Parents: repository.frozenRc24Parents,
      frozenRc24Tree: repository.frozenRc24Tree,
      frozenRc25Exists: repository.frozenRc25Exists,
      frozenRc25Parents: repository.frozenRc25Parents,
      frozenRc25Tree: repository.frozenRc25Tree,
      frozenRc26Exists: repository.frozenRc26Exists,
      frozenRc26Parents: repository.frozenRc26Parents,
      frozenRc26Tree: repository.frozenRc26Tree,
      frozenRc27Exists: repository.frozenRc27Exists,
      frozenRc27Parents: repository.frozenRc27Parents,
      frozenRc27Tree: repository.frozenRc27Tree,
      frozenRc28Exists: repository.frozenRc28Exists,
      frozenRc28Parents: repository.frozenRc28Parents,
      frozenRc28Tree: repository.frozenRc28Tree,
      frozenRc29Exists: repository.frozenRc29Exists,
      frozenRc29Parents: repository.frozenRc29Parents,
      frozenRc29Tree: repository.frozenRc29Tree,
      frozenRc30Exists: repository.frozenRc30Exists,
      frozenRc30Parents: repository.frozenRc30Parents,
      frozenRc30Tree: repository.frozenRc30Tree,
      frozenRc31Exists: repository.frozenRc31Exists,
      frozenRc31Parents: repository.frozenRc31Parents,
      frozenRc31Tree: repository.frozenRc31Tree,
      frozenRc32Exists: repository.frozenRc32Exists,
      frozenRc32Parents: repository.frozenRc32Parents,
      frozenRc32Tree: repository.frozenRc32Tree,
      frozenRc33Exists: repository.frozenRc33Exists,
      frozenRc33Parents: repository.frozenRc33Parents,
      frozenRc33Tree: repository.frozenRc33Tree,
      frozenRc34Exists: repository.frozenRc34Exists,
      frozenRc34Parents: repository.frozenRc34Parents,
      frozenRc34Tree: repository.frozenRc34Tree,
      frozenRc35Exists: repository.frozenRc35Exists,
      frozenRc35Parents: repository.frozenRc35Parents,
      frozenRc35Tree: repository.frozenRc35Tree,
      frozenRc36Exists: repository.frozenRc36Exists,
      frozenRc36Parents: repository.frozenRc36Parents,
      frozenRc36Tree: repository.frozenRc36Tree,
      frozenRc37Exists: repository.frozenRc37Exists,
      frozenRc37Parents: repository.frozenRc37Parents,
      frozenRc37Tree: repository.frozenRc37Tree,
      frozenRc38Exists: repository.frozenRc38Exists,
      frozenRc38Parents: repository.frozenRc38Parents,
      frozenRc38Tree: repository.frozenRc38Tree,
      frozenRc39Exists: repository.frozenRc39Exists,
      frozenRc39Parents: repository.frozenRc39Parents,
      frozenRc39Tree: repository.frozenRc39Tree,
      frozenRc40Exists: repository.frozenRc40Exists,
      frozenRc40Parents: repository.frozenRc40Parents,
      frozenRc40Tree: repository.frozenRc40Tree,
      frozenRc41Exists: repository.frozenRc41Exists,
      frozenRc41Parents: repository.frozenRc41Parents,
      frozenRc41Tree: repository.frozenRc41Tree,
      frozenRc42Exists: repository.frozenRc42Exists,
      frozenRc42Parents: repository.frozenRc42Parents,
      frozenRc42Tree: repository.frozenRc42Tree,
      forbiddenAncestors: repository.forbiddenAncestors,
      rootEntries: repository.rootEntries,
      trackedPathCount: repository.trackedPaths.length,
      tags: repository.tags,
      currentRc43: stage.startsWith("candidate-")
        ? {
            commit: repository.head,
            parents: repository.headParents,
            tag: currentRc43Tag,
          }
        : null,
    },
    policy: {
      expectedCommitCount: policy.expectedCommitCount,
      expectedTags: policy.expectedTags,
      stage,
      frozenRc4: policy.frozenRc4,
      frozenRc5: policy.frozenRc5,
      frozenRc6: policy.frozenRc6,
      frozenRc7: policy.frozenRc7,
      frozenRc8: policy.frozenRc8,
      frozenRc9: policy.frozenRc9,
      frozenRc10: policy.frozenRc10,
      frozenRc11: policy.frozenRc11,
      frozenRc12: policy.frozenRc12,
      frozenRc13: policy.frozenRc13,
      frozenRc14: policy.frozenRc14,
      frozenRc15: policy.frozenRc15,
      frozenRc16: policy.frozenRc16,
      frozenRc17: policy.frozenRc17,
      frozenRc18: policy.frozenRc18,
      frozenRc20: policy.frozenRc20,
      frozenRc21: policy.frozenRc21,
      frozenRc22: policy.frozenRc22,
      frozenRc23: policy.frozenRc23,
      frozenRc24: policy.frozenRc24,
      frozenRc25: policy.frozenRc25,
      frozenRc26: policy.frozenRc26,
      frozenRc27: policy.frozenRc27,
      frozenRc28: policy.frozenRc28,
      frozenRc29: policy.frozenRc29,
      frozenRc30: policy.frozenRc30,
      frozenRc31: policy.frozenRc31,
      frozenRc32: policy.frozenRc32,
      frozenRc33: policy.frozenRc33,
      frozenRc34: policy.frozenRc34,
      frozenRc35: policy.frozenRc35,
      frozenRc36: policy.frozenRc36,
      frozenRc37: policy.frozenRc37,
      frozenRc38: policy.frozenRc38,
      frozenRc39: policy.frozenRc39,
      frozenRc40: policy.frozenRc40,
      frozenRc41: policy.frozenRc41,
      frozenRc42: policy.frozenRc42,
      supersededRc20Attempts: policy.supersededRc20Attempts,
      currentRc43: {
        expectedParent: policy.frozenRc42.commit,
        expectedTag: CANDIDATE_TAGS.at(-1),
      },
      allowedRootEntries: policy.allowedRootEntries,
      forbiddenRootEntries: policy.forbiddenRootEntries,
      forbiddenNamedPathRule: policy.forbiddenNamedPathRule,
    },
    violations,
  };
}

const isDirectExecution = process.argv[1]
  && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isDirectExecution) {
  const report = guardRepository(optionValue("--root") || process.cwd());
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  process.exitCode = report.ok ? 0 : 1;
}
