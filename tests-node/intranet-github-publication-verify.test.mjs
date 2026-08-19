import test from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { promises as fs } from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { evaluateGitHubPublicationWithInjectedFetch } from "../scripts/intranet-github-publication-verify.mjs";
import { createStoredZip, verifyStoredZipBuffer } from "../scripts/lib/intranet-release-archive.mjs";
import { buildRelease, verifyReleaseArtifacts } from "../scripts/intranet-release-cli.mjs";

const repositoryRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const cli = path.join(repositoryRoot, "scripts", "intranet-github-publication-verify.mjs");
const repository = "tangduo123/intranet-script-core";
const expectedTag = "intranet-script-core-0.1.0-rc.43";
const frozenRc4 = Object.freeze({
  commit: "eb7c9965947a789f1893c9cef39d34ace3256792",
  tag: "intranet-script-core-0.1.0-rc.4",
  tagObject: "d26e41a66313ccaba65b011a650597fb1fcb9e38",
  tree: "e63a7c39e68c4fa42c1f7358873b0097c5eb299d",
});
const frozenRc5 = Object.freeze({
  commit: "ee16f4d379e439f75633f1f5f7b8c0205e60d025",
  tag: "intranet-script-core-0.1.0-rc.5",
  tree: "50d8f43e3a60cfe7d8fd7a4f24fa341c3ee12940",
});
const frozenRc6 = Object.freeze({
  commit: "00eb67d62263348ac825caa285067fac7922ace5",
  tag: "intranet-script-core-0.1.0-rc.6",
  tree: "3b1285464205f56bfc1f98176c150aea131591a2",
});
const frozenRc7 = Object.freeze({
  commit: "6492d7386e31e956b2ba031d80e911464d847e52",
  tag: "intranet-script-core-0.1.0-rc.7",
  tagObject: "622f6a663d1e5d1ce08077810ce94cb2edc5f80b",
  tree: "244bf39d1effe13e34a5a3ef8aa3cc9dca36bcf7",
});
const frozenRc8 = Object.freeze({
  commit: "d9f0fecc5244d8738b773212f953f1a0992a6938",
  tag: "intranet-script-core-0.1.0-rc.8",
  tagObject: "d77cc75cf51f6e479430df7ea0b9caebefa85736",
  tree: "08cf2a38b6b8480a4caeec8a74c423fdb4eeedbf",
});
const failedRc9 = Object.freeze({
  commit: "526ed145314c3261e7876567c06b3c90de5afead",
  tag: "intranet-script-core-0.1.0-rc.9",
  tagObject: "311d214bd65ed194880630bfff39a458ae7f095f",
  tree: "134d83408fd263d8e0adf2d129ce173cfb42cb12",
});
const failedRc10 = Object.freeze({
  commit: "2c1965768958b2f8b4a78656f8096e49e1259c01",
  tag: "intranet-script-core-0.1.0-rc.10",
  tagObject: "b7db19306174ecd41f4907f680acbacfb2ed89c0",
  tree: "882b7e4e5a4f06d1a0cce9cc0bab6807d88cba03",
});
const failedRc11 = Object.freeze({
  commit: "4e21ae65318d9e9695a68b9aa6efec3616cad8af",
  tag: "intranet-script-core-0.1.0-rc.11",
  tagObject: "46dc6cd6f69e8e7f89be265526022e9adaea979e",
  tree: "09efe6ea3b5d7cc72592460a7e6eb41670ddc861",
});
const failedRc12 = Object.freeze({
  commit: "cf3202aadc3226d9f6d09e807c541b9c6fbf1119",
  tag: "intranet-script-core-0.1.0-rc.12",
  candidateMirrorTagObject: "9d8711fb859e06e41f28f309516adfe60f674d50",
  tree: "19eafc1bafe2130c2465f9731865109cf1d5d857",
});
const failedRc13 = Object.freeze({
  commit: "f90958016e2e8c9da7b88843ba9ec2ea911aaa62",
  tag: "intranet-script-core-0.1.0-rc.13",
  candidateMirrorTagObject: "885d9c1e81f9517e68ed47efd48de8b8902af71a",
  tree: "6c54ae04f53377dd36dadbfa16e998ed463114aa",
});
const frozenRc14 = Object.freeze({
  commit: "969a6cf3d62d9d70d759511964099a607b788fc0",
  parent: failedRc13.commit,
  tag: "intranet-script-core-0.1.0-rc.14",
  tagObject: "57914213f0891869bc89b00d89638dc02bb84317",
  tree: "669621e38ba255fe13c29ec699c1f674432d05cc",
});
const frozenRc15 = Object.freeze({
  commit: "fb53468ece6419d9fca6aaac06a909b536800105",
  parent: frozenRc14.commit,
  tag: "intranet-script-core-0.1.0-rc.15",
  tagObject: "5ebb95f9faf5bc42841795d6aa9451de09a47896",
  tree: "af7c57743e8323764f198899bed41666c47f33a5",
});
const frozenRc16 = Object.freeze({
  commit: "93517497e2964be85d3493c66235d2e64850b9a2",
  parent: frozenRc15.commit,
  tag: "intranet-script-core-0.1.0-rc.16",
  tagObject: "664fed989b66b782ceef741b44459848a320724b",
  tree: "b8153a4694ad8bc01380df9b96720ee78305857b",
});
const frozenRc17 = Object.freeze({
  commit: "823bb55b28c8dae455eb3738e91ecc139fd499d9",
  parent: frozenRc16.commit,
  tag: "intranet-script-core-0.1.0-rc.17",
  tagObject: "cd42fb4b3af79a0434ba37c7874be9daaf9f31cd",
  tree: "7936256ab41d38d7cb20e023ab4be118f9924873",
});
const frozenRc18 = Object.freeze({
  commit: "5cfcc53d218fcbf7d61a4af8c63cefed11012394",
  parent: frozenRc17.commit,
  tag: "intranet-script-core-0.1.0-rc.18",
  tagObject: "c35f274cb64c2619c5ecb801e133d47f4330b25b",
  tree: "12e7b96052c563a32d45a004b51cb3350a84248d",
});
const failedRc20 = Object.freeze({
  commit: "2cdf0206d29122b1eccf6b54d1f30d7b378b92b8",
  parent: frozenRc18.commit,
  tag: "intranet-script-core-0.1.0-rc.20",
  candidateMirrorTagObject: "cc2ff0db51e2337644dc19ddbfa0c3769dd0fdce",
  tree: "7ff80fd69df90d129e86b8042ba431d74ccb3a00",
});
const frozenRc21 = Object.freeze({
  commit: "25228c1375cb818a5c27a76306c5a0826bf4928d",
  parent: failedRc20.commit,
  tag: "intranet-script-core-0.1.0-rc.21",
  tagObject: "3644ac34e934d6e7d34053e59d9bba5bb876aeb0",
  tree: "21dc4c58a568e2220a823e9a0f3597216e07d72e",
});
const frozenRc22 = Object.freeze({
  commit: "7609627ee01c675e66c479915a8aae4ff7a66dad",
  parent: frozenRc21.commit,
  tag: "intranet-script-core-0.1.0-rc.22",
  tagObject: "5f28ce8efe09a4958e7c4d54f33d1e82084004e5",
  tree: "8d0687c0683c11ba288410d1a12d4b6b3d4ff474",
});
const frozenRc23 = Object.freeze({
  commit: "4d8a5c52cf86347ced4bb402a6b81056f7939abb",
  parent: frozenRc22.commit,
  tag: "intranet-script-core-0.1.0-rc.23",
  tagObject: "2a79d5c79ba065ac605e36ee32bed688e8947f25",
  tree: "920a1a1122f5bb3997b4571f79b34933bad00fa4",
});
const failedRc24 = Object.freeze({
  commit: "3ced4b16e6bd4c160b15491679ae0c934612b8b8",
  parent: frozenRc23.commit,
  tag: "intranet-script-core-0.1.0-rc.24",
  tree: "fa265f7a36ad88bc0626d46bae73b09b7160bf72",
});
const frozenRc25 = Object.freeze({
  commit: "04912110a77752bdcaf5a72e0f8da641e1a7481a",
  parent: failedRc24.commit,
  tag: "intranet-script-core-0.1.0-rc.25",
  tagObject: "edced85a7ad467bb7d514e5a39f021da2fd6f489",
  tree: "6fda1e4c018ea9c0e06fce558043e31561569a05",
});
const frozenRc26 = Object.freeze({
  commit: "d00c5af0ae833975abe5c7f79951a95b4c2abcdd",
  parent: frozenRc25.commit,
  tag: "intranet-script-core-0.1.0-rc.26",
  tagObject: "adb03a05a0c41532245ba04c16e26ae8ffa0c2c1",
  tree: "e52660f5b7b92fc7a4667fbb2b63a47c04964ae3",
});
const frozenRc27 = Object.freeze({
  commit: "ed0594b6a8b08abb75a2d9b851f87842d720365d",
  parent: frozenRc26.commit,
  tag: "intranet-script-core-0.1.0-rc.27",
  tagObject: "6c7ee3ff4b6bf597dacc2e7586ef0dfbc0e11c3d",
  tree: "48bb135cc57b4874ce70109ed3a886ca4528ee3f",
});
const failedRc28 = Object.freeze({
  archiveSha256: "a7c33c08fdb87966fa47163633e97bdefdc6fb2c3fee808939c48fab8392fafc",
  archiveSize: 397072262,
  buildReceiptSha256: "c193e34cff32633b21caf0fc8fc6f8e9cd4f56a03d863028a960911518ed84cb",
  candidateMirrorTagObject: "4b78795122c32e5620bdce30ce2f7bbc3edec611",
  checksumSha256: "1824aa12459815e63bb958c64990b498f487740810e7aac83945755f03204c53",
  commit: "90efccc28a5ade03fcda9691e625c81df29ca0c2",
  parent: frozenRc27.commit,
  releaseDigest: "3f95dc63da72ba5bb4ae1ada66c41c034913a74a315c7e3f5fc4f3c8a965e886",
  tag: "intranet-script-core-0.1.0-rc.28",
  tree: "078de194b8d9864da91a1b271a947cf3e0532b85",
});
const failedRc29 = Object.freeze({
  commit: "705bd35e44fdb9a0a7d00c62249472fc91fe2535",
  parent: failedRc28.commit,
  tag: "intranet-script-core-0.1.0-rc.29",
  tree: "41f8516e02e1bad643d8b8fc2df74884369a1a13",
});
const failedRc30 = Object.freeze({
  archiveSha256: "ae378a5bb0acd5edf6257233e36f7817a2b8ff25f2518689836b76ed57476200",
  archiveSize: 397072262,
  buildReceiptSha256: "f391f9026f88d79c5379ecfa9668be3bcaccc178d758df0d35b3f7624ad15369",
  candidateMirrorTagObject: "6ff387d546b8131ae93be6ca79a5946b650b6068",
  checksumSha256: "fb6476b54f1b60e4118afbcc5e5578cae786c7e0115b5ba46fd4a3ed3ab4539c",
  commit: "69b16d9bb80c3291c48199d9d5c4359f6f4ee37d",
  commitCount: 26,
  parent: failedRc29.commit,
  releaseDigest: "4bb4771ebc7c077d360eb13e5a175e84c000419c34e8499be9122dbdf58da066",
  tag: "intranet-script-core-0.1.0-rc.30",
  tree: "f9b2b51b510738f3493d1754e78273316d1707e9",
});
const frozenRc31 = Object.freeze({
  commit: "dffc954474db4ec050760b83a2a990a93d5149a9",
  commitCount: 27,
  parent: failedRc30.commit,
  tag: "intranet-script-core-0.1.0-rc.31",
  tagObject: "668018a6f80ee676f8580d6217a5dd45430474a4",
  tree: "feee2f57754fa2a6664c91b041d881fd0acd3f13",
});
const frozenRc32 = Object.freeze({
  commit: "205a085568c511e3d127b84a3e9ed110d4bc925e",
  commitCount: 28,
  parent: frozenRc31.commit,
  tag: "intranet-script-core-0.1.0-rc.32",
  tagObject: "f2775946490380c5252cbd362d5350f56b2c70cb",
  tree: "0fd0a0fe8c7650d6a761472d429e8cd0b46a4b51",
});
const failedRc33 = Object.freeze({
  candidateMirrorTagObject: "728362710b3b580e3ec80b6a67b1825cd3ce78bc",
  commit: "773b6c730a6a98f2eef5e9b41ad2947c6c9f17b6",
  commitCount: 29,
  parent: frozenRc32.commit,
  tag: "intranet-script-core-0.1.0-rc.33",
  tree: "e5763992f85a7399f82505fa3afaabdf88ce4ae2",
});
const failedRc34 = Object.freeze({
  candidateMirrorTagObject: "9475247804a232d4f7e5867f8cd01a2d77ef8a25",
  commit: "c429bf69ea24a3a5325789701fca52faae9b0568",
  commitCount: 30,
  parent: failedRc33.commit,
  tag: "intranet-script-core-0.1.0-rc.34",
  tree: "49f81200864566686f01abf9a209671483aeff51",
});
const failedRc35 = Object.freeze({
  commit: "08d4ca928d4eec5e96506cdaf726c64f14837924",
  commitCount: 31,
  parent: failedRc34.commit,
  tag: "intranet-script-core-0.1.0-rc.35",
  tree: "b2d7f3c2a5fe53bc69c56ed7d3eee1f17b85ef55",
});
const failedRc36 = Object.freeze({
  commit: "d22ac9fdce1144f8b67bfee3b365559ee92f5b9b",
  commitCount: 32,
  parent: failedRc35.commit,
  tag: "intranet-script-core-0.1.0-rc.36",
  tree: "748bd9a1df0c92e70a59c3bf2d898ac98121e578",
});
const failedRc37 = Object.freeze({
  commit: "6e092da2ab2c27ffc0153e47c9f4d14bf7bf66ec",
  commitCount: 33,
  parent: failedRc36.commit,
  tag: "intranet-script-core-0.1.0-rc.37",
  tree: "1fab8a7b5b6e355ee0bb72b6490e864b4fdc1267",
});
const failedRc38 = Object.freeze({
  commit: "f9a79c6dfe4d914ad9bb849bb923f91d2caa800d",
  commitCount: 34,
  parent: failedRc37.commit,
  tag: "intranet-script-core-0.1.0-rc.38",
  tree: "347164fd98766ba32fb229fb155e7881b2e9546c",
});
const failedRc39 = Object.freeze({
  commit: "04082eb7ad7b0488fd814e13daaacfc66babe713",
  commitCount: 35,
  parent: failedRc38.commit,
  tag: "intranet-script-core-0.1.0-rc.39",
  tree: "388a7e6e3e9fe467355e0fbef64290a6185fc20a",
});
const failedRc40 = Object.freeze({
  commit: "1a3a670ba0a2663116f933b1731e7a391d60c139",
  commitCount: 36,
  parent: failedRc39.commit,
  tag: "intranet-script-core-0.1.0-rc.40",
  tree: "036367028847ab8a1819f0534898deaf276c1c4a",
});
const failedRc41 = Object.freeze({
  commit: "51e31037a997df6ff50cfca015234c384e4ba23f",
  commitCount: 37,
  parent: failedRc40.commit,
  tag: "intranet-script-core-0.1.0-rc.41",
  tree: "ca19c37ae99dfd53d6a648bc161202d8a5a2708d",
});
const failedRc42 = Object.freeze({
  commit: "e95fd44c8706a4a774986ddffe007ee600d85a44",
  commitCount: 38,
  parent: failedRc41.commit,
  tag: "intranet-script-core-0.1.0-rc.42",
  tree: "b35baf0917bbcae065e48ef89e1b62aaee5e9228",
});
const failedRc20R3Evidence = Object.freeze({
  commit: "c90a902e3071db4058f5c2c0794ca895af96a564",
  parent: frozenRc18.commit,
  tag: failedRc20.tag,
  candidateMirrorTagObject: "252ee54a5c3d74851aea455f26bc975d73b9fbeb",
  tree: "6c7b87571b4695a65165c6e5b5e1d139edb25d34",
  releaseDigest: "0a09a745471c598477da83e048098c381931f9803db27b3e9cb35fd6506a2c92",
  manifestSha256: "841df5c85ae16e83ec560795e7962121814c4b2ed6fd34d34ec662aad787b625",
  offlineTransition: Object.freeze({
    result: "FAIL",
    code: "OFFLINE_TRANSITION_DISPATCHER_FAILED",
    detail: "rollback-baseline-to-candidate-pass",
    childCode: "LIFECYCLE_ROLLBACK_RELEASE_INVALID",
  }),
});
const frozenRc4Publication = Object.freeze({
  id: 363705657,
  bodySha256: "e3482f7fa44a10b0dfb2d76362fb9dc4530ca712bdb31eb495b495b4551fb86f",
  createdAt: "2026-08-02T04:51:20Z",
  name: "intranet-script-core 0.1.0-rc.4",
  publishedAt: "2026-08-02T05:22:05Z",
  releaseDigest: "df11b4a54fc4f896b35d04f6182dd76e83ba28d77faaeb08f9dc3bbb8073b72b",
  targetCommitish: frozenRc4.commit,
  assets: Object.freeze([
    Object.freeze({
      id: 498591786,
      name: "intranet-script-core-0.1.0-rc.4.build-receipt.json",
      size: 1148,
      sha256: "58dca0fcfe0afd12776b9a723ac31d0e438d03a8fbdb75be0343939bef7e6fae",
      createdAt: "2026-08-02T05:22:32Z",
      updatedAt: "2026-08-02T05:22:32Z",
    }),
    Object.freeze({
      id: 498662350,
      name: "intranet-script-core-0.1.0-rc.4.zip",
      size: 397032496,
      sha256: "e51a9c0346c8dc523fd9b5edab7504079328e047edf8f288a4cc06566de952e0",
      createdAt: "2026-08-02T07:00:56Z",
      updatedAt: "2026-08-02T08:59:46Z",
    }),
    Object.freeze({
      id: 498591805,
      name: "intranet-script-core-0.1.0-rc.4.zip.sha256",
      size: 102,
      sha256: "999998158e10f9755bdc1d08f5b3c2f83313a8d33aeb386cb3b1896f64290869",
      createdAt: "2026-08-02T05:22:33Z",
      updatedAt: "2026-08-02T05:22:33Z",
    }),
  ]),
});
const frozenRc7Publication = Object.freeze({
  id: 363963877,
  bodySha256: "3ed87a22356e5117e99ab6fc4a2ed209f2f77231d65dbe1d63bd0ead04ca525f",
  createdAt: "2026-08-02T19:04:02Z",
  name: "intranet-script-core 0.1.0-rc.7",
  publishedAt: "2026-08-03T04:30:57Z",
  releaseDigest: "b4c226481705f1fd7a4342ca4fa856b3db1ee212846f0d6513b72bb3b5761507",
  targetCommitish: "main",
  assets: Object.freeze([
    Object.freeze({
      id: 499527199,
      name: "intranet-script-core-0.1.0-rc.7.build-receipt.json",
      size: 1148,
      sha256: "f01f09ac8090695a157fa5ec9cd19fd17cd48caaa2eda0d7dc6ea7e5af36d8b5",
      createdAt: "2026-08-03T02:52:13Z",
      updatedAt: "2026-08-03T02:52:13Z",
    }),
    Object.freeze({
      id: 499527198,
      name: "intranet-script-core-0.1.0-rc.7.zip",
      size: 397096630,
      sha256: "148aa4a3830e68ff14d0b0ed613a60e8bdf85f41c701b02aa0223b5e9c23fac0",
      createdAt: "2026-08-03T02:52:13Z",
      updatedAt: "2026-08-03T04:30:56Z",
    }),
    Object.freeze({
      id: 499527204,
      name: "intranet-script-core-0.1.0-rc.7.zip.sha256",
      size: 102,
      sha256: "3ba3d2a0b95835811189a259097d323b0074719a5371762e927f0237b16c57a3",
      createdAt: "2026-08-03T02:52:13Z",
      updatedAt: "2026-08-03T02:52:14Z",
    }),
  ]),
});
const frozenRc8Publication = Object.freeze({
  id: 364222272,
  bodySha256: "a9ffd931c17c704b336e8e77260508e6f26c8db59f58f3d318c9362063682cd1",
  createdAt: "2026-08-03T12:45:58Z",
  name: "intranet-script-core 0.1.0-rc.8",
  publishedAt: "2026-08-03T13:14:18Z",
  releaseDigest: "b2f0945f883b96ffeb658cb9b13006997523b9e7974cd5a0384d5c003e7b880d",
  targetCommitish: "main",
  assets: Object.freeze([
    Object.freeze({
      id: 500070961,
      name: "intranet-script-core-0.1.0-rc.8.build-receipt.json",
      size: 1148,
      sha256: "d42003b12f5d17d73fc62309e62294bf08fdd4072092a57c84f9a912c8481f1a",
      createdAt: "2026-08-03T13:05:32Z",
      updatedAt: "2026-08-03T13:05:32Z",
    }),
    Object.freeze({
      id: 500070962,
      name: "intranet-script-core-0.1.0-rc.8.zip",
      size: 397144907,
      sha256: "4d86410fff66121029d98ef290cbb34ff441516a938775cfa18807697ed46b95",
      createdAt: "2026-08-03T13:05:32Z",
      updatedAt: "2026-08-03T13:14:16Z",
    }),
    Object.freeze({
      id: 500070963,
      name: "intranet-script-core-0.1.0-rc.8.zip.sha256",
      size: 102,
      sha256: "8abe8e9c3d9af76ed42be0760e75009f6b3ba82b480c55c29c172096ed284cda",
      createdAt: "2026-08-03T13:05:32Z",
      updatedAt: "2026-08-03T13:05:32Z",
    }),
  ]),
});
const frozenRc14Publication = Object.freeze({
  id: 365226821,
  bodySha256: "d71f739b6083503a4dc20def6021a320fac01c056b18163f576187c5b9ff3676",
  createdAt: "2026-08-04T19:03:34Z",
  name: "intranet-script-core 0.1.0-rc.14",
  publishedAt: "2026-08-05T00:45:44Z",
  releaseDigest: "d1bf9ff82d311e0845c5a81aaa974ffd2399f019816ed79fc346923013bb121e",
  targetCommitish: "main",
  assets: Object.freeze([
    Object.freeze({
      id: 501983249,
      name: "intranet-script-core-0.1.0-rc.14.build-receipt.json",
      size: 1151,
      sha256: "291b2249010d6c5b4002090e5dfc15f0a3979daf103c447cb091a76f5fb21903",
      createdAt: "2026-08-05T00:44:37Z",
      updatedAt: "2026-08-05T00:44:37Z",
    }),
    Object.freeze({
      id: 501983247,
      name: "intranet-script-core-0.1.0-rc.14.zip",
      size: 397265262,
      sha256: "163c37e51e3f571b1cbf60208f7c022d2dd0164223c4b813e2fc4bafa18ab458",
      createdAt: "2026-08-05T00:44:37Z",
      updatedAt: "2026-08-05T00:45:43Z",
    }),
    Object.freeze({
      id: 501983248,
      name: "intranet-script-core-0.1.0-rc.14.zip.sha256",
      size: 103,
      sha256: "dc47e96cdef52e5a505480c6881ec822884794b3b8120b57382bfc5aa3a0556c",
      createdAt: "2026-08-05T00:44:37Z",
      updatedAt: "2026-08-05T00:44:37Z",
    }),
  ]),
});
const frozenRc15Publication = Object.freeze({
  id: 365736898,
  bodySha256: "809df7dc873cc126c3d40a0d058a3a12218500f6902d49d6a0ff90479fedf4d3",
  createdAt: "2026-08-05T17:41:36Z",
  name: "intranet-script-core 0.1.0-rc.15",
  publishedAt: "2026-08-05T18:33:42Z",
  releaseDigest: "2f5034af666231be3752c8eef9bab2f43cbd4c1efb679745032b6d4c4b751310",
  targetCommitish: "main",
  assets: Object.freeze([
    Object.freeze({
      id: 502953333,
      name: "intranet-script-core-0.1.0-rc.15.build-receipt.json",
      size: 1151,
      sha256: "2218312221b5bdcd303645faad31842d0f1f471c5582a94c578026f399dbfab7",
      createdAt: "2026-08-05T18:32:32Z",
      updatedAt: "2026-08-05T18:32:32Z",
    }),
    Object.freeze({
      id: 502953331,
      name: "intranet-script-core-0.1.0-rc.15.zip",
      size: 396959628,
      sha256: "5c858ab4551c1bb7187689a737fca7f114b89793bd1c5558693851bc07dc57e3",
      createdAt: "2026-08-05T18:32:32Z",
      updatedAt: "2026-08-05T18:33:41Z",
    }),
    Object.freeze({
      id: 502953332,
      name: "intranet-script-core-0.1.0-rc.15.zip.sha256",
      size: 103,
      sha256: "ad56dbb2255280acf8d5d4fc12d5a070aa5f773927a4d89f50f967b10abbbf65",
      createdAt: "2026-08-05T18:32:32Z",
      updatedAt: "2026-08-05T18:32:32Z",
    }),
  ]),
});
const frozenRc16Publication = Object.freeze({
  id: 366016236,
  bodySha256: "3669bd5304ae07a3cc1b6e00696e7425d28053468aae6e2e1dab92909d17ca5f",
  createdAt: "2026-08-06T05:45:30Z",
  name: "intranet-script-core 0.1.0-rc.16",
  publishedAt: "2026-08-06T06:40:42Z",
  releaseDigest: "eb68b790a81bbe3df94e8ab49a19d96da194e0bb7e29e964b113c6fcff7c3edb",
  targetCommitish: "main",
  assets: Object.freeze([
    Object.freeze({
      id: 503579888,
      name: "intranet-script-core-0.1.0-rc.16.build-receipt.json",
      size: 1151,
      sha256: "46594d66b931c0ca627efaaf0232f68a2374ab16b7261813c769ef1deae3b425",
      createdAt: "2026-08-06T06:39:25Z",
      updatedAt: "2026-08-06T06:39:25Z",
    }),
    Object.freeze({
      id: 503579889,
      name: "intranet-script-core-0.1.0-rc.16.zip",
      size: 396965474,
      sha256: "8323e794e4e4b59caad3a884f9cdac07a8a42ed77cb66bc2d1ab39380c8b679c",
      createdAt: "2026-08-06T06:39:25Z",
      updatedAt: "2026-08-06T06:40:32Z",
    }),
    Object.freeze({
      id: 503579894,
      name: "intranet-script-core-0.1.0-rc.16.zip.sha256",
      size: 103,
      sha256: "9c2c7f99503e7aa50260ebeffe1d0866c4f5ffe1748e0f0872be98f6cc4bcf98",
      createdAt: "2026-08-06T06:39:25Z",
      updatedAt: "2026-08-06T06:39:26Z",
    }),
  ]),
});
const frozenRc17Publication = Object.freeze({
  id: 366345833,
  bodySha256: "e73941a0cca176041b7f1f08d017d62d7e4744fa5835721c5cd39ce88a94c7a9",
  createdAt: "2026-08-06T15:53:43Z",
  name: "intranet-script-core 0.1.0-rc.17",
  publishedAt: "2026-08-06T16:46:10Z",
  releaseDigest: "c6114c0107d47efa4bc51278b4b384639b982da6e9ff0a9d4b9856d80b7a03c2",
  targetCommitish: "main",
  assets: Object.freeze([
    Object.freeze({
      id: 504135916,
      name: "intranet-script-core-0.1.0-rc.17.build-receipt.json",
      size: 1151,
      sha256: "21363b41207f84e45f5f87515551c982824a5e7f7d85e6ba839b123253b20d4e",
      createdAt: "2026-08-06T16:45:01Z",
      updatedAt: "2026-08-06T16:45:01Z",
    }),
    Object.freeze({
      id: 504135918,
      name: "intranet-script-core-0.1.0-rc.17.zip",
      size: 397013708,
      sha256: "cb0cbfdecd81f06bb964ab17cdcbfb99457f3739f4114623c104044b707a4585",
      createdAt: "2026-08-06T16:45:01Z",
      updatedAt: "2026-08-06T16:46:09Z",
    }),
    Object.freeze({
      id: 504135919,
      name: "intranet-script-core-0.1.0-rc.17.zip.sha256",
      size: 103,
      sha256: "b327e23562ca7ef13495fc63c5ad4e95438ae5d8c95145359e18bcdfdc52ae7c",
      createdAt: "2026-08-06T16:45:01Z",
      updatedAt: "2026-08-06T16:45:01Z",
    }),
  ]),
});
const frozenRc18Publication = Object.freeze({
  id: 366858855,
  bodySha256: "b1fc49d56defca60992f9970c9b4d6f3f1914bde27d0ebe6e9e0606c4018d285",
  createdAt: "2026-08-07T15:44:46Z",
  name: "intranet-script-core 0.1.0-rc.18",
  publishedAt: "2026-08-07T15:59:48Z",
  releaseDigest: "b6669bfa497e01f60d352d41342bdfeb97645291fdbd5dc0e86f1c2da7145fec",
  targetCommitish: "main",
  assets: Object.freeze([
    Object.freeze({
      id: 505351136,
      name: "intranet-script-core-0.1.0-rc.18.build-receipt.json",
      size: 1151,
      sha256: "b7e1e9af9e2688e472672e6d565c2f96f745359421907e47c4893d3ce26b8460",
      createdAt: "2026-08-07T15:58:41Z",
      updatedAt: "2026-08-07T15:58:41Z",
    }),
    Object.freeze({
      id: 505351134,
      name: "intranet-script-core-0.1.0-rc.18.zip",
      size: 397024621,
      sha256: "8d7bdbc7346f117cca7308b0d02e83f3924b10549e8466aa318ccf6e6bee880b",
      createdAt: "2026-08-07T15:58:41Z",
      updatedAt: "2026-08-07T15:59:46Z",
    }),
    Object.freeze({
      id: 505351135,
      name: "intranet-script-core-0.1.0-rc.18.zip.sha256",
      size: 103,
      sha256: "cf9d793e66af28c1d53eb2cfa64604e4d86c7590e8b2a6a6b856178c8201713a",
      createdAt: "2026-08-07T15:58:41Z",
      updatedAt: "2026-08-07T15:58:41Z",
    }),
  ]),
});
const frozenRc21Publication = Object.freeze({
  id: 367259721,
  bodySha256: "dd943159b4719c0166aff7508cf2109034dbb7d0de5a5c927c86f16487ef7cfc",
  createdAt: "2026-08-08T16:12:51Z",
  name: "intranet-script-core 0.1.0-rc.21",
  publishedAt: "2026-08-08T18:18:01Z",
  releaseDigest: "570baada1f4a222ab08cddb2fdd1046868e9a451d6876794be87301ad86f2b87",
  targetCommitish: "main",
  assets: Object.freeze([
    Object.freeze({
      id: 506596006,
      name: "intranet-script-core-0.1.0-rc.21.build-receipt.json",
      size: 1151,
      sha256: "671906f2ec65eedb032704d26da9cb07fc15b8b7f2893b1cce0d949cb9a174a7",
      createdAt: "2026-08-08T17:27:10Z",
      updatedAt: "2026-08-08T17:27:10Z",
    }),
    Object.freeze({
      id: 506596007,
      name: "intranet-script-core-0.1.0-rc.21.zip",
      size: 397048785,
      sha256: "999401cda5217b7d894b0717a0fbb7b5a4b3cb2f497a31583423d7405512cc13",
      createdAt: "2026-08-08T17:27:10Z",
      updatedAt: "2026-08-08T18:18:00Z",
    }),
    Object.freeze({
      id: 506596008,
      name: "intranet-script-core-0.1.0-rc.21.zip.sha256",
      size: 103,
      sha256: "ff2f24f4cdbd9bb36ade47e6fc48c0227669091dc55385f4578a17bca52153af",
      createdAt: "2026-08-08T17:27:10Z",
      updatedAt: "2026-08-08T17:27:10Z",
    }),
  ]),
});
const frozenRc22Publication = Object.freeze({
  id: 367377458,
  bodySha256: "a73d8f1d0bacebd0da27b3c009aa32eed4e99c8e2861ce40111a7c3b7aac1e17",
  createdAt: "2026-08-09T02:55:46Z",
  name: "intranet-script-core 0.1.0-rc.22",
  publishedAt: "2026-08-09T04:30:58Z",
  releaseDigest: "4949d3b7bb715f70068421854c1e268d0700b1d13f1ae69f245bc3bc784f2070",
  targetCommitish: "main",
  assets: Object.freeze([
    Object.freeze({
      id: 507108703,
      name: "intranet-script-core-0.1.0-rc.22.build-receipt.json",
      size: 1151,
      sha256: "adf41a1f754d5e66e6145f0b85951414c7f9831ec0a215fb26dca12891816b51",
      createdAt: "2026-08-09T04:29:29Z",
      updatedAt: "2026-08-09T04:29:29Z",
    }),
    Object.freeze({
      id: 507108704,
      name: "intranet-script-core-0.1.0-rc.22.zip",
      size: 397048785,
      sha256: "0055cc883f5ce391db16cb325bd107a7cd849671493eb9193fb2170468e8be10",
      createdAt: "2026-08-09T04:29:29Z",
      updatedAt: "2026-08-09T04:30:57Z",
    }),
    Object.freeze({
      id: 507108701,
      name: "intranet-script-core-0.1.0-rc.22.zip.sha256",
      size: 103,
      sha256: "becb46d3b826b436f4075fd8475469faf47922142ffa2fe6e42b2c6804c70ba7",
      createdAt: "2026-08-09T04:29:29Z",
      updatedAt: "2026-08-09T04:29:29Z",
    }),
  ]),
});
const frozenRc23Publication = Object.freeze({
  id: 367443848,
  bodySha256: "f7f46867496d9bb716afba2890e20346eb2a72ae87caa648d2acb4bd846d561b",
  createdAt: "2026-08-09T07:48:27Z",
  name: "intranet-script-core 0.1.0-rc.23",
  publishedAt: "2026-08-09T10:15:24Z",
  releaseDigest: "6c8b09380c971ce372532b64fc0fa19c40504b1c68270e15bf5de8eebcf34f17",
  targetCommitish: "main",
  assets: Object.freeze([
    Object.freeze({
      id: 507382131,
      name: "intranet-script-core-0.1.0-rc.23.build-receipt.json",
      size: 1151,
      sha256: "da41d594721d3469f0ed6bd9b23ceb60e36bb6b76b62f5a6b111532ca71cbdcd",
      createdAt: "2026-08-09T10:11:19Z",
      updatedAt: "2026-08-09T10:11:20Z",
    }),
    Object.freeze({
      id: 507382130,
      name: "intranet-script-core-0.1.0-rc.23.zip",
      size: 397048785,
      sha256: "22cc350827338e99caa0239e71a52c4c3e7381cd1e5f4312a973f5eff483cd07",
      createdAt: "2026-08-09T10:11:19Z",
      updatedAt: "2026-08-09T10:15:23Z",
    }),
    Object.freeze({
      id: 507382132,
      name: "intranet-script-core-0.1.0-rc.23.zip.sha256",
      size: 103,
      sha256: "372df445b597342e68f98248ebd27c21c7a11394d2177b887d324f791f21a4c2",
      createdAt: "2026-08-09T10:11:20Z",
      updatedAt: "2026-08-09T10:11:20Z",
    }),
  ]),
});
const frozenRc25Publication = Object.freeze({
  id: 368040650,
  bodyBytes: 52963,
  bodySha256: "ddd8f349555e69b47e6517ead2198d1a6b5cb6172a23e856287f0ceb127c32ff",
  createdAt: "2026-08-10T13:44:39Z",
  name: "intranet-script-core 0.1.0-rc.25",
  publishedAt: "2026-08-10T18:23:50Z",
  releaseDigest: "ea1eaea395d9ed52f077acb0516c3687751df3bc975d0de89caed36321f47ea1",
  targetCommitish: "main",
  assets: Object.freeze([
    Object.freeze({
      id: 508954195,
      name: "intranet-script-core-0.1.0-rc.25.build-receipt.json",
      size: 1151,
      sha256: "e2e2e40cbbba579cca6a48eddc5ac26379bd1d199a39d335511712bf0b7480ba",
      createdAt: "2026-08-10T16:01:11Z",
      updatedAt: "2026-08-10T16:01:11Z",
    }),
    Object.freeze({
      id: 509065521,
      name: "intranet-script-core-0.1.0-rc.25.zip",
      size: 397048785,
      sha256: "cb9786e47394206d0ae2ee4e15c3b384e836a4eaae9f9dab6fd48cf6e99f6dcf",
      createdAt: "2026-08-10T17:46:05Z",
      updatedAt: "2026-08-10T18:23:49Z",
    }),
    Object.freeze({
      id: 508954207,
      name: "intranet-script-core-0.1.0-rc.25.zip.sha256",
      size: 103,
      sha256: "90b6e7a9834f8c4965b2858835acbff3fd80aa55fbb5157563cc28c0c106a3ef",
      createdAt: "2026-08-10T16:01:11Z",
      updatedAt: "2026-08-10T16:01:11Z",
    }),
  ]),
});
const frozenRc26Publication = Object.freeze({
  id: 368882000,
  bodyBytes: 56563,
  bodySha256: "97b225372e5343dd17c3ee89675a60b4642a062b36d742dacfe64c761969b659",
  createdAt: "2026-08-11T20:46:53Z",
  name: "intranet-script-core 0.1.0-rc.26",
  publishedAt: "2026-08-11T22:11:22Z",
  releaseDigest: "9ff1ac5b78a37a16954f9e1bccfa2e39368bedfd90791a9b64140981657b13ee",
  targetCommitish: "main",
  assets: Object.freeze([
    Object.freeze({
      id: 510700492,
      name: "intranet-script-core-0.1.0-rc.26.build-receipt.json",
      size: 1151,
      sha256: "8051473799af8417ecbb4c043c7ea60fc9902931664ab3ee269289a9f165b0c4",
      createdAt: "2026-08-11T22:09:12Z",
      updatedAt: "2026-08-11T22:09:12Z",
    }),
    Object.freeze({
      id: 510700493,
      name: "intranet-script-core-0.1.0-rc.26.zip",
      size: 397059118,
      sha256: "4783c5fed495b1b39142ac5b5076c3f35e102b882f74dec47a83508598792f18",
      createdAt: "2026-08-11T22:09:12Z",
      updatedAt: "2026-08-11T22:10:19Z",
    }),
    Object.freeze({
      id: 510700494,
      name: "intranet-script-core-0.1.0-rc.26.zip.sha256",
      size: 103,
      sha256: "a4c707654721235725b63528149527c872048359a5ef4cc4e91707ffb6b65f60",
      createdAt: "2026-08-11T22:09:12Z",
      updatedAt: "2026-08-11T22:09:12Z",
    }),
  ]),
});
const frozenRc27Publication = Object.freeze({
  id: 369443665,
  bodyBytes: 59234,
  bodySha256: "0e0fb90f1b758386f62e6b48729c50c47275073e5908b92edc903e3d699720a9",
  createdAt: "2026-08-12T16:51:15Z",
  name: "intranet-script-core 0.1.0-rc.27",
  publishedAt: "2026-08-12T18:24:28Z",
  releaseDigest: "83c507f60894d5f856148a4ee0706b95f951c8b02b82228643f2d9c1e8026933",
  targetCommitish: "main",
  assets: Object.freeze([
    Object.freeze({
      id: 511917058,
      name: "intranet-script-core-0.1.0-rc.27.build-receipt.json",
      size: 1151,
      sha256: "97b0b66d943d10436d8b498c3b4845f8cc7aa422e6dfe5741323bcada79bc3dd",
      createdAt: "2026-08-12T18:21:00Z",
      updatedAt: "2026-08-12T18:21:01Z",
    }),
    Object.freeze({
      id: 511917059,
      name: "intranet-script-core-0.1.0-rc.27.zip",
      size: 397060722,
      sha256: "813d2b705ef9c773ddbb0b0f3d27718441b24aa7145d58fa2d83f09b1b1a5370",
      createdAt: "2026-08-12T18:21:00Z",
      updatedAt: "2026-08-12T18:22:09Z",
    }),
    Object.freeze({
      id: 511917062,
      name: "intranet-script-core-0.1.0-rc.27.zip.sha256",
      size: 103,
      sha256: "d20892f21c690a41ba4e6957d3381fb6aa18b2b7fc6141a3366ae9e8a1bcf2ec",
      createdAt: "2026-08-12T18:21:01Z",
      updatedAt: "2026-08-12T18:21:01Z",
    }),
  ]),
});
const frozenRc31Publication = Object.freeze({
  id: 370350100,
  bodyAsciiReplacementSha256: "c630777d45352738dacc12b2c93de2ae1aae8c07c62221e9d6421dbb4f8f8509",
  bodyBytes: 75714,
  bodyCharacters: 75056,
  bodySha256: "29c564c4fc3aad141a3865293c44e18ed1abae7be0b867d323397e0d5dffe47a",
  createdAt: "2026-08-14T03:57:23Z",
  name: "intranet-script-core 0.1.0-rc.31",
  publishedAt: "2026-08-14T06:08:58Z",
  releaseDigest: "2a9f7feaa66969e60d20a064541e5e9b7da7d0c7eb74b2b69ca8735bb934bde8",
  targetCommitish: "main",
  assets: Object.freeze([
    Object.freeze({
      id: 513916469,
      name: "intranet-script-core-0.1.0-rc.31.build-receipt.json",
      size: 1151,
      sha256: "f11649468ad9b879bccca0e65caa92858d117496df5d85fe4d4e854c6e80e03f",
      createdAt: "2026-08-14T04:18:51Z",
      updatedAt: "2026-08-14T04:18:51Z",
    }),
    Object.freeze({
      id: 513916471,
      name: "intranet-script-core-0.1.0-rc.31.zip",
      size: 397072262,
      sha256: "c7fd0403156d2f40da2e7c30c34f084b65b1775a9a3f1af394d9772180f14aca",
      createdAt: "2026-08-14T04:18:51Z",
      updatedAt: "2026-08-14T06:08:56Z",
    }),
    Object.freeze({
      id: 513916472,
      name: "intranet-script-core-0.1.0-rc.31.zip.sha256",
      size: 103,
      sha256: "ac4442433276d952f831802bcc16a4aa5b4b52605df83566dfc0b10b1c4a22b9",
      createdAt: "2026-08-14T04:18:51Z",
      updatedAt: "2026-08-14T04:18:52Z",
    }),
  ]),
});
const frozenRc32Publication = Object.freeze({
  id: 370808275,
  bodyAsciiReplacementSha256: "9fa6995ddd6c20ebcbb9900ffb6f4f9e808313cedffe18405949d27c4d645677",
  bodyBytes: 80206,
  bodyCharacters: 79518,
  bodySha256: "277555e49b769dde78d785ec77652a50a7eb298f1e022f858a0ddd4fd44ccd05",
  createdAt: "2026-08-14T19:57:46Z",
  immutable: false,
  name: "intranet-script-core 0.1.0-rc.32",
  publishedAt: "2026-08-14T20:30:21Z",
  updatedAt: "2026-08-14T20:30:21Z",
  releaseDigest: "95ec81d413c14c5acb6b16c1d92df53ec35c24560af71d160e5f498f7586bd66",
  targetCommitish: "main",
  assets: Object.freeze([
    Object.freeze({
      id: 514885245,
      name: "intranet-script-core-0.1.0-rc.32.build-receipt.json",
      size: 1151,
      sha256: "8f8bdccf882d7b0c9381788dda654c3eaf578d45cff02b26f21ba0c9b201f988",
      createdAt: "2026-08-14T20:29:10Z",
      updatedAt: "2026-08-14T20:29:10Z",
    }),
    Object.freeze({
      id: 514885244,
      name: "intranet-script-core-0.1.0-rc.32.zip",
      size: 397083091,
      sha256: "a0ca256a05006d6221bf71d6db095ef575683204716177b094d440c2008a96ba",
      createdAt: "2026-08-14T20:29:10Z",
      updatedAt: "2026-08-14T20:30:19Z",
    }),
    Object.freeze({
      id: 514885250,
      name: "intranet-script-core-0.1.0-rc.32.zip.sha256",
      size: 103,
      sha256: "75c47b78febcf99d9740d6cba1f9ad332a0b4ee1ebb8fae713dccd9bb5537660",
      createdAt: "2026-08-14T20:29:10Z",
      updatedAt: "2026-08-14T20:29:10Z",
    }),
  ]),
});
const expectedDescription = "Turn a test case into a Playwright script with OpenCode.";
const expectedAssetNames = [
  "intranet-script-core-0.1.0-rc.43.build-receipt.json",
  "intranet-script-core-0.1.0-rc.43.zip",
  "intranet-script-core-0.1.0-rc.43.zip.sha256",
];
const expectedPublicTags = [
  frozenRc4.tag,
  frozenRc7.tag,
  frozenRc8.tag,
  frozenRc14.tag,
  frozenRc15.tag,
  frozenRc16.tag,
  frozenRc17.tag,
  frozenRc18.tag,
  frozenRc21.tag,
  frozenRc22.tag,
  frozenRc23.tag,
  frozenRc25.tag,
  frozenRc26.tag,
  frozenRc27.tag,
  frozenRc31.tag,
  frozenRc32.tag,
  expectedTag,
]
  .sort((left, right) => left.localeCompare(right, "en"));
const fixtureGitEnvironment = Object.freeze({
  GIT_AUTHOR_DATE: "2026-08-04T00:00:00Z",
  GIT_COMMITTER_DATE: "2026-08-04T00:00:00Z",
});
let cachedValidRc43AssetBodies = null;

test("the publication verifier rejects failed rc.35 as the retired candidate identity", async () => {
  let requestCount = 0;
  const report = await evaluateGitHubPublicationWithInjectedFetch([
    "--repository", repository,
    "--expected-commit", "a".repeat(40),
    "--expected-tag", failedRc35.tag,
    "--release-notes", path.join(repositoryRoot, "RELEASE-NOTES.md"),
    "--assets-directory", repositoryRoot,
    "--local-root", repositoryRoot,
  ], {
    fetchImpl() {
      requestCount += 1;
      throw new Error("retired candidate reached transport");
    },
  });

  assert.equal(requestCount, 0);
  assert.deepEqual(report.violations, [{
    code: "TAG_ARGUMENT_INVALID",
    argument: "--expected-tag",
    expected: expectedTag,
  }]);
  assert.equal(report.verificationMode, "injected-test");
  assert.equal(report.publicationVerdict, "NOT_ISSUED");
  assert.equal(JSON.stringify(report).includes("retired candidate reached transport"), false);
});

test("the publication verifier admits rc.43 as the current candidate identity", async () => {
  const fixture = await createPublicationFixture();
  const rc43Tag = "intranet-script-core-0.1.0-rc.43";
  let requestCount = 0;
  try {
    const arguments_ = verifierArguments(fixture);
    arguments_[arguments_.indexOf("--expected-tag") + 1] = rc43Tag;
    const report = await evaluateGitHubPublicationWithInjectedFetch(arguments_, {
      fetchImpl() {
        requestCount += 1;
        throw new Error("rc.43 argument policy admitted");
      },
    });

    assert.equal(
      report.violations.some(({ code }) => code === "TAG_ARGUMENT_INVALID"),
      false,
      JSON.stringify(report),
    );
    assert.ok(requestCount > 0, "accepted rc.43 arguments must reach canonical API evaluation");
    assert.equal(JSON.stringify(report).includes("rc.43 argument policy admitted"), false);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects consumed rc.42 as a current candidate argument", async () => {
  let requestCount = 0;
  const report = await evaluateGitHubPublicationWithInjectedFetch([
    "--repository", repository,
    "--expected-commit", "a".repeat(40),
    "--expected-tag", failedRc42.tag,
    "--release-notes", path.join(repositoryRoot, "RELEASE-NOTES.md"),
    "--assets-directory", repositoryRoot,
    "--local-root", repositoryRoot,
  ], {
    fetchImpl() {
      requestCount += 1;
      throw new Error("consumed rc.42 reached transport");
    },
  });

  assert.equal(requestCount, 0);
  assert.deepEqual(report.violations, [{
    code: "TAG_ARGUMENT_INVALID",
    argument: "--expected-tag",
    expected: expectedTag,
  }]);
  assert.equal(JSON.stringify(report).includes("consumed rc.42 reached transport"), false);
});

function sha256(buffer) {
  return createHash("sha256").update(buffer).digest("hex");
}

function canonicalJson(value) {
  return JSON.stringify(sortValue(value));
}

function sortValue(value) {
  if (Array.isArray(value)) return value.map(sortValue);
  if (value === null || typeof value !== "object" || Object.getPrototypeOf(value) !== Object.prototype) {
    return value;
  }
  return Object.fromEntries(
    Object.keys(value).sort((left, right) => left.localeCompare(right, "en"))
      .map((key) => [key, sortValue(value[key])]),
  );
}

function expectedFrozenPublication(source, publication, { downloadSmallAssets = true } = {}) {
  return {
    release: {
      id: publication.id,
      name: publication.name,
      tagName: source.tag,
      targetCommitish: publication.targetCommitish,
      prerelease: true,
      draft: false,
      ...(typeof publication.immutable === "boolean" ? { immutable: publication.immutable } : {}),
      createdAt: publication.createdAt,
      publishedAt: publication.publishedAt,
      ...(typeof publication.updatedAt === "string" ? { updatedAt: publication.updatedAt } : {}),
      ...(Number.isSafeInteger(publication.bodyBytes)
        ? { expectedBodyBytes: publication.bodyBytes, bodyBytes: publication.bodyBytes }
        : {}),
      ...(Number.isSafeInteger(publication.bodyCharacters)
        ? {
            expectedBodyCharacters: publication.bodyCharacters,
            bodyCharacters: publication.bodyCharacters,
          }
        : {}),
      ...(typeof publication.bodyAsciiReplacementSha256 === "string"
        ? {
            expectedBodyAsciiReplacementSha256: publication.bodyAsciiReplacementSha256,
            bodyAsciiReplacementSha256: publication.bodyAsciiReplacementSha256,
          }
        : {}),
      expectedBodySha256: publication.bodySha256,
      bodySha256: publication.bodySha256,
    },
    releaseDigest: publication.releaseDigest,
    assets: publication.assets.map((asset) => {
      const downloaded = downloadSmallAssets && asset.name !== `${source.tag}.zip`;
      return {
        id: asset.id,
        name: asset.name,
        apiSize: asset.size,
        expectedSize: asset.size,
        apiSha256: asset.sha256,
        expectedSha256: asset.sha256,
        createdAt: asset.createdAt,
        updatedAt: asset.updatedAt,
        downloaded,
        downloadedSize: downloaded ? asset.size : null,
        downloadedSha256: downloaded ? asset.sha256 : null,
      };
    }),
  };
}

const frozenRc7ReceiptBody = Buffer.from(`${JSON.stringify({
  archiveName: "intranet-script-core-0.1.0-rc.7.zip",
  archiveSha256: "148aa4a3830e68ff14d0b0ed613a60e8bdf85f41c701b02aa0223b5e9c23fac0",
  inputDigest: "355fdadb0f3f5c0d1ae1db2a1cbd0cfd626d644f964e956e7509b5f59cb366bc",
  manifestSha256: "711a62588e5d623ecd9500baffd1bf04803759563ec16e3ad2632c606978c17a",
  payloadFileCount: 524,
  product: { id: "intranet-script-core", version: "0.1.0-rc.7" },
  purityDigest: "f25d99ec301eff9f052ddb91bcef9eac5ee9b0e32ae74c8b5edcbffb9cfe0f57",
  releaseDigest: frozenRc7Publication.releaseDigest,
  schemaVersion: "intranet-release-build-receipt.v1",
  sourceIdentity: {
    closureAllowlistPath: "source-allowlist.json",
    closureAllowlistSha256: "ed0b49a291e222de2c6fecd3e9b6b610aa2330de022b391697dfcbfe0c1030d1",
    closureDigest: "91816f5be67f5310899616eaca85d8b836e7eec0c101ce447aeddbd70c7417b9",
    commit: frozenRc7.commit,
    releasePolicySha256: "30324a39676c039da8b3cbdc7a828c7e2fc2a01f22a42277a89ed25668659f61",
    tag: { name: frozenRc7.tag, objectId: frozenRc7.tagObject, targetCommit: frozenRc7.commit },
  },
})}\n`, "utf8");
const frozenRc7SidecarBody = Buffer.from(
  "148aa4a3830e68ff14d0b0ed613a60e8bdf85f41c701b02aa0223b5e9c23fac0  intranet-script-core-0.1.0-rc.7.zip\n",
  "utf8",
);
const frozenRc8ReceiptBody = Buffer.from(`${JSON.stringify({
  archiveName: "intranet-script-core-0.1.0-rc.8.zip",
  archiveSha256: "4d86410fff66121029d98ef290cbb34ff441516a938775cfa18807697ed46b95",
  inputDigest: "bfcfb2c42231eb0d8b6e6d5b03fe415f71ceaf0110e84aa6979f5a50a817514c",
  manifestSha256: "f3538470c5023b34bc3a1a27c8c6e5d975839bd0273e0a4f1ee82e89a43fb0fe",
  payloadFileCount: 524,
  product: { id: "intranet-script-core", version: "0.1.0-rc.8" },
  purityDigest: "4e8945980d7be2648e0c3a59c7c28232e97f49a701cf1c64e087b80eb1ab0346",
  releaseDigest: frozenRc8Publication.releaseDigest,
  schemaVersion: "intranet-release-build-receipt.v1",
  sourceIdentity: {
    closureAllowlistPath: "source-allowlist.json",
    closureAllowlistSha256: "27c1be882081beb3012a0b92fb1736f72879be2041b5b13b48173d2d8fa5ecbc",
    closureDigest: "2eb3f700653ea8c73418bfe163fa26fdcc4fbbbf7b27225a04f7deddc5ce2ae1",
    commit: frozenRc8.commit,
    releasePolicySha256: "30324a39676c039da8b3cbdc7a828c7e2fc2a01f22a42277a89ed25668659f61",
    tag: { name: frozenRc8.tag, objectId: frozenRc8.tagObject, targetCommit: frozenRc8.commit },
  },
})}\n`, "utf8");
const frozenRc8SidecarBody = Buffer.from(
  "4d86410fff66121029d98ef290cbb34ff441516a938775cfa18807697ed46b95  intranet-script-core-0.1.0-rc.8.zip\n",
  "utf8",
);
const frozenRc14ReceiptBody = Buffer.from(`${JSON.stringify({
  archiveName: "intranet-script-core-0.1.0-rc.14.zip",
  archiveSha256: "163c37e51e3f571b1cbf60208f7c022d2dd0164223c4b813e2fc4bafa18ab458",
  inputDigest: "36aedf623cc3ee4286c62079650252c9d4f73f4b8862314bd1a2058a776749f5",
  manifestSha256: "37cc39858164142b2f9ce0bb6ce452a52382b5a2da15acdfc96f11ab8c19e491",
  payloadFileCount: 524,
  product: { id: "intranet-script-core", version: "0.1.0-rc.14" },
  purityDigest: "f4a34dfb74164fc853364a515dd92bb9f173737739da89162bc2f17e50f8f386",
  releaseDigest: frozenRc14Publication.releaseDigest,
  schemaVersion: "intranet-release-build-receipt.v1",
  sourceIdentity: {
    closureAllowlistPath: "source-allowlist.json",
    closureAllowlistSha256: "eeb881468ed417f508b8815ae9d4e39c4a0b20cf8071ad858457fac2b34876e4",
    closureDigest: "209054c90d36c4e335d91516abbb0e56a0c1ff6c744ffbd71ea894cd533a0e17",
    commit: frozenRc14.commit,
    releasePolicySha256: "30324a39676c039da8b3cbdc7a828c7e2fc2a01f22a42277a89ed25668659f61",
    tag: { name: frozenRc14.tag, objectId: frozenRc14.tagObject, targetCommit: frozenRc14.commit },
  },
})}\n`, "utf8");
const frozenRc14SidecarBody = Buffer.from(
  "163c37e51e3f571b1cbf60208f7c022d2dd0164223c4b813e2fc4bafa18ab458  intranet-script-core-0.1.0-rc.14.zip\n",
  "utf8",
);
const frozenRc15ReceiptBody = Buffer.from(`${JSON.stringify({
  archiveName: "intranet-script-core-0.1.0-rc.15.zip",
  archiveSha256: "5c858ab4551c1bb7187689a737fca7f114b89793bd1c5558693851bc07dc57e3",
  inputDigest: "4354960364c77d6add2457379a20241445591a8f77884d8ebd8cbe72072b8830",
  manifestSha256: "937e108f71e767534325255e91e3ac4f5952ececb865a478118bd5c4dfa1eacd",
  payloadFileCount: 524,
  product: { id: "intranet-script-core", version: "0.1.0-rc.15" },
  purityDigest: "833259a9875f9c87d04e01062bf47e432813f378dde43c11cfa7676bb1753098",
  releaseDigest: frozenRc15Publication.releaseDigest,
  schemaVersion: "intranet-release-build-receipt.v1",
  sourceIdentity: {
    closureAllowlistPath: "source-allowlist.json",
    closureAllowlistSha256: "0ff5feed24ccbe807ae7231727896226c7ff29b8f02386458a0734554f0f995e",
    closureDigest: "6597068aea9df9476be5fda88726038b6d17544f015536cba3f8a0fd43bd8537",
    commit: frozenRc15.commit,
    releasePolicySha256: "30324a39676c039da8b3cbdc7a828c7e2fc2a01f22a42277a89ed25668659f61",
    tag: { name: frozenRc15.tag, objectId: frozenRc15.tagObject, targetCommit: frozenRc15.commit },
  },
})}\n`, "utf8");
const frozenRc15SidecarBody = Buffer.from(
  "5c858ab4551c1bb7187689a737fca7f114b89793bd1c5558693851bc07dc57e3  intranet-script-core-0.1.0-rc.15.zip\n",
  "utf8",
);
const frozenRc16ReceiptBody = Buffer.from(`${JSON.stringify({
  archiveName: "intranet-script-core-0.1.0-rc.16.zip",
  archiveSha256: "8323e794e4e4b59caad3a884f9cdac07a8a42ed77cb66bc2d1ab39380c8b679c",
  inputDigest: "91003e31124b5d299e27633266a86aa2ebbcc2151598bab3fb3b13f3380ab084",
  manifestSha256: "3a8e5f2f14576d853298cf29324e78f41496b4f23cf61872129ef6cad4b452fa",
  payloadFileCount: 524,
  product: { id: "intranet-script-core", version: "0.1.0-rc.16" },
  purityDigest: "c0c2bca0bd6ada6eed283d0cee010f3b43ac6419ccba8b6e03417b9f287287e8",
  releaseDigest: frozenRc16Publication.releaseDigest,
  schemaVersion: "intranet-release-build-receipt.v1",
  sourceIdentity: {
    closureAllowlistPath: "source-allowlist.json",
    closureAllowlistSha256: "a43f8d28cd59319f447effccd897dc8291700226d2a1b03f2e8d5a9410ce31f4",
    closureDigest: "1c3894339efdca122d024c7077e5113870929124e8a9b7ab361ac5cc893a271a",
    commit: frozenRc16.commit,
    releasePolicySha256: "30324a39676c039da8b3cbdc7a828c7e2fc2a01f22a42277a89ed25668659f61",
    tag: { name: frozenRc16.tag, objectId: frozenRc16.tagObject, targetCommit: frozenRc16.commit },
  },
})}\n`, "utf8");
const frozenRc16SidecarBody = Buffer.from(
  "8323e794e4e4b59caad3a884f9cdac07a8a42ed77cb66bc2d1ab39380c8b679c  intranet-script-core-0.1.0-rc.16.zip\n",
  "utf8",
);
const frozenRc17ReceiptBody = Buffer.from(`${JSON.stringify({
  archiveName: "intranet-script-core-0.1.0-rc.17.zip",
  archiveSha256: "cb0cbfdecd81f06bb964ab17cdcbfb99457f3739f4114623c104044b707a4585",
  inputDigest: "385cdf4806ad4de01b176a22b87b084ec53687fd9d673dff698c5a68883a636a",
  manifestSha256: "66304b96364d134d824c764f43e14b424b844ef91f6d41ca83fdb37677bdc0c5",
  payloadFileCount: 524,
  product: { id: "intranet-script-core", version: "0.1.0-rc.17" },
  purityDigest: "4c1a2612f37c5f72ee282c8d17f2bca620b7fd5ef20887bd67c1f98e1ec0b911",
  releaseDigest: frozenRc17Publication.releaseDigest,
  schemaVersion: "intranet-release-build-receipt.v1",
  sourceIdentity: {
    closureAllowlistPath: "source-allowlist.json",
    closureAllowlistSha256: "3ec6ef615aa02973aaf1bbec62e3aa93824dab13fb85eeeda16a37de16d40085",
    closureDigest: "0bc5638d3a105ef25064c6565d2a233434c7e159c8247b36db8481a6095fbad6",
    commit: frozenRc17.commit,
    releasePolicySha256: "30324a39676c039da8b3cbdc7a828c7e2fc2a01f22a42277a89ed25668659f61",
    tag: { name: frozenRc17.tag, objectId: frozenRc17.tagObject, targetCommit: frozenRc17.commit },
  },
})}\n`, "utf8");
const frozenRc17SidecarBody = Buffer.from(
  "cb0cbfdecd81f06bb964ab17cdcbfb99457f3739f4114623c104044b707a4585  intranet-script-core-0.1.0-rc.17.zip\n",
  "utf8",
);
const frozenRc18ReceiptBody = Buffer.from(`${JSON.stringify({
  archiveName: "intranet-script-core-0.1.0-rc.18.zip",
  archiveSha256: "8d7bdbc7346f117cca7308b0d02e83f3924b10549e8466aa318ccf6e6bee880b",
  inputDigest: "e9d7af723a0d1370e46cb28808cfb3f4dd8eadc05217af534e9bb9b1c6d7cb92",
  manifestSha256: "3cc977cb0dc2f02aa7db33f95de9d0702b71c9344e2b68f3dc32387af877442d",
  payloadFileCount: 524,
  product: { id: "intranet-script-core", version: "0.1.0-rc.18" },
  purityDigest: "2299f51c797e16ec52f4fb3c5857268797179d846ad3b9ca9dbcf36db630595c",
  releaseDigest: frozenRc18Publication.releaseDigest,
  schemaVersion: "intranet-release-build-receipt.v1",
  sourceIdentity: {
    closureAllowlistPath: "source-allowlist.json",
    closureAllowlistSha256: "e4704305710aec1f287beef01d275f4337e08eeaa02d6cb921c717c2c2e60830",
    closureDigest: "0c64c2607e2d160302218b4a11774220d019d3e0cd1f331455cc0acece4c2de0",
    commit: frozenRc18.commit,
    releasePolicySha256: "30324a39676c039da8b3cbdc7a828c7e2fc2a01f22a42277a89ed25668659f61",
    tag: { name: frozenRc18.tag, objectId: frozenRc18.tagObject, targetCommit: frozenRc18.commit },
  },
})}\n`, "utf8");
const frozenRc18SidecarBody = Buffer.from(
  "8d7bdbc7346f117cca7308b0d02e83f3924b10549e8466aa318ccf6e6bee880b  intranet-script-core-0.1.0-rc.18.zip\n",
  "utf8",
);
const frozenRc21ReceiptBody = Buffer.from(`${JSON.stringify({
  archiveName: "intranet-script-core-0.1.0-rc.21.zip",
  archiveSha256: "999401cda5217b7d894b0717a0fbb7b5a4b3cb2f497a31583423d7405512cc13",
  inputDigest: "efd8165bfcadf3c06f04b336b83f90a79140252f802db7fd6108115c1c0730f7",
  manifestSha256: "8788d654d8f3937c7bb15304f175f49a009ac0f2a82ed915cc2d38de2e9b3ae9",
  payloadFileCount: 524,
  product: { id: "intranet-script-core", version: "0.1.0-rc.21" },
  purityDigest: "b319bda6e4af7d08e4bb9c76a93e700b6645fdfca32b2b00d675715228752c30",
  releaseDigest: frozenRc21Publication.releaseDigest,
  schemaVersion: "intranet-release-build-receipt.v1",
  sourceIdentity: {
    closureAllowlistPath: "source-allowlist.json",
    closureAllowlistSha256: "e5f2b76112e7dc2c0b9f26c01e894de9283456b41a948e27c2ffe40001e1d2b9",
    closureDigest: "623d70141c3ce239489a638f0a9e71e7ea63d466e511a5f88004772b954a9145",
    commit: frozenRc21.commit,
    releasePolicySha256: "30324a39676c039da8b3cbdc7a828c7e2fc2a01f22a42277a89ed25668659f61",
    tag: { name: frozenRc21.tag, objectId: frozenRc21.tagObject, targetCommit: frozenRc21.commit },
  },
})}\n`, "utf8");
const frozenRc21SidecarBody = Buffer.from(
  "999401cda5217b7d894b0717a0fbb7b5a4b3cb2f497a31583423d7405512cc13  intranet-script-core-0.1.0-rc.21.zip\n",
  "utf8",
);
const frozenRc22ReceiptBody = Buffer.from(`${JSON.stringify({
  archiveName: "intranet-script-core-0.1.0-rc.22.zip",
  archiveSha256: "0055cc883f5ce391db16cb325bd107a7cd849671493eb9193fb2170468e8be10",
  inputDigest: "3d474ddf7a09049388439eda7f5855a3ebf87eaced8f01284863ba3703938429",
  manifestSha256: "1da9b83de13c79c082b09c2ec9a5ce155c2e0d3ac9625b7d5b45c0e8962b1aac",
  payloadFileCount: 524,
  product: { id: "intranet-script-core", version: "0.1.0-rc.22" },
  purityDigest: "0c95e62028812cdcabc7cb80b0aecd503fffece7247f5b5167b523584e4a5f9c",
  releaseDigest: frozenRc22Publication.releaseDigest,
  schemaVersion: "intranet-release-build-receipt.v1",
  sourceIdentity: {
    closureAllowlistPath: "source-allowlist.json",
    closureAllowlistSha256: "b468cc479cd1cf6f1a62b91e90cfa9b7ee8dd02571f54da54b890a68526714a0",
    closureDigest: "623d70141c3ce239489a638f0a9e71e7ea63d466e511a5f88004772b954a9145",
    commit: frozenRc22.commit,
    releasePolicySha256: "30324a39676c039da8b3cbdc7a828c7e2fc2a01f22a42277a89ed25668659f61",
    tag: { name: frozenRc22.tag, objectId: frozenRc22.tagObject, targetCommit: frozenRc22.commit },
  },
})}\n`, "utf8");
const frozenRc22SidecarBody = Buffer.from(
  "0055cc883f5ce391db16cb325bd107a7cd849671493eb9193fb2170468e8be10  intranet-script-core-0.1.0-rc.22.zip\n",
  "utf8",
);
const frozenRc23ReceiptBody = Buffer.from(`${JSON.stringify({
  archiveName: "intranet-script-core-0.1.0-rc.23.zip",
  archiveSha256: "22cc350827338e99caa0239e71a52c4c3e7381cd1e5f4312a973f5eff483cd07",
  inputDigest: "4f0be25488c730c5255647898165373d38d61adcb5ce34f4767cbb89eda03301",
  manifestSha256: "19113a86143e243c647ee399ba43e87ae57a7d931c8791d8e12f6cd9f992d54d",
  payloadFileCount: 524,
  product: { id: "intranet-script-core", version: "0.1.0-rc.23" },
  purityDigest: "2dedde3f2ef0a71787337b1f9f9a1a2cceeb4fcb2fb14cd3486798cd023a110e",
  releaseDigest: frozenRc23Publication.releaseDigest,
  schemaVersion: "intranet-release-build-receipt.v1",
  sourceIdentity: {
    closureAllowlistPath: "source-allowlist.json",
    closureAllowlistSha256: "f6ef526ffd120989c83900bc6cc20557e2e510b11011356b7e8c5ad7c2a1e781",
    closureDigest: "623d70141c3ce239489a638f0a9e71e7ea63d466e511a5f88004772b954a9145",
    commit: frozenRc23.commit,
    releasePolicySha256: "30324a39676c039da8b3cbdc7a828c7e2fc2a01f22a42277a89ed25668659f61",
    tag: { name: frozenRc23.tag, objectId: frozenRc23.tagObject, targetCommit: frozenRc23.commit },
  },
})}\n`, "utf8");
const frozenRc23SidecarBody = Buffer.from(
  "22cc350827338e99caa0239e71a52c4c3e7381cd1e5f4312a973f5eff483cd07  intranet-script-core-0.1.0-rc.23.zip\n",
  "utf8",
);
const frozenRc25ReceiptBody = Buffer.from(`${JSON.stringify({
  archiveName: "intranet-script-core-0.1.0-rc.25.zip",
  archiveSha256: "cb9786e47394206d0ae2ee4e15c3b384e836a4eaae9f9dab6fd48cf6e99f6dcf",
  inputDigest: "ca99328ff7afabf543058e3977f46f6ee318de3dcb39112424d4b625149d0394",
  manifestSha256: "96d113bde3f852c68757493a9be8a071738638c3b17b73de33e1c77c36e32f76",
  payloadFileCount: 524,
  product: { id: "intranet-script-core", version: "0.1.0-rc.25" },
  purityDigest: "3406ec791ce5e78482d7839e621f161ff8d9649fb27ed57bcc617fa5b69b49ba",
  releaseDigest: frozenRc25Publication.releaseDigest,
  schemaVersion: "intranet-release-build-receipt.v1",
  sourceIdentity: {
    closureAllowlistPath: "source-allowlist.json",
    closureAllowlistSha256: "6e695faec9669d916c871d4a30fdbca53d470ed418f03053ecd070a2272b0f77",
    closureDigest: "623d70141c3ce239489a638f0a9e71e7ea63d466e511a5f88004772b954a9145",
    commit: frozenRc25.commit,
    releasePolicySha256: "30324a39676c039da8b3cbdc7a828c7e2fc2a01f22a42277a89ed25668659f61",
    tag: { name: frozenRc25.tag, objectId: frozenRc25.tagObject, targetCommit: frozenRc25.commit },
  },
})}\n`, "utf8");
const frozenRc25SidecarBody = Buffer.from(
  "cb9786e47394206d0ae2ee4e15c3b384e836a4eaae9f9dab6fd48cf6e99f6dcf  intranet-script-core-0.1.0-rc.25.zip\n",
  "utf8",
);
const frozenRc26ReceiptBody = Buffer.from(`${JSON.stringify({
  archiveName: "intranet-script-core-0.1.0-rc.26.zip",
  archiveSha256: "4783c5fed495b1b39142ac5b5076c3f35e102b882f74dec47a83508598792f18",
  inputDigest: "a5af652a6d1aa4564449873941b93c63bfcd5e1c920dc7c237aaa31cc2e982a2",
  manifestSha256: "de21cb90248b31541ae841ef2c235fe6a4ad6e81c07657c3d79d59857a99e0af",
  payloadFileCount: 524,
  product: { id: "intranet-script-core", version: "0.1.0-rc.26" },
  purityDigest: "d8c91f34a94be4e8c7f794a69129d632331721a069e4e88e41c7710e3f386bb5",
  releaseDigest: frozenRc26Publication.releaseDigest,
  schemaVersion: "intranet-release-build-receipt.v1",
  sourceIdentity: {
    closureAllowlistPath: "source-allowlist.json",
    closureAllowlistSha256: "d8d5b5aeb85fd1de9bfa76b3fe95d6ad771f1db189f8bca069e15e0b396c2ab9",
    closureDigest: "362ab2d4dbe75bb9494463f819517e363b6e8f3d889a326458d08cc23168323e",
    commit: frozenRc26.commit,
    releasePolicySha256: "30324a39676c039da8b3cbdc7a828c7e2fc2a01f22a42277a89ed25668659f61",
    tag: { name: frozenRc26.tag, objectId: frozenRc26.tagObject, targetCommit: frozenRc26.commit },
  },
})}\n`, "utf8");
const frozenRc26SidecarBody = Buffer.from(
  "4783c5fed495b1b39142ac5b5076c3f35e102b882f74dec47a83508598792f18  intranet-script-core-0.1.0-rc.26.zip\n",
  "utf8",
);
const frozenRc27ReceiptBody = Buffer.from(`${JSON.stringify({
  archiveName: "intranet-script-core-0.1.0-rc.27.zip",
  archiveSha256: "813d2b705ef9c773ddbb0b0f3d27718441b24aa7145d58fa2d83f09b1b1a5370",
  inputDigest: "83bf08153217f298c87b52801ac43a0f540168e50a2af5627b38120028657057",
  manifestSha256: "f3d217d6eb732dafcf088897dc48415550f99f8942e3ee6e3da8729e774f5564",
  payloadFileCount: 524,
  product: { id: "intranet-script-core", version: "0.1.0-rc.27" },
  purityDigest: "680aa0ed0f398bf59788e4d0f8510dd14168db0cad99058c832faa6ad9998297",
  releaseDigest: frozenRc27Publication.releaseDigest,
  schemaVersion: "intranet-release-build-receipt.v1",
  sourceIdentity: {
    closureAllowlistPath: "source-allowlist.json",
    closureAllowlistSha256: "45795862e67041d26c4b5f84e3f52d175bfd66cfa7c560476d0f15f4462ddc61",
    closureDigest: "2d5532901e1bc0fcec791e90ae67af18dd9f41376d3115e072ae595ef19a87cd",
    commit: frozenRc27.commit,
    releasePolicySha256: "30324a39676c039da8b3cbdc7a828c7e2fc2a01f22a42277a89ed25668659f61",
    tag: { name: frozenRc27.tag, objectId: frozenRc27.tagObject, targetCommit: frozenRc27.commit },
  },
})}\n`, "utf8");
const frozenRc27SidecarBody = Buffer.from(
  "813d2b705ef9c773ddbb0b0f3d27718441b24aa7145d58fa2d83f09b1b1a5370  intranet-script-core-0.1.0-rc.27.zip\n",
  "utf8",
);
const frozenRc31ReceiptBody = Buffer.from(`${JSON.stringify({
  archiveName: "intranet-script-core-0.1.0-rc.31.zip",
  archiveSha256: "c7fd0403156d2f40da2e7c30c34f084b65b1775a9a3f1af394d9772180f14aca",
  inputDigest: "d74f7e1335cc5dcfd456d0bad2d3577afa40462fc9dc59954a47b24c670d8c10",
  manifestSha256: "b459e35f75fbfaf05bd6cf60560f0d4239ef3821a6b199a4956721d62f44ac77",
  payloadFileCount: 524,
  product: { id: "intranet-script-core", version: "0.1.0-rc.31" },
  purityDigest: "28c7a2f1e4a3a52d05d59965ce02549f1324f5a9dd11a6c48c122f70369b2e38",
  releaseDigest: frozenRc31Publication.releaseDigest,
  schemaVersion: "intranet-release-build-receipt.v1",
  sourceIdentity: {
    closureAllowlistPath: "source-allowlist.json",
    closureAllowlistSha256: "da8ee43387c9701d89d8a3080fd562024aeebdf6b38a4d1dbd567e980cff665c",
    closureDigest: "bd6f044036c046dfe8116d3e2a141d797aa840e4c064dc08f24ef8b6f7bbe108",
    commit: frozenRc31.commit,
    releasePolicySha256: "30324a39676c039da8b3cbdc7a828c7e2fc2a01f22a42277a89ed25668659f61",
    tag: { name: frozenRc31.tag, objectId: frozenRc31.tagObject, targetCommit: frozenRc31.commit },
  },
})}\n`, "utf8");
const frozenRc31SidecarBody = Buffer.from(
  "c7fd0403156d2f40da2e7c30c34f084b65b1775a9a3f1af394d9772180f14aca  intranet-script-core-0.1.0-rc.31.zip\n",
  "utf8",
);
const frozenRc32ReceiptBody = Buffer.from(`${JSON.stringify({
  archiveName: "intranet-script-core-0.1.0-rc.32.zip",
  archiveSha256: "a0ca256a05006d6221bf71d6db095ef575683204716177b094d440c2008a96ba",
  inputDigest: "1f5acb7be959cc917411d66fe6f83f6b89c6b142f70d5ef90063b08788ee3ea2",
  manifestSha256: "35a2471831a98c8c8753ce8adb7136ee2dc8c6ca65a8debc88beb5318ecaa9ad",
  payloadFileCount: 524,
  product: { id: "intranet-script-core", version: "0.1.0-rc.32" },
  purityDigest: "b5c27c12772b3161ce90e97b9dd3669757fddc9f392d7d263c63d4ee5064b7fa",
  releaseDigest: frozenRc32Publication.releaseDigest,
  schemaVersion: "intranet-release-build-receipt.v1",
  sourceIdentity: {
    closureAllowlistPath: "source-allowlist.json",
    closureAllowlistSha256: "fe2e5263f3da097740984e8496b1be6c84be3d1e1973764c095df7b8d84100c3",
    closureDigest: "2bc694cef2d0040c9dd2f42013fb12e6dea00f19d2ec97d1fcd458820c66ea00",
    commit: frozenRc32.commit,
    releasePolicySha256: "30324a39676c039da8b3cbdc7a828c7e2fc2a01f22a42277a89ed25668659f61",
    tag: { name: frozenRc32.tag, objectId: frozenRc32.tagObject, targetCommit: frozenRc32.commit },
  },
})}\n`, "utf8");
const frozenRc32SidecarBody = Buffer.from(
  "a0ca256a05006d6221bf71d6db095ef575683204716177b094d440c2008a96ba  intranet-script-core-0.1.0-rc.32.zip\n",
  "utf8",
);
const frozenRc4ReceiptBody = Buffer.from(`${JSON.stringify({
  archiveName: "intranet-script-core-0.1.0-rc.4.zip",
  archiveSha256: "e51a9c0346c8dc523fd9b5edab7504079328e047edf8f288a4cc06566de952e0",
  inputDigest: "5e1ff7d27374f2f5c971f4f7295ea05a6da596f2ec2eca8d1ae0794621c77733",
  manifestSha256: "c14af79a4205931de1e884ff1ac14ec83251790711c9e47287c27149975416bc",
  payloadFileCount: 524,
  product: { id: "intranet-script-core", version: "0.1.0-rc.4" },
  purityDigest: "0ed29738b3bd25137451c028788db1272215101c3a51dfd414b9843c019ea18b",
  releaseDigest: frozenRc4Publication.releaseDigest,
  schemaVersion: "intranet-release-build-receipt.v1",
  sourceIdentity: {
    closureAllowlistPath: "source-allowlist.json",
    closureAllowlistSha256: "838ebc7ed208373134e2106fa8ca5a95f02a3302d1a6f083432efff0ec5be95d",
    closureDigest: "c609a0088e3cf3b1e99262ad30550ff1228341fa0864c36e9f350934ef7c8675",
    commit: frozenRc4.commit,
    releasePolicySha256: "30324a39676c039da8b3cbdc7a828c7e2fc2a01f22a42277a89ed25668659f61",
    tag: { name: frozenRc4.tag, objectId: frozenRc4.tagObject, targetCommit: frozenRc4.commit },
  },
})}\n`, "utf8");
const frozenRc4SidecarBody = Buffer.from(
  "e51a9c0346c8dc523fd9b5edab7504079328e047edf8f288a4cc06566de952e0  intranet-script-core-0.1.0-rc.4.zip\n",
  "utf8",
);

function runGit(root, args, extraEnv = {}) {
  const execution = spawnSync("git", ["-C", root, ...args], {
    encoding: "utf8",
    env: { ...process.env, ...extraEnv },
    windowsHide: true,
  });
  assert.equal(execution.error, undefined);
  assert.equal(execution.status, 0, `${execution.stdout}\n${execution.stderr}`);
  return execution.stdout.trim();
}

function runGitRaw(root, args) {
  const execution = spawnSync("git", ["-C", root, ...args], {
    encoding: "utf8",
    windowsHide: true,
  });
  assert.equal(execution.error, undefined);
  assert.equal(execution.status, 0, `${execution.stdout}\n${execution.stderr}`);
  return execution.stdout;
}

function localTree(root) {
  return runGit(root, ["ls-tree", "-r", "HEAD"])
    .split(/\r?\n/u)
    .filter(Boolean)
    .map((line) => {
      const [metadata, treePath] = line.split("\t");
      const [mode, type, sha] = metadata.split(" ");
      return { path: treePath, mode, type, sha, size: 1 };
    });
}

function verifierArguments(fixture, extraArguments = [], repositoryName = repository) {
  return [
    "--repository", repositoryName,
    "--expected-commit", fixture.commit,
    "--expected-tag", expectedTag,
    "--release-notes", fixture.notesPath,
    "--assets-directory", fixture.assetsRoot,
    "--local-root", fixture.localRoot,
    ...extraArguments,
  ];
}

async function runVerifier(fixture, extraArguments = [], repositoryName = repository, environment = {}) {
  const report = await evaluateGitHubPublicationWithInjectedFetch(
    verifierArguments(fixture, extraArguments, repositoryName),
    { environment, fetchImpl: fixture.fetchImpl },
  );
  return {
    error: undefined,
    status: report.ok ? 0 : 1,
    stdout: `${JSON.stringify(report, null, 2)}\n`,
    stderr: "",
  };
}

async function publicationVerificationTempRoots() {
  return new Set(
    (await fs.readdir(os.tmpdir(), { withFileTypes: true }))
      .filter((entry) => entry.isDirectory() && entry.name.startsWith("intranet-publication-assets-"))
      .map(({ name }) => name),
  );
}

function runProductionCli(fixture, extraArguments = []) {
  const args = [
    cli,
    ...verifierArguments(fixture),
    "--api-base", fixture.apiBase,
    ...extraArguments,
  ];
  return new Promise((resolve) => {
    const child = spawn(process.execPath, args, {
      cwd: repositoryRoot,
      env: { ...process.env, NO_COLOR: "1" },
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
    });
    let stdout = "";
    let stderr = "";
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk) => { stdout += chunk; });
    child.stderr.on("data", (chunk) => { stderr += chunk; });
    child.on("error", (error) => resolve({ error, status: null, stdout, stderr }));
    child.on("close", (status) => resolve({ error: undefined, status, stdout, stderr }));
  });
}

async function createPublicationFixture(mutate = () => {}) {
  const fixtureRoot = await fs.mkdtemp(path.join(os.tmpdir(), "intranet-github-publication-"));
  const localRoot = path.join(fixtureRoot, "repository");
  const assetsRoot = path.join(fixtureRoot, "assets");
  const releaseInputRoot = path.join(fixtureRoot, "release-input");
  const runtimeRoot = path.join(fixtureRoot, "runtime");
  const notesPath = path.join(localRoot, "RELEASE-NOTES.md");
  const notes = "# intranet-script-core 0.1.0-rc.43\n\nTurn a test case into a Playwright script with OpenCode.\n";
  await Promise.all([
    fs.mkdir(path.join(localRoot, "scripts"), { recursive: true }),
    fs.mkdir(path.join(localRoot, "config"), { recursive: true }),
    fs.mkdir(path.join(runtimeRoot, "node"), { recursive: true }),
    fs.mkdir(releaseInputRoot, { recursive: true }),
  ]);
  runGit(localRoot, ["init", "--initial-branch=main"]);
  const productBytes = Buffer.from("export const mvp = 1;\n", "utf8");
  const policyBytes = Buffer.from(`${JSON.stringify({
    schemaVersion: "intranet-release-policy.v1",
    productId: "intranet-script-core",
    allowAdditionalInputs: true,
    requiredInputs: [{
      id: "product-entry",
      role: "product-entry",
      root: "source",
      kind: "file",
      sourcePath: "scripts/product.mjs",
      targetPath: "scripts/product.mjs",
    }],
  }, null, 2)}\n`, "utf8");
  await Promise.all([
    fs.writeFile(path.join(localRoot, "README.md"), "# Intranet Script Core\n", "utf8"),
    fs.writeFile(notesPath, notes, "utf8"),
    fs.writeFile(path.join(localRoot, "scripts", "product.mjs"), productBytes),
    fs.writeFile(path.join(localRoot, "config", "intranet-release-policy.json"), policyBytes),
    fs.writeFile(path.join(runtimeRoot, "node", "node.exe"), "fixture node runtime\n", "utf8"),
  ]);
  runGit(localRoot, ["add", "."]);
  runGit(localRoot, [
    "-c", "user.name=Publication Fixture",
    "-c", "user.email=publication@example.invalid",
    "commit", "-m", "standalone product root",
  ], fixtureGitEnvironment);
  const commit = runGit(localRoot, ["rev-parse", "HEAD"]);
  runGit(localRoot, [
    "-c", "user.name=Publication Fixture",
    "-c", "user.email=publication@example.invalid",
    "tag", "--annotate", expectedTag, "--message", "fixture rc.43",
  ], fixtureGitEnvironment);
  const tagObjectSha = runGit(localRoot, ["rev-parse", `refs/tags/${expectedTag}`]);
  const commitTreeSha = runGit(localRoot, ["rev-parse", "HEAD^{tree}"]);
  const tree = localTree(localRoot);

  const productionDependencyDigest = sha256(Buffer.from(JSON.stringify([{
    path: "scripts/product.mjs",
    sha256: sha256(productBytes),
  }]), "utf8"));
  const allowlistBytes = Buffer.from(`${JSON.stringify({
    schemaVersion: 1,
    milestone: "RC43-PUBLICATION-VERIFIER-FIXTURE",
    expectedBranch: "main",
    baseCommit: commit,
    allowedChangedPaths: [],
    productionScanPaths: ["scripts/product.mjs"],
    productionEntrypoints: ["scripts/product.mjs"],
    productionModulePaths: ["scripts/product.mjs"],
    productionAssetPaths: [],
    productionDependencyDigest,
  }, null, 2)}\n`, "utf8");
  const allowlistPath = path.join(releaseInputRoot, "source-allowlist.json");
  await fs.writeFile(allowlistPath, allowlistBytes);
  const runtimeBytes = await fs.readFile(path.join(runtimeRoot, "node", "node.exe"));
  const planBytes = Buffer.from(`${JSON.stringify({
    schemaVersion: "intranet-release-plan.v1",
    product: { id: "intranet-script-core", version: "0.1.0-rc.43" },
    sourceIdentity: {
      commit,
      closureDigest: productionDependencyDigest,
      closureAllowlistPath: "source-allowlist.json",
      closureAllowlistSha256: sha256(allowlistBytes),
      releasePolicySha256: sha256(policyBytes),
      tag: { name: expectedTag, objectId: tagObjectSha, targetCommit: commit },
    },
    inputs: [
      {
        id: "product-entry",
        role: "product-entry",
        root: "source",
        kind: "file",
        sourcePath: "scripts/product.mjs",
        targetPath: "scripts/product.mjs",
        sha256: sha256(productBytes),
      },
      {
        id: "runtime-node",
        role: "runtime-node",
        root: "runtime",
        kind: "file",
        sourcePath: "node/node.exe",
        targetPath: "runtime/node/node.exe",
        sha256: sha256(runtimeBytes),
      },
    ],
  }, null, 2)}\n`, "utf8");
  const planPath = path.join(releaseInputRoot, "release-plan.json");
  await fs.writeFile(planPath, planBytes);
  if (cachedValidRc43AssetBodies === null) {
    await buildRelease({
      sourceRoot: localRoot,
      runtimeRoot,
      manifestPath: planPath,
      manifestSha256: sha256(planBytes),
      outputRoot: assetsRoot,
    });
    cachedValidRc43AssetBodies = new Map();
    for (const name of expectedAssetNames) {
      cachedValidRc43AssetBodies.set(name, await fs.readFile(path.join(assetsRoot, name)));
    }
  } else {
    await fs.mkdir(assetsRoot);
    await Promise.all([...cachedValidRc43AssetBodies].map(([name, body]) => (
      fs.writeFile(path.join(assetsRoot, name), body)
    )));
  }

  const frozenRc4Notes = runGitRaw(repositoryRoot, ["show", `${frozenRc4.commit}:RELEASE-NOTES.md`])
    .replace(/\r\n?/gu, "\n");
  const frozenRc7Notes = runGitRaw(repositoryRoot, ["show", `${frozenRc7.commit}:RELEASE-NOTES.md`])
    .replace(/\r\n?/gu, "\n");
  const frozenRc8Notes = runGitRaw(repositoryRoot, ["show", `${frozenRc8.commit}:RELEASE-NOTES.md`])
    .replace(/\r\n?/gu, "\n");
  const frozenRc14Notes = runGitRaw(repositoryRoot, ["show", `${frozenRc14.commit}:RELEASE-NOTES.md`])
    .replace(/\r\n?/gu, "\n");
  const frozenRc15Notes = runGitRaw(repositoryRoot, ["show", `${frozenRc15.commit}:RELEASE-NOTES.md`])
    .replace(/\r\n?/gu, "\n");
  const frozenRc16Notes = runGitRaw(repositoryRoot, ["show", `${frozenRc16.commit}:RELEASE-NOTES.md`])
    .replace(/\r\n?/gu, "\n");
  const frozenRc17Notes = runGitRaw(repositoryRoot, ["show", `${frozenRc17.commit}:RELEASE-NOTES.md`])
    .replace(/\r\n?/gu, "\n");
  const frozenRc18Notes = runGitRaw(repositoryRoot, ["show", `${frozenRc18.commit}:RELEASE-NOTES.md`])
    .replace(/\r\n?/gu, "\n");
  const frozenRc21Notes = runGitRaw(repositoryRoot, ["show", `${frozenRc21.commit}:RELEASE-NOTES.md`])
    .replace(/\r\n?/gu, "\n");
  const frozenRc22Notes = runGitRaw(repositoryRoot, ["show", `${frozenRc22.commit}:RELEASE-NOTES.md`])
    .replace(/\r\n?/gu, "\n");
  const frozenRc23Notes = runGitRaw(repositoryRoot, ["show", `${frozenRc23.commit}:RELEASE-NOTES.md`])
    .replace(/\r\n?/gu, "\n");
  const frozenRc25Notes = runGitRaw(repositoryRoot, ["show", `${frozenRc25.commit}:RELEASE-NOTES.md`])
    .replace(/\r\n?/gu, "\n");
  const frozenRc26Notes = runGitRaw(repositoryRoot, ["show", `${frozenRc26.commit}:RELEASE-NOTES.md`])
    .replace(/\r\n?/gu, "\n");
  const frozenRc27Notes = runGitRaw(repositoryRoot, ["show", `${frozenRc27.commit}:RELEASE-NOTES.md`])
    .replace(/\r\n?/gu, "\n");
  const frozenRc31Notes = runGitRaw(repositoryRoot, ["show", `${frozenRc31.commit}:RELEASE-NOTES.md`])
    .replace(/\r\n?/gu, "\n");
  const frozenRc32Notes = runGitRaw(repositoryRoot, ["show", `${frozenRc32.commit}:RELEASE-NOTES.md`])
    .replace(/\r\n?/gu, "\n");
  assert.equal(sha256(Buffer.from(frozenRc4Notes, "utf8")), frozenRc4Publication.bodySha256);
  assert.equal(frozenRc4ReceiptBody.length, frozenRc4Publication.assets[0].size);
  assert.equal(sha256(frozenRc4ReceiptBody), frozenRc4Publication.assets[0].sha256);
  assert.equal(frozenRc4SidecarBody.length, frozenRc4Publication.assets[2].size);
  assert.equal(sha256(frozenRc4SidecarBody), frozenRc4Publication.assets[2].sha256);
  assert.equal(sha256(Buffer.from(frozenRc7Notes, "utf8")), frozenRc7Publication.bodySha256);
  assert.equal(frozenRc7ReceiptBody.length, frozenRc7Publication.assets[0].size);
  assert.equal(sha256(frozenRc7ReceiptBody), frozenRc7Publication.assets[0].sha256);
  assert.equal(frozenRc7SidecarBody.length, frozenRc7Publication.assets[2].size);
  assert.equal(sha256(frozenRc7SidecarBody), frozenRc7Publication.assets[2].sha256);
  assert.equal(sha256(Buffer.from(frozenRc8Notes, "utf8")), frozenRc8Publication.bodySha256);
  assert.equal(frozenRc8ReceiptBody.length, frozenRc8Publication.assets[0].size);
  assert.equal(sha256(frozenRc8ReceiptBody), frozenRc8Publication.assets[0].sha256);
  assert.equal(frozenRc8SidecarBody.length, frozenRc8Publication.assets[2].size);
  assert.equal(sha256(frozenRc8SidecarBody), frozenRc8Publication.assets[2].sha256);
  assert.equal(sha256(Buffer.from(frozenRc14Notes, "utf8")), frozenRc14Publication.bodySha256);
  assert.equal(frozenRc14ReceiptBody.length, frozenRc14Publication.assets[0].size);
  assert.equal(sha256(frozenRc14ReceiptBody), frozenRc14Publication.assets[0].sha256);
  assert.equal(frozenRc14SidecarBody.length, frozenRc14Publication.assets[2].size);
  assert.equal(sha256(frozenRc14SidecarBody), frozenRc14Publication.assets[2].sha256);
  assert.equal(sha256(Buffer.from(frozenRc15Notes, "utf8")), frozenRc15Publication.bodySha256);
  assert.equal(frozenRc15ReceiptBody.length, frozenRc15Publication.assets[0].size);
  assert.equal(sha256(frozenRc15ReceiptBody), frozenRc15Publication.assets[0].sha256);
  assert.equal(frozenRc15SidecarBody.length, frozenRc15Publication.assets[2].size);
  assert.equal(sha256(frozenRc15SidecarBody), frozenRc15Publication.assets[2].sha256);
  assert.equal(sha256(Buffer.from(frozenRc16Notes, "utf8")), frozenRc16Publication.bodySha256);
  assert.equal(frozenRc16ReceiptBody.length, frozenRc16Publication.assets[0].size);
  assert.equal(sha256(frozenRc16ReceiptBody), frozenRc16Publication.assets[0].sha256);
  assert.equal(frozenRc16SidecarBody.length, frozenRc16Publication.assets[2].size);
  assert.equal(sha256(frozenRc16SidecarBody), frozenRc16Publication.assets[2].sha256);
  assert.equal(sha256(Buffer.from(frozenRc17Notes, "utf8")), frozenRc17Publication.bodySha256);
  assert.equal(frozenRc17ReceiptBody.length, frozenRc17Publication.assets[0].size);
  assert.equal(sha256(frozenRc17ReceiptBody), frozenRc17Publication.assets[0].sha256);
  assert.equal(frozenRc17SidecarBody.length, frozenRc17Publication.assets[2].size);
  assert.equal(sha256(frozenRc17SidecarBody), frozenRc17Publication.assets[2].sha256);
  assert.equal(Buffer.byteLength(frozenRc18Notes, "utf8"), 28159);
  assert.equal(sha256(Buffer.from(frozenRc18Notes, "utf8")), frozenRc18Publication.bodySha256);
  assert.equal(frozenRc18ReceiptBody.length, frozenRc18Publication.assets[0].size);
  assert.equal(sha256(frozenRc18ReceiptBody), frozenRc18Publication.assets[0].sha256);
  assert.equal(frozenRc18SidecarBody.length, frozenRc18Publication.assets[2].size);
  assert.equal(sha256(frozenRc18SidecarBody), frozenRc18Publication.assets[2].sha256);
  assert.equal(Buffer.byteLength(frozenRc21Notes, "utf8"), 36500);
  assert.equal(sha256(Buffer.from(frozenRc21Notes, "utf8")), frozenRc21Publication.bodySha256);
  assert.equal(frozenRc21ReceiptBody.length, frozenRc21Publication.assets[0].size);
  assert.equal(sha256(frozenRc21ReceiptBody), frozenRc21Publication.assets[0].sha256);
  assert.equal(frozenRc21SidecarBody.length, frozenRc21Publication.assets[2].size);
  assert.equal(sha256(frozenRc21SidecarBody), frozenRc21Publication.assets[2].sha256);
  assert.equal(Buffer.byteLength(frozenRc22Notes, "utf8"), 40096);
  assert.equal(sha256(Buffer.from(frozenRc22Notes, "utf8")), frozenRc22Publication.bodySha256);
  assert.equal(frozenRc22ReceiptBody.length, frozenRc22Publication.assets[0].size);
  assert.equal(sha256(frozenRc22ReceiptBody), frozenRc22Publication.assets[0].sha256);
  assert.equal(frozenRc22SidecarBody.length, frozenRc22Publication.assets[2].size);
  assert.equal(sha256(frozenRc22SidecarBody), frozenRc22Publication.assets[2].sha256);
  assert.equal(Buffer.byteLength(frozenRc23Notes, "utf8"), 44006);
  assert.equal(sha256(Buffer.from(frozenRc23Notes, "utf8")), frozenRc23Publication.bodySha256);
  assert.equal(frozenRc23ReceiptBody.length, frozenRc23Publication.assets[0].size);
  assert.equal(sha256(frozenRc23ReceiptBody), frozenRc23Publication.assets[0].sha256);
  assert.equal(frozenRc23SidecarBody.length, frozenRc23Publication.assets[2].size);
  assert.equal(sha256(frozenRc23SidecarBody), frozenRc23Publication.assets[2].sha256);
  assert.equal(Buffer.byteLength(frozenRc25Notes, "utf8"), 52963);
  assert.equal(sha256(Buffer.from(frozenRc25Notes, "utf8")), frozenRc25Publication.bodySha256);
  assert.equal(frozenRc25ReceiptBody.length, frozenRc25Publication.assets[0].size);
  assert.equal(sha256(frozenRc25ReceiptBody), frozenRc25Publication.assets[0].sha256);
  assert.equal(frozenRc25SidecarBody.length, frozenRc25Publication.assets[2].size);
  assert.equal(sha256(frozenRc25SidecarBody), frozenRc25Publication.assets[2].sha256);
  assert.equal(Buffer.byteLength(frozenRc26Notes, "utf8"), frozenRc26Publication.bodyBytes);
  assert.equal(sha256(Buffer.from(frozenRc26Notes, "utf8")), frozenRc26Publication.bodySha256);
  assert.equal(frozenRc26ReceiptBody.length, frozenRc26Publication.assets[0].size);
  assert.equal(sha256(frozenRc26ReceiptBody), frozenRc26Publication.assets[0].sha256);
  assert.equal(frozenRc26SidecarBody.length, frozenRc26Publication.assets[2].size);
  assert.equal(sha256(frozenRc26SidecarBody), frozenRc26Publication.assets[2].sha256);
  assert.equal(Buffer.byteLength(frozenRc27Notes, "utf8"), frozenRc27Publication.bodyBytes);
  assert.equal(sha256(Buffer.from(frozenRc27Notes, "utf8")), frozenRc27Publication.bodySha256);
  assert.equal(frozenRc27ReceiptBody.length, frozenRc27Publication.assets[0].size);
  assert.equal(sha256(frozenRc27ReceiptBody), frozenRc27Publication.assets[0].sha256);
  assert.equal(frozenRc27SidecarBody.length, frozenRc27Publication.assets[2].size);
  assert.equal(sha256(frozenRc27SidecarBody), frozenRc27Publication.assets[2].sha256);
  assert.equal(Buffer.byteLength(frozenRc31Notes, "utf8"), frozenRc31Publication.bodyBytes);
  assert.equal(sha256(Buffer.from(frozenRc31Notes, "utf8")), frozenRc31Publication.bodySha256);
  assert.equal(frozenRc31ReceiptBody.length, frozenRc31Publication.assets[0].size);
  assert.equal(sha256(frozenRc31ReceiptBody), frozenRc31Publication.assets[0].sha256);
  assert.equal(frozenRc31SidecarBody.length, frozenRc31Publication.assets[2].size);
  assert.equal(sha256(frozenRc31SidecarBody), frozenRc31Publication.assets[2].sha256);
  assert.equal(Buffer.byteLength(frozenRc32Notes, "utf8"), frozenRc32Publication.bodyBytes);
  assert.equal(sha256(Buffer.from(frozenRc32Notes, "utf8")), frozenRc32Publication.bodySha256);
  assert.equal(frozenRc32ReceiptBody.length, frozenRc32Publication.assets[0].size);
  assert.equal(sha256(frozenRc32ReceiptBody), frozenRc32Publication.assets[0].sha256);
  assert.equal(frozenRc32SidecarBody.length, frozenRc32Publication.assets[2].size);
  assert.equal(sha256(frozenRc32SidecarBody), frozenRc32Publication.assets[2].sha256);

  const assetBodies = new Map();
  for (const name of expectedAssetNames) {
    assetBodies.set(name, Buffer.from(cachedValidRc43AssetBodies.get(name)));
  }

  const state = {
    repository: {
      full_name: repository,
      private: false,
      visibility: "public",
      default_branch: "main",
      description: expectedDescription,
    },
    mainRef: { ref: "refs/heads/main", object: { type: "commit", sha: commit } },
    headRefs: [],
    commitObject: {
      sha: commit,
      tree: { sha: commitTreeSha },
      parents: [{ sha: failedRc42.commit }],
    },
    frozenRc32CommitObject: {
      sha: frozenRc32.commit,
      tree: { sha: frozenRc32.tree },
      parents: [{ sha: frozenRc32.parent }],
    },
    frozenRc31CommitObject: {
      sha: frozenRc31.commit,
      tree: { sha: frozenRc31.tree },
      parents: [{ sha: frozenRc31.parent }],
    },
    frozenRc27CommitObject: {
      sha: frozenRc27.commit,
      tree: { sha: frozenRc27.tree },
      parents: [{ sha: frozenRc27.parent }],
    },
    frozenRc26CommitObject: {
      sha: frozenRc26.commit,
      tree: { sha: frozenRc26.tree },
      parents: [{ sha: frozenRc26.parent }],
    },
    frozenRc25CommitObject: {
      sha: frozenRc25.commit,
      tree: { sha: frozenRc25.tree },
      parents: [{ sha: frozenRc25.parent }],
    },
    failedRc24CommitObject: {
      sha: failedRc24.commit,
      tree: { sha: failedRc24.tree },
      parents: [{ sha: failedRc24.parent }],
    },
    failedRc20CommitObject: {
      sha: failedRc20.commit,
      tree: { sha: failedRc20.tree },
      parents: [{ sha: failedRc20.parent }],
    },
    frozenRc21CommitObject: {
      sha: frozenRc21.commit,
      tree: { sha: frozenRc21.tree },
      parents: [{ sha: frozenRc21.parent }],
    },
    frozenRc22CommitObject: {
      sha: frozenRc22.commit,
      tree: { sha: frozenRc22.tree },
      parents: [{ sha: frozenRc22.parent }],
    },
    frozenRc23CommitObject: {
      sha: frozenRc23.commit,
      tree: { sha: frozenRc23.tree },
      parents: [{ sha: frozenRc23.parent }],
    },
    frozenRc18CommitObject: {
      sha: frozenRc18.commit,
      tree: { sha: frozenRc18.tree },
      parents: [{ sha: frozenRc18.parent }],
    },
    frozenRc17CommitObject: {
      sha: frozenRc17.commit,
      tree: { sha: frozenRc17.tree },
      parents: [{ sha: frozenRc17.parent }],
    },
    frozenRc16CommitObject: {
      sha: frozenRc16.commit,
      tree: { sha: frozenRc16.tree },
      parents: [{ sha: frozenRc16.parent }],
    },
    frozenRc15CommitObject: {
      sha: frozenRc15.commit,
      tree: { sha: frozenRc15.tree },
      parents: [{ sha: frozenRc15.parent }],
    },
    frozenRc14CommitObject: {
      sha: frozenRc14.commit,
      tree: { sha: frozenRc14.tree },
      parents: [{ sha: frozenRc14.parent }],
    },
    failedRc13CommitObject: {
      sha: failedRc13.commit,
      tree: { sha: failedRc13.tree },
      parents: [{ sha: failedRc12.commit }],
    },
    failedRc12CommitObject: {
      sha: failedRc12.commit,
      tree: { sha: failedRc12.tree },
      parents: [{ sha: failedRc11.commit }],
    },
    failedRc11CommitObject: {
      sha: failedRc11.commit,
      tree: { sha: failedRc11.tree },
      parents: [{ sha: failedRc10.commit }],
    },
    failedRc10CommitObject: {
      sha: failedRc10.commit,
      tree: { sha: failedRc10.tree },
      parents: [{ sha: failedRc9.commit }],
    },
    failedRc9CommitObject: {
      sha: failedRc9.commit,
      tree: { sha: failedRc9.tree },
      parents: [{ sha: frozenRc8.commit }],
    },
    frozenRc8CommitObject: {
      sha: frozenRc8.commit,
      tree: { sha: frozenRc8.tree },
      parents: [{ sha: frozenRc7.commit }],
    },
    frozenRc7CommitObject: {
      sha: frozenRc7.commit,
      tree: { sha: frozenRc7.tree },
      parents: [{ sha: frozenRc6.commit }],
    },
    frozenRc6CommitObject: {
      sha: frozenRc6.commit,
      tree: { sha: frozenRc6.tree },
      parents: [{ sha: frozenRc5.commit }],
    },
    frozenRc5CommitObject: {
      sha: frozenRc5.commit,
      tree: { sha: frozenRc5.tree },
      parents: [{ sha: frozenRc4.commit }],
    },
    frozenRc4CommitObject: {
      sha: frozenRc4.commit,
      tree: { sha: frozenRc4.tree },
      parents: [],
    },
    tree: { sha: commitTreeSha, truncated: false, tree },
    tagRefs: [
      { ref: `refs/tags/${frozenRc4.tag}`, object: { type: "tag", sha: frozenRc4.tagObject } },
      { ref: `refs/tags/${frozenRc7.tag}`, object: { type: "tag", sha: frozenRc7.tagObject } },
      { ref: `refs/tags/${frozenRc8.tag}`, object: { type: "tag", sha: frozenRc8.tagObject } },
      { ref: `refs/tags/${frozenRc14.tag}`, object: { type: "tag", sha: frozenRc14.tagObject } },
      { ref: `refs/tags/${frozenRc15.tag}`, object: { type: "tag", sha: frozenRc15.tagObject } },
      { ref: `refs/tags/${frozenRc16.tag}`, object: { type: "tag", sha: frozenRc16.tagObject } },
      { ref: `refs/tags/${frozenRc17.tag}`, object: { type: "tag", sha: frozenRc17.tagObject } },
      { ref: `refs/tags/${frozenRc18.tag}`, object: { type: "tag", sha: frozenRc18.tagObject } },
      { ref: `refs/tags/${frozenRc21.tag}`, object: { type: "tag", sha: frozenRc21.tagObject } },
      { ref: `refs/tags/${frozenRc22.tag}`, object: { type: "tag", sha: frozenRc22.tagObject } },
      { ref: `refs/tags/${frozenRc23.tag}`, object: { type: "tag", sha: frozenRc23.tagObject } },
      { ref: `refs/tags/${frozenRc25.tag}`, object: { type: "tag", sha: frozenRc25.tagObject } },
      { ref: `refs/tags/${frozenRc26.tag}`, object: { type: "tag", sha: frozenRc26.tagObject } },
      { ref: `refs/tags/${frozenRc27.tag}`, object: { type: "tag", sha: frozenRc27.tagObject } },
      { ref: `refs/tags/${frozenRc31.tag}`, object: { type: "tag", sha: frozenRc31.tagObject } },
      { ref: `refs/tags/${frozenRc32.tag}`, object: { type: "tag", sha: frozenRc32.tagObject } },
      { ref: `refs/tags/${expectedTag}`, object: { type: "tag", sha: tagObjectSha } },
    ],
    frozenRc4TagObject: {
      sha: frozenRc4.tagObject,
      tag: frozenRc4.tag,
      object: { type: "commit", sha: frozenRc4.commit },
    },
    frozenRc7TagObject: {
      sha: frozenRc7.tagObject,
      tag: frozenRc7.tag,
      object: { type: "commit", sha: frozenRc7.commit },
    },
    frozenRc8TagObject: {
      sha: frozenRc8.tagObject,
      tag: frozenRc8.tag,
      object: { type: "commit", sha: frozenRc8.commit },
    },
    frozenRc14TagObject: {
      sha: frozenRc14.tagObject,
      tag: frozenRc14.tag,
      object: { type: "commit", sha: frozenRc14.commit },
    },
    frozenRc15TagObject: {
      sha: frozenRc15.tagObject,
      tag: frozenRc15.tag,
      object: { type: "commit", sha: frozenRc15.commit },
    },
    frozenRc16TagObject: {
      sha: frozenRc16.tagObject,
      tag: frozenRc16.tag,
      object: { type: "commit", sha: frozenRc16.commit },
    },
    frozenRc17TagObject: {
      sha: frozenRc17.tagObject,
      tag: frozenRc17.tag,
      object: { type: "commit", sha: frozenRc17.commit },
    },
    frozenRc18TagObject: {
      sha: frozenRc18.tagObject,
      tag: frozenRc18.tag,
      object: { type: "commit", sha: frozenRc18.commit },
    },
    frozenRc21TagObject: {
      sha: frozenRc21.tagObject,
      tag: frozenRc21.tag,
      object: { type: "commit", sha: frozenRc21.commit },
    },
    frozenRc22TagObject: {
      sha: frozenRc22.tagObject,
      tag: frozenRc22.tag,
      object: { type: "commit", sha: frozenRc22.commit },
    },
    frozenRc23TagObject: {
      sha: frozenRc23.tagObject,
      tag: frozenRc23.tag,
      object: { type: "commit", sha: frozenRc23.commit },
    },
    frozenRc25TagObject: {
      sha: frozenRc25.tagObject,
      tag: frozenRc25.tag,
      object: { type: "commit", sha: frozenRc25.commit },
    },
    frozenRc26TagObject: {
      sha: frozenRc26.tagObject,
      tag: frozenRc26.tag,
      object: { type: "commit", sha: frozenRc26.commit },
    },
    frozenRc27TagObject: {
      sha: frozenRc27.tagObject,
      tag: frozenRc27.tag,
      object: { type: "commit", sha: frozenRc27.commit },
    },
    frozenRc31TagObject: {
      sha: frozenRc31.tagObject,
      tag: frozenRc31.tag,
      object: { type: "commit", sha: frozenRc31.commit },
    },
    tagObject: {
      sha: tagObjectSha,
      tag: expectedTag,
      object: { type: "commit", sha: commit },
    },
    release: {
      id: 404,
      name: "intranet-script-core 0.1.0-rc.43",
      tag_name: expectedTag,
      target_commitish: "main",
      draft: false,
      prerelease: true,
      body: notes.replaceAll("\r\n", "\n"),
      assets: [],
    },
    frozenRc4Release: {
      id: frozenRc4Publication.id,
      name: frozenRc4Publication.name,
      tag_name: frozenRc4.tag,
      target_commitish: frozenRc4Publication.targetCommitish,
      draft: false,
      prerelease: true,
      body: frozenRc4Notes,
      created_at: frozenRc4Publication.createdAt,
      published_at: frozenRc4Publication.publishedAt,
      assets: frozenRc4Publication.assets.map((asset) => ({
        id: asset.id,
        name: asset.name,
        size: asset.size,
        state: "uploaded",
        digest: `sha256:${asset.sha256}`,
        created_at: asset.createdAt,
        updated_at: asset.updatedAt,
      })),
    },
    frozenRc7Release: {
      id: frozenRc7Publication.id,
      name: frozenRc7Publication.name,
      tag_name: frozenRc7.tag,
      target_commitish: frozenRc7Publication.targetCommitish,
      draft: false,
      prerelease: true,
      body: frozenRc7Notes,
      created_at: frozenRc7Publication.createdAt,
      published_at: frozenRc7Publication.publishedAt,
      assets: frozenRc7Publication.assets.map((asset) => ({
        id: asset.id,
        name: asset.name,
        size: asset.size,
        state: "uploaded",
        digest: `sha256:${asset.sha256}`,
        created_at: asset.createdAt,
        updated_at: asset.updatedAt,
      })),
    },
    frozenRc8Release: {
      id: frozenRc8Publication.id,
      name: frozenRc8Publication.name,
      tag_name: frozenRc8.tag,
      target_commitish: frozenRc8Publication.targetCommitish,
      draft: false,
      prerelease: true,
      body: frozenRc8Notes,
      created_at: frozenRc8Publication.createdAt,
      published_at: frozenRc8Publication.publishedAt,
      assets: frozenRc8Publication.assets.map((asset) => ({
        id: asset.id,
        name: asset.name,
        size: asset.size,
        state: "uploaded",
        digest: `sha256:${asset.sha256}`,
        created_at: asset.createdAt,
        updated_at: asset.updatedAt,
      })),
    },
    frozenRc14Release: {
      id: frozenRc14Publication.id,
      name: frozenRc14Publication.name,
      tag_name: frozenRc14.tag,
      target_commitish: frozenRc14Publication.targetCommitish,
      draft: false,
      prerelease: true,
      body: frozenRc14Notes,
      created_at: frozenRc14Publication.createdAt,
      published_at: frozenRc14Publication.publishedAt,
      assets: frozenRc14Publication.assets.map((asset) => ({
        id: asset.id,
        name: asset.name,
        size: asset.size,
        state: "uploaded",
        digest: `sha256:${asset.sha256}`,
        created_at: asset.createdAt,
        updated_at: asset.updatedAt,
      })),
    },
    frozenRc15Release: {
      id: frozenRc15Publication.id,
      name: frozenRc15Publication.name,
      tag_name: frozenRc15.tag,
      target_commitish: frozenRc15Publication.targetCommitish,
      draft: false,
      prerelease: true,
      body: frozenRc15Notes,
      created_at: frozenRc15Publication.createdAt,
      published_at: frozenRc15Publication.publishedAt,
      assets: frozenRc15Publication.assets.map((asset) => ({
        id: asset.id,
        name: asset.name,
        size: asset.size,
        state: "uploaded",
        digest: `sha256:${asset.sha256}`,
        created_at: asset.createdAt,
        updated_at: asset.updatedAt,
      })),
    },
    frozenRc16Release: {
      id: frozenRc16Publication.id,
      name: frozenRc16Publication.name,
      tag_name: frozenRc16.tag,
      target_commitish: frozenRc16Publication.targetCommitish,
      draft: false,
      prerelease: true,
      body: frozenRc16Notes,
      created_at: frozenRc16Publication.createdAt,
      published_at: frozenRc16Publication.publishedAt,
      assets: frozenRc16Publication.assets.map((asset) => ({
        id: asset.id,
        name: asset.name,
        size: asset.size,
        state: "uploaded",
        digest: `sha256:${asset.sha256}`,
        created_at: asset.createdAt,
        updated_at: asset.updatedAt,
      })),
    },
    frozenRc17Release: {
      id: frozenRc17Publication.id,
      name: frozenRc17Publication.name,
      tag_name: frozenRc17.tag,
      target_commitish: frozenRc17Publication.targetCommitish,
      draft: false,
      prerelease: true,
      body: frozenRc17Notes,
      created_at: frozenRc17Publication.createdAt,
      published_at: frozenRc17Publication.publishedAt,
      assets: frozenRc17Publication.assets.map((asset) => ({
        id: asset.id,
        name: asset.name,
        size: asset.size,
        state: "uploaded",
        digest: `sha256:${asset.sha256}`,
        created_at: asset.createdAt,
        updated_at: asset.updatedAt,
      })),
    },
    frozenRc18Release: {
      id: frozenRc18Publication.id,
      name: frozenRc18Publication.name,
      tag_name: frozenRc18.tag,
      target_commitish: frozenRc18Publication.targetCommitish,
      draft: false,
      prerelease: true,
      body: frozenRc18Notes,
      created_at: frozenRc18Publication.createdAt,
      published_at: frozenRc18Publication.publishedAt,
      assets: frozenRc18Publication.assets.map((asset) => ({
        id: asset.id,
        name: asset.name,
        size: asset.size,
        state: "uploaded",
        digest: `sha256:${asset.sha256}`,
        created_at: asset.createdAt,
        updated_at: asset.updatedAt,
      })),
    },
    frozenRc21Release: {
      id: frozenRc21Publication.id,
      name: frozenRc21Publication.name,
      tag_name: frozenRc21.tag,
      target_commitish: frozenRc21Publication.targetCommitish,
      draft: false,
      prerelease: true,
      body: frozenRc21Notes,
      created_at: frozenRc21Publication.createdAt,
      published_at: frozenRc21Publication.publishedAt,
      assets: frozenRc21Publication.assets.map((asset) => ({
        id: asset.id,
        name: asset.name,
        size: asset.size,
        state: "uploaded",
        digest: `sha256:${asset.sha256}`,
        created_at: asset.createdAt,
        updated_at: asset.updatedAt,
      })),
    },
    frozenRc22Release: {
      id: frozenRc22Publication.id,
      name: frozenRc22Publication.name,
      tag_name: frozenRc22.tag,
      target_commitish: frozenRc22Publication.targetCommitish,
      prerelease: true,
      draft: false,
      body: frozenRc22Notes,
      created_at: frozenRc22Publication.createdAt,
      published_at: frozenRc22Publication.publishedAt,
      assets: frozenRc22Publication.assets.map((asset) => ({
        id: asset.id,
        name: asset.name,
        size: asset.size,
        state: "uploaded",
        digest: `sha256:${asset.sha256}`,
        created_at: asset.createdAt,
        updated_at: asset.updatedAt,
      })),
    },
    frozenRc23Release: {
      id: frozenRc23Publication.id,
      name: frozenRc23Publication.name,
      tag_name: frozenRc23.tag,
      target_commitish: frozenRc23Publication.targetCommitish,
      prerelease: true,
      draft: false,
      body: frozenRc23Notes,
      created_at: frozenRc23Publication.createdAt,
      published_at: frozenRc23Publication.publishedAt,
      assets: frozenRc23Publication.assets.map((asset) => ({
        id: asset.id,
        name: asset.name,
        size: asset.size,
        state: "uploaded",
        digest: `sha256:${asset.sha256}`,
        created_at: asset.createdAt,
        updated_at: asset.updatedAt,
      })),
    },
    frozenRc25Release: {
      id: frozenRc25Publication.id,
      name: frozenRc25Publication.name,
      tag_name: frozenRc25.tag,
      target_commitish: frozenRc25Publication.targetCommitish,
      prerelease: true,
      draft: false,
      body: frozenRc25Notes,
      created_at: frozenRc25Publication.createdAt,
      published_at: frozenRc25Publication.publishedAt,
      assets: frozenRc25Publication.assets.map((asset) => ({
        id: asset.id,
        name: asset.name,
        size: asset.size,
        state: "uploaded",
        digest: `sha256:${asset.sha256}`,
        created_at: asset.createdAt,
        updated_at: asset.updatedAt,
      })),
    },
    frozenRc26Release: {
      id: frozenRc26Publication.id,
      name: frozenRc26Publication.name,
      tag_name: frozenRc26.tag,
      target_commitish: frozenRc26Publication.targetCommitish,
      prerelease: true,
      draft: false,
      body: frozenRc26Notes,
      created_at: frozenRc26Publication.createdAt,
      published_at: frozenRc26Publication.publishedAt,
      assets: frozenRc26Publication.assets.map((asset) => ({
        id: asset.id,
        name: asset.name,
        size: asset.size,
        state: "uploaded",
        digest: `sha256:${asset.sha256}`,
        created_at: asset.createdAt,
        updated_at: asset.updatedAt,
      })),
    },
    frozenRc27Release: {
      id: frozenRc27Publication.id,
      name: frozenRc27Publication.name,
      tag_name: frozenRc27.tag,
      target_commitish: frozenRc27Publication.targetCommitish,
      prerelease: true,
      draft: false,
      body: frozenRc27Notes,
      created_at: frozenRc27Publication.createdAt,
      published_at: frozenRc27Publication.publishedAt,
      assets: frozenRc27Publication.assets.map((asset) => ({
        id: asset.id,
        name: asset.name,
        size: asset.size,
        state: "uploaded",
        digest: `sha256:${asset.sha256}`,
        created_at: asset.createdAt,
        updated_at: asset.updatedAt,
      })),
    },
    frozenRc31Release: {
      id: frozenRc31Publication.id,
      name: frozenRc31Publication.name,
      tag_name: frozenRc31.tag,
      target_commitish: frozenRc31Publication.targetCommitish,
      prerelease: true,
      draft: false,
      body: frozenRc31Notes,
      created_at: frozenRc31Publication.createdAt,
      published_at: frozenRc31Publication.publishedAt,
      assets: frozenRc31Publication.assets.map((asset) => ({
        id: asset.id,
        name: asset.name,
        size: asset.size,
        state: "uploaded",
        digest: `sha256:${asset.sha256}`,
        created_at: asset.createdAt,
        updated_at: asset.updatedAt,
      })),
    },
    frozenRc32Release: {
      id: frozenRc32Publication.id,
      name: frozenRc32Publication.name,
      tag_name: frozenRc32.tag,
      target_commitish: frozenRc32Publication.targetCommitish,
      prerelease: true,
      draft: false,
      immutable: frozenRc32Publication.immutable,
      body: frozenRc32Notes,
      created_at: frozenRc32Publication.createdAt,
      published_at: frozenRc32Publication.publishedAt,
      updated_at: frozenRc32Publication.updatedAt,
      assets: frozenRc32Publication.assets.map((asset) => ({
        id: asset.id,
        name: asset.name,
        size: asset.size,
        state: "uploaded",
        digest: `sha256:${asset.sha256}`,
        created_at: asset.createdAt,
        updated_at: asset.updatedAt,
      })),
    },
    failedRc5Release: null,
    failedRc6Release: null,
    failedRc9Release: null,
    failedRc10Release: null,
    failedRc11Release: null,
    failedRc12Release: null,
    failedRc13Release: null,
    failedRc20Release: null,
    assetRedirectOrigin: null,
    assetSecondRedirectOrigin: null,
    rejectNoncanonicalFetch: false,
    requestedHeaders: [],
    requestedUrls: [],
    repositoryRedirect: null,
    assetBodies,
    frozenRc7AssetBodies: new Map([
      [frozenRc7Publication.assets[0].name, frozenRc7ReceiptBody],
      [frozenRc7Publication.assets[2].name, frozenRc7SidecarBody],
    ]),
    frozenRc8AssetBodies: new Map([
      [frozenRc8Publication.assets[0].name, frozenRc8ReceiptBody],
      [frozenRc8Publication.assets[2].name, frozenRc8SidecarBody],
    ]),
    frozenRc14AssetBodies: new Map([
      [frozenRc14Publication.assets[0].name, frozenRc14ReceiptBody],
      [frozenRc14Publication.assets[2].name, frozenRc14SidecarBody],
    ]),
    frozenRc15AssetBodies: new Map([
      [frozenRc15Publication.assets[0].name, frozenRc15ReceiptBody],
      [frozenRc15Publication.assets[2].name, frozenRc15SidecarBody],
    ]),
    frozenRc16AssetBodies: new Map([
      [frozenRc16Publication.assets[0].name, frozenRc16ReceiptBody],
      [frozenRc16Publication.assets[2].name, frozenRc16SidecarBody],
    ]),
    frozenRc17AssetBodies: new Map([
      [frozenRc17Publication.assets[0].name, frozenRc17ReceiptBody],
      [frozenRc17Publication.assets[2].name, frozenRc17SidecarBody],
    ]),
    frozenRc18AssetBodies: new Map([
      [frozenRc18Publication.assets[0].name, frozenRc18ReceiptBody],
      [frozenRc18Publication.assets[2].name, frozenRc18SidecarBody],
    ]),
    frozenRc21AssetBodies: new Map([
      [frozenRc21Publication.assets[0].name, frozenRc21ReceiptBody],
      [frozenRc21Publication.assets[2].name, frozenRc21SidecarBody],
    ]),
    frozenRc22AssetBodies: new Map([
      [frozenRc22Publication.assets[0].name, frozenRc22ReceiptBody],
      [frozenRc22Publication.assets[2].name, frozenRc22SidecarBody],
    ]),
    frozenRc23AssetBodies: new Map([
      [frozenRc23Publication.assets[0].name, frozenRc23ReceiptBody],
      [frozenRc23Publication.assets[2].name, frozenRc23SidecarBody],
    ]),
    frozenRc25AssetBodies: new Map([
      [frozenRc25Publication.assets[0].name, frozenRc25ReceiptBody],
      [frozenRc25Publication.assets[2].name, frozenRc25SidecarBody],
    ]),
    frozenRc26AssetBodies: new Map([
      [frozenRc26Publication.assets[0].name, frozenRc26ReceiptBody],
      [frozenRc26Publication.assets[2].name, frozenRc26SidecarBody],
    ]),
    frozenRc27AssetBodies: new Map([
      [frozenRc27Publication.assets[0].name, frozenRc27ReceiptBody],
      [frozenRc27Publication.assets[2].name, frozenRc27SidecarBody],
    ]),
    frozenRc31AssetBodies: new Map([
      [frozenRc31Publication.assets[0].name, frozenRc31ReceiptBody],
      [frozenRc31Publication.assets[2].name, frozenRc31SidecarBody],
    ]),
    frozenRc32AssetBodies: new Map([
      [frozenRc32Publication.assets[0].name, frozenRc32ReceiptBody],
      [frozenRc32Publication.assets[2].name, frozenRc32SidecarBody],
    ]),
    frozenRc4AssetBodies: new Map([
      [frozenRc4Publication.assets[0].name, frozenRc4ReceiptBody],
      [frozenRc4Publication.assets[2].name, frozenRc4SidecarBody],
    ]),
    releases: [],
  };
  state.headRefs = [state.mainRef];
  state.releases = [
    state.frozenRc4Release,
    state.frozenRc7Release,
    state.frozenRc8Release,
    state.frozenRc14Release,
    state.frozenRc15Release,
    state.frozenRc16Release,
    state.frozenRc17Release,
    state.frozenRc18Release,
    state.frozenRc21Release,
    state.frozenRc22Release,
    state.frozenRc23Release,
    state.frozenRc25Release,
    state.frozenRc26Release,
    state.frozenRc27Release,
    state.frozenRc31Release,
    state.frozenRc32Release,
    state.release,
  ];
  mutate(state);

  const requests = [];
  const server = http.createServer((request, response) => {
    const url = new URL(request.url, "http://127.0.0.1");
    requests.push(`${request.method} ${url.pathname}${url.search}`);
    const prefix = `/repos/${repository}`;
    if (state.repositoryRedirect && url.pathname === prefix) {
      response.writeHead(302, { location: state.repositoryRedirect });
      response.end();
      return;
    }
    if (url.pathname === "/redirected-repository") {
      response.writeHead(200, { "content-type": "application/json; charset=utf-8" });
      response.end(`${JSON.stringify(state.repository)}\n`);
      return;
    }
    const jsonRoutes = new Map([
      [prefix, state.repository],
      [`${prefix}/git/ref/heads/main`, state.mainRef],
      [`${prefix}/git/refs`, [...state.headRefs, ...state.tagRefs]],
      [`${prefix}/git/commits/${commit}`, state.commitObject],
      [`${prefix}/git/commits/${frozenRc32.commit}`, state.frozenRc32CommitObject],
      [`${prefix}/git/commits/${frozenRc31.commit}`, state.frozenRc31CommitObject],
      [`${prefix}/git/commits/${frozenRc27.commit}`, state.frozenRc27CommitObject],
      [`${prefix}/git/commits/${frozenRc26.commit}`, state.frozenRc26CommitObject],
      [`${prefix}/git/commits/${frozenRc25.commit}`, state.frozenRc25CommitObject],
      [`${prefix}/git/commits/${failedRc24.commit}`, state.failedRc24CommitObject],
      [`${prefix}/git/commits/${failedRc20.commit}`, state.failedRc20CommitObject],
      [`${prefix}/git/commits/${frozenRc21.commit}`, state.frozenRc21CommitObject],
      [`${prefix}/git/commits/${frozenRc22.commit}`, state.frozenRc22CommitObject],
      [`${prefix}/git/commits/${frozenRc23.commit}`, state.frozenRc23CommitObject],
      [`${prefix}/git/commits/${frozenRc18.commit}`, state.frozenRc18CommitObject],
      [`${prefix}/git/commits/${frozenRc17.commit}`, state.frozenRc17CommitObject],
      [`${prefix}/git/commits/${frozenRc16.commit}`, state.frozenRc16CommitObject],
      [`${prefix}/git/commits/${frozenRc15.commit}`, state.frozenRc15CommitObject],
      [`${prefix}/git/commits/${frozenRc14.commit}`, state.frozenRc14CommitObject],
      [`${prefix}/git/commits/${failedRc13.commit}`, state.failedRc13CommitObject],
      [`${prefix}/git/commits/${failedRc12.commit}`, state.failedRc12CommitObject],
      [`${prefix}/git/commits/${failedRc11.commit}`, state.failedRc11CommitObject],
      [`${prefix}/git/commits/${failedRc10.commit}`, state.failedRc10CommitObject],
      [`${prefix}/git/commits/${failedRc9.commit}`, state.failedRc9CommitObject],
      [`${prefix}/git/commits/${frozenRc8.commit}`, state.frozenRc8CommitObject],
      [`${prefix}/git/commits/${frozenRc7.commit}`, state.frozenRc7CommitObject],
      [`${prefix}/git/commits/${frozenRc6.commit}`, state.frozenRc6CommitObject],
      [`${prefix}/git/commits/${frozenRc5.commit}`, state.frozenRc5CommitObject],
      [`${prefix}/git/commits/${frozenRc4.commit}`, state.frozenRc4CommitObject],
      [`${prefix}/git/trees/${commit}`, state.tree],
      [`${prefix}/git/trees/${commitTreeSha}`, state.tree],
      [`${prefix}/git/tags/${state.tagObject.sha}`, state.tagObject],
      [`${prefix}/git/tags/${frozenRc8.tagObject}`, state.frozenRc8TagObject],
      [`${prefix}/git/tags/${frozenRc14.tagObject}`, state.frozenRc14TagObject],
      [`${prefix}/git/tags/${frozenRc15.tagObject}`, state.frozenRc15TagObject],
      [`${prefix}/git/tags/${frozenRc16.tagObject}`, state.frozenRc16TagObject],
      [`${prefix}/git/tags/${frozenRc17.tagObject}`, state.frozenRc17TagObject],
      [`${prefix}/git/tags/${frozenRc18.tagObject}`, state.frozenRc18TagObject],
      [`${prefix}/git/tags/${frozenRc21.tagObject}`, state.frozenRc21TagObject],
      [`${prefix}/git/tags/${frozenRc22.tagObject}`, state.frozenRc22TagObject],
      [`${prefix}/git/tags/${frozenRc23.tagObject}`, state.frozenRc23TagObject],
      [`${prefix}/git/tags/${frozenRc25.tagObject}`, state.frozenRc25TagObject],
      [`${prefix}/git/tags/${frozenRc26.tagObject}`, state.frozenRc26TagObject],
      [`${prefix}/git/tags/${frozenRc27.tagObject}`, state.frozenRc27TagObject],
      [`${prefix}/git/tags/${frozenRc31.tagObject}`, state.frozenRc31TagObject],
      [`${prefix}/git/tags/${frozenRc7.tagObject}`, state.frozenRc7TagObject],
      [`${prefix}/git/tags/${frozenRc4.tagObject}`, state.frozenRc4TagObject],
      [`${prefix}/releases`, state.releases],
      [`${prefix}/releases/tags/${expectedTag}`, state.release],
      [`${prefix}/releases/tags/${frozenRc8.tag}`, state.frozenRc8Release],
      [`${prefix}/releases/tags/${frozenRc14.tag}`, state.frozenRc14Release],
      [`${prefix}/releases/tags/${frozenRc15.tag}`, state.frozenRc15Release],
      [`${prefix}/releases/tags/${frozenRc16.tag}`, state.frozenRc16Release],
      [`${prefix}/releases/tags/${frozenRc17.tag}`, state.frozenRc17Release],
      [`${prefix}/releases/tags/${frozenRc18.tag}`, state.frozenRc18Release],
      [`${prefix}/releases/tags/${frozenRc21.tag}`, state.frozenRc21Release],
      [`${prefix}/releases/tags/${frozenRc22.tag}`, state.frozenRc22Release],
      [`${prefix}/releases/tags/${frozenRc23.tag}`, state.frozenRc23Release],
      [`${prefix}/releases/tags/${frozenRc25.tag}`, state.frozenRc25Release],
      [`${prefix}/releases/tags/${frozenRc26.tag}`, state.frozenRc26Release],
      [`${prefix}/releases/tags/${frozenRc27.tag}`, state.frozenRc27Release],
      [`${prefix}/releases/tags/${frozenRc31.tag}`, state.frozenRc31Release],
      [`${prefix}/releases/tags/${frozenRc32.tag}`, state.frozenRc32Release],
      [`${prefix}/releases/tags/${frozenRc7.tag}`, state.frozenRc7Release],
      [`${prefix}/releases/tags/${frozenRc4.tag}`, state.frozenRc4Release],
    ]);
    if (state.failedRc5Release !== null) {
      jsonRoutes.set(`${prefix}/releases/tags/${frozenRc5.tag}`, state.failedRc5Release);
    }
    if (state.failedRc6Release !== null) {
      jsonRoutes.set(`${prefix}/releases/tags/${frozenRc6.tag}`, state.failedRc6Release);
    }
    if (state.failedRc9Release !== null) {
      jsonRoutes.set(`${prefix}/releases/tags/${failedRc9.tag}`, state.failedRc9Release);
    }
    if (state.failedRc10Release !== null) {
      jsonRoutes.set(`${prefix}/releases/tags/${failedRc10.tag}`, state.failedRc10Release);
    }
    if (state.failedRc11Release !== null) {
      jsonRoutes.set(`${prefix}/releases/tags/${failedRc11.tag}`, state.failedRc11Release);
    }
    if (state.failedRc12Release !== null) {
      jsonRoutes.set(`${prefix}/releases/tags/${failedRc12.tag}`, state.failedRc12Release);
    }
    if (state.failedRc13Release !== null) {
      jsonRoutes.set(`${prefix}/releases/tags/${failedRc13.tag}`, state.failedRc13Release);
    }
    if (state.failedRc20Release !== null) {
      jsonRoutes.set(`${prefix}/releases/tags/${failedRc20.tag}`, state.failedRc20Release);
    }
    if (jsonRoutes.has(url.pathname)) {
      response.writeHead(200, { "content-type": "application/json; charset=utf-8" });
      response.end(`${JSON.stringify(jsonRoutes.get(url.pathname))}\n`);
      return;
    }
    const assetApiPrefix = `${prefix}/releases/assets/`;
    if (url.pathname.startsWith(assetApiPrefix)) {
      const assetId = Number(url.pathname.slice(assetApiPrefix.length));
      const asset = [
        ...state.release.assets,
        ...state.frozenRc8Release.assets,
        ...state.frozenRc14Release.assets,
        ...state.frozenRc15Release.assets,
        ...state.frozenRc16Release.assets,
        ...state.frozenRc17Release.assets,
        ...state.frozenRc18Release.assets,
        ...state.frozenRc21Release.assets,
        ...state.frozenRc22Release.assets,
        ...state.frozenRc23Release.assets,
        ...state.frozenRc25Release.assets,
        ...state.frozenRc26Release.assets,
        ...state.frozenRc27Release.assets,
        ...state.frozenRc31Release.assets,
        ...state.frozenRc32Release.assets,
        ...state.frozenRc7Release.assets,
        ...state.frozenRc4Release.assets,
      ].find(({ id }) => id === assetId);
      const body = asset
        ? state.assetBodies.get(asset.name)
          ?? state.frozenRc8AssetBodies.get(asset.name)
          ?? state.frozenRc14AssetBodies.get(asset.name)
          ?? state.frozenRc15AssetBodies.get(asset.name)
          ?? state.frozenRc16AssetBodies.get(asset.name)
          ?? state.frozenRc17AssetBodies.get(asset.name)
          ?? state.frozenRc18AssetBodies.get(asset.name)
          ?? state.frozenRc21AssetBodies.get(asset.name)
          ?? state.frozenRc22AssetBodies.get(asset.name)
          ?? state.frozenRc23AssetBodies.get(asset.name)
          ?? state.frozenRc25AssetBodies.get(asset.name)
          ?? state.frozenRc26AssetBodies.get(asset.name)
          ?? state.frozenRc27AssetBodies.get(asset.name)
          ?? state.frozenRc31AssetBodies.get(asset.name)
          ?? state.frozenRc32AssetBodies.get(asset.name)
          ?? state.frozenRc7AssetBodies.get(asset.name)
          ?? state.frozenRc4AssetBodies.get(asset.name)
        : undefined;
      if (body !== undefined) {
        if (state.assetRedirectOrigin) {
          response.writeHead(302, {
            location: `${state.assetRedirectOrigin}/github-production-release-asset/${assetId}/${encodeURIComponent(asset.name)}?fixture=1`,
          });
          response.end();
          return;
        }
        response.writeHead(200, { "content-type": "application/octet-stream", "content-length": body.length });
        response.end(body);
        return;
      }
    }
    const downloadPrefix = "/downloads/";
    const releaseAssetPrefix = "/github-production-release-asset/";
    if (url.pathname.startsWith(releaseAssetPrefix)) {
      const [assetIdText] = url.pathname.slice(releaseAssetPrefix.length).split("/");
      const assetId = Number(assetIdText);
      const asset = [
        ...state.release.assets,
        ...state.frozenRc8Release.assets,
        ...state.frozenRc14Release.assets,
        ...state.frozenRc15Release.assets,
        ...state.frozenRc16Release.assets,
        ...state.frozenRc17Release.assets,
        ...state.frozenRc18Release.assets,
        ...state.frozenRc21Release.assets,
        ...state.frozenRc22Release.assets,
        ...state.frozenRc23Release.assets,
        ...state.frozenRc25Release.assets,
        ...state.frozenRc26Release.assets,
        ...state.frozenRc27Release.assets,
        ...state.frozenRc31Release.assets,
        ...state.frozenRc32Release.assets,
        ...state.frozenRc7Release.assets,
        ...state.frozenRc4Release.assets,
      ].find(({ id }) => id === assetId);
      const body = asset
        ? state.assetBodies.get(asset.name)
          ?? state.frozenRc8AssetBodies.get(asset.name)
          ?? state.frozenRc14AssetBodies.get(asset.name)
          ?? state.frozenRc15AssetBodies.get(asset.name)
          ?? state.frozenRc16AssetBodies.get(asset.name)
          ?? state.frozenRc17AssetBodies.get(asset.name)
          ?? state.frozenRc18AssetBodies.get(asset.name)
          ?? state.frozenRc21AssetBodies.get(asset.name)
          ?? state.frozenRc22AssetBodies.get(asset.name)
          ?? state.frozenRc23AssetBodies.get(asset.name)
          ?? state.frozenRc25AssetBodies.get(asset.name)
          ?? state.frozenRc26AssetBodies.get(asset.name)
          ?? state.frozenRc27AssetBodies.get(asset.name)
          ?? state.frozenRc31AssetBodies.get(asset.name)
          ?? state.frozenRc32AssetBodies.get(asset.name)
          ?? state.frozenRc7AssetBodies.get(asset.name)
          ?? state.frozenRc4AssetBodies.get(asset.name)
        : undefined;
      if (body !== undefined) {
        if (state.assetSecondRedirectOrigin) {
          response.writeHead(302, {
            location: `${state.assetSecondRedirectOrigin}/second-release-asset-hop/${assetId}`,
          });
          response.end();
          return;
        }
        response.writeHead(200, { "content-type": "application/octet-stream", "content-length": body.length });
        response.end(body);
        return;
      }
    }
    if (url.pathname.startsWith(downloadPrefix)) {
      const name = decodeURIComponent(url.pathname.slice(downloadPrefix.length));
      const body = state.assetBodies.has(name)
        ? state.assetBodies.get(name)
        : state.frozenRc8AssetBodies.get(name)
          ?? state.frozenRc14AssetBodies.get(name)
          ?? state.frozenRc15AssetBodies.get(name)
          ?? state.frozenRc16AssetBodies.get(name)
          ?? state.frozenRc17AssetBodies.get(name)
          ?? state.frozenRc18AssetBodies.get(name)
          ?? state.frozenRc21AssetBodies.get(name)
          ?? state.frozenRc22AssetBodies.get(name)
          ?? state.frozenRc23AssetBodies.get(name)
          ?? state.frozenRc25AssetBodies.get(name)
          ?? state.frozenRc26AssetBodies.get(name)
          ?? state.frozenRc27AssetBodies.get(name)
          ?? state.frozenRc31AssetBodies.get(name)
          ?? state.frozenRc32AssetBodies.get(name)
          ?? state.frozenRc7AssetBodies.get(name)
          ?? state.frozenRc4AssetBodies.get(name);
      if (body !== undefined) {
        response.writeHead(200, { "content-type": "application/octet-stream", "content-length": body.length });
        response.end(body);
        return;
      }
    }
    response.writeHead(404, { "content-type": "application/json" });
    response.end('{"message":"not found"}\n');
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  assert.equal(typeof address, "object");
  const apiBase = `http://127.0.0.1:${address.port}`;
  const fetchImpl = (input, init) => {
    const requested = new URL(input instanceof Request ? input.url : input);
    state.requestedUrls.push(requested.href);
    state.requestedHeaders.push({
      url: requested.href,
      authorization: new Headers(init?.headers).get("authorization"),
    });
    if (state.rejectNoncanonicalFetch && requested.origin !== "https://api.github.com") {
      throw new Error("fixture rejected noncanonical request");
    }
    const target = requested.origin === "https://api.github.com"
      ? new URL(`${apiBase}${requested.pathname}${requested.search}`)
      : requested.origin === "https://release-assets.githubusercontent.com"
        ? new URL(`${apiBase}${requested.pathname}${requested.search}`)
        : requested.origin === "https://attacker.invalid"
          ? new URL(`${apiBase}${requested.pathname}${requested.search}`)
      : requested;
    return fetch(target, init);
  };
  state.release.assets = [...state.assetBodies].map(([name, body], index) => ({
    id: 500 + index,
    name,
    size: body.length,
    browser_download_url: `${apiBase}/downloads/${encodeURIComponent(name)}`,
  }));
  state.frozenRc7Release.assets = state.frozenRc7Release.assets.map((asset) => ({
    ...asset,
    browser_download_url: `${apiBase}/downloads/${encodeURIComponent(asset.name)}`,
  }));
  state.frozenRc8Release.assets = state.frozenRc8Release.assets.map((asset) => ({
    ...asset,
    browser_download_url: `${apiBase}/downloads/${encodeURIComponent(asset.name)}`,
  }));
  state.frozenRc14Release.assets = state.frozenRc14Release.assets.map((asset) => ({
    ...asset,
    browser_download_url: `${apiBase}/downloads/${encodeURIComponent(asset.name)}`,
  }));
  state.frozenRc15Release.assets = state.frozenRc15Release.assets.map((asset) => ({
    ...asset,
    browser_download_url: `${apiBase}/downloads/${encodeURIComponent(asset.name)}`,
  }));
  state.frozenRc16Release.assets = state.frozenRc16Release.assets.map((asset) => ({
    ...asset,
    browser_download_url: `${apiBase}/downloads/${encodeURIComponent(asset.name)}`,
  }));
  state.frozenRc17Release.assets = state.frozenRc17Release.assets.map((asset) => ({
    ...asset,
    browser_download_url: `${apiBase}/downloads/${encodeURIComponent(asset.name)}`,
  }));
  state.frozenRc18Release.assets = state.frozenRc18Release.assets.map((asset) => ({
    ...asset,
    browser_download_url: `${apiBase}/downloads/${encodeURIComponent(asset.name)}`,
  }));
  state.frozenRc21Release.assets = state.frozenRc21Release.assets.map((asset) => ({
    ...asset,
    browser_download_url: `${apiBase}/downloads/${encodeURIComponent(asset.name)}`,
  }));
  state.frozenRc22Release.assets = state.frozenRc22Release.assets.map((asset) => ({
    ...asset,
    browser_download_url: `${apiBase}/downloads/${encodeURIComponent(asset.name)}`,
  }));
  state.frozenRc23Release.assets = state.frozenRc23Release.assets.map((asset) => ({
    ...asset,
    browser_download_url: `${apiBase}/downloads/${encodeURIComponent(asset.name)}`,
  }));
  state.frozenRc25Release.assets = state.frozenRc25Release.assets.map((asset) => ({
    ...asset,
    browser_download_url: `${apiBase}/downloads/${encodeURIComponent(asset.name)}`,
  }));
  state.frozenRc26Release.assets = state.frozenRc26Release.assets.map((asset) => ({
    ...asset,
    browser_download_url: `${apiBase}/downloads/${encodeURIComponent(asset.name)}`,
  }));
  state.frozenRc27Release.assets = state.frozenRc27Release.assets.map((asset) => ({
    ...asset,
    browser_download_url: `${apiBase}/downloads/${encodeURIComponent(asset.name)}`,
  }));
  state.frozenRc31Release.assets = state.frozenRc31Release.assets.map((asset) => ({
    ...asset,
    browser_download_url: `${apiBase}/downloads/${encodeURIComponent(asset.name)}`,
  }));
  state.frozenRc32Release.assets = state.frozenRc32Release.assets.map((asset) => ({
    ...asset,
    browser_download_url: `${apiBase}/downloads/${encodeURIComponent(asset.name)}`,
  }));
  state.frozenRc4Release.assets = state.frozenRc4Release.assets.map((asset) => ({
    ...asset,
    browser_download_url: `${apiBase}/downloads/${encodeURIComponent(asset.name)}`,
  }));

  return {
    apiBase,
    assetsRoot,
    commit,
    commitTreeSha,
    expectedAssetNames,
    fetchImpl,
    fixtureRoot,
    localRoot,
    notesPath,
    requests,
    state,
    tagObjectSha,
    async close() {
      await new Promise((resolve) => server.close(resolve));
      await fs.rm(fixtureRoot, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    },
  };
}

async function replacePublishedAsset(fixture, name, body) {
  fixture.state.assetBodies.set(name, body);
  await fs.writeFile(path.join(fixture.assetsRoot, name), body);
  const asset = fixture.state.release.assets.find((candidate) => candidate.name === name);
  assert.ok(asset, `missing fixture asset: ${name}`);
  asset.size = body.length;
}

async function rewriteReleaseSourceIdentity(fixture, { commit, tagObject }) {
  const archiveName = `${expectedTag}.zip`;
  const archive = verifyStoredZipBuffer(fixture.state.assetBodies.get(archiveName));
  const entries = archive.entries.map((entry) => ({ path: entry.path, bytes: entry.bytes }));
  const manifestEntry = entries.find((entry) => entry.path === "release/payload-manifest.json");
  assert.ok(manifestEntry, "fixture release must contain the payload manifest");
  const manifest = JSON.parse(manifestEntry.bytes.toString("utf8"));
  manifest.sourceIdentity = {
    ...manifest.sourceIdentity,
    commit,
    tag: { name: expectedTag, objectId: tagObject, targetCommit: commit },
  };
  manifestEntry.bytes = Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`, "utf8");

  const rewrittenArchive = createStoredZip(entries);
  const verifiedRewrittenArchive = verifyStoredZipBuffer(rewrittenArchive);
  const releaseDigest = sha256(Buffer.from(canonicalJson(
    verifiedRewrittenArchive.entries.map((entry) => ({
      path: entry.path,
      sha256: sha256(entry.bytes),
      size: entry.size,
    })),
  ), "utf8"));
  const receiptName = `${expectedTag}.build-receipt.json`;
  const receipt = JSON.parse(fixture.state.assetBodies.get(receiptName).toString("utf8"));
  receipt.sourceIdentity = structuredClone(manifest.sourceIdentity);
  receipt.archiveSha256 = sha256(rewrittenArchive);
  receipt.releaseDigest = releaseDigest;
  const receiptBytes = Buffer.from(`${JSON.stringify(receipt, null, 2)}\n`, "utf8");
  const checksumBytes = Buffer.from(`${receipt.archiveSha256}  ${archiveName}\n`, "utf8");

  await replacePublishedAsset(fixture, archiveName, rewrittenArchive);
  await replacePublishedAsset(fixture, `${archiveName}.sha256`, checksumBytes);
  await replacePublishedAsset(fixture, receiptName, receiptBytes);
  await verifyReleaseArtifacts({
    archivePath: path.join(fixture.assetsRoot, archiveName),
    checksumPath: path.join(fixture.assetsRoot, `${archiveName}.sha256`),
    receiptPath: path.join(fixture.assetsRoot, receiptName),
  });
}

test("the publication verifier binds rc.43 to the immutable failed rc.42 tombstone without extra requests", async () => {
  const fixture = await createPublicationFixture();
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 0, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.equal(report.main.expectedParent, failedRc42.commit);
    assert.deepEqual(report.main.remoteParents, [failedRc42.commit]);
    assert.deepEqual(report.failedRc42, {
      ...failedRc42,
      tagPublished: false,
      releasePublished: false,
      releaseId: null,
    });
    assert.equal(
      fixture.requests.includes(`GET /repos/${repository}/git/commits/${failedRc42.commit}`),
      false,
    );
    assert.equal(
      fixture.requests.some((request) => request.includes(`/releases/tags/${failedRc42.tag}`)),
      false,
    );
    assert.equal(
      fixture.requests.some((request) => request.includes(`/git/ref/tags/${failedRc42.tag}`)),
      false,
    );
  } finally {
    await fixture.close();
  }
});

test("the publication verifier accepts public rc.43 as the sole child of immutable failed rc.42", async () => {
  const fixture = await createPublicationFixture();
  try {
    const first = await runVerifier(fixture);
    const second = await runVerifier(fixture);
    for (const execution of [first, second]) {
      assert.equal(execution.error, undefined);
      assert.equal(execution.status, 0, `${execution.stdout}\n${execution.stderr}`);
      assert.equal(execution.stderr, "", execution.stderr);
    }
    assert.equal(second.stdout, first.stdout);

    const report = JSON.parse(first.stdout);
    assert.equal(report.schemaVersion, 1);
    assert.equal(report.verifier, "intranet-github-publication-test-evaluation");
    assert.equal(report.verificationMode, "injected-test");
    assert.equal(report.publicationVerdict, "NOT_ISSUED");
    assert.equal(report.apiOrigin, "https://api.github.com");
    assert.equal(report.repositoryIdentity, repository);
    assert.equal(report.ok, true);
    assert.equal(report.repository.name, repository);
    assert.equal(report.repository.public, true);
    assert.equal(report.repository.defaultBranch, "main");
    assert.equal(report.repository.description.actual, expectedDescription);
    assert.equal(report.main.expectedCommit, fixture.commit);
    assert.equal(report.main.remoteCommit, fixture.commit);
    assert.equal(report.main.localCommit, fixture.commit);
    assert.equal(report.main.expectedParent, failedRc42.commit);
    assert.deepEqual(report.main.remoteParents, [failedRc42.commit]);
    assert.equal(report.tree.truncated, false);
    assert.equal(report.tree.remoteBlobCount, 4);
    assert.equal(report.tree.localBlobCount, 4);
    assert.equal(report.tag.annotated, true);
    assert.equal(report.tag.objectSha, fixture.tagObjectSha);
    assert.equal(report.tag.localObjectSha, fixture.tagObjectSha);
    assert.equal(report.tag.commit, fixture.commit);
    assert.deepEqual(report.heads, { expected: ["main"], actual: ["main"] });
    assert.deepEqual(report.releaseTags, {
      expected: expectedPublicTags,
      actual: expectedPublicTags,
    });
    assert.equal(expectedPublicTags.includes("intranet-script-core-0.1.0-rc.19"), false);
    assert.equal(expectedPublicTags.includes(failedRc20.tag), false);
    assert.equal(expectedPublicTags.includes(failedRc24.tag), false);
    assert.equal(expectedPublicTags.includes(failedRc28.tag), false);
    assert.equal(expectedPublicTags.includes(failedRc29.tag), false);
    assert.equal(expectedPublicTags.includes(failedRc30.tag), false);
    assert.equal(expectedPublicTags.includes(failedRc33.tag), false);
    assert.equal(expectedPublicTags.includes(failedRc34.tag), false);
    assert.equal(expectedPublicTags.includes(failedRc35.tag), false);
    assert.equal(expectedPublicTags.includes(failedRc36.tag), false);
    assert.equal(expectedPublicTags.includes(failedRc37.tag), false);
    assert.equal(expectedPublicTags.includes(failedRc38.tag), false);
    assert.equal(expectedPublicTags.includes(failedRc39.tag), false);
    assert.equal(expectedPublicTags.includes(failedRc40.tag), false);
    assert.equal(expectedPublicTags.includes(failedRc41.tag), false);
    assert.equal(expectedPublicTags.includes(failedRc42.tag), false);
    assert.equal(expectedPublicTags.includes(expectedTag), true);
    assert.deepEqual(report.frozenRc4, {
      commit: frozenRc4.commit,
      remoteCommit: frozenRc4.commit,
      tree: frozenRc4.tree,
      remoteTree: frozenRc4.tree,
      parents: [],
      tag: frozenRc4.tag,
      tagObject: frozenRc4.tagObject,
      annotated: true,
      tagCommit: frozenRc4.commit,
      ...expectedFrozenPublication(frozenRc4, frozenRc4Publication, { downloadSmallAssets: false }),
    });
    assert.deepEqual(report.frozenRc5, {
      commit: frozenRc5.commit,
      remoteCommit: frozenRc5.commit,
      tree: frozenRc5.tree,
      remoteTree: frozenRc5.tree,
      parents: [frozenRc4.commit],
      tag: frozenRc5.tag,
      tagPublished: false,
      releasePublished: false,
      releaseId: null,
    });
    assert.deepEqual(report.frozenRc6, {
      commit: frozenRc6.commit,
      remoteCommit: frozenRc6.commit,
      tree: frozenRc6.tree,
      remoteTree: frozenRc6.tree,
      parents: [frozenRc5.commit],
      tag: frozenRc6.tag,
      tagPublished: false,
      releasePublished: false,
      releaseId: null,
    });
    assert.deepEqual(report.frozenRc7, {
      commit: frozenRc7.commit,
      remoteCommit: frozenRc7.commit,
      tree: frozenRc7.tree,
      remoteTree: frozenRc7.tree,
      parents: [frozenRc6.commit],
      tag: frozenRc7.tag,
      tagObject: frozenRc7.tagObject,
      annotated: true,
      tagCommit: frozenRc7.commit,
      ...expectedFrozenPublication(frozenRc7, frozenRc7Publication, { downloadSmallAssets: false }),
    });
    assert.deepEqual(report.frozenRc8, {
      commit: frozenRc8.commit,
      remoteCommit: frozenRc8.commit,
      tree: frozenRc8.tree,
      remoteTree: frozenRc8.tree,
      parents: [frozenRc7.commit],
      tag: frozenRc8.tag,
      tagObject: frozenRc8.tagObject,
      annotated: true,
      tagCommit: frozenRc8.commit,
      ...expectedFrozenPublication(frozenRc8, frozenRc8Publication, { downloadSmallAssets: false }),
    });
    assert.deepEqual(report.failedRc9, {
      commit: failedRc9.commit,
      remoteCommit: failedRc9.commit,
      tree: failedRc9.tree,
      remoteTree: failedRc9.tree,
      parents: [frozenRc8.commit],
      tag: failedRc9.tag,
      tagObject: failedRc9.tagObject,
      tagPublished: false,
      releasePublished: false,
      releaseId: null,
    });
    assert.deepEqual(report.failedRc10, {
      commit: failedRc10.commit,
      remoteCommit: failedRc10.commit,
      tree: failedRc10.tree,
      remoteTree: failedRc10.tree,
      parents: [failedRc9.commit],
      tag: failedRc10.tag,
      tagObject: failedRc10.tagObject,
      tagPublished: false,
      releasePublished: false,
      releaseId: null,
    });
    assert.deepEqual(report.failedRc11, {
      commit: failedRc11.commit,
      remoteCommit: failedRc11.commit,
      tree: failedRc11.tree,
      remoteTree: failedRc11.tree,
      parents: [failedRc10.commit],
      tag: failedRc11.tag,
      tagObject: failedRc11.tagObject,
      tagPublished: false,
      releasePublished: false,
      releaseId: null,
    });
    assert.deepEqual(report.failedRc12, {
      commit: failedRc12.commit,
      remoteCommit: failedRc12.commit,
      tree: failedRc12.tree,
      remoteTree: failedRc12.tree,
      parents: [failedRc11.commit],
      tag: failedRc12.tag,
      candidateMirrorTagObject: failedRc12.candidateMirrorTagObject,
      tagPublished: false,
      releasePublished: false,
      releaseId: null,
    });
    assert.deepEqual(report.failedRc13, {
      commit: failedRc13.commit,
      remoteCommit: failedRc13.commit,
      tree: failedRc13.tree,
      remoteTree: failedRc13.tree,
      parents: [failedRc12.commit],
      tag: failedRc13.tag,
      candidateMirrorTagObject: failedRc13.candidateMirrorTagObject,
      tagPublished: false,
      releasePublished: false,
      releaseId: null,
    });
    assert.deepEqual(report.frozenRc14, {
      commit: frozenRc14.commit,
      remoteCommit: frozenRc14.commit,
      tree: frozenRc14.tree,
      remoteTree: frozenRc14.tree,
      parents: [failedRc13.commit],
      tag: frozenRc14.tag,
      tagObject: frozenRc14.tagObject,
      annotated: true,
      tagCommit: frozenRc14.commit,
      ...expectedFrozenPublication(frozenRc14, frozenRc14Publication, { downloadSmallAssets: false }),
    });
    assert.deepEqual(report.frozenRc15, {
      commit: frozenRc15.commit,
      remoteCommit: frozenRc15.commit,
      tree: frozenRc15.tree,
      remoteTree: frozenRc15.tree,
      parents: [frozenRc14.commit],
      tag: frozenRc15.tag,
      tagObject: frozenRc15.tagObject,
      annotated: true,
      tagCommit: frozenRc15.commit,
      ...expectedFrozenPublication(frozenRc15, frozenRc15Publication, { downloadSmallAssets: false }),
    });
    assert.deepEqual(report.frozenRc16, {
      commit: frozenRc16.commit,
      remoteCommit: frozenRc16.commit,
      tree: frozenRc16.tree,
      remoteTree: frozenRc16.tree,
      parents: [frozenRc15.commit],
      tag: frozenRc16.tag,
      tagObject: frozenRc16.tagObject,
      annotated: true,
      tagCommit: frozenRc16.commit,
      ...expectedFrozenPublication(frozenRc16, frozenRc16Publication, { downloadSmallAssets: false }),
    });
    assert.deepEqual(report.frozenRc17, {
      commit: frozenRc17.commit,
      remoteCommit: frozenRc17.commit,
      tree: frozenRc17.tree,
      remoteTree: frozenRc17.tree,
      parents: [frozenRc16.commit],
      tag: frozenRc17.tag,
      tagObject: frozenRc17.tagObject,
      annotated: true,
      tagCommit: frozenRc17.commit,
      ...expectedFrozenPublication(frozenRc17, frozenRc17Publication, { downloadSmallAssets: false }),
    });
    assert.deepEqual(report.frozenRc18, {
      commit: frozenRc18.commit,
      remoteCommit: frozenRc18.commit,
      tree: frozenRc18.tree,
      remoteTree: frozenRc18.tree,
      parents: [frozenRc17.commit],
      tag: frozenRc18.tag,
      tagObject: frozenRc18.tagObject,
      annotated: true,
      tagCommit: frozenRc18.commit,
      ...expectedFrozenPublication(frozenRc18, frozenRc18Publication, { downloadSmallAssets: false }),
    });
    assert.deepEqual(report.failedRc20, {
      commit: failedRc20.commit,
      remoteCommit: failedRc20.commit,
      tree: failedRc20.tree,
      remoteTree: failedRc20.tree,
      parents: [failedRc20.parent],
      tag: failedRc20.tag,
      candidateMirrorTagObject: failedRc20.candidateMirrorTagObject,
      tagPublished: false,
      releasePublished: false,
      releaseId: null,
      localEvidence: { r3: failedRc20R3Evidence },
    });
    assert.deepEqual(report.frozenRc21, {
      commit: frozenRc21.commit,
      remoteCommit: frozenRc21.commit,
      tree: frozenRc21.tree,
      remoteTree: frozenRc21.tree,
      parents: [frozenRc21.parent],
      tag: frozenRc21.tag,
      tagObject: frozenRc21.tagObject,
      annotated: true,
      tagCommit: frozenRc21.commit,
      ...expectedFrozenPublication(frozenRc21, frozenRc21Publication),
    });
    assert.deepEqual(report.frozenRc22, {
      commit: frozenRc22.commit,
      remoteCommit: frozenRc22.commit,
      tree: frozenRc22.tree,
      remoteTree: frozenRc22.tree,
      parents: [frozenRc22.parent],
      tag: frozenRc22.tag,
      tagObject: frozenRc22.tagObject,
      annotated: true,
      tagCommit: frozenRc22.commit,
      ...expectedFrozenPublication(frozenRc22, frozenRc22Publication),
    });
    assert.deepEqual(report.frozenRc23, {
      commit: frozenRc23.commit,
      remoteCommit: frozenRc23.commit,
      tree: frozenRc23.tree,
      remoteTree: frozenRc23.tree,
      parents: [frozenRc23.parent],
      tag: frozenRc23.tag,
      tagObject: frozenRc23.tagObject,
      annotated: true,
      tagCommit: frozenRc23.commit,
      ...expectedFrozenPublication(frozenRc23, frozenRc23Publication),
    });
    assert.deepEqual(report.failedRc24, {
      commit: failedRc24.commit,
      remoteCommit: failedRc24.commit,
      tree: failedRc24.tree,
      remoteTree: failedRc24.tree,
      parents: [failedRc24.parent],
      tag: failedRc24.tag,
      tagPublished: false,
      releasePublished: false,
      releaseId: null,
    });
    assert.deepEqual(report.frozenRc25, {
      commit: frozenRc25.commit,
      remoteCommit: frozenRc25.commit,
      tree: frozenRc25.tree,
      remoteTree: frozenRc25.tree,
      parents: [frozenRc25.parent],
      tag: frozenRc25.tag,
      tagObject: frozenRc25.tagObject,
      annotated: true,
      tagCommit: frozenRc25.commit,
      ...expectedFrozenPublication(frozenRc25, frozenRc25Publication),
    });
    assert.deepEqual(report.frozenRc26, {
      commit: frozenRc26.commit,
      remoteCommit: frozenRc26.commit,
      tree: frozenRc26.tree,
      remoteTree: frozenRc26.tree,
      parents: [frozenRc26.parent],
      tag: frozenRc26.tag,
      tagObject: frozenRc26.tagObject,
      annotated: true,
      tagCommit: frozenRc26.commit,
      ...expectedFrozenPublication(frozenRc26, frozenRc26Publication),
    });
    assert.deepEqual(report.frozenRc27, {
      commit: frozenRc27.commit,
      remoteCommit: frozenRc27.commit,
      tree: frozenRc27.tree,
      remoteTree: frozenRc27.tree,
      parents: [frozenRc27.parent],
      tag: frozenRc27.tag,
      tagObject: frozenRc27.tagObject,
      annotated: true,
      tagCommit: frozenRc27.commit,
      ...expectedFrozenPublication(frozenRc27, frozenRc27Publication, { downloadSmallAssets: false }),
    });
    assert.deepEqual(report.frozenRc31, {
      commit: frozenRc31.commit,
      remoteCommit: frozenRc31.commit,
      tree: frozenRc31.tree,
      remoteTree: frozenRc31.tree,
      parents: [frozenRc31.parent],
      tag: frozenRc31.tag,
      tagObject: frozenRc31.tagObject,
      annotated: true,
      tagCommit: frozenRc31.commit,
      ...expectedFrozenPublication(frozenRc31, frozenRc31Publication, { downloadSmallAssets: false }),
    });
    assert.deepEqual(report.frozenRc32, {
      commit: frozenRc32.commit,
      remoteCommit: frozenRc32.commit,
      tree: frozenRc32.tree,
      remoteTree: frozenRc32.tree,
      parents: [frozenRc32.parent],
      tag: frozenRc32.tag,
      tagObject: frozenRc32.tagObject,
      annotated: true,
      tagCommit: frozenRc32.commit,
      ...expectedFrozenPublication(frozenRc32, frozenRc32Publication, { downloadSmallAssets: false }),
    });
    assert.deepEqual(report.failedRc28, {
      ...failedRc28,
      tagPublished: false,
      releasePublished: false,
      releaseId: null,
    });
    assert.deepEqual(report.failedRc29, {
      ...failedRc29,
      tagPublished: false,
      releasePublished: false,
      releaseId: null,
    });
    assert.deepEqual(report.failedRc30, {
      ...failedRc30,
      tagPublished: false,
      releasePublished: false,
      releaseId: null,
    });
    assert.deepEqual(report.failedRc33, {
      ...failedRc33,
      tagPublished: false,
      releasePublished: false,
      releaseId: null,
    });
    assert.deepEqual(report.failedRc34, {
      ...failedRc34,
      tagPublished: false,
      releasePublished: false,
      releaseId: null,
    });
    assert.deepEqual(report.failedRc35, {
      ...failedRc35,
      tagPublished: false,
      releasePublished: false,
      releaseId: null,
    });
    assert.deepEqual(report.failedRc36, {
      ...failedRc36,
      tagPublished: false,
      releasePublished: false,
      releaseId: null,
    });
    assert.deepEqual(report.failedRc37, {
      ...failedRc37,
      tagPublished: false,
      releasePublished: false,
      releaseId: null,
    });
    assert.deepEqual(report.failedRc38, {
      ...failedRc38,
      tagPublished: false,
      releasePublished: false,
      releaseId: null,
    });
    assert.deepEqual(report.failedRc39, {
      ...failedRc39,
      tagPublished: false,
      releasePublished: false,
      releaseId: null,
    });
    assert.deepEqual(report.failedRc40, {
      ...failedRc40,
      tagPublished: false,
      releasePublished: false,
      releaseId: null,
    });
    assert.deepEqual(report.failedRc41, {
      ...failedRc41,
      tagPublished: false,
      releasePublished: false,
      releaseId: null,
    });
    assert.equal(
      fixture.requests.includes(`GET /repos/${repository}/git/commits/${failedRc28.commit}`),
      false,
    );
    assert.equal(
      fixture.requests.includes(`GET /repos/${repository}/git/commits/${failedRc29.commit}`),
      false,
    );
    assert.equal(
      fixture.requests.includes(`GET /repos/${repository}/git/commits/${failedRc30.commit}`),
      false,
    );
    assert.equal(
      fixture.requests.some((request) => request.includes(`/releases/tags/${failedRc30.tag}`)),
      false,
    );
    assert.equal(
      fixture.requests.some((request) => request.includes(`/git/ref/tags/${failedRc30.tag}`)),
      false,
    );
    assert.equal(
      fixture.requests.includes(`GET /repos/${repository}/git/commits/${failedRc33.commit}`),
      false,
    );
    assert.equal(
      fixture.requests.some((request) => request.includes(`/releases/tags/${failedRc33.tag}`)),
      false,
    );
    assert.equal(
      fixture.requests.some((request) => request.includes(`/git/ref/tags/${failedRc33.tag}`)),
      false,
    );
    assert.equal(
      fixture.requests.includes(`GET /repos/${repository}/git/commits/${failedRc34.commit}`),
      false,
    );
    assert.equal(
      fixture.requests.some((request) => request.includes(`/releases/tags/${failedRc34.tag}`)),
      false,
    );
    assert.equal(
      fixture.requests.some((request) => request.includes(`/git/ref/tags/${failedRc34.tag}`)),
      false,
    );
    assert.equal(
      fixture.requests.includes(`GET /repos/${repository}/git/commits/${failedRc35.commit}`),
      false,
    );
    assert.equal(
      fixture.requests.some((request) => request.includes(`/releases/tags/${failedRc35.tag}`)),
      false,
    );
    assert.equal(
      fixture.requests.some((request) => request.includes(`/git/ref/tags/${failedRc35.tag}`)),
      false,
    );
    assert.equal(
      fixture.requests.includes(`GET /repos/${repository}/git/commits/${failedRc36.commit}`),
      false,
    );
    assert.equal(
      fixture.requests.some((request) => request.includes(`/releases/tags/${failedRc36.tag}`)),
      false,
    );
    assert.equal(
      fixture.requests.some((request) => request.includes(`/git/ref/tags/${failedRc36.tag}`)),
      false,
    );
    assert.equal(
      fixture.requests.includes(`GET /repos/${repository}/git/commits/${failedRc37.commit}`),
      false,
    );
    assert.equal(
      fixture.requests.some((request) => request.includes(`/releases/tags/${failedRc37.tag}`)),
      false,
    );
    assert.equal(
      fixture.requests.some((request) => request.includes(`/git/ref/tags/${failedRc37.tag}`)),
      false,
    );
    assert.equal(
      fixture.requests.includes(`GET /repos/${repository}/git/commits/${failedRc38.commit}`),
      false,
    );
    assert.equal(
      fixture.requests.some((request) => request.includes(`/releases/tags/${failedRc38.tag}`)),
      false,
    );
    assert.equal(
      fixture.requests.some((request) => request.includes(`/git/ref/tags/${failedRc38.tag}`)),
      false,
    );
    assert.equal(
      fixture.requests.includes(`GET /repos/${repository}/git/commits/${failedRc39.commit}`),
      false,
    );
    assert.equal(
      fixture.requests.some((request) => request.includes(`/releases/tags/${failedRc39.tag}`)),
      false,
    );
    assert.equal(
      fixture.requests.some((request) => request.includes(`/git/ref/tags/${failedRc39.tag}`)),
      false,
    );
    assert.equal(
      fixture.requests.includes(`GET /repos/${repository}/git/commits/${failedRc40.commit}`),
      false,
    );
    assert.equal(
      fixture.requests.some((request) => request.includes(`/releases/tags/${failedRc40.tag}`)),
      false,
    );
    assert.equal(
      fixture.requests.some((request) => request.includes(`/git/ref/tags/${failedRc40.tag}`)),
      false,
    );
    assert.equal(
      fixture.requests.includes(`GET /repos/${repository}/git/commits/${failedRc41.commit}`),
      false,
    );
    assert.equal(
      fixture.requests.some((request) => request.includes(`/releases/tags/${failedRc41.tag}`)),
      false,
    );
    assert.equal(
      fixture.requests.some((request) => request.includes(`/git/ref/tags/${failedRc41.tag}`)),
      false,
    );
    assert.equal(
      fixture.requests.includes(`GET /repos/${repository}/git/commits/${frozenRc27.commit}`),
      true,
    );
    assert.equal(
      fixture.requests.includes(`GET /repos/${repository}/git/commits/${frozenRc31.commit}`),
      true,
    );
    assert.equal(
      fixture.requests.includes(`GET /repos/${repository}/git/commits/${frozenRc32.commit}`),
      true,
    );
    assert.equal(
      fixture.requests.includes(`GET /repos/${repository}/git/commits/${frozenRc26.commit}`),
      true,
    );
    assert.equal(
      fixture.requests.includes(`GET /repos/${repository}/git/commits/${frozenRc25.commit}`),
      true,
    );
    assert.equal(
      fixture.requests.includes(`GET /repos/${repository}/git/commits/${failedRc24.commit}`),
      true,
    );
    assert.equal(
      fixture.requests.includes(`GET /repos/${repository}/git/ref/heads/main`),
      false,
    );
    assert.equal(
      fixture.requests.some((request) => request.includes(`/releases/tags/${failedRc24.tag}`)),
      false,
    );
    assert.equal(
      fixture.requests.includes(`GET /repos/${repository}/git/commits/${failedRc20.commit}`),
      true,
    );
    assert.equal(
      fixture.requests.some((request) => request.includes(failedRc20R3Evidence.commit)),
      false,
    );
    assert.equal(
      fixture.requests.some((request) => request.includes(failedRc20R3Evidence.candidateMirrorTagObject)),
      false,
    );
    assert.equal(report.release.prerelease, true);
    assert.equal(report.release.draft, false);
    assert.equal(report.release.notesSha256, report.release.bodySha256);
    assert.deepEqual(report.assets.map(({ name }) => name), expectedAssetNames);
    assert.ok(report.assets.every(({ byteIdentical, localSha256, downloadedSha256 }) => (
      byteIdentical === true && localSha256 === downloadedSha256
    )));
    const releaseReceipt = JSON.parse(await fs.readFile(
      path.join(fixture.assetsRoot, `${expectedTag}.build-receipt.json`),
      "utf8",
    ));
    assert.deepEqual(report.releaseArtifact, {
      verified: true,
      contractVerified: true,
      sourceBindingVerified: true,
      treeBindingVerified: true,
      annotatedTagBindingVerified: true,
      product: { id: "intranet-script-core", version: "0.1.0-rc.43" },
      archive: {
        name: `${expectedTag}.zip`,
        sha256: releaseReceipt.archiveSha256,
        payloadFileCount: 3,
      },
      releaseDigest: releaseReceipt.releaseDigest,
      source: {
        commit: fixture.commit,
        tree: fixture.commitTreeSha,
        tag: {
          name: expectedTag,
          objectId: fixture.tagObjectSha,
          targetCommit: fixture.commit,
          annotated: true,
        },
      },
    });
    assert.equal(report.sourceArchives.verified, false);
    assert.match(report.sourceArchives.reason, /API.*tag.*tree.*bound/iu);
    assert.deepEqual(report.violations, []);
    for (const source of [
      frozenRc4,
      frozenRc7,
      frozenRc8,
      frozenRc14,
      frozenRc15,
      frozenRc16,
      frozenRc17,
      frozenRc18,
      frozenRc21,
      frozenRc22,
      frozenRc23,
      frozenRc25,
      frozenRc26,
      frozenRc27,
      frozenRc31,
      frozenRc32,
    ]) {
      assert.equal(
        fixture.requests.includes(`GET /downloads/${source.tag}.zip`),
        false,
        `the frozen 397 MB ${source.tag} ZIP must be verified from immutable GitHub metadata, not downloaded`,
      );
    }
    assert.ok(fixture.requests.every((request) => request.includes("127.0.0.1") === false));
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects an external release-notes path before making GitHub requests", async () => {
  const fixture = await createPublicationFixture();
  const externalNotesPath = path.join(fixture.fixtureRoot, "external-release-notes.md");
  await fs.copyFile(fixture.notesPath, externalNotesPath);
  try {
    const args = verifierArguments(fixture);
    args[args.indexOf("--release-notes") + 1] = externalNotesPath;
    let apiRequestCount = 0;
    const report = await evaluateGitHubPublicationWithInjectedFetch(args, {
      fetchImpl(input, init) {
        if (new URL(input instanceof Request ? input.url : input).origin === "https://api.github.com") {
          apiRequestCount += 1;
        }
        return fixture.fetchImpl(input, init);
      },
    });

    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RELEASE_NOTES_PATH_MISMATCH",
      argument: "--release-notes",
      expectedRelativePath: "RELEASE-NOTES.md",
    }]);
    assert.equal(apiRequestCount, 0);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects a hard-linked alias at the canonical release-notes path", async () => {
  const fixture = await createPublicationFixture();
  const aliasTargetPath = path.join(fixture.fixtureRoot, "release-notes-hardlink-target.md");
  await fs.rename(fixture.notesPath, aliasTargetPath);
  await fs.link(aliasTargetPath, fixture.notesPath);
  try {
    let apiRequestCount = 0;
    const report = await evaluateGitHubPublicationWithInjectedFetch(verifierArguments(fixture), {
      fetchImpl(input, init) {
        if (new URL(input instanceof Request ? input.url : input).origin === "https://api.github.com") {
          apiRequestCount += 1;
        }
        return fixture.fetchImpl(input, init);
      },
    });

    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RELEASE_NOTES_FILE_UNSAFE",
      argument: "--release-notes",
    }]);
    assert.equal(apiRequestCount, 0);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects synchronized working-tree and remote release-note drift from the committed blob", async () => {
  const fixture = await createPublicationFixture();
  const committedNotes = await fs.readFile(fixture.notesPath);
  const driftedNotes = Buffer.from(
    "# intranet-script-core 0.1.0-rc.43\n\nUncommitted release claims must not pass.\n",
    "utf8",
  );
  await fs.writeFile(fixture.notesPath, driftedNotes);
  fixture.state.release.body = driftedNotes.toString("utf8");
  try {
    let apiRequestCount = 0;
    const report = await evaluateGitHubPublicationWithInjectedFetch(verifierArguments(fixture), {
      fetchImpl(input, init) {
        if (new URL(input instanceof Request ? input.url : input).origin === "https://api.github.com") {
          apiRequestCount += 1;
        }
        return fixture.fetchImpl(input, init);
      },
    });

    assert.equal(runGit(fixture.localRoot, ["rev-parse", "HEAD"]), fixture.commit);
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RELEASE_NOTES_COMMITTED_BLOB_MISMATCH",
      expectedSha256: sha256(committedNotes),
      actualSha256: sha256(driftedNotes),
    }]);
    assert.equal(apiRequestCount, 0);
  } finally {
    await fixture.close();
  }
});

test("the anonymous publication happy path stays within 60 GitHub API requests and reuses the Release list", async () => {
  const fixture = await createPublicationFixture();
  try {
    const tempRootsBefore = await publicationVerificationTempRoots();
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 0, `${execution.stdout}\n${execution.stderr}`);
    const apiRequests = fixture.state.requestedUrls.filter(
      (url) => new URL(url).origin === "https://api.github.com",
    );
    assert.equal(apiRequests.length, 58, `unexpected anonymous API request count: ${apiRequests.length}`);
    assert.ok(apiRequests.length <= 60, `anonymous API request budget exceeded: ${apiRequests.length}`);
    const requestedApiPaths = new Set(apiRequests.map((url) => new URL(url).pathname));
    for (const publication of [
      frozenRc4Publication,
      frozenRc7Publication,
      frozenRc8Publication,
      frozenRc14Publication,
      frozenRc15Publication,
      frozenRc16Publication,
      frozenRc17Publication,
      frozenRc18Publication,
      frozenRc27Publication,
      frozenRc31Publication,
      frozenRc32Publication,
    ]) {
      for (const asset of [publication.assets[0], publication.assets[2]]) {
        assert.equal(
          requestedApiPaths.has(`/repos/${repository}/releases/assets/${asset.id}`),
          false,
          `${asset.name} must remain metadata-only`,
        );
      }
    }
    for (const publication of [
      frozenRc21Publication,
      frozenRc22Publication,
      frozenRc23Publication,
      frozenRc25Publication,
      frozenRc26Publication,
    ]) {
      for (const asset of [publication.assets[0], publication.assets[2]]) {
        assert.equal(
          requestedApiPaths.has(`/repos/${repository}/releases/assets/${asset.id}`),
          true,
          `${asset.name} must still be downloaded and verified`,
        );
      }
    }
    assert.equal(
      apiRequests.some((url) => new URL(url).pathname.includes("/releases/tags/")),
      false,
      "the complete Release list must be reused instead of querying each tag",
    );
    assert.deepEqual(await publicationVerificationTempRoots(), tempRootsBefore);
  } finally {
    await fixture.close();
  }
});

test("a current asset stream interruption resumes from the verified byte offset without exceeding 60 API requests", async () => {
  const token = "resume-token-must-stay-secret";
  const sensitiveError = `signed-body-fragment ${token}`;
  const fixture = await createPublicationFixture((state) => {
    state.assetRedirectOrigin = "https://release-assets.githubusercontent.com";
  });
  try {
    const zipName = `${expectedTag}.zip`;
    const zipAsset = fixture.state.release.assets.find(({ name }) => name === zipName);
    const zipBody = fixture.state.assetBodies.get(zipName);
    assert.ok(zipAsset);
    assert.ok(zipBody);
    const prefixLength = Math.floor(zipBody.length / 3);
    const baseFetch = fixture.fetchImpl;
    const canonicalApiRequests = [];
    const cdnRequests = [];
    let zipCdnAttempt = 0;
    fixture.fetchImpl = async (input, init) => {
      const requested = new URL(input instanceof Request ? input.url : input);
      if (
        requested.origin === "https://api.github.com"
        && requested.pathname === `/repos/${repository}/releases/assets/${zipAsset.id}`
      ) {
        const headers = new Headers(init?.headers);
        canonicalApiRequests.push({
          url: requested.href,
          authorization: headers.get("authorization"),
          range: headers.get("range"),
        });
      }
      if (
        requested.origin === "https://release-assets.githubusercontent.com"
        && requested.pathname.startsWith(`/github-production-release-asset/${zipAsset.id}/`)
      ) {
        zipCdnAttempt += 1;
        const headers = new Headers(init?.headers);
        cdnRequests.push({ authorization: headers.get("authorization"), range: headers.get("range") });
        if (zipCdnAttempt === 1) {
          return {
            status: 200,
            ok: true,
            redirected: false,
            headers: new Headers({ "content-length": String(zipBody.length) }),
            body: new ReadableStream({
              pull(controller) {
                if (controller.desiredSize !== null && controller.desiredSize < 0) return;
                if (!this.emittedPrefix) {
                  this.emittedPrefix = true;
                  controller.enqueue(zipBody.subarray(0, prefixLength));
                  return;
                }
                controller.error(new Error(sensitiveError));
              },
            }),
            arrayBuffer() {
              throw new Error("arrayBuffer must not be used for release assets");
            },
          };
        }
        assert.equal(headers.get("range"), `bytes=${prefixLength}-`);
        return {
          status: 206,
          ok: true,
          redirected: false,
          headers: new Headers({
            "content-length": String(zipBody.length - prefixLength),
            "content-range": `bytes ${prefixLength}-${zipBody.length - 1}/${zipBody.length}`,
          }),
          body: new Response(zipBody.subarray(prefixLength)).body,
          arrayBuffer() {
            throw new Error("arrayBuffer must not be used for release assets");
          },
        };
      }
      return baseFetch(input, init);
    };

    const execution = await runVerifier(fixture, [], repository, { GH_TOKEN: token });
    assert.equal(execution.status, 0, `${execution.stdout}\n${execution.stderr}`);
    const apiRequests = fixture.state.requestedUrls.filter(
      (url) => new URL(url).origin === "https://api.github.com",
    );
    assert.equal(apiRequests.length, 59);
    assert.ok(apiRequests.length <= 60, `anonymous API request budget exceeded: ${apiRequests.length}`);
    assert.deepEqual(canonicalApiRequests, [
      {
        url: `https://api.github.com/repos/${repository}/releases/assets/${zipAsset.id}`,
        authorization: `Bearer ${token}`,
        range: null,
      },
      {
        url: `https://api.github.com/repos/${repository}/releases/assets/${zipAsset.id}`,
        authorization: `Bearer ${token}`,
        range: `bytes=${prefixLength}-`,
      },
    ]);
    assert.deepEqual(cdnRequests, [
      { authorization: null, range: null },
      { authorization: null, range: `bytes=${prefixLength}-` },
    ]);
    assert.equal(execution.stdout.includes(token), false);
    assert.equal(execution.stdout.includes(sensitiveError), false);
  } finally {
    await fixture.close();
  }
});

test("a resumed current asset fails closed on mismatched Content-Range and cleans its temporary files", async () => {
  const fixture = await createPublicationFixture((state) => {
    state.assetRedirectOrigin = "https://release-assets.githubusercontent.com";
  });
  try {
    const zipName = `${expectedTag}.zip`;
    const zipAsset = fixture.state.release.assets.find(({ name }) => name === zipName);
    const zipBody = fixture.state.assetBodies.get(zipName);
    const prefixLength = Math.floor(zipBody.length / 3);
    const baseFetch = fixture.fetchImpl;
    let zipCdnAttempt = 0;
    fixture.fetchImpl = async (input, init) => {
      const requested = new URL(input instanceof Request ? input.url : input);
      if (
        requested.origin === "https://release-assets.githubusercontent.com"
        && requested.pathname.startsWith(`/github-production-release-asset/${zipAsset.id}/`)
      ) {
        zipCdnAttempt += 1;
        const headers = new Headers(init?.headers);
        assert.equal(headers.get("authorization"), null);
        if (zipCdnAttempt === 1) {
          return {
            status: 200,
            ok: true,
            redirected: false,
            headers: new Headers({ "content-length": String(zipBody.length) }),
            body: new ReadableStream({
              pull(controller) {
                if (!this.emittedPrefix) {
                  this.emittedPrefix = true;
                  controller.enqueue(zipBody.subarray(0, prefixLength));
                  return;
                }
                controller.error(new Error("private signed response detail"));
              },
            }),
          };
        }
        assert.equal(headers.get("range"), `bytes=${prefixLength}-`);
        return {
          status: 206,
          ok: true,
          redirected: false,
          headers: new Headers({
            "content-length": String(zipBody.length - prefixLength),
            "content-range": `bytes ${prefixLength + 1}-${zipBody.length - 1}/${zipBody.length}`,
          }),
          body: new Response(zipBody.subarray(prefixLength)).body,
        };
      }
      return baseFetch(input, init);
    };
    const tempRootsBefore = await publicationVerificationTempRoots();

    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    assert.deepEqual(JSON.parse(execution.stdout).violations, [{
      code: "VERIFICATION_ERROR",
      message: "GitHub release asset range rejected",
    }]);
    assert.equal(zipCdnAttempt, 2);
    assert.equal(
      fixture.state.requestedUrls.filter(
        (url) => new URL(url).pathname === `/repos/${repository}/releases/assets/${zipAsset.id}`,
      ).length,
      2,
    );
    assert.equal(execution.stdout.includes("private signed response detail"), false);
    assert.deepEqual(await publicationVerificationTempRoots(), tempRootsBefore);
  } finally {
    await fixture.close();
  }
});

test("a chunked current asset response is rejected when bytes trail the declared asset size", async () => {
  const fixture = await createPublicationFixture();
  try {
    const receiptName = `${expectedTag}.build-receipt.json`;
    const receiptAsset = fixture.state.release.assets.find(({ name }) => name === receiptName);
    const receiptBody = fixture.state.assetBodies.get(receiptName);
    const baseFetch = fixture.fetchImpl;
    fixture.fetchImpl = (input, init) => {
      const requested = new URL(input instanceof Request ? input.url : input);
      if (
        requested.origin === "https://api.github.com"
        && requested.pathname === `/repos/${repository}/releases/assets/${receiptAsset.id}`
      ) {
        return Promise.resolve({
          status: 200,
          ok: true,
          redirected: false,
          headers: new Headers(),
          body: new ReadableStream({
            start(controller) {
              controller.enqueue(receiptBody);
              controller.enqueue(Buffer.from("trailing-byte", "utf8"));
              controller.close();
            },
          }),
          arrayBuffer() {
            throw new Error("arrayBuffer must not be used for release assets");
          },
        });
      }
      return baseFetch(input, init);
    };

    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    assert.deepEqual(JSON.parse(execution.stdout).violations, [{
      code: "VERIFICATION_ERROR",
      message: "GitHub release asset size rejected",
    }]);
  } finally {
    await fixture.close();
  }
});

test("an exact-size current asset stream error before EOF is redacted without a Range retry and cleans staging", async () => {
  const sensitiveSentinel = "private-after-exact-size-stream-error";
  const fixture = await createPublicationFixture();
  try {
    const receiptName = `${expectedTag}.build-receipt.json`;
    const receiptAsset = fixture.state.release.assets.find(({ name }) => name === receiptName);
    const receiptBody = fixture.state.assetBodies.get(receiptName);
    const baseFetch = fixture.fetchImpl;
    const assetRequests = [];
    fixture.fetchImpl = (input, init) => {
      const requested = new URL(input instanceof Request ? input.url : input);
      if (
        requested.origin === "https://api.github.com"
        && requested.pathname === `/repos/${repository}/releases/assets/${receiptAsset.id}`
      ) {
        assetRequests.push({
          authorization: new Headers(init?.headers).get("authorization"),
          range: new Headers(init?.headers).get("range"),
        });
        return Promise.resolve({
          status: 200,
          ok: true,
          redirected: false,
          headers: new Headers({ "content-length": String(receiptBody.length) }),
          body: new ReadableStream({
            pull(controller) {
              if (!this.emittedBody) {
                this.emittedBody = true;
                controller.enqueue(receiptBody);
                return;
              }
              controller.error(new Error(sensitiveSentinel));
            },
          }),
        });
      }
      return baseFetch(input, init);
    };
    const tempRootsBefore = await publicationVerificationTempRoots();

    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    assert.deepEqual(JSON.parse(execution.stdout).violations, [{
      code: "VERIFICATION_ERROR",
      message: "GitHub release asset response failed",
    }]);
    assert.deepEqual(assetRequests, [{ authorization: null, range: null }]);
    assert.equal(execution.stdout.includes(sensitiveSentinel), false);
    assert.deepEqual(await publicationVerificationTempRoots(), tempRootsBefore);
  } finally {
    await fixture.close();
  }
});

test("anonymous current asset API and CDN transport failures cannot disclose proxy credentials", async () => {
  const proxyUser = "asset-audit-user";
  const proxyPassword = "asset-audit-pass";
  const proxyUrl = `http://${proxyUser}:${proxyPassword}@proxy.invalid:8080`;
  const responseBody = "private-asset-proxy-body";
  for (const failurePoint of ["canonical-api", "asset-cdn"]) {
    const fixture = await createPublicationFixture((state) => {
      if (failurePoint === "asset-cdn") {
        state.assetRedirectOrigin = "https://release-assets.githubusercontent.com";
      }
    });
    try {
      const receiptName = `${expectedTag}.build-receipt.json`;
      const receiptAsset = fixture.state.release.assets.find(({ name }) => name === receiptName);
      const baseFetch = fixture.fetchImpl;
      const failedAuthorizations = [];
      fixture.fetchImpl = (input, init) => {
        const requested = new URL(input instanceof Request ? input.url : input);
        const isCanonicalAssetRequest = (
          requested.origin === "https://api.github.com"
          && requested.pathname === `/repos/${repository}/releases/assets/${receiptAsset.id}`
        );
        const isAssetCdnRequest = (
          requested.origin === "https://release-assets.githubusercontent.com"
          && requested.pathname.startsWith(`/github-production-release-asset/${receiptAsset.id}/`)
        );
        if (
          (failurePoint === "canonical-api" && isCanonicalAssetRequest)
          || (failurePoint === "asset-cdn" && isAssetCdnRequest)
        ) {
          failedAuthorizations.push(new Headers(init?.headers).get("authorization"));
          throw new Error(`proxy failure via ${proxyUrl} body=${responseBody}`);
        }
        return baseFetch(input, init);
      };

      const execution = await runVerifier(fixture);
      assert.equal(execution.status, 1, `${failurePoint}: ${execution.stdout}\n${execution.stderr}`);
      assert.deepEqual(JSON.parse(execution.stdout).violations, [{
        code: "VERIFICATION_ERROR",
        message: "GitHub release asset request failed",
      }]);
      assert.deepEqual(failedAuthorizations, [null, null]);
      const serialized = execution.stdout;
      for (const sensitiveValue of [proxyUrl, proxyUser, proxyPassword, responseBody]) {
        assert.equal(serialized.includes(sensitiveValue), false, `${failurePoint}: ${sensitiveValue}`);
      }
    } finally {
      await fixture.close();
    }
  }
});

test("asset retries stop at the one-request global allowance so the worst case is 59 and remains within 60 API requests", async () => {
  const fixture = await createPublicationFixture();
  try {
    const currentAssets = fixture.state.release.assets;
    const failuresBeforeSuccess = new Map([
      [frozenRc23Publication.assets[2].id, 2],
    ]);
    const attempts = new Map();
    const baseFetch = fixture.fetchImpl;
    let apiRequestCount = 0;
    fixture.fetchImpl = (input, init) => {
      const requested = new URL(input instanceof Request ? input.url : input);
      if (requested.origin === "https://api.github.com") apiRequestCount += 1;
      const match = new RegExp(`^/repos/${repository}/releases/assets/([0-9]+)$`, "u").exec(requested.pathname);
      const assetId = Number(match?.[1]);
      if (failuresBeforeSuccess.has(assetId)) {
        const attempt = (attempts.get(assetId) ?? 0) + 1;
        attempts.set(assetId, attempt);
        if (attempt <= failuresBeforeSuccess.get(assetId)) {
          return Promise.resolve({
            status: 503,
            ok: false,
            redirected: false,
            headers: new Headers(),
          });
        }
      }
      return baseFetch(input, init);
    };

    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    assert.deepEqual(JSON.parse(execution.stdout).violations, [{
      code: "FROZEN_RC23_ASSET_DOWNLOAD_FAILED",
      name: frozenRc23Publication.assets[2].name,
      message: "GitHub release asset request failed",
    }]);
    assert.equal(apiRequestCount, 59);
    assert.ok(apiRequestCount <= 60, `anonymous API request budget exceeded: ${apiRequestCount}`);
    assert.deepEqual(
      [
        ...currentAssets.map(({ id }) => attempts.get(id) ?? 1),
        attempts.get(frozenRc23Publication.assets[2].id),
      ],
      [1, 1, 1, 2],
      "one global retry is allowed, but a second global retry must not be issued",
    );
  } finally {
    await fixture.close();
  }
});

test("an optional GitHub token is sent only to canonical api.github.com and is stripped from asset CDN hops", async () => {
  const token = "github-token-must-never-appear-in-a-report";
  const fixture = await createPublicationFixture((state) => {
    state.assetRedirectOrigin = "https://release-assets.githubusercontent.com";
  });
  try {
    const execution = await runVerifier(fixture, [], repository, { GITHUB_TOKEN: token });
    assert.equal(execution.status, 0, `${execution.stdout}\n${execution.stderr}`);
    const canonicalRequests = fixture.state.requestedHeaders.filter(
      ({ url }) => new URL(url).origin === "https://api.github.com",
    );
    const cdnRequests = fixture.state.requestedHeaders.filter(
      ({ url }) => new URL(url).origin === "https://release-assets.githubusercontent.com",
    );
    assert.ok(canonicalRequests.length > 0);
    assert.ok(canonicalRequests.every(({ authorization }) => authorization === `Bearer ${token}`));
    assert.ok(cdnRequests.length > 0);
    assert.ok(cdnRequests.every(({ authorization }) => authorization === null));
    assert.equal(execution.stdout.includes(token), false);
    assert.equal(execution.stderr.includes(token), false);
  } finally {
    await fixture.close();
  }
});

test("GH_TOKEN takes official precedence while empty token variables fall back deterministically", async () => {
  const ghToken = "gh-token-preferred";
  const githubToken = "github-token-fallback";
  const fixture = await createPublicationFixture();
  try {
    const cases = [
      {
        name: "both configured",
        environment: { GH_TOKEN: ghToken, GITHUB_TOKEN: githubToken },
        expectedAuthorization: `Bearer ${ghToken}`,
      },
      {
        name: "empty GH_TOKEN falls back",
        environment: { GH_TOKEN: "", GITHUB_TOKEN: githubToken },
        expectedAuthorization: `Bearer ${githubToken}`,
      },
      {
        name: "empty GITHUB_TOKEN does not shadow GH_TOKEN",
        environment: { GH_TOKEN: ghToken, GITHUB_TOKEN: "" },
        expectedAuthorization: `Bearer ${ghToken}`,
      },
      {
        name: "both empty remains anonymous",
        environment: { GH_TOKEN: "", GITHUB_TOKEN: "" },
        expectedAuthorization: null,
      },
    ];
    for (const tokenCase of cases) {
      const authorizations = [];
      await evaluateGitHubPublicationWithInjectedFetch(
        verifierArguments(fixture),
        {
          environment: tokenCase.environment,
          fetchImpl(_input, init) {
            authorizations.push(new Headers(init?.headers).get("authorization"));
            throw new Error("token precedence fixture stopped");
          },
        },
      );
      assert.ok(authorizations.length > 0, tokenCase.name);
      assert.deepEqual([...new Set(authorizations)], [tokenCase.expectedAuthorization], tokenCase.name);
    }
  } finally {
    await fixture.close();
  }
});

test("token variables reject non-visible-ASCII characters before making any request", async () => {
  const invalidTokens = [
    { name: "CRLF", value: "token\r\ninjected" },
    { name: "tab", value: "token\tinjected" },
    { name: "space", value: "token injected" },
    { name: "DEL", value: "token\u007finjected" },
    { name: "NEL", value: "token\u0085injected" },
    { name: "Unicode line separator", value: "token\u2028injected" },
  ];
  const args = [
    "--repository", repository,
    "--expected-commit", "a".repeat(40),
    "--expected-tag", expectedTag,
    "--release-notes", path.join(repositoryRoot, "RELEASE-NOTES.md"),
    "--assets-directory", repositoryRoot,
    "--local-root", repositoryRoot,
  ];
  for (const { name, value } of invalidTokens) {
    for (const variable of ["GH_TOKEN", "GITHUB_TOKEN"]) {
      let requestCount = 0;
      const report = await evaluateGitHubPublicationWithInjectedFetch(args, {
        environment: {
          GH_TOKEN: variable === "GH_TOKEN" ? value : "",
          GITHUB_TOKEN: variable === "GITHUB_TOKEN" ? value : "",
        },
        fetchImpl() {
          requestCount += 1;
          throw new Error("invalid token must be rejected before transport");
        },
      });
      assert.equal(requestCount, 0, `${variable}: ${name}`);
      assert.deepEqual(report.violations, [{
        code: "VERIFICATION_ERROR",
        message: "GitHub token environment value rejected",
      }], `${variable}: ${name}`);
      assert.equal(JSON.stringify(report).includes(value), false, `${variable}: ${name}`);
    }
  }
});

test("GitHub API rate limiting fails closed with a safe classification and no token or response-body disclosure", async () => {
  const token = "rate-limit-token-must-stay-secret";
  const fixture = await createPublicationFixture();
  try {
    const report = await evaluateGitHubPublicationWithInjectedFetch(
      verifierArguments(fixture),
      {
        environment: { GH_TOKEN: token },
        fetchImpl(input, init) {
          const requested = new URL(input instanceof Request ? input.url : input);
          assert.equal(requested.origin, "https://api.github.com");
          assert.equal(new Headers(init?.headers).get("authorization"), `Bearer ${token}`);
          return Promise.resolve(new Response(`rate limited: ${token}`, {
            status: 403,
            headers: {
              "content-type": "application/json",
              "x-ratelimit-remaining": "0",
              "x-ratelimit-reset": "1786212000",
            },
          }));
        },
      },
    );
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{ code: "GITHUB_API_RATE_LIMITED", status: 403 }]);
    const serialized = JSON.stringify(report);
    assert.equal(serialized.includes(token), false);
    assert.equal(serialized.includes("rate limited:"), false);
  } finally {
    await fixture.close();
  }
});

test("a token echoed by a failing transport is replaced by a safe canonical-request error", async () => {
  const token = "transport-echo-token-must-stay-secret";
  const fixture = await createPublicationFixture();
  try {
    const report = await evaluateGitHubPublicationWithInjectedFetch(
      verifierArguments(fixture),
      {
        environment: { GH_TOKEN: token },
        fetchImpl(_input, init) {
          throw new Error(`transport rejected ${new Headers(init?.headers).get("authorization")}`);
        },
      },
    );
    assert.deepEqual(report.violations, [{
      code: "VERIFICATION_ERROR",
      message: "GitHub API request failed",
    }]);
    assert.equal(JSON.stringify(report).includes(token), false);
  } finally {
    await fixture.close();
  }
});

test("an anonymous canonical API proxy failure cannot disclose its URL, credentials, or body", async () => {
  const proxyUser = "audit-user";
  const proxyPassword = "audit-pass";
  const proxyUrl = `http://${proxyUser}:${proxyPassword}@proxy.invalid:8080`;
  const responseBody = "private-proxy-response-body";
  const fixture = await createPublicationFixture();
  try {
    const report = await evaluateGitHubPublicationWithInjectedFetch(
      verifierArguments(fixture),
      {
        environment: {},
        fetchImpl() {
          throw new Error(`proxy failure via ${proxyUrl} body=${responseBody}`);
        },
      },
    );
    assert.deepEqual(report.violations, [{
      code: "VERIFICATION_ERROR",
      message: "GitHub API request failed",
    }]);
    const serialized = JSON.stringify(report);
    for (const sensitiveValue of [proxyUrl, proxyUser, proxyPassword, responseBody]) {
      assert.equal(serialized.includes(sensitiveValue), false);
    }
  } finally {
    await fixture.close();
  }
});

test("an anonymous malformed canonical API response cannot disclose its body", async () => {
  const responseBody = "private-anonymous-json-body";
  const fixture = await createPublicationFixture();
  try {
    const report = await evaluateGitHubPublicationWithInjectedFetch(
      verifierArguments(fixture),
      {
        environment: {},
        fetchImpl() {
          return Promise.resolve({
            status: 200,
            ok: true,
            redirected: false,
            headers: new Headers({ "content-type": "application/json" }),
            json() {
              throw new Error(`malformed response contained ${responseBody}`);
            },
          });
        },
      },
    );
    assert.deepEqual(report.violations, [{
      code: "VERIFICATION_ERROR",
      message: "GitHub API response invalid",
    }]);
    assert.equal(JSON.stringify(report).includes(responseBody), false);
  } finally {
    await fixture.close();
  }
});

test("a malformed authenticated 200 JSON response cannot disclose its body, prefix, or token", async () => {
  const token = "malformed-json-token-must-stay-secret";
  const responsePrefix = "malformed-prefix-must-stay-secret";
  const responseBody = `${responsePrefix}:${token}:malformed-suffix-must-stay-secret`;
  const fixture = await createPublicationFixture();
  try {
    const report = await evaluateGitHubPublicationWithInjectedFetch(
      verifierArguments(fixture),
      {
        environment: { GITHUB_TOKEN: token },
        fetchImpl(_input, init) {
          assert.equal(new Headers(init?.headers).get("authorization"), `Bearer ${token}`);
          return Promise.resolve(new Response(responseBody, {
            status: 200,
            headers: { "content-type": "application/json" },
          }));
        },
      },
    );
    assert.deepEqual(report.violations, [{
      code: "VERIFICATION_ERROR",
      message: "GitHub API response invalid",
    }]);
    const serialized = JSON.stringify(report);
    for (const sensitiveValue of [token, responsePrefix, responseBody, "malformed-suffix-must-stay-secret"]) {
      assert.equal(serialized.includes(sensitiveValue), false);
    }
  } finally {
    await fixture.close();
  }
});

test("a current asset body-stream failure cannot disclose a signed URL, body fragment, or token", async () => {
  const token = "current-asset-stream-token-must-stay-secret";
  const signedUrl = "https://release-assets.githubusercontent.com/github-production-release-asset/500/current.zip?sig=current-secret";
  const bodyFragment = "current-asset-body-fragment-must-stay-secret";
  const sensitiveError = `${signedUrl} ${bodyFragment} ${token}`;
  const fixture = await createPublicationFixture();
  try {
    const currentAsset = fixture.state.release.assets[0];
    const assetPath = `/repos/${repository}/releases/assets/${currentAsset.id}`;
    const baseFetch = fixture.fetchImpl;
    fixture.fetchImpl = async (input, init) => {
      const requested = new URL(input instanceof Request ? input.url : input);
      const response = await baseFetch(input, init);
      if (requested.origin === "https://api.github.com" && requested.pathname === assetPath) {
        return {
          status: response.status,
          ok: response.ok,
          redirected: response.redirected,
          headers: response.headers,
          arrayBuffer() {
            return Promise.reject(new Error(sensitiveError));
          },
        };
      }
      return response;
    };
    const execution = await runVerifier(fixture, [], repository, { GH_TOKEN: token });
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations, [{
      code: "VERIFICATION_ERROR",
      message: "GitHub release asset response failed",
    }]);
    const serialized = JSON.stringify(report);
    for (const sensitiveValue of [signedUrl, bodyFragment, token, sensitiveError]) {
      assert.equal(serialized.includes(sensitiveValue), false);
    }
  } finally {
    await fixture.close();
  }
});

test("a fully verified frozen rc.23 asset CDN body-stream failure is reported safely without signed URL, body, or token disclosure", async () => {
  const token = "frozen-asset-stream-token-must-stay-secret";
  const bodyFragment = "frozen-asset-body-fragment-must-stay-secret";
  const fixture = await createPublicationFixture((state) => {
    state.assetRedirectOrigin = "https://release-assets.githubusercontent.com";
  });
  try {
    const frozenAsset = fixture.state.frozenRc23Release.assets.find(
      ({ name }) => name === frozenRc23Publication.assets[0].name,
    );
    const cdnPathPrefix = `/github-production-release-asset/${frozenAsset.id}/`;
    const baseFetch = fixture.fetchImpl;
    let signedUrl = null;
    let frozenAssetApiRequests = 0;
    let frozenAssetCdnRequests = 0;
    fixture.fetchImpl = (input, init) => {
      const requested = new URL(input instanceof Request ? input.url : input);
      if (
        requested.origin === "https://api.github.com"
        && requested.pathname === `/repos/${repository}/releases/assets/${frozenAsset.id}`
      ) {
        frozenAssetApiRequests += 1;
      }
      if (
        requested.origin === "https://release-assets.githubusercontent.com"
        && requested.pathname.startsWith(cdnPathPrefix)
      ) {
        frozenAssetCdnRequests += 1;
        assert.equal(new Headers(init?.headers).get("authorization"), null);
        signedUrl = requested.href;
        return Promise.resolve({
          status: 200,
          ok: true,
          redirected: false,
          headers: new Headers({ "content-type": "application/octet-stream" }),
          body: new ReadableStream({
            start(controller) {
              controller.error(new Error(`${signedUrl} ${bodyFragment} ${token}`));
            },
          }),
          arrayBuffer() {
            throw new Error("arrayBuffer must not be used for frozen release assets");
          },
        });
      }
      return baseFetch(input, init);
    };
    const execution = await runVerifier(fixture, [], repository, { GH_TOKEN: token });
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    assert.ok(signedUrl);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations, [{
      code: "FROZEN_RC23_ASSET_DOWNLOAD_FAILED",
      name: frozenAsset.name,
      message: "GitHub release asset response failed",
    }]);
    const serialized = JSON.stringify(report);
    for (const sensitiveValue of [signedUrl, bodyFragment, token]) {
      assert.equal(serialized.includes(sensitiveValue), false);
    }
    assert.equal(frozenAssetApiRequests, 2, "one initial request plus one global retry are allowed");
    assert.equal(frozenAssetCdnRequests, 2);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects pollution in the recursive remote tree", async () => {
  const fixture = await createPublicationFixture((state) => {
    state.tree.tree.push({
      path: ".agents/host-only.md",
      mode: "100644",
      type: "blob",
      sha: "c".repeat(40),
      size: 1,
    });
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.error, undefined);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    assert.equal(execution.stderr, "", execution.stderr);
    const report = JSON.parse(execution.stdout);
    assert.equal(report.ok, false);
    assert.ok(report.violations.some((violation) => (
      violation.code === "FORBIDDEN_REMOTE_PATH" && violation.path === ".agents/host-only.md"
    )));
    assert.ok(report.violations.some(({ code }) => code === "REMOTE_LOCAL_TREE_MISMATCH"));
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects drift in the public repository description", async () => {
  const fixture = await createPublicationFixture((state) => {
    state.repository.description = "General purpose automation toolkit.";
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    assert.equal(execution.stderr, "", execution.stderr);
    const report = JSON.parse(execution.stdout);
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "REPOSITORY_DESCRIPTION_MISMATCH",
      expected: expectedDescription,
      actual: "General purpose automation toolkit.",
    }]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects release body drift after LF normalization", async () => {
  const fixture = await createPublicationFixture((state) => {
    state.release.body = "# intranet-script-core 0.1.0-rc.43\n\nDrifted release notes.\n";
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    assert.equal(execution.stderr, "", execution.stderr);
    const report = JSON.parse(execution.stdout);
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RELEASE_BODY_MISMATCH",
      notesSha256: report.release.notesSha256,
      bodySha256: report.release.bodySha256,
    }]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects current rc.43 Release title or target drift", async () => {
  const fixture = await createPublicationFixture((state) => {
    state.release.name = "recreated rc.43";
    state.release.target_commitish = frozenRc8.commit;
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    assert.equal(execution.stderr, "", execution.stderr);
    const report = JSON.parse(execution.stdout);
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RELEASE_IDENTITY_MISMATCH",
      expected: {
        name: "intranet-script-core 0.1.0-rc.43",
        targetCommitish: "main",
      },
      actual: {
        name: "recreated rc.43",
        targetCommitish: frozenRc8.commit,
      },
    }]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects a missing frozen rc.4 tag", async () => {
  const fixture = await createPublicationFixture((state) => {
    state.tagRefs = state.tagRefs.filter(({ ref }) => ref !== `refs/tags/${frozenRc4.tag}`);
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    assert.equal(execution.stderr, "", execution.stderr);
    const report = JSON.parse(execution.stdout);
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [
      {
        code: "TAG_SET_MISMATCH",
        expected: expectedPublicTags,
        actual: expectedPublicTags.filter((tag) => tag !== frozenRc4.tag),
      },
      { code: "FROZEN_RC4_TAG_MISSING", tag: frozenRc4.tag },
    ]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects a moved or recreated frozen rc.4 tag", async () => {
  const movedTagObject = "b".repeat(40);
  const fixture = await createPublicationFixture((state) => {
    const ref = state.tagRefs.find(({ ref: name }) => name === `refs/tags/${frozenRc4.tag}`);
    ref.object.sha = movedTagObject;
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    assert.equal(execution.stderr, "", execution.stderr);
    const report = JSON.parse(execution.stdout);
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "FROZEN_RC4_TAG_OBJECT_MISMATCH",
      tag: frozenRc4.tag,
      expected: frozenRc4.tagObject,
      actual: movedTagObject,
    }]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects drift in the frozen rc.4 commit or tree", async () => {
  const driftedTree = "4".repeat(40);
  const fixture = await createPublicationFixture((state) => {
    state.frozenRc4CommitObject.tree.sha = driftedTree;
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations, [{
      code: "FROZEN_RC4_COMMIT_MISMATCH",
      expected: { commit: frozenRc4.commit, tree: frozenRc4.tree, parents: [] },
      actual: { commit: frozenRc4.commit, tree: driftedTree, parents: [] },
    }]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects frozen rc.4 Release identity drift", async () => {
  const fixture = await createPublicationFixture((state) => {
    state.frozenRc4Release.target_commitish = "main";
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations.map(({ code }) => code), ["FROZEN_RC4_RELEASE_IDENTITY_MISMATCH"]);
    assert.equal(report.violations[0].expected.targetCommitish, frozenRc4.commit);
    assert.equal(report.violations[0].actual.targetCommitish, "main");
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects frozen rc.4 Release body drift", async () => {
  const fixture = await createPublicationFixture((state) => {
    state.frozenRc4Release.body += "drift\n";
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations, [{
      code: "FROZEN_RC4_RELEASE_BODY_MISMATCH",
      expectedSha256: frozenRc4Publication.bodySha256,
      actualSha256: report.frozenRc4.release.bodySha256,
    }]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects frozen rc.4 asset metadata drift", async () => {
  const receiptName = frozenRc4Publication.assets[0].name;
  const fixture = await createPublicationFixture((state) => {
    const asset = state.frozenRc4Release.assets.find(({ name }) => name === receiptName);
    asset.id += 1;
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations.map(({ code }) => code), ["FROZEN_RC4_ASSET_METADATA_MISMATCH"]);
    assert.equal(report.violations[0].name, receiptName);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects frozen rc.4 starter-state metadata without downloading it", async () => {
  const receipt = frozenRc4Publication.assets[0];
  const fixture = await createPublicationFixture((state) => {
    state.frozenRc4Release.assets.find(({ name }) => name === receipt.name).state = "starter";
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations.map(({ code }) => code), ["FROZEN_RC4_ASSET_METADATA_MISMATCH"]);
    assert.equal(report.violations[0].name, receipt.name);
    assert.equal(report.violations[0].expected.state, "uploaded");
    assert.equal(report.violations[0].actual.state, "starter");
    assert.equal(
      fixture.state.requestedUrls.some(
        (url) => new URL(url).pathname === `/repos/${repository}/releases/assets/${receipt.id}`,
      ),
      false,
    );
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects a frozen rc.4 receipt whose GitHub digest is missing without downloading it", async () => {
  const receiptName = frozenRc4Publication.assets[0].name;
  const fixture = await createPublicationFixture((state) => {
    const receipt = state.frozenRc4Release.assets.find(({ name }) => name === receiptName);
    delete receipt.digest;
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations.map(({ code }) => code), ["FROZEN_RC4_ASSET_METADATA_MISMATCH"]);
    assert.equal(report.violations[0].name, receiptName);
    assert.equal(
      fixture.state.requestedUrls.some(
        (url) => new URL(url).pathname === `/repos/${repository}/releases/assets/${frozenRc4Publication.assets[0].id}`,
      ),
      false,
    );
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects drift in the frozen rc.7 commit or tree", async () => {
  const driftedTree = "7".repeat(40);
  const fixture = await createPublicationFixture((state) => {
    state.frozenRc7CommitObject.tree.sha = driftedTree;
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    assert.equal(execution.stderr, "", execution.stderr);
    const report = JSON.parse(execution.stdout);
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "FROZEN_RC7_COMMIT_MISMATCH",
      expected: {
        commit: frozenRc7.commit,
        tree: frozenRc7.tree,
        parents: [frozenRc6.commit],
      },
      actual: {
        commit: frozenRc7.commit,
        tree: driftedTree,
        parents: [frozenRc6.commit],
      },
    }]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects drift in the frozen rc.8 commit or tree", async () => {
  const driftedTree = "8".repeat(40);
  const fixture = await createPublicationFixture((state) => {
    state.frozenRc8CommitObject.tree.sha = driftedTree;
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    assert.equal(execution.stderr, "", execution.stderr);
    const report = JSON.parse(execution.stdout);
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "FROZEN_RC8_COMMIT_MISMATCH",
      expected: {
        commit: frozenRc8.commit,
        tree: frozenRc8.tree,
        parents: [frozenRc7.commit],
      },
      actual: {
        commit: frozenRc8.commit,
        tree: driftedTree,
        parents: [frozenRc7.commit],
      },
    }]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects a moved or recreated frozen rc.7 tag", async () => {
  const movedTagObject = "7".repeat(40);
  const fixture = await createPublicationFixture((state) => {
    const ref = state.tagRefs.find(({ ref: name }) => name === `refs/tags/${frozenRc7.tag}`);
    ref.object.sha = movedTagObject;
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    assert.equal(execution.stderr, "", execution.stderr);
    const report = JSON.parse(execution.stdout);
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "FROZEN_RC7_TAG_OBJECT_MISMATCH",
      tag: frozenRc7.tag,
      expected: frozenRc7.tagObject,
      actual: movedTagObject,
    }]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects a moved or recreated frozen rc.8 tag", async () => {
  const movedTagObject = "8".repeat(40);
  const fixture = await createPublicationFixture((state) => {
    const ref = state.tagRefs.find(({ ref: name }) => name === `refs/tags/${frozenRc8.tag}`);
    ref.object.sha = movedTagObject;
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    assert.equal(execution.stderr, "", execution.stderr);
    const report = JSON.parse(execution.stdout);
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "FROZEN_RC8_TAG_OBJECT_MISMATCH",
      tag: frozenRc8.tag,
      expected: frozenRc8.tagObject,
      actual: movedTagObject,
    }]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects frozen rc.7 Release title drift", async () => {
  const fixture = await createPublicationFixture((state) => {
    state.frozenRc7Release.name = "recreated rc.7";
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    assert.equal(execution.stderr, "", execution.stderr);
    const report = JSON.parse(execution.stdout);
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations.map(({ code }) => code), ["FROZEN_RC7_RELEASE_IDENTITY_MISMATCH"]);
    assert.equal(report.violations[0].expected.name, frozenRc7Publication.name);
    assert.equal(report.violations[0].actual.name, "recreated rc.7");
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects frozen rc.8 Release identity drift", async () => {
  const fixture = await createPublicationFixture((state) => {
    state.frozenRc8Release.name = "recreated rc.8";
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    assert.equal(execution.stderr, "", execution.stderr);
    const report = JSON.parse(execution.stdout);
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations.map(({ code }) => code), ["FROZEN_RC8_RELEASE_IDENTITY_MISMATCH"]);
    assert.equal(report.violations[0].expected.name, frozenRc8Publication.name);
    assert.equal(report.violations[0].actual.name, "recreated rc.8");
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects frozen rc.8 Release body drift", async () => {
  const fixture = await createPublicationFixture((state) => {
    state.frozenRc8Release.body += "drift\n";
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    assert.equal(execution.stderr, "", execution.stderr);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations, [{
      code: "FROZEN_RC8_RELEASE_BODY_MISMATCH",
      expectedSha256: frozenRc8Publication.bodySha256,
      actualSha256: report.frozenRc8.release.bodySha256,
    }]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects frozen rc.8 asset metadata drift", async () => {
  const zipName = frozenRc8Publication.assets[1].name;
  const fixture = await createPublicationFixture((state) => {
    const asset = state.frozenRc8Release.assets.find(({ name }) => name === zipName);
    asset.updated_at = "2026-08-03T13:14:17Z";
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations.map(({ code }) => code), ["FROZEN_RC8_ASSET_METADATA_MISMATCH"]);
    assert.equal(report.violations[0].name, zipName);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects frozen rc.8 receipt GitHub digest drift without downloading it", async () => {
  const receiptName = frozenRc8Publication.assets[0].name;
  const fixture = await createPublicationFixture((state) => {
    const receipt = state.frozenRc8Release.assets.find(({ name }) => name === receiptName);
    receipt.digest = `sha256:${"8".repeat(64)}`;
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations.map(({ code }) => code), ["FROZEN_RC8_ASSET_METADATA_MISMATCH"]);
    assert.equal(report.frozenRc8.assets[0].downloaded, false);
    assert.equal(
      fixture.state.requestedUrls.some((url) => (
        new URL(url).pathname === `/repos/${repository}/releases/assets/${frozenRc8Publication.assets[0].id}`
      )),
      false,
    );
  } finally {
    await fixture.close();
  }
});

test("the publication verifier downloads and validates the full frozen rc.23 receipt and sidecar", async () => {
  const receipt = frozenRc23Publication.assets[0];
  const sidecar = frozenRc23Publication.assets[2];
  const driftedReleaseDigest = "c".repeat(64);
  const fixture = await createPublicationFixture((state) => {
    const receiptBody = state.frozenRc23AssetBodies.get(receipt.name).toString("utf8");
    state.frozenRc23AssetBodies.set(
      receipt.name,
      Buffer.from(receiptBody.replace(frozenRc23Publication.releaseDigest, driftedReleaseDigest), "utf8"),
    );
    const sidecarBody = Buffer.from(state.frozenRc23AssetBodies.get(sidecar.name));
    sidecarBody[0] = sidecarBody[0] === 0x30 ? 0x31 : 0x30;
    state.frozenRc23AssetBodies.set(sidecar.name, sidecarBody);
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations.map(({ code }) => code), [
      "FROZEN_RC23_ASSET_CONTENT_MISMATCH",
      "FROZEN_RC23_ASSET_CONTENT_MISMATCH",
      "FROZEN_RC23_RECEIPT_IDENTITY_MISMATCH",
    ]);
    assert.deepEqual(
      report.violations.slice(0, 2).map(({ name }) => name),
      [receipt.name, sidecar.name],
    );
    assert.equal(report.frozenRc23.releaseDigest, driftedReleaseDigest);
    assert.equal(report.frozenRc23.assets[0].downloaded, true);
    assert.equal(report.frozenRc23.assets[2].downloaded, true);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects frozen rc.7 Release body drift", async () => {
  const fixture = await createPublicationFixture((state) => {
    state.frozenRc7Release.body = state.frozenRc7Release.body.replace(
      "complete customer journey",
      "modified customer journey",
    );
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    assert.equal(execution.stderr, "", execution.stderr);
    const report = JSON.parse(execution.stdout);
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "FROZEN_RC7_RELEASE_BODY_MISMATCH",
      expectedSha256: frozenRc7Publication.bodySha256,
      actualSha256: report.frozenRc7.release.bodySha256,
    }]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects re-uploaded frozen rc.7 asset identity even when bytes match", async () => {
  const receiptName = frozenRc7Publication.assets[0].name;
  const fixture = await createPublicationFixture((state) => {
    const asset = state.frozenRc7Release.assets.find(({ name }) => name === receiptName);
    asset.id += 1;
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    assert.equal(execution.stderr, "", execution.stderr);
    const report = JSON.parse(execution.stdout);
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations.map(({ code }) => code), ["FROZEN_RC7_ASSET_METADATA_MISMATCH"]);
    assert.equal(report.violations[0].expected.id, frozenRc7Publication.assets[0].id);
    assert.equal(report.violations[0].actual.id, frozenRc7Publication.assets[0].id + 1);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects frozen rc.7 starter-state metadata without downloading it", async () => {
  const sidecar = frozenRc7Publication.assets[2];
  const fixture = await createPublicationFixture((state) => {
    state.frozenRc7Release.assets.find(({ name }) => name === sidecar.name).state = "starter";
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations.map(({ code }) => code), ["FROZEN_RC7_ASSET_METADATA_MISMATCH"]);
    assert.equal(report.violations[0].name, sidecar.name);
    assert.equal(report.violations[0].expected.state, "uploaded");
    assert.equal(report.violations[0].actual.state, "starter");
    assert.equal(
      fixture.state.requestedUrls.some(
        (url) => new URL(url).pathname === `/repos/${repository}/releases/assets/${sidecar.id}`,
      ),
      false,
    );
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects frozen rc.7 sidecar GitHub digest drift without downloading it", async () => {
  const sidecar = frozenRc7Publication.assets[2];
  const fixture = await createPublicationFixture((state) => {
    const asset = state.frozenRc7Release.assets.find(({ name }) => name === sidecar.name);
    asset.digest = `sha256:${"c".repeat(64)}`;
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    assert.equal(execution.stderr, "", execution.stderr);
    const report = JSON.parse(execution.stdout);
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations.map(({ code }) => code), ["FROZEN_RC7_ASSET_METADATA_MISMATCH"]);
    assert.equal(report.violations[0].name, sidecar.name);
    assert.equal(
      fixture.state.requestedUrls.some(
        (url) => new URL(url).pathname === `/repos/${repository}/releases/assets/${sidecar.id}`,
      ),
      false,
    );
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects a current rc.43 commit that is not the sole child of immutable failed rc.42", async () => {
  const unexpectedParent = "f".repeat(40);
  const fixture = await createPublicationFixture((state) => {
    state.commitObject.parents = [{ sha: unexpectedParent }];
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    assert.equal(execution.stderr, "", execution.stderr);
    const report = JSON.parse(execution.stdout);
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "REMOTE_RC43_PARENT_MISMATCH",
      expected: [failedRc42.commit],
      actual: [unexpectedParent],
    }]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects tree drift in the immutable failed rc.20 mainline identity", async () => {
  const driftedTree = "3".repeat(40);
  const fixture = await createPublicationFixture((state) => {
    state.failedRc20CommitObject.tree.sha = driftedTree;
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations, [{
      code: "FAILED_RC20_COMMIT_MISMATCH",
      expected: {
        commit: failedRc20.commit,
        tree: failedRc20.tree,
        parents: [failedRc20.parent],
      },
      actual: {
        commit: failedRc20.commit,
        tree: driftedTree,
        parents: [failedRc20.parent],
      },
    }]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects parent drift in the immutable failed rc.20 mainline identity", async () => {
  const unexpectedParent = "4".repeat(40);
  const fixture = await createPublicationFixture((state) => {
    state.failedRc20CommitObject.parents = [{ sha: unexpectedParent }];
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations, [{
      code: "FAILED_RC20_COMMIT_MISMATCH",
      expected: {
        commit: failedRc20.commit,
        tree: failedRc20.tree,
        parents: [failedRc20.parent],
      },
      actual: {
        commit: failedRc20.commit,
        tree: failedRc20.tree,
        parents: [unexpectedParent],
      },
    }]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects frozen rc.14 commit or tree drift", async () => {
  const driftedTree = "e".repeat(40);
  const fixture = await createPublicationFixture((state) => {
    state.frozenRc14CommitObject.tree.sha = driftedTree;
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations, [{
      code: "FROZEN_RC14_COMMIT_MISMATCH",
      expected: {
        commit: frozenRc14.commit,
        tree: frozenRc14.tree,
        parents: [failedRc13.commit],
      },
      actual: {
        commit: frozenRc14.commit,
        tree: driftedTree,
        parents: [failedRc13.commit],
      },
    }]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects frozen rc.14 release-body drift", async () => {
  const fixture = await createPublicationFixture((state) => {
    state.frozenRc14Release.body = "# drifted rc.14 history\n";
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations, [{
      code: "FROZEN_RC14_RELEASE_BODY_MISMATCH",
      expectedSha256: frozenRc14Publication.bodySha256,
      actualSha256: sha256(Buffer.from("# drifted rc.14 history\n", "utf8")),
    }]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects frozen rc.15 commit or tree drift", async () => {
  const driftedTree = "d".repeat(40);
  const fixture = await createPublicationFixture((state) => {
    state.frozenRc15CommitObject.tree.sha = driftedTree;
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations, [{
      code: "FROZEN_RC15_COMMIT_MISMATCH",
      expected: {
        commit: frozenRc15.commit,
        tree: frozenRc15.tree,
        parents: [frozenRc14.commit],
      },
      actual: {
        commit: frozenRc15.commit,
        tree: driftedTree,
        parents: [frozenRc14.commit],
      },
    }]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects a moved or recreated frozen rc.15 tag", async () => {
  const movedTagObject = "5".repeat(40);
  const fixture = await createPublicationFixture((state) => {
    const ref = state.tagRefs.find(({ ref: name }) => name === `refs/tags/${frozenRc15.tag}`);
    ref.object.sha = movedTagObject;
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations, [{
      code: "FROZEN_RC15_TAG_OBJECT_MISMATCH",
      tag: frozenRc15.tag,
      expected: frozenRc15.tagObject,
      actual: movedTagObject,
    }]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects frozen rc.15 release-body drift", async () => {
  const fixture = await createPublicationFixture((state) => {
    state.frozenRc15Release.body = "# drifted rc.15 history\n";
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations, [{
      code: "FROZEN_RC15_RELEASE_BODY_MISMATCH",
      expectedSha256: frozenRc15Publication.bodySha256,
      actualSha256: sha256(Buffer.from("# drifted rc.15 history\n", "utf8")),
    }]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier keeps frozen rc.15 receipt content metadata-only", async () => {
  const receiptName = frozenRc15Publication.assets[0].name;
  const driftedReleaseDigest = "d".repeat(64);
  const fixture = await createPublicationFixture((state) => {
    const receipt = state.frozenRc15AssetBodies.get(receiptName).toString("utf8");
    state.frozenRc15AssetBodies.set(
      receiptName,
      Buffer.from(receipt.replace(frozenRc15Publication.releaseDigest, driftedReleaseDigest), "utf8"),
    );
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 0, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations, []);
    assert.equal(report.frozenRc15.releaseDigest, frozenRc15Publication.releaseDigest);
    assert.equal(report.frozenRc15.assets[0].downloaded, false);
    assert.equal(
      fixture.state.requestedUrls.some((url) => (
        new URL(url).pathname === `/repos/${repository}/releases/assets/${frozenRc15Publication.assets[0].id}`
      )),
      false,
    );
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects frozen rc.15 ZIP metadata drift", async () => {
  const zipName = frozenRc15Publication.assets[1].name;
  const fixture = await createPublicationFixture((state) => {
    const asset = state.frozenRc15Release.assets.find(({ name }) => name === zipName);
    asset.updated_at = "2026-08-05T18:33:42Z";
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations.map(({ code }) => code), ["FROZEN_RC15_ASSET_METADATA_MISMATCH"]);
    assert.equal(report.violations[0].name, zipName);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects frozen rc.16 commit or tree drift", async () => {
  const driftedTree = "e".repeat(40);
  const fixture = await createPublicationFixture((state) => {
    state.frozenRc16CommitObject.tree.sha = driftedTree;
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations, [{
      code: "FROZEN_RC16_COMMIT_MISMATCH",
      expected: {
        commit: frozenRc16.commit,
        tree: frozenRc16.tree,
        parents: [frozenRc15.commit],
      },
      actual: {
        commit: frozenRc16.commit,
        tree: driftedTree,
        parents: [frozenRc15.commit],
      },
    }]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects a moved or recreated frozen rc.16 tag", async () => {
  const movedTagObject = "6".repeat(40);
  const fixture = await createPublicationFixture((state) => {
    const ref = state.tagRefs.find(({ ref: name }) => name === `refs/tags/${frozenRc16.tag}`);
    ref.object.sha = movedTagObject;
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations, [{
      code: "FROZEN_RC16_TAG_OBJECT_MISMATCH",
      tag: frozenRc16.tag,
      expected: frozenRc16.tagObject,
      actual: movedTagObject,
    }]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects frozen rc.16 release-body drift", async () => {
  const fixture = await createPublicationFixture((state) => {
    state.frozenRc16Release.body = "# drifted rc.16 history\n";
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations, [{
      code: "FROZEN_RC16_RELEASE_BODY_MISMATCH",
      expectedSha256: frozenRc16Publication.bodySha256,
      actualSha256: sha256(Buffer.from("# drifted rc.16 history\n", "utf8")),
    }]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier keeps frozen rc.16 receipt content metadata-only", async () => {
  const receiptName = frozenRc16Publication.assets[0].name;
  const driftedReleaseDigest = "e".repeat(64);
  const fixture = await createPublicationFixture((state) => {
    const receipt = state.frozenRc16AssetBodies.get(receiptName).toString("utf8");
    state.frozenRc16AssetBodies.set(
      receiptName,
      Buffer.from(receipt.replace(frozenRc16Publication.releaseDigest, driftedReleaseDigest), "utf8"),
    );
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 0, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations, []);
    assert.equal(report.frozenRc16.releaseDigest, frozenRc16Publication.releaseDigest);
    assert.equal(report.frozenRc16.assets[0].downloaded, false);
    assert.equal(
      fixture.state.requestedUrls.some((url) => (
        new URL(url).pathname === `/repos/${repository}/releases/assets/${frozenRc16Publication.assets[0].id}`
      )),
      false,
    );
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects frozen rc.16 ZIP metadata drift", async () => {
  const zipName = frozenRc16Publication.assets[1].name;
  const fixture = await createPublicationFixture((state) => {
    const asset = state.frozenRc16Release.assets.find(({ name }) => name === zipName);
    asset.updated_at = "2026-08-06T06:40:33Z";
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations.map(({ code }) => code), ["FROZEN_RC16_ASSET_METADATA_MISMATCH"]);
    assert.equal(report.violations[0].name, zipName);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects frozen rc.17 commit or tree drift", async () => {
  const driftedTree = "e".repeat(40);
  const fixture = await createPublicationFixture((state) => {
    state.frozenRc17CommitObject.tree.sha = driftedTree;
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations, [{
      code: "FROZEN_RC17_COMMIT_MISMATCH",
      expected: {
        commit: frozenRc17.commit,
        tree: frozenRc17.tree,
        parents: [frozenRc16.commit],
      },
      actual: {
        commit: frozenRc17.commit,
        tree: driftedTree,
        parents: [frozenRc16.commit],
      },
    }]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects a moved or recreated frozen rc.17 tag", async () => {
  const movedTagObject = "6".repeat(40);
  const fixture = await createPublicationFixture((state) => {
    const ref = state.tagRefs.find(({ ref: name }) => name === `refs/tags/${frozenRc17.tag}`);
    ref.object.sha = movedTagObject;
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations, [{
      code: "FROZEN_RC17_TAG_OBJECT_MISMATCH",
      tag: frozenRc17.tag,
      expected: frozenRc17.tagObject,
      actual: movedTagObject,
    }]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects frozen rc.17 release-body drift", async () => {
  const fixture = await createPublicationFixture((state) => {
    state.frozenRc17Release.body = "# drifted rc.17 history\n";
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations, [{
      code: "FROZEN_RC17_RELEASE_BODY_MISMATCH",
      expectedSha256: frozenRc17Publication.bodySha256,
      actualSha256: sha256(Buffer.from("# drifted rc.17 history\n", "utf8")),
    }]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier keeps frozen rc.17 receipt content metadata-only", async () => {
  const receiptName = frozenRc17Publication.assets[0].name;
  const driftedReleaseDigest = "e".repeat(64);
  const fixture = await createPublicationFixture((state) => {
    const receipt = state.frozenRc17AssetBodies.get(receiptName).toString("utf8");
    state.frozenRc17AssetBodies.set(
      receiptName,
      Buffer.from(receipt.replace(frozenRc17Publication.releaseDigest, driftedReleaseDigest), "utf8"),
    );
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 0, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations, []);
    assert.equal(report.frozenRc17.releaseDigest, frozenRc17Publication.releaseDigest);
    assert.equal(report.frozenRc17.assets[0].downloaded, false);
    assert.equal(
      fixture.state.requestedUrls.some((url) => (
        new URL(url).pathname === `/repos/${repository}/releases/assets/${frozenRc17Publication.assets[0].id}`
      )),
      false,
    );
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects frozen rc.17 ZIP metadata drift", async () => {
  const zipName = frozenRc17Publication.assets[1].name;
  const fixture = await createPublicationFixture((state) => {
    const asset = state.frozenRc17Release.assets.find(({ name }) => name === zipName);
    asset.updated_at = "2026-08-06T16:46:10Z";
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations.map(({ code }) => code), ["FROZEN_RC17_ASSET_METADATA_MISMATCH"]);
    assert.equal(report.violations[0].name, zipName);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects frozen rc.18 commit or tree drift", async () => {
  const driftedTree = "e".repeat(40);
  const fixture = await createPublicationFixture((state) => {
    state.frozenRc18CommitObject.tree.sha = driftedTree;
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations, [{
      code: "FROZEN_RC18_COMMIT_MISMATCH",
      expected: {
        commit: frozenRc18.commit,
        tree: frozenRc18.tree,
        parents: [frozenRc17.commit],
      },
      actual: {
        commit: frozenRc18.commit,
        tree: driftedTree,
        parents: [frozenRc17.commit],
      },
    }]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects a moved or recreated frozen rc.18 tag", async () => {
  const movedTagObject = "6".repeat(40);
  const fixture = await createPublicationFixture((state) => {
    const ref = state.tagRefs.find(({ ref: name }) => name === `refs/tags/${frozenRc18.tag}`);
    ref.object.sha = movedTagObject;
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations, [{
      code: "FROZEN_RC18_TAG_OBJECT_MISMATCH",
      tag: frozenRc18.tag,
      expected: frozenRc18.tagObject,
      actual: movedTagObject,
    }]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects frozen rc.18 release-body drift", async () => {
  const fixture = await createPublicationFixture((state) => {
    state.frozenRc18Release.body = "# drifted rc.18 history\n";
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations, [{
      code: "FROZEN_RC18_RELEASE_BODY_MISMATCH",
      expectedSha256: frozenRc18Publication.bodySha256,
      actualSha256: sha256(Buffer.from("# drifted rc.18 history\n", "utf8")),
    }]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier keeps frozen rc.18 receipt content metadata-only", async () => {
  const receiptName = frozenRc18Publication.assets[0].name;
  const driftedReleaseDigest = "e".repeat(64);
  const fixture = await createPublicationFixture((state) => {
    const receipt = state.frozenRc18AssetBodies.get(receiptName).toString("utf8");
    state.frozenRc18AssetBodies.set(
      receiptName,
      Buffer.from(receipt.replace(frozenRc18Publication.releaseDigest, driftedReleaseDigest), "utf8"),
    );
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 0, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations, []);
    assert.equal(report.frozenRc18.releaseDigest, frozenRc18Publication.releaseDigest);
    assert.equal(report.frozenRc18.assets[0].downloaded, false);
    assert.equal(
      fixture.state.requestedUrls.some((url) => (
        new URL(url).pathname === `/repos/${repository}/releases/assets/${frozenRc18Publication.assets[0].id}`
      )),
      false,
    );
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects frozen rc.18 ZIP metadata drift", async () => {
  const zipName = frozenRc18Publication.assets[1].name;
  const fixture = await createPublicationFixture((state) => {
    const asset = state.frozenRc18Release.assets.find(({ name }) => name === zipName);
    asset.updated_at = "2026-08-07T15:59:47Z";
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations.map(({ code }) => code), ["FROZEN_RC18_ASSET_METADATA_MISMATCH"]);
    assert.equal(report.violations[0].name, zipName);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects frozen rc.23 commit or tree drift", async () => {
  const driftedTree = "e".repeat(40);
  const fixture = await createPublicationFixture((state) => {
    state.frozenRc23CommitObject.tree.sha = driftedTree;
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations, [{
      code: "FROZEN_RC23_COMMIT_MISMATCH",
      expected: {
        commit: frozenRc23.commit,
        tree: frozenRc23.tree,
        parents: [frozenRc22.commit],
      },
      actual: {
        commit: frozenRc23.commit,
        tree: driftedTree,
        parents: [frozenRc22.commit],
      },
    }]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects commit, tree, or parent drift in immutable unpublished rc.24", async () => {
  const driftedCommit = "c".repeat(40);
  const driftedTree = "b".repeat(40);
  const driftedParent = "a".repeat(40);
  const scenarios = [
    {
      label: "commit",
      mutate(commitObject) { commitObject.sha = driftedCommit; },
      actual: { commit: driftedCommit, tree: failedRc24.tree, parents: [failedRc24.parent] },
    },
    {
      label: "tree",
      mutate(commitObject) { commitObject.tree.sha = driftedTree; },
      actual: { commit: failedRc24.commit, tree: driftedTree, parents: [failedRc24.parent] },
    },
    {
      label: "parent",
      mutate(commitObject) { commitObject.parents = [{ sha: driftedParent }]; },
      actual: { commit: failedRc24.commit, tree: failedRc24.tree, parents: [driftedParent] },
    },
  ];

  for (const scenario of scenarios) {
    const fixture = await createPublicationFixture((state) => {
      scenario.mutate(state.failedRc24CommitObject);
    });
    try {
      const execution = await runVerifier(fixture);
      assert.equal(execution.status, 1, `${scenario.label}\n${execution.stdout}\n${execution.stderr}`);
      const report = JSON.parse(execution.stdout);
      assert.deepEqual(report.violations, [{
        code: "FAILED_RC24_COMMIT_MISMATCH",
        expected: {
          commit: failedRc24.commit,
          tree: failedRc24.tree,
          parents: [failedRc24.parent],
        },
        actual: scenario.actual,
      }], scenario.label);
    } finally {
      await fixture.close();
    }
  }
});

test("the publication verifier rejects a moved or recreated frozen rc.23 tag", async () => {
  const movedTagObject = "6".repeat(40);
  const fixture = await createPublicationFixture((state) => {
    const ref = state.tagRefs.find(({ ref: name }) => name === `refs/tags/${frozenRc23.tag}`);
    ref.object.sha = movedTagObject;
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations, [{
      code: "FROZEN_RC23_TAG_OBJECT_MISMATCH",
      tag: frozenRc23.tag,
      expected: frozenRc23.tagObject,
      actual: movedTagObject,
    }]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects frozen rc.23 release-body drift", async () => {
  const fixture = await createPublicationFixture((state) => {
    state.frozenRc23Release.body = "# drifted rc.23 history\n";
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations, [{
      code: "FROZEN_RC23_RELEASE_BODY_MISMATCH",
      expectedSha256: frozenRc23Publication.bodySha256,
      actualSha256: sha256(Buffer.from("# drifted rc.23 history\n", "utf8")),
    }]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects frozen rc.23 receipt release-digest drift", async () => {
  const receiptName = frozenRc23Publication.assets[0].name;
  const driftedReleaseDigest = "e".repeat(64);
  const fixture = await createPublicationFixture((state) => {
    const receipt = state.frozenRc23AssetBodies.get(receiptName).toString("utf8");
    state.frozenRc23AssetBodies.set(
      receiptName,
      Buffer.from(receipt.replace(frozenRc23Publication.releaseDigest, driftedReleaseDigest), "utf8"),
    );
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations.map(({ code }) => code), [
      "FROZEN_RC23_ASSET_CONTENT_MISMATCH",
      "FROZEN_RC23_RECEIPT_IDENTITY_MISMATCH",
    ]);
    assert.equal(report.frozenRc23.releaseDigest, driftedReleaseDigest);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects frozen rc.23 ZIP metadata drift", async () => {
  const zipName = frozenRc23Publication.assets[1].name;
  const fixture = await createPublicationFixture((state) => {
    const asset = state.frozenRc23Release.assets.find(({ name }) => name === zipName);
    asset.updated_at = "2026-08-09T10:15:24Z";
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations.map(({ code }) => code), ["FROZEN_RC23_ASSET_METADATA_MISMATCH"]);
    assert.equal(report.violations[0].name, zipName);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects commit, tree, or parent drift in immutable published rc.25", async () => {
  const driftedCommit = "9".repeat(40);
  const driftedTree = "8".repeat(40);
  const driftedParent = "7".repeat(40);
  const scenarios = [
    {
      label: "commit",
      mutate(commitObject) { commitObject.sha = driftedCommit; },
      actual: { commit: driftedCommit, tree: frozenRc25.tree, parents: [frozenRc25.parent] },
    },
    {
      label: "tree",
      mutate(commitObject) { commitObject.tree.sha = driftedTree; },
      actual: { commit: frozenRc25.commit, tree: driftedTree, parents: [frozenRc25.parent] },
    },
    {
      label: "parent",
      mutate(commitObject) { commitObject.parents = [{ sha: driftedParent }]; },
      actual: { commit: frozenRc25.commit, tree: frozenRc25.tree, parents: [driftedParent] },
    },
  ];

  for (const scenario of scenarios) {
    const fixture = await createPublicationFixture((state) => {
      scenario.mutate(state.frozenRc25CommitObject);
    });
    try {
      const execution = await runVerifier(fixture);
      assert.equal(execution.status, 1, `${scenario.label}\n${execution.stdout}\n${execution.stderr}`);
      const report = JSON.parse(execution.stdout);
      assert.deepEqual(report.violations, [{
        code: "FROZEN_RC25_COMMIT_MISMATCH",
        expected: {
          commit: frozenRc25.commit,
          tree: frozenRc25.tree,
          parents: [frozenRc25.parent],
        },
        actual: scenario.actual,
      }], scenario.label);
    } finally {
      await fixture.close();
    }
  }
});

test("the publication verifier rejects a moved or recreated frozen rc.25 tag", async () => {
  const movedTagObject = "6".repeat(40);
  const fixture = await createPublicationFixture((state) => {
    const ref = state.tagRefs.find(({ ref: name }) => name === `refs/tags/${frozenRc25.tag}`);
    ref.object.sha = movedTagObject;
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations, [{
      code: "FROZEN_RC25_TAG_OBJECT_MISMATCH",
      tag: frozenRc25.tag,
      expected: frozenRc25.tagObject,
      actual: movedTagObject,
    }]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects a frozen rc.25 annotated tag targeting another commit", async () => {
  const driftedTarget = "5".repeat(40);
  const fixture = await createPublicationFixture((state) => {
    state.frozenRc25TagObject.object.sha = driftedTarget;
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations, [{
      code: "FROZEN_RC25_TAG_TARGET_MISMATCH",
      tag: frozenRc25.tag,
      expectedCommit: frozenRc25.commit,
      actualCommit: driftedTarget,
    }]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects frozen rc.25 Release identity drift", async () => {
  const fixture = await createPublicationFixture((state) => {
    state.frozenRc25Release.target_commitish = frozenRc25.commit;
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations, [{
      code: "FROZEN_RC25_RELEASE_IDENTITY_MISMATCH",
      expected: {
        id: frozenRc25Publication.id,
        name: frozenRc25Publication.name,
        tagName: frozenRc25.tag,
        targetCommitish: "main",
        prerelease: true,
        draft: false,
        createdAt: frozenRc25Publication.createdAt,
        publishedAt: frozenRc25Publication.publishedAt,
      },
      actual: {
        id: frozenRc25Publication.id,
        name: frozenRc25Publication.name,
        tagName: frozenRc25.tag,
        targetCommitish: frozenRc25.commit,
        prerelease: true,
        draft: false,
        createdAt: frozenRc25Publication.createdAt,
        publishedAt: frozenRc25Publication.publishedAt,
      },
    }]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects same-size frozen rc.25 release-body drift", async () => {
  let driftedBody;
  const fixture = await createPublicationFixture((state) => {
    driftedBody = `X${state.frozenRc25Release.body.slice(1)}`;
    state.frozenRc25Release.body = driftedBody;
  });
  try {
    assert.equal(Buffer.byteLength(driftedBody, "utf8"), frozenRc25Publication.bodyBytes);
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations, [{
      code: "FROZEN_RC25_RELEASE_BODY_MISMATCH",
      expectedSha256: frozenRc25Publication.bodySha256,
      actualSha256: sha256(Buffer.from(driftedBody, "utf8")),
    }]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects frozen rc.25 receipt release-digest drift", async () => {
  const receiptName = frozenRc25Publication.assets[0].name;
  const driftedReleaseDigest = "4".repeat(64);
  const fixture = await createPublicationFixture((state) => {
    const receipt = state.frozenRc25AssetBodies.get(receiptName).toString("utf8");
    state.frozenRc25AssetBodies.set(
      receiptName,
      Buffer.from(receipt.replace(frozenRc25Publication.releaseDigest, driftedReleaseDigest), "utf8"),
    );
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations.map(({ code }) => code), [
      "FROZEN_RC25_ASSET_CONTENT_MISMATCH",
      "FROZEN_RC25_RECEIPT_IDENTITY_MISMATCH",
    ]);
    assert.equal(report.frozenRc25.releaseDigest, driftedReleaseDigest);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects frozen rc.25 checksum content drift", async () => {
  const checksumName = frozenRc25Publication.assets[2].name;
  const fixture = await createPublicationFixture((state) => {
    const checksum = Buffer.from(state.frozenRc25AssetBodies.get(checksumName));
    checksum[0] = checksum[0] === 0x30 ? 0x31 : 0x30;
    state.frozenRc25AssetBodies.set(checksumName, checksum);
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations.map(({ code }) => code), ["FROZEN_RC25_ASSET_CONTENT_MISMATCH"]);
    assert.equal(report.violations[0].name, checksumName);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects frozen rc.25 ZIP metadata drift", async () => {
  const zipName = frozenRc25Publication.assets[1].name;
  const fixture = await createPublicationFixture((state) => {
    const asset = state.frozenRc25Release.assets.find(({ name }) => name === zipName);
    asset.updated_at = "2026-08-10T18:23:48Z";
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations.map(({ code }) => code), ["FROZEN_RC25_ASSET_METADATA_MISMATCH"]);
    assert.equal(report.violations[0].name, zipName);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects commit, tree, or parent drift in immutable published rc.26", async () => {
  const driftedCommit = "6".repeat(40);
  const driftedTree = "5".repeat(40);
  const driftedParent = "4".repeat(40);
  const scenarios = [
    {
      label: "commit",
      mutate(commitObject) { commitObject.sha = driftedCommit; },
      actual: { commit: driftedCommit, tree: frozenRc26.tree, parents: [frozenRc26.parent] },
    },
    {
      label: "tree",
      mutate(commitObject) { commitObject.tree.sha = driftedTree; },
      actual: { commit: frozenRc26.commit, tree: driftedTree, parents: [frozenRc26.parent] },
    },
    {
      label: "parent",
      mutate(commitObject) { commitObject.parents = [{ sha: driftedParent }]; },
      actual: { commit: frozenRc26.commit, tree: frozenRc26.tree, parents: [driftedParent] },
    },
  ];

  for (const scenario of scenarios) {
    const fixture = await createPublicationFixture((state) => {
      scenario.mutate(state.frozenRc26CommitObject);
    });
    try {
      const execution = await runVerifier(fixture);
      assert.equal(execution.status, 1, `${scenario.label}\n${execution.stdout}\n${execution.stderr}`);
      const report = JSON.parse(execution.stdout);
      assert.deepEqual(report.violations, [{
        code: "FROZEN_RC26_COMMIT_MISMATCH",
        expected: {
          commit: frozenRc26.commit,
          tree: frozenRc26.tree,
          parents: [frozenRc26.parent],
        },
        actual: scenario.actual,
      }], scenario.label);
    } finally {
      await fixture.close();
    }
  }
});

test("the publication verifier rejects a moved or recreated frozen rc.26 tag", async () => {
  const movedTagObject = "3".repeat(40);
  const fixture = await createPublicationFixture((state) => {
    const ref = state.tagRefs.find(({ ref: name }) => name === `refs/tags/${frozenRc26.tag}`);
    ref.object.sha = movedTagObject;
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations, [{
      code: "FROZEN_RC26_TAG_OBJECT_MISMATCH",
      tag: frozenRc26.tag,
      expected: frozenRc26.tagObject,
      actual: movedTagObject,
    }]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects a frozen rc.26 annotated tag targeting another commit", async () => {
  const driftedTarget = "2".repeat(40);
  const fixture = await createPublicationFixture((state) => {
    state.frozenRc26TagObject.object.sha = driftedTarget;
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations, [{
      code: "FROZEN_RC26_TAG_TARGET_MISMATCH",
      tag: frozenRc26.tag,
      expectedCommit: frozenRc26.commit,
      actualCommit: driftedTarget,
    }]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects frozen rc.26 Release identity drift", async () => {
  const fixture = await createPublicationFixture((state) => {
    state.frozenRc26Release.target_commitish = frozenRc26.commit;
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations, [{
      code: "FROZEN_RC26_RELEASE_IDENTITY_MISMATCH",
      expected: {
        id: frozenRc26Publication.id,
        name: frozenRc26Publication.name,
        tagName: frozenRc26.tag,
        targetCommitish: "main",
        prerelease: true,
        draft: false,
        createdAt: frozenRc26Publication.createdAt,
        publishedAt: frozenRc26Publication.publishedAt,
      },
      actual: {
        id: frozenRc26Publication.id,
        name: frozenRc26Publication.name,
        tagName: frozenRc26.tag,
        targetCommitish: frozenRc26.commit,
        prerelease: true,
        draft: false,
        createdAt: frozenRc26Publication.createdAt,
        publishedAt: frozenRc26Publication.publishedAt,
      },
    }]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects same-size frozen rc.26 release-body drift", async () => {
  let driftedBody;
  const fixture = await createPublicationFixture((state) => {
    driftedBody = `X${state.frozenRc26Release.body.slice(1)}`;
    state.frozenRc26Release.body = driftedBody;
  });
  try {
    assert.equal(Buffer.byteLength(driftedBody, "utf8"), frozenRc26Publication.bodyBytes);
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations, [{
      code: "FROZEN_RC26_RELEASE_BODY_MISMATCH",
      expectedSha256: frozenRc26Publication.bodySha256,
      actualSha256: sha256(Buffer.from(driftedBody, "utf8")),
    }]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects frozen rc.26 receipt release-digest drift", async () => {
  const receiptName = frozenRc26Publication.assets[0].name;
  const driftedReleaseDigest = "1".repeat(64);
  const fixture = await createPublicationFixture((state) => {
    const receipt = state.frozenRc26AssetBodies.get(receiptName).toString("utf8");
    state.frozenRc26AssetBodies.set(
      receiptName,
      Buffer.from(receipt.replace(frozenRc26Publication.releaseDigest, driftedReleaseDigest), "utf8"),
    );
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations.map(({ code }) => code), [
      "FROZEN_RC26_ASSET_CONTENT_MISMATCH",
      "FROZEN_RC26_RECEIPT_IDENTITY_MISMATCH",
    ]);
    assert.equal(report.frozenRc26.releaseDigest, driftedReleaseDigest);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects frozen rc.26 checksum content drift", async () => {
  const checksumName = frozenRc26Publication.assets[2].name;
  const fixture = await createPublicationFixture((state) => {
    const checksum = Buffer.from(state.frozenRc26AssetBodies.get(checksumName));
    checksum[0] = checksum[0] === 0x30 ? 0x31 : 0x30;
    state.frozenRc26AssetBodies.set(checksumName, checksum);
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations.map(({ code }) => code), ["FROZEN_RC26_ASSET_CONTENT_MISMATCH"]);
    assert.equal(report.violations[0].name, checksumName);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects frozen rc.26 ZIP metadata drift", async () => {
  const zipName = frozenRc26Publication.assets[1].name;
  const fixture = await createPublicationFixture((state) => {
    const asset = state.frozenRc26Release.assets.find(({ name }) => name === zipName);
    asset.updated_at = "2026-08-11T22:10:18Z";
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations.map(({ code }) => code), ["FROZEN_RC26_ASSET_METADATA_MISMATCH"]);
    assert.equal(report.violations[0].name, zipName);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects commit, tree, or parent drift in immutable published rc.27", async () => {
  const driftedCommit = "6".repeat(40);
  const driftedTree = "5".repeat(40);
  const driftedParent = "4".repeat(40);
  const scenarios = [
    {
      label: "commit",
      mutate(commitObject) { commitObject.sha = driftedCommit; },
      actual: { commit: driftedCommit, tree: frozenRc27.tree, parents: [frozenRc27.parent] },
    },
    {
      label: "tree",
      mutate(commitObject) { commitObject.tree.sha = driftedTree; },
      actual: { commit: frozenRc27.commit, tree: driftedTree, parents: [frozenRc27.parent] },
    },
    {
      label: "parent",
      mutate(commitObject) { commitObject.parents = [{ sha: driftedParent }]; },
      actual: { commit: frozenRc27.commit, tree: frozenRc27.tree, parents: [driftedParent] },
    },
  ];

  for (const scenario of scenarios) {
    const fixture = await createPublicationFixture((state) => {
      scenario.mutate(state.frozenRc27CommitObject);
    });
    try {
      const execution = await runVerifier(fixture);
      assert.equal(execution.status, 1, `${scenario.label}\n${execution.stdout}\n${execution.stderr}`);
      const report = JSON.parse(execution.stdout);
      assert.deepEqual(report.violations, [{
        code: "FROZEN_RC27_COMMIT_MISMATCH",
        expected: {
          commit: frozenRc27.commit,
          tree: frozenRc27.tree,
          parents: [frozenRc27.parent],
        },
        actual: scenario.actual,
      }], scenario.label);
    } finally {
      await fixture.close();
    }
  }
});

test("the publication verifier rejects a moved or recreated frozen rc.27 tag", async () => {
  const movedTagObject = "3".repeat(40);
  const fixture = await createPublicationFixture((state) => {
    const ref = state.tagRefs.find(({ ref: name }) => name === `refs/tags/${frozenRc27.tag}`);
    ref.object.sha = movedTagObject;
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations, [{
      code: "FROZEN_RC27_TAG_OBJECT_MISMATCH",
      tag: frozenRc27.tag,
      expected: frozenRc27.tagObject,
      actual: movedTagObject,
    }]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects a frozen rc.27 annotated tag targeting another commit", async () => {
  const driftedTarget = "2".repeat(40);
  const fixture = await createPublicationFixture((state) => {
    state.frozenRc27TagObject.object.sha = driftedTarget;
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations, [{
      code: "FROZEN_RC27_TAG_TARGET_MISMATCH",
      tag: frozenRc27.tag,
      expectedCommit: frozenRc27.commit,
      actualCommit: driftedTarget,
    }]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects frozen rc.27 Release identity drift", async () => {
  const fixture = await createPublicationFixture((state) => {
    state.frozenRc27Release.target_commitish = frozenRc27.commit;
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations, [{
      code: "FROZEN_RC27_RELEASE_IDENTITY_MISMATCH",
      expected: {
        id: frozenRc27Publication.id,
        name: frozenRc27Publication.name,
        tagName: frozenRc27.tag,
        targetCommitish: "main",
        prerelease: true,
        draft: false,
        createdAt: frozenRc27Publication.createdAt,
        publishedAt: frozenRc27Publication.publishedAt,
      },
      actual: {
        id: frozenRc27Publication.id,
        name: frozenRc27Publication.name,
        tagName: frozenRc27.tag,
        targetCommitish: frozenRc27.commit,
        prerelease: true,
        draft: false,
        createdAt: frozenRc27Publication.createdAt,
        publishedAt: frozenRc27Publication.publishedAt,
      },
    }]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects same-size frozen rc.27 release-body drift", async () => {
  let driftedBody;
  const fixture = await createPublicationFixture((state) => {
    driftedBody = `X${state.frozenRc27Release.body.slice(1)}`;
    state.frozenRc27Release.body = driftedBody;
  });
  try {
    assert.equal(Buffer.byteLength(driftedBody, "utf8"), frozenRc27Publication.bodyBytes);
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations, [{
      code: "FROZEN_RC27_RELEASE_BODY_MISMATCH",
      expectedSha256: frozenRc27Publication.bodySha256,
      actualSha256: sha256(Buffer.from(driftedBody, "utf8")),
    }]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects frozen rc.27 receipt digest metadata drift", async () => {
  const receiptName = frozenRc27Publication.assets[0].name;
  const fixture = await createPublicationFixture((state) => {
    const asset = state.frozenRc27Release.assets.find(({ name }) => name === receiptName);
    asset.digest = `sha256:${"1".repeat(64)}`;
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations.map(({ code }) => code), ["FROZEN_RC27_ASSET_METADATA_MISMATCH"]);
    assert.equal(report.violations[0].name, receiptName);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects frozen rc.27 checksum digest metadata drift", async () => {
  const checksumName = frozenRc27Publication.assets[2].name;
  const fixture = await createPublicationFixture((state) => {
    const asset = state.frozenRc27Release.assets.find(({ name }) => name === checksumName);
    asset.digest = `sha256:${"2".repeat(64)}`;
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations.map(({ code }) => code), ["FROZEN_RC27_ASSET_METADATA_MISMATCH"]);
    assert.equal(report.violations[0].name, checksumName);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects frozen rc.27 ZIP metadata drift", async () => {
  const zipName = frozenRc27Publication.assets[1].name;
  const fixture = await createPublicationFixture((state) => {
    const asset = state.frozenRc27Release.assets.find(({ name }) => name === zipName);
    asset.updated_at = "2026-08-11T22:10:18Z";
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations.map(({ code }) => code), ["FROZEN_RC27_ASSET_METADATA_MISMATCH"]);
    assert.equal(report.violations[0].name, zipName);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects commit, tree, or parent drift in immutable published rc.31", async () => {
  const driftedCommit = "9".repeat(40);
  const driftedTree = "8".repeat(40);
  const driftedParent = "7".repeat(40);
  const scenarios = [
    {
      label: "commit",
      mutate(commitObject) { commitObject.sha = driftedCommit; },
      actual: { commit: driftedCommit, tree: frozenRc31.tree, parents: [frozenRc31.parent] },
    },
    {
      label: "tree",
      mutate(commitObject) { commitObject.tree.sha = driftedTree; },
      actual: { commit: frozenRc31.commit, tree: driftedTree, parents: [frozenRc31.parent] },
    },
    {
      label: "parent",
      mutate(commitObject) { commitObject.parents = [{ sha: driftedParent }]; },
      actual: { commit: frozenRc31.commit, tree: frozenRc31.tree, parents: [driftedParent] },
    },
  ];

  for (const scenario of scenarios) {
    const fixture = await createPublicationFixture((state) => {
      scenario.mutate(state.frozenRc31CommitObject);
    });
    try {
      const execution = await runVerifier(fixture);
      assert.equal(execution.status, 1, `${scenario.label}\n${execution.stdout}\n${execution.stderr}`);
      const report = JSON.parse(execution.stdout);
      assert.deepEqual(report.violations, [{
        code: "FROZEN_RC31_COMMIT_MISMATCH",
        expected: {
          commit: frozenRc31.commit,
          tree: frozenRc31.tree,
          parents: [frozenRc31.parent],
        },
        actual: scenario.actual,
      }], scenario.label);
    } finally {
      await fixture.close();
    }
  }
});

test("the publication verifier rejects a moved or recreated frozen rc.31 tag", async () => {
  const movedTagObject = "6".repeat(40);
  const fixture = await createPublicationFixture((state) => {
    const ref = state.tagRefs.find(({ ref: name }) => name === `refs/tags/${frozenRc31.tag}`);
    ref.object.sha = movedTagObject;
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations, [{
      code: "FROZEN_RC31_TAG_OBJECT_MISMATCH",
      tag: frozenRc31.tag,
      expected: frozenRc31.tagObject,
      actual: movedTagObject,
    }]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects frozen rc.31 Release identity drift", async () => {
  const fixture = await createPublicationFixture((state) => {
    state.frozenRc31Release.target_commitish = frozenRc31.commit;
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations, [{
      code: "FROZEN_RC31_RELEASE_IDENTITY_MISMATCH",
      expected: {
        id: frozenRc31Publication.id,
        name: frozenRc31Publication.name,
        tagName: frozenRc31.tag,
        targetCommitish: "main",
        prerelease: true,
        draft: false,
        createdAt: frozenRc31Publication.createdAt,
        publishedAt: frozenRc31Publication.publishedAt,
      },
      actual: {
        id: frozenRc31Publication.id,
        name: frozenRc31Publication.name,
        tagName: frozenRc31.tag,
        targetCommitish: frozenRc31.commit,
        prerelease: true,
        draft: false,
        createdAt: frozenRc31Publication.createdAt,
        publishedAt: frozenRc31Publication.publishedAt,
      },
    }]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects frozen rc.31 ZIP metadata drift", async () => {
  const zipName = frozenRc31Publication.assets[1].name;
  const fixture = await createPublicationFixture((state) => {
    const asset = state.frozenRc31Release.assets.find(({ name }) => name === zipName);
    asset.updated_at = "2026-08-14T06:08:55Z";
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations.map(({ code }) => code), ["FROZEN_RC31_ASSET_METADATA_MISMATCH"]);
    assert.equal(report.violations[0].name, zipName);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects commit, tree, or parent drift in immutable published rc.32", async () => {
  const driftedCommit = "9".repeat(40);
  const driftedTree = "8".repeat(40);
  const driftedParent = "7".repeat(40);
  const scenarios = [
    {
      label: "commit",
      mutate(commitObject) { commitObject.sha = driftedCommit; },
      actual: { commit: driftedCommit, tree: frozenRc32.tree, parents: [frozenRc32.parent] },
    },
    {
      label: "tree",
      mutate(commitObject) { commitObject.tree.sha = driftedTree; },
      actual: { commit: frozenRc32.commit, tree: driftedTree, parents: [frozenRc32.parent] },
    },
    {
      label: "parent",
      mutate(commitObject) { commitObject.parents = [{ sha: driftedParent }]; },
      actual: { commit: frozenRc32.commit, tree: frozenRc32.tree, parents: [driftedParent] },
    },
  ];

  for (const scenario of scenarios) {
    const fixture = await createPublicationFixture((state) => {
      scenario.mutate(state.frozenRc32CommitObject);
    });
    try {
      const execution = await runVerifier(fixture);
      assert.equal(execution.status, 1, `${scenario.label}\n${execution.stdout}\n${execution.stderr}`);
      const report = JSON.parse(execution.stdout);
      assert.deepEqual(report.violations, [{
        code: "FROZEN_RC32_COMMIT_MISMATCH",
        expected: {
          commit: frozenRc32.commit,
          tree: frozenRc32.tree,
          parents: [frozenRc32.parent],
        },
        actual: scenario.actual,
      }], scenario.label);
    } finally {
      await fixture.close();
    }
  }
});

test("the publication verifier rejects a moved or recreated frozen rc.32 tag", async () => {
  const movedTagObject = "6".repeat(40);
  const fixture = await createPublicationFixture((state) => {
    const ref = state.tagRefs.find(({ ref: name }) => name === `refs/tags/${frozenRc32.tag}`);
    ref.object.sha = movedTagObject;
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations, [{
      code: "FROZEN_RC32_TAG_OBJECT_MISMATCH",
      tag: frozenRc32.tag,
      expected: frozenRc32.tagObject,
      actual: movedTagObject,
    }]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects frozen rc.32 Release identity drift", async () => {
  const fixture = await createPublicationFixture((state) => {
    state.frozenRc32Release.target_commitish = frozenRc32.commit;
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations, [{
      code: "FROZEN_RC32_RELEASE_IDENTITY_MISMATCH",
      expected: {
        id: frozenRc32Publication.id,
        name: frozenRc32Publication.name,
        tagName: frozenRc32.tag,
        targetCommitish: "main",
        prerelease: true,
        draft: false,
        immutable: frozenRc32Publication.immutable,
        createdAt: frozenRc32Publication.createdAt,
        publishedAt: frozenRc32Publication.publishedAt,
        updatedAt: frozenRc32Publication.updatedAt,
      },
      actual: {
        id: frozenRc32Publication.id,
        name: frozenRc32Publication.name,
        tagName: frozenRc32.tag,
        targetCommitish: frozenRc32.commit,
        prerelease: true,
        draft: false,
        immutable: frozenRc32Publication.immutable,
        createdAt: frozenRc32Publication.createdAt,
        publishedAt: frozenRc32Publication.publishedAt,
        updatedAt: frozenRc32Publication.updatedAt,
      },
    }]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects frozen rc.32 Release updated_at drift", async () => {
  const driftedUpdatedAt = "2026-08-14T20:30:22Z";
  const fixture = await createPublicationFixture((state) => {
    state.frozenRc32Release.updated_at = driftedUpdatedAt;
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations, [{
      code: "FROZEN_RC32_RELEASE_IDENTITY_MISMATCH",
      expected: {
        id: frozenRc32Publication.id,
        name: frozenRc32Publication.name,
        tagName: frozenRc32.tag,
        targetCommitish: frozenRc32Publication.targetCommitish,
        prerelease: true,
        draft: false,
        immutable: frozenRc32Publication.immutable,
        createdAt: frozenRc32Publication.createdAt,
        publishedAt: frozenRc32Publication.publishedAt,
        updatedAt: frozenRc32Publication.updatedAt,
      },
      actual: {
        id: frozenRc32Publication.id,
        name: frozenRc32Publication.name,
        tagName: frozenRc32.tag,
        targetCommitish: frozenRc32Publication.targetCommitish,
        prerelease: true,
        draft: false,
        immutable: frozenRc32Publication.immutable,
        createdAt: frozenRc32Publication.createdAt,
        publishedAt: frozenRc32Publication.publishedAt,
        updatedAt: driftedUpdatedAt,
      },
    }]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects frozen rc.32 Release immutable drift", async () => {
  const fixture = await createPublicationFixture((state) => {
    state.frozenRc32Release.immutable = true;
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations, [{
      code: "FROZEN_RC32_RELEASE_IDENTITY_MISMATCH",
      expected: {
        id: frozenRc32Publication.id,
        name: frozenRc32Publication.name,
        tagName: frozenRc32.tag,
        targetCommitish: frozenRc32Publication.targetCommitish,
        prerelease: true,
        draft: false,
        immutable: frozenRc32Publication.immutable,
        createdAt: frozenRc32Publication.createdAt,
        publishedAt: frozenRc32Publication.publishedAt,
        updatedAt: frozenRc32Publication.updatedAt,
      },
      actual: {
        id: frozenRc32Publication.id,
        name: frozenRc32Publication.name,
        tagName: frozenRc32.tag,
        targetCommitish: frozenRc32Publication.targetCommitish,
        prerelease: true,
        draft: false,
        immutable: true,
        createdAt: frozenRc32Publication.createdAt,
        publishedAt: frozenRc32Publication.publishedAt,
        updatedAt: frozenRc32Publication.updatedAt,
      },
    }]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects same-size frozen rc.32 release-body drift", async () => {
  let driftedBody = "";
  const fixture = await createPublicationFixture((state) => {
    driftedBody = state.frozenRc32Release.body.replace("#", "!");
    assert.equal(Buffer.byteLength(driftedBody, "utf8"), frozenRc32Publication.bodyBytes);
    assert.equal(driftedBody.length, frozenRc32Publication.bodyCharacters);
    state.frozenRc32Release.body = driftedBody;
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations, [
      {
        code: "FROZEN_RC32_RELEASE_BODY_MISMATCH",
        expectedSha256: frozenRc32Publication.bodySha256,
        actualSha256: sha256(Buffer.from(driftedBody, "utf8")),
      },
      {
        code: "FROZEN_RC32_RELEASE_BODY_ASCII_REPLACEMENT_MISMATCH",
        expectedSha256: frozenRc32Publication.bodyAsciiReplacementSha256,
        actualSha256: sha256(Buffer.from(driftedBody.replace(/[^\x00-\x7f]/gu, "?"), "ascii")),
      },
    ]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects frozen rc.32 ZIP metadata drift", async () => {
  const zipName = frozenRc32Publication.assets[1].name;
  const fixture = await createPublicationFixture((state) => {
    const asset = state.frozenRc32Release.assets.find(({ name }) => name === zipName);
    asset.updated_at = "2026-08-14T20:30:18Z";
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations.map(({ code }) => code), ["FROZEN_RC32_ASSET_METADATA_MISMATCH"]);
    assert.equal(report.violations[0].name, zipName);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects drift in the immutable unpublished rc.13 audit-ancestor commit", async () => {
  const driftedTree = "1".repeat(40);
  const fixture = await createPublicationFixture((state) => {
    state.failedRc13CommitObject.tree.sha = driftedTree;
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations, [{
      code: "FAILED_RC13_COMMIT_MISMATCH",
      expected: {
        commit: failedRc13.commit,
        tree: failedRc13.tree,
        parents: [failedRc12.commit],
      },
      actual: {
        commit: failedRc13.commit,
        tree: driftedTree,
        parents: [failedRc12.commit],
      },
    }]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects parent drift in the immutable unpublished rc.13 audit ancestor", async () => {
  const unexpectedParent = "2".repeat(40);
  const fixture = await createPublicationFixture((state) => {
    state.failedRc13CommitObject.parents = [{ sha: unexpectedParent }];
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations, [{
      code: "FAILED_RC13_COMMIT_MISMATCH",
      expected: {
        commit: failedRc13.commit,
        tree: failedRc13.tree,
        parents: [failedRc12.commit],
      },
      actual: {
        commit: failedRc13.commit,
        tree: failedRc13.tree,
        parents: [unexpectedParent],
      },
    }]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects drift in the immutable unpublished rc.12 audit-ancestor commit", async () => {
  const driftedTree = "d".repeat(40);
  const fixture = await createPublicationFixture((state) => {
    state.failedRc12CommitObject.tree.sha = driftedTree;
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations, [{
      code: "FAILED_RC12_COMMIT_MISMATCH",
      expected: {
        commit: failedRc12.commit,
        tree: failedRc12.tree,
        parents: [failedRc11.commit],
      },
      actual: {
        commit: failedRc12.commit,
        tree: driftedTree,
        parents: [failedRc11.commit],
      },
    }]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects parent drift in the immutable unpublished rc.12 audit ancestor", async () => {
  const unexpectedParent = "e".repeat(40);
  const fixture = await createPublicationFixture((state) => {
    state.failedRc12CommitObject.parents = [{ sha: unexpectedParent }];
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations, [{
      code: "FAILED_RC12_COMMIT_MISMATCH",
      expected: {
        commit: failedRc12.commit,
        tree: failedRc12.tree,
        parents: [failedRc11.commit],
      },
      actual: {
        commit: failedRc12.commit,
        tree: failedRc12.tree,
        parents: [unexpectedParent],
      },
    }]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects drift in the immutable unpublished rc.11 audit-ancestor commit", async () => {
  const driftedTree = "b".repeat(40);
  const fixture = await createPublicationFixture((state) => {
    state.failedRc11CommitObject.tree.sha = driftedTree;
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations, [{
      code: "FAILED_RC11_COMMIT_MISMATCH",
      expected: {
        commit: failedRc11.commit,
        tree: failedRc11.tree,
        parents: [failedRc10.commit],
      },
      actual: {
        commit: failedRc11.commit,
        tree: driftedTree,
        parents: [failedRc10.commit],
      },
    }]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects parent drift in the immutable unpublished rc.11 audit ancestor", async () => {
  const unexpectedParent = "c".repeat(40);
  const fixture = await createPublicationFixture((state) => {
    state.failedRc11CommitObject.parents = [{ sha: unexpectedParent }];
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations, [{
      code: "FAILED_RC11_COMMIT_MISMATCH",
      expected: {
        commit: failedRc11.commit,
        tree: failedRc11.tree,
        parents: [failedRc10.commit],
      },
      actual: {
        commit: failedRc11.commit,
        tree: failedRc11.tree,
        parents: [unexpectedParent],
      },
    }]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects drift in the immutable unpublished rc.10 audit-ancestor commit", async () => {
  const driftedTree = "a".repeat(40);
  const fixture = await createPublicationFixture((state) => {
    state.failedRc10CommitObject.tree.sha = driftedTree;
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations, [{
      code: "FAILED_RC10_COMMIT_MISMATCH",
      expected: {
        commit: failedRc10.commit,
        tree: failedRc10.tree,
        parents: [failedRc9.commit],
      },
      actual: {
        commit: failedRc10.commit,
        tree: driftedTree,
        parents: [failedRc9.commit],
      },
    }]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects drift in the failed rc.9 audit-ancestor commit", async () => {
  const driftedTree = "9".repeat(40);
  const fixture = await createPublicationFixture((state) => {
    state.failedRc9CommitObject.tree.sha = driftedTree;
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations, [{
      code: "FAILED_RC9_COMMIT_MISMATCH",
      expected: {
        commit: failedRc9.commit,
        tree: failedRc9.tree,
        parents: [frozenRc8.commit],
      },
      actual: {
        commit: failedRc9.commit,
        tree: driftedTree,
        parents: [frozenRc8.commit],
      },
    }]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects drift in the frozen rc.5 commit or tree", async () => {
  const driftedTree = "9".repeat(40);
  const fixture = await createPublicationFixture((state) => {
    state.frozenRc5CommitObject.tree.sha = driftedTree;
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    assert.equal(execution.stderr, "", execution.stderr);
    const report = JSON.parse(execution.stdout);
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "FROZEN_RC5_COMMIT_MISMATCH",
      expected: {
        commit: frozenRc5.commit,
        tree: frozenRc5.tree,
        parents: [frozenRc4.commit],
      },
      actual: {
        commit: frozenRc5.commit,
        tree: driftedTree,
        parents: [frozenRc4.commit],
      },
    }]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects drift in the frozen rc.6 commit or tree", async () => {
  const driftedTree = "8".repeat(40);
  const fixture = await createPublicationFixture((state) => {
    state.frozenRc6CommitObject.tree.sha = driftedTree;
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    assert.equal(execution.stderr, "", execution.stderr);
    const report = JSON.parse(execution.stdout);
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "FROZEN_RC6_COMMIT_MISMATCH",
      expected: {
        commit: frozenRc6.commit,
        tree: frozenRc6.tree,
        parents: [frozenRc5.commit],
      },
      actual: {
        commit: frozenRc6.commit,
        tree: driftedTree,
        parents: [frozenRc5.commit],
      },
    }]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects publication of the failed local rc.5 tag", async () => {
  const localAuditTagObject = "87938284b08a122a989bf282a92e1c9412e4de6b";
  const fixture = await createPublicationFixture((state) => {
    state.tagRefs.push({
      ref: `refs/tags/${frozenRc5.tag}`,
      object: { type: "tag", sha: localAuditTagObject },
    });
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    assert.equal(execution.stderr, "", execution.stderr);
    const report = JSON.parse(execution.stdout);
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [
      {
        code: "TAG_SET_MISMATCH",
        expected: expectedPublicTags,
        actual: [...expectedPublicTags, frozenRc5.tag]
          .sort((left, right) => left.localeCompare(right, "en")),
      },
      {
        code: "FAILED_RC5_TAG_PUBLISHED",
        tag: frozenRc5.tag,
        objectType: "tag",
        objectSha: localAuditTagObject,
      },
    ]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects publication of a failed rc.5 release", async () => {
  const fixture = await createPublicationFixture((state) => {
    state.failedRc5Release = { id: 405, tag_name: frozenRc5.tag };
    state.releases.push(state.failedRc5Release);
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    assert.equal(execution.stderr, "", execution.stderr);
    const report = JSON.parse(execution.stdout);
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [
      {
        code: "RELEASE_SET_MISMATCH",
        expected: expectedPublicTags,
        actual: [...expectedPublicTags, frozenRc5.tag]
          .sort((left, right) => left.localeCompare(right, "en")),
      },
      {
        code: "FAILED_RC5_RELEASE_PUBLISHED",
        tag: frozenRc5.tag,
        releaseId: 405,
      },
    ]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects publication of the failed local rc.6 tag", async () => {
  const localAuditTagObject = "5a9dc2dab879a0f161bd60f45b63db4872c0a425";
  const fixture = await createPublicationFixture((state) => {
    state.tagRefs.push({
      ref: `refs/tags/${frozenRc6.tag}`,
      object: { type: "tag", sha: localAuditTagObject },
    });
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    assert.equal(execution.stderr, "", execution.stderr);
    const report = JSON.parse(execution.stdout);
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [
      {
        code: "TAG_SET_MISMATCH",
        expected: expectedPublicTags,
        actual: [...expectedPublicTags, frozenRc6.tag]
          .sort((left, right) => left.localeCompare(right, "en")),
      },
      {
        code: "FAILED_RC6_TAG_PUBLISHED",
        tag: frozenRc6.tag,
        objectType: "tag",
        objectSha: localAuditTagObject,
      },
    ]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects publication of a failed rc.6 release", async () => {
  const fixture = await createPublicationFixture((state) => {
    state.failedRc6Release = { id: 406, tag_name: frozenRc6.tag };
    state.releases.push(state.failedRc6Release);
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    assert.equal(execution.stderr, "", execution.stderr);
    const report = JSON.parse(execution.stdout);
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [
      {
        code: "RELEASE_SET_MISMATCH",
        expected: expectedPublicTags,
        actual: [...expectedPublicTags, frozenRc6.tag]
          .sort((left, right) => left.localeCompare(right, "en")),
      },
      {
        code: "FAILED_RC6_RELEASE_PUBLISHED",
        tag: frozenRc6.tag,
        releaseId: 406,
      },
    ]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects publication of the failed rc.9 audit tag", async () => {
  const fixture = await createPublicationFixture((state) => {
    state.tagRefs.push({
      ref: `refs/tags/${failedRc9.tag}`,
      object: { type: "tag", sha: failedRc9.tagObject },
    });
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations, [
      {
        code: "TAG_SET_MISMATCH",
        expected: expectedPublicTags,
        actual: [...expectedPublicTags, failedRc9.tag]
          .sort((left, right) => left.localeCompare(right, "en")),
      },
      {
        code: "FAILED_RC9_TAG_PUBLISHED",
        tag: failedRc9.tag,
        objectType: "tag",
        objectSha: failedRc9.tagObject,
      },
    ]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects publication of a failed rc.9 Release", async () => {
  const fixture = await createPublicationFixture((state) => {
    state.failedRc9Release = { id: 409, tag_name: failedRc9.tag };
    state.releases.push(state.failedRc9Release);
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations, [
      {
        code: "RELEASE_SET_MISMATCH",
        expected: expectedPublicTags,
        actual: [...expectedPublicTags, failedRc9.tag]
          .sort((left, right) => left.localeCompare(right, "en")),
      },
      {
        code: "FAILED_RC9_RELEASE_PUBLISHED",
        tag: failedRc9.tag,
        releaseId: 409,
      },
    ]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects publication of the immutable rc.10 audit tag", async () => {
  const fixture = await createPublicationFixture((state) => {
    state.tagRefs.push({
      ref: `refs/tags/${failedRc10.tag}`,
      object: { type: "tag", sha: failedRc10.tagObject },
    });
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations, [
      {
        code: "TAG_SET_MISMATCH",
        expected: expectedPublicTags,
        actual: [...expectedPublicTags, failedRc10.tag]
          .sort((left, right) => left.localeCompare(right, "en")),
      },
      {
        code: "FAILED_RC10_TAG_PUBLISHED",
        tag: failedRc10.tag,
        objectType: "tag",
        objectSha: failedRc10.tagObject,
      },
    ]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects publication of an immutable rc.10 Release", async () => {
  const fixture = await createPublicationFixture((state) => {
    state.failedRc10Release = { id: 410, tag_name: failedRc10.tag };
    state.releases.push(state.failedRc10Release);
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations, [
      {
        code: "RELEASE_SET_MISMATCH",
        expected: expectedPublicTags,
        actual: [...expectedPublicTags, failedRc10.tag]
          .sort((left, right) => left.localeCompare(right, "en")),
      },
      {
        code: "FAILED_RC10_RELEASE_PUBLISHED",
        tag: failedRc10.tag,
        releaseId: 410,
      },
    ]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects publication of the immutable rc.11 audit tag", async () => {
  const fixture = await createPublicationFixture((state) => {
    state.tagRefs.push({
      ref: `refs/tags/${failedRc11.tag}`,
      object: { type: "tag", sha: failedRc11.tagObject },
    });
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations, [
      {
        code: "TAG_SET_MISMATCH",
        expected: expectedPublicTags,
        actual: [...expectedPublicTags, failedRc11.tag]
          .sort((left, right) => left.localeCompare(right, "en")),
      },
      {
        code: "FAILED_RC11_TAG_PUBLISHED",
        tag: failedRc11.tag,
        objectType: "tag",
        objectSha: failedRc11.tagObject,
      },
    ]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects publication of an immutable rc.11 Release", async () => {
  const fixture = await createPublicationFixture((state) => {
    state.failedRc11Release = { id: 411, tag_name: failedRc11.tag };
    state.releases.push(state.failedRc11Release);
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations, [
      {
        code: "RELEASE_SET_MISMATCH",
        expected: expectedPublicTags,
        actual: [...expectedPublicTags, failedRc11.tag]
          .sort((left, right) => left.localeCompare(right, "en")),
      },
      {
        code: "FAILED_RC11_RELEASE_PUBLISHED",
        tag: failedRc11.tag,
        releaseId: 411,
      },
    ]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects publication of the immutable rc.12 candidate-mirror tag", async () => {
  const fixture = await createPublicationFixture((state) => {
    state.tagRefs.push({
      ref: `refs/tags/${failedRc12.tag}`,
      object: { type: "tag", sha: failedRc12.candidateMirrorTagObject },
    });
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations, [
      {
        code: "TAG_SET_MISMATCH",
        expected: expectedPublicTags,
        actual: [...expectedPublicTags, failedRc12.tag]
          .sort((left, right) => left.localeCompare(right, "en")),
      },
      {
        code: "FAILED_RC12_TAG_PUBLISHED",
        tag: failedRc12.tag,
        objectType: "tag",
        objectSha: failedRc12.candidateMirrorTagObject,
      },
    ]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects publication of an immutable rc.12 Release", async () => {
  const fixture = await createPublicationFixture((state) => {
    state.failedRc12Release = { id: 412, tag_name: failedRc12.tag };
    state.releases.push(state.failedRc12Release);
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations, [
      {
        code: "RELEASE_SET_MISMATCH",
        expected: expectedPublicTags,
        actual: [...expectedPublicTags, failedRc12.tag]
          .sort((left, right) => left.localeCompare(right, "en")),
      },
      {
        code: "FAILED_RC12_RELEASE_PUBLISHED",
        tag: failedRc12.tag,
        releaseId: 412,
      },
    ]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects publication of the immutable rc.13 candidate-mirror tag", async () => {
  const fixture = await createPublicationFixture((state) => {
    state.tagRefs.push({
      ref: `refs/tags/${failedRc13.tag}`,
      object: { type: "tag", sha: failedRc13.candidateMirrorTagObject },
    });
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations, [
      {
        code: "TAG_SET_MISMATCH",
        expected: expectedPublicTags,
        actual: [...expectedPublicTags, failedRc13.tag]
          .sort((left, right) => left.localeCompare(right, "en")),
      },
      {
        code: "FAILED_RC13_TAG_PUBLISHED",
        tag: failedRc13.tag,
        objectType: "tag",
        objectSha: failedRc13.candidateMirrorTagObject,
      },
    ]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects publication of an immutable rc.13 Release", async () => {
  const fixture = await createPublicationFixture((state) => {
    state.failedRc13Release = { id: 413, tag_name: failedRc13.tag };
    state.releases.push(state.failedRc13Release);
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations, [
      {
        code: "RELEASE_SET_MISMATCH",
        expected: expectedPublicTags,
        actual: [...expectedPublicTags, failedRc13.tag]
          .sort((left, right) => left.localeCompare(right, "en")),
      },
      {
        code: "FAILED_RC13_RELEASE_PUBLISHED",
        tag: failedRc13.tag,
        releaseId: 413,
      },
    ]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects publication of the immutable failed rc.20 candidate-mirror tag", async () => {
  const fixture = await createPublicationFixture((state) => {
    state.tagRefs.push({
      ref: `refs/tags/${failedRc20.tag}`,
      object: { type: "tag", sha: failedRc20.candidateMirrorTagObject },
    });
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations, [
      {
        code: "TAG_SET_MISMATCH",
        expected: expectedPublicTags,
        actual: [...expectedPublicTags, failedRc20.tag]
          .sort((left, right) => left.localeCompare(right, "en")),
      },
      {
        code: "FAILED_RC20_TAG_PUBLISHED",
        tag: failedRc20.tag,
        objectType: "tag",
        objectSha: failedRc20.candidateMirrorTagObject,
      },
    ]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects publication of an immutable failed rc.20 Release", async () => {
  const fixture = await createPublicationFixture((state) => {
    state.failedRc20Release = { id: 420, tag_name: failedRc20.tag };
    state.releases.push(state.failedRc20Release);
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations, [
      {
        code: "RELEASE_SET_MISMATCH",
        expected: expectedPublicTags,
        actual: [...expectedPublicTags, failedRc20.tag]
          .sort((left, right) => left.localeCompare(right, "en")),
      },
      {
        code: "FAILED_RC20_RELEASE_PUBLISHED",
        tag: failedRc20.tag,
        releaseId: 420,
      },
    ]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects publication of the immutable failed rc.24 tag", async () => {
  const publishedTagObject = "d".repeat(40);
  const fixture = await createPublicationFixture((state) => {
    state.tagRefs.push({
      ref: `refs/tags/${failedRc24.tag}`,
      object: { type: "tag", sha: publishedTagObject },
    });
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations, [
      {
        code: "TAG_SET_MISMATCH",
        expected: expectedPublicTags,
        actual: [...expectedPublicTags, failedRc24.tag]
          .sort((left, right) => left.localeCompare(right, "en")),
      },
      {
        code: "FAILED_RC24_TAG_PUBLISHED",
        tag: failedRc24.tag,
        objectType: "tag",
        objectSha: publishedTagObject,
      },
    ]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects publication of an immutable failed rc.24 Release", async () => {
  const fixture = await createPublicationFixture((state) => {
    state.failedRc24Release = { id: 424, tag_name: failedRc24.tag };
    state.releases.push(state.failedRc24Release);
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations, [
      {
        code: "RELEASE_SET_MISMATCH",
        expected: expectedPublicTags,
        actual: [...expectedPublicTags, failedRc24.tag]
          .sort((left, right) => left.localeCompare(right, "en")),
      },
      {
        code: "FAILED_RC24_RELEASE_PUBLISHED",
        tag: failedRc24.tag,
        releaseId: 424,
      },
    ]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects publication of the immutable failed rc.28 tag", async () => {
  const fixture = await createPublicationFixture((state) => {
    state.tagRefs.push({
      ref: `refs/tags/${failedRc28.tag}`,
      object: { type: "tag", sha: failedRc28.candidateMirrorTagObject },
    });
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations, [
      {
        code: "TAG_SET_MISMATCH",
        expected: expectedPublicTags,
        actual: [...expectedPublicTags, failedRc28.tag]
          .sort((left, right) => left.localeCompare(right, "en")),
      },
      {
        code: "FAILED_RC28_TAG_PUBLISHED",
        tag: failedRc28.tag,
        objectType: "tag",
        objectSha: failedRc28.candidateMirrorTagObject,
      },
    ]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects publication of an immutable failed rc.28 Release", async () => {
  const fixture = await createPublicationFixture((state) => {
    state.failedRc28Release = { id: 428, tag_name: failedRc28.tag };
    state.releases.push(state.failedRc28Release);
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations, [
      {
        code: "RELEASE_SET_MISMATCH",
        expected: expectedPublicTags,
        actual: [...expectedPublicTags, failedRc28.tag]
          .sort((left, right) => left.localeCompare(right, "en")),
      },
      {
        code: "FAILED_RC28_RELEASE_PUBLISHED",
        tag: failedRc28.tag,
        releaseId: 428,
      },
    ]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects publication of the immutable failed rc.29 tag", async () => {
  const unexpectedTagObject = "e".repeat(40);
  const fixture = await createPublicationFixture((state) => {
    state.tagRefs.push({
      ref: `refs/tags/${failedRc29.tag}`,
      object: { type: "tag", sha: unexpectedTagObject },
    });
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations, [
      {
        code: "TAG_SET_MISMATCH",
        expected: expectedPublicTags,
        actual: [...expectedPublicTags, failedRc29.tag]
          .sort((left, right) => left.localeCompare(right, "en")),
      },
      {
        code: "FAILED_RC29_TAG_PUBLISHED",
        tag: failedRc29.tag,
        objectType: "tag",
        objectSha: unexpectedTagObject,
      },
    ]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects publication of an immutable failed rc.29 Release", async () => {
  const fixture = await createPublicationFixture((state) => {
    state.failedRc29Release = { id: 429, tag_name: failedRc29.tag };
    state.releases.push(state.failedRc29Release);
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations, [
      {
        code: "RELEASE_SET_MISMATCH",
        expected: expectedPublicTags,
        actual: [...expectedPublicTags, failedRc29.tag]
          .sort((left, right) => left.localeCompare(right, "en")),
      },
      {
        code: "FAILED_RC29_RELEASE_PUBLISHED",
        tag: failedRc29.tag,
        releaseId: 429,
      },
    ]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects publication of the immutable failed rc.30 tag", async () => {
  const fixture = await createPublicationFixture((state) => {
    state.tagRefs.push({
      ref: `refs/tags/${failedRc30.tag}`,
      object: { type: "tag", sha: failedRc30.candidateMirrorTagObject },
    });
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations, [
      {
        code: "TAG_SET_MISMATCH",
        expected: expectedPublicTags,
        actual: [...expectedPublicTags, failedRc30.tag]
          .sort((left, right) => left.localeCompare(right, "en")),
      },
      {
        code: "FAILED_RC30_TAG_PUBLISHED",
        tag: failedRc30.tag,
        objectType: "tag",
        objectSha: failedRc30.candidateMirrorTagObject,
      },
    ]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects publication of the immutable failed rc.30 Release", async () => {
  const fixture = await createPublicationFixture((state) => {
    state.releases.push({ id: 430, tag_name: failedRc30.tag });
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations, [
      {
        code: "RELEASE_SET_MISMATCH",
        expected: expectedPublicTags,
        actual: [...expectedPublicTags, failedRc30.tag]
          .sort((left, right) => left.localeCompare(right, "en")),
      },
      {
        code: "FAILED_RC30_RELEASE_PUBLISHED",
        tag: failedRc30.tag,
        releaseId: 430,
      },
    ]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects publication of the immutable failed rc.33 tag", async () => {
  const fixture = await createPublicationFixture((state) => {
    state.tagRefs.push({
      ref: `refs/tags/${failedRc33.tag}`,
      object: { type: "tag", sha: failedRc33.candidateMirrorTagObject },
    });
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations, [
      {
        code: "TAG_SET_MISMATCH",
        expected: expectedPublicTags,
        actual: [...expectedPublicTags, failedRc33.tag]
          .sort((left, right) => left.localeCompare(right, "en")),
      },
      {
        code: "FAILED_RC33_TAG_PUBLISHED",
        tag: failedRc33.tag,
        objectType: "tag",
        objectSha: failedRc33.candidateMirrorTagObject,
      },
    ]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects publication of the immutable failed rc.33 Release", async () => {
  const fixture = await createPublicationFixture((state) => {
    state.releases.push({ id: 433, tag_name: failedRc33.tag });
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations, [
      {
        code: "RELEASE_SET_MISMATCH",
        expected: expectedPublicTags,
        actual: [...expectedPublicTags, failedRc33.tag]
          .sort((left, right) => left.localeCompare(right, "en")),
      },
      {
        code: "FAILED_RC33_RELEASE_PUBLISHED",
        tag: failedRc33.tag,
        releaseId: 433,
      },
    ]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects publication of the immutable failed rc.34 tag", async () => {
  const fixture = await createPublicationFixture((state) => {
    state.tagRefs.push({
      ref: `refs/tags/${failedRc34.tag}`,
      object: { type: "tag", sha: failedRc34.candidateMirrorTagObject },
    });
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations, [
      {
        code: "TAG_SET_MISMATCH",
        expected: expectedPublicTags,
        actual: [...expectedPublicTags, failedRc34.tag]
          .sort((left, right) => left.localeCompare(right, "en")),
      },
      {
        code: "FAILED_RC34_TAG_PUBLISHED",
        tag: failedRc34.tag,
        objectType: "tag",
        objectSha: failedRc34.candidateMirrorTagObject,
      },
    ]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects publication of the immutable failed rc.34 Release", async () => {
  const fixture = await createPublicationFixture((state) => {
    state.releases.push({ id: 434, tag_name: failedRc34.tag });
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations, [
      {
        code: "RELEASE_SET_MISMATCH",
        expected: expectedPublicTags,
        actual: [...expectedPublicTags, failedRc34.tag]
          .sort((left, right) => left.localeCompare(right, "en")),
      },
      {
        code: "FAILED_RC34_RELEASE_PUBLISHED",
        tag: failedRc34.tag,
        releaseId: 434,
      },
    ]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects publication of the immutable failed rc.35 tag", async () => {
  const forbiddenTagObject = "5".repeat(40);
  const fixture = await createPublicationFixture((state) => {
    state.tagRefs.push({
      ref: `refs/tags/${failedRc35.tag}`,
      object: { type: "tag", sha: forbiddenTagObject },
    });
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations, [
      {
        code: "TAG_SET_MISMATCH",
        expected: expectedPublicTags,
        actual: [...expectedPublicTags, failedRc35.tag]
          .sort((left, right) => left.localeCompare(right, "en")),
      },
      {
        code: "FAILED_RC35_TAG_PUBLISHED",
        tag: failedRc35.tag,
        objectType: "tag",
        objectSha: forbiddenTagObject,
      },
    ]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects publication of the immutable failed rc.35 Release", async () => {
  const fixture = await createPublicationFixture((state) => {
    state.releases.push({ id: 435, tag_name: failedRc35.tag });
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations, [
      {
        code: "RELEASE_SET_MISMATCH",
        expected: expectedPublicTags,
        actual: [...expectedPublicTags, failedRc35.tag]
          .sort((left, right) => left.localeCompare(right, "en")),
      },
      {
        code: "FAILED_RC35_RELEASE_PUBLISHED",
        tag: failedRc35.tag,
        releaseId: 435,
      },
    ]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects publication of the immutable failed rc.36 tag", async () => {
  const forbiddenTagObject = "6".repeat(40);
  const fixture = await createPublicationFixture((state) => {
    state.tagRefs.push({
      ref: `refs/tags/${failedRc36.tag}`,
      object: { type: "tag", sha: forbiddenTagObject },
    });
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations, [
      {
        code: "TAG_SET_MISMATCH",
        expected: expectedPublicTags,
        actual: [...expectedPublicTags, failedRc36.tag]
          .sort((left, right) => left.localeCompare(right, "en")),
      },
      {
        code: "FAILED_RC36_TAG_PUBLISHED",
        tag: failedRc36.tag,
        objectType: "tag",
        objectSha: forbiddenTagObject,
      },
    ]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects publication of the immutable failed rc.36 Release", async () => {
  const fixture = await createPublicationFixture((state) => {
    state.releases.push({ id: 436, tag_name: failedRc36.tag });
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations, [
      {
        code: "RELEASE_SET_MISMATCH",
        expected: expectedPublicTags,
        actual: [...expectedPublicTags, failedRc36.tag]
          .sort((left, right) => left.localeCompare(right, "en")),
      },
      {
        code: "FAILED_RC36_RELEASE_PUBLISHED",
        tag: failedRc36.tag,
        releaseId: 436,
      },
    ]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects publication of the immutable failed rc.37 tag", async () => {
  const forbiddenTagObject = "7".repeat(40);
  const fixture = await createPublicationFixture((state) => {
    state.tagRefs.push({
      ref: `refs/tags/${failedRc37.tag}`,
      object: { type: "tag", sha: forbiddenTagObject },
    });
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations, [
      {
        code: "TAG_SET_MISMATCH",
        expected: expectedPublicTags,
        actual: [...expectedPublicTags, failedRc37.tag]
          .sort((left, right) => left.localeCompare(right, "en")),
      },
      {
        code: "FAILED_RC37_TAG_PUBLISHED",
        tag: failedRc37.tag,
        objectType: "tag",
        objectSha: forbiddenTagObject,
      },
    ]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects publication of the immutable failed rc.37 Release", async () => {
  const fixture = await createPublicationFixture((state) => {
    state.releases.push({ id: 437, tag_name: failedRc37.tag });
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations, [
      {
        code: "RELEASE_SET_MISMATCH",
        expected: expectedPublicTags,
        actual: [...expectedPublicTags, failedRc37.tag]
          .sort((left, right) => left.localeCompare(right, "en")),
      },
      {
        code: "FAILED_RC37_RELEASE_PUBLISHED",
        tag: failedRc37.tag,
        releaseId: 437,
      },
    ]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects publication of the immutable failed rc.38 tag", async () => {
  const forbiddenTagObject = "8".repeat(40);
  const fixture = await createPublicationFixture((state) => {
    state.tagRefs.push({
      ref: `refs/tags/${failedRc38.tag}`,
      object: { type: "tag", sha: forbiddenTagObject },
    });
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations, [
      {
        code: "TAG_SET_MISMATCH",
        expected: expectedPublicTags,
        actual: [...expectedPublicTags, failedRc38.tag]
          .sort((left, right) => left.localeCompare(right, "en")),
      },
      {
        code: "FAILED_RC38_TAG_PUBLISHED",
        tag: failedRc38.tag,
        objectType: "tag",
        objectSha: forbiddenTagObject,
      },
    ]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects publication of the immutable failed rc.38 Release", async () => {
  const fixture = await createPublicationFixture((state) => {
    state.releases.push({ id: 438, tag_name: failedRc38.tag });
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations, [
      {
        code: "RELEASE_SET_MISMATCH",
        expected: expectedPublicTags,
        actual: [...expectedPublicTags, failedRc38.tag]
          .sort((left, right) => left.localeCompare(right, "en")),
      },
      {
        code: "FAILED_RC38_RELEASE_PUBLISHED",
        tag: failedRc38.tag,
        releaseId: 438,
      },
    ]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects publication of the immutable failed rc.39 tag", async () => {
  const forbiddenTagObject = "9".repeat(40);
  const fixture = await createPublicationFixture((state) => {
    state.tagRefs.push({
      ref: `refs/tags/${failedRc39.tag}`,
      object: { type: "tag", sha: forbiddenTagObject },
    });
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations, [
      {
        code: "TAG_SET_MISMATCH",
        expected: expectedPublicTags,
        actual: [...expectedPublicTags, failedRc39.tag]
          .sort((left, right) => left.localeCompare(right, "en")),
      },
      {
        code: "FAILED_RC39_TAG_PUBLISHED",
        tag: failedRc39.tag,
        objectType: "tag",
        objectSha: forbiddenTagObject,
      },
    ]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects publication of the immutable failed rc.39 Release", async () => {
  const fixture = await createPublicationFixture((state) => {
    state.releases.push({ id: 439, tag_name: failedRc39.tag });
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations, [
      {
        code: "RELEASE_SET_MISMATCH",
        expected: expectedPublicTags,
        actual: [...expectedPublicTags, failedRc39.tag]
          .sort((left, right) => left.localeCompare(right, "en")),
      },
      {
        code: "FAILED_RC39_RELEASE_PUBLISHED",
        tag: failedRc39.tag,
        releaseId: 439,
      },
    ]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects publication of the immutable failed rc.40 tag", async () => {
  const forbiddenTagObject = "8".repeat(40);
  const fixture = await createPublicationFixture((state) => {
    state.tagRefs.push({
      ref: `refs/tags/${failedRc40.tag}`,
      object: { type: "tag", sha: forbiddenTagObject },
    });
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations, [
      {
        code: "TAG_SET_MISMATCH",
        expected: expectedPublicTags,
        actual: [...expectedPublicTags, failedRc40.tag]
          .sort((left, right) => left.localeCompare(right, "en")),
      },
      {
        code: "FAILED_RC40_TAG_PUBLISHED",
        tag: failedRc40.tag,
        objectType: "tag",
        objectSha: forbiddenTagObject,
      },
    ]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects publication of the immutable failed rc.40 Release", async () => {
  const fixture = await createPublicationFixture((state) => {
    state.releases.push({ id: 440, tag_name: failedRc40.tag });
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations, [
      {
        code: "RELEASE_SET_MISMATCH",
        expected: expectedPublicTags,
        actual: [...expectedPublicTags, failedRc40.tag]
          .sort((left, right) => left.localeCompare(right, "en")),
      },
      {
        code: "FAILED_RC40_RELEASE_PUBLISHED",
        tag: failedRc40.tag,
        releaseId: 440,
      },
    ]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects publication of the immutable failed rc.41 tag", async () => {
  const forbiddenTagObject = "9".repeat(40);
  const fixture = await createPublicationFixture((state) => {
    state.tagRefs.push({
      ref: `refs/tags/${failedRc41.tag}`,
      object: { type: "tag", sha: forbiddenTagObject },
    });
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations, [
      {
        code: "TAG_SET_MISMATCH",
        expected: expectedPublicTags,
        actual: [...expectedPublicTags, failedRc41.tag]
          .sort((left, right) => left.localeCompare(right, "en")),
      },
      {
        code: "FAILED_RC41_TAG_PUBLISHED",
        tag: failedRc41.tag,
        objectType: "tag",
        objectSha: forbiddenTagObject,
      },
    ]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects publication of the immutable failed rc.41 Release", async () => {
  const fixture = await createPublicationFixture((state) => {
    state.releases.push({ id: 441, tag_name: failedRc41.tag });
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations, [
      {
        code: "RELEASE_SET_MISMATCH",
        expected: expectedPublicTags,
        actual: [...expectedPublicTags, failedRc41.tag]
          .sort((left, right) => left.localeCompare(right, "en")),
      },
      {
        code: "FAILED_RC41_RELEASE_PUBLISHED",
        tag: failedRc41.tag,
        releaseId: 441,
      },
    ]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects publication of the immutable failed rc.42 tag", async () => {
  const forbiddenTagObject = "8".repeat(40);
  const fixture = await createPublicationFixture((state) => {
    state.tagRefs.push({
      ref: `refs/tags/${failedRc42.tag}`,
      object: { type: "tag", sha: forbiddenTagObject },
    });
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations, [
      {
        code: "TAG_SET_MISMATCH",
        expected: expectedPublicTags,
        actual: [...expectedPublicTags, failedRc42.tag]
          .sort((left, right) => left.localeCompare(right, "en")),
      },
      {
        code: "FAILED_RC42_TAG_PUBLISHED",
        tag: failedRc42.tag,
        objectType: "tag",
        objectSha: forbiddenTagObject,
      },
    ]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects publication of the immutable failed rc.42 Release", async () => {
  const fixture = await createPublicationFixture((state) => {
    state.releases.push({ id: 442, tag_name: failedRc42.tag });
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations, [
      {
        code: "RELEASE_SET_MISMATCH",
        expected: expectedPublicTags,
        actual: [...expectedPublicTags, failedRc42.tag]
          .sort((left, right) => left.localeCompare(right, "en")),
      },
      {
        code: "FAILED_RC42_RELEASE_PUBLISHED",
        tag: failedRc42.tag,
        releaseId: 442,
      },
    ]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects a lightweight rc.43 tag", async () => {
  const fixture = await createPublicationFixture((state) => {
    const ref = state.tagRefs.find(({ ref: name }) => name === `refs/tags/${expectedTag}`);
    ref.object.type = "commit";
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    assert.equal(execution.stderr, "", execution.stderr);
    const report = JSON.parse(execution.stdout);
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "TAG_NOT_ANNOTATED",
      tag: expectedTag,
      actualType: "commit",
    }]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects a current rc.43 annotated tag targeting another commit", async () => {
  const fixture = await createPublicationFixture((state) => {
    state.tagObject.object.sha = frozenRc8.commit;
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations, [{
      code: "TAG_OBJECT_MISMATCH",
      tag: expectedTag,
      expectedCommit: fixture.commit,
      actualCommit: frozenRc8.commit,
    }]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects a recreated rc.43 annotated tag object even when its target is unchanged", async () => {
  const replacementTagObject = "b".repeat(40);
  const fixture = await createPublicationFixture((state) => {
    const ref = state.tagRefs.find(({ ref: name }) => name === `refs/tags/${expectedTag}`);
    ref.object.sha = replacementTagObject;
    state.tagObject.sha = replacementTagObject;
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    assert.equal(execution.stderr, "", execution.stderr);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations, [{
      code: "TAG_OBJECT_IDENTITY_MISMATCH",
      tag: expectedTag,
      expected: fixture.tagObjectSha,
      actual: replacementTagObject,
    }]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects any tag in addition to the frozen releases and current rc.43", async () => {
  const extraTag = "intranet-script-core-0.1.0-rc.3";
  const fixture = await createPublicationFixture((state) => {
    state.tagRefs.push({ ref: `refs/tags/${extraTag}`, object: { type: "tag", sha: "d".repeat(40) } });
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    assert.equal(execution.stderr, "", execution.stderr);
    const report = JSON.parse(execution.stdout);
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "TAG_SET_MISMATCH",
      expected: expectedPublicTags,
      actual: [...expectedPublicTags, extraTag]
        .sort((left, right) => left.localeCompare(right, "en")),
    }]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects any Release in addition to the frozen releases and current rc.43", async () => {
  const extraTag = "intranet-script-core-0.1.0-rc.3";
  const fixture = await createPublicationFixture((state) => {
    state.releases.push({ id: 403, tag_name: extraTag });
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations, [{
      code: "RELEASE_SET_MISMATCH",
      expected: expectedPublicTags,
      actual: [...expectedPublicTags, extraTag]
        .sort((left, right) => left.localeCompare(right, "en")),
    }]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects any public head in addition to main", async () => {
  const fixture = await createPublicationFixture((state) => {
    state.headRefs.push({
      ref: "refs/heads/feature/leak",
      object: { type: "commit", sha: "f".repeat(40) },
    });
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations, [{
      code: "HEAD_SET_MISMATCH",
      expected: ["main"],
      actual: ["feature/leak", "main"],
    }]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects a release that is missing one of the three rc.43 assets", async () => {
  const missingAsset = "intranet-script-core-0.1.0-rc.43.build-receipt.json";
  const fixture = await createPublicationFixture((state) => {
    state.assetBodies.delete(missingAsset);
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    assert.equal(execution.stderr, "", execution.stderr);
    const report = JSON.parse(execution.stdout);
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "REMOTE_ASSET_SET_MISMATCH",
      expected: expectedAssetNames,
      actual: expectedAssetNames.filter((name) => name !== missingAsset),
    }]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects a same-size asset whose downloaded digest drifted", async () => {
  const assetName = "intranet-script-core-0.1.0-rc.43.zip";
  const fixture = await createPublicationFixture((state) => {
    const drifted = Buffer.from(state.assetBodies.get(assetName));
    drifted[0] ^= 1;
    state.assetBodies.set(assetName, drifted);
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    assert.equal(execution.stderr, "", execution.stderr);
    const report = JSON.parse(execution.stdout);
    assert.equal(report.ok, false);
    const asset = report.assets.find(({ name }) => name === assetName);
    assert.equal(asset.localSize, asset.downloadedSize);
    assert.notEqual(asset.localSha256, asset.downloadedSha256);
    assert.deepEqual(report.violations, [{
      code: "ASSET_DIGEST_MISMATCH",
      name: assetName,
      localSha256: asset.localSha256,
      downloadedSha256: asset.downloadedSha256,
    }]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects byte-identical plain text masquerading as the rc.43 ZIP", async () => {
  const assetName = "intranet-script-core-0.1.0-rc.43.zip";
  const fixture = await createPublicationFixture();
  try {
    const fakeZip = Buffer.from(fixture.state.assetBodies.get(assetName));
    fakeZip[0] ^= 1;
    fixture.state.assetBodies.set(assetName, fakeZip);
    await fs.writeFile(path.join(fixture.assetsRoot, assetName), fakeZip);

    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations, [{
      code: "RELEASE_ASSET_VERIFICATION_FAILED",
      verificationCode: "ARCHIVE_FORMAT_INVALID",
    }]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects a byte-identical checksum sidecar that does not bind the rc.43 ZIP", async () => {
  const assetName = `${expectedTag}.zip.sha256`;
  const fixture = await createPublicationFixture();
  try {
    const driftedSidecar = Buffer.from(fixture.state.assetBodies.get(assetName));
    driftedSidecar[0] = driftedSidecar[0] === 0x30 ? 0x31 : 0x30;
    await replacePublishedAsset(fixture, assetName, driftedSidecar);

    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    assert.deepEqual(JSON.parse(execution.stdout).violations, [{
      code: "RELEASE_ASSET_VERIFICATION_FAILED",
      verificationCode: "RELEASE_CHECKSUM_DRIFT",
    }]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects a byte-identical minimal JSON file masquerading as the rc.43 build receipt", async () => {
  const assetName = `${expectedTag}.build-receipt.json`;
  const fixture = await createPublicationFixture();
  try {
    const minimalReceipt = Buffer.from('{"schemaVersion":1,"version":"0.1.0-rc.43"}\n', "utf8");
    await replacePublishedAsset(fixture, assetName, minimalReceipt);

    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    assert.deepEqual(JSON.parse(execution.stdout).violations, [{
      code: "RELEASE_ASSET_VERIFICATION_FAILED",
      verificationCode: "RELEASE_RECEIPT_INVALID",
    }]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects release-digest drift in an otherwise complete rc.43 receipt", async () => {
  const assetName = `${expectedTag}.build-receipt.json`;
  const fixture = await createPublicationFixture();
  try {
    const receipt = JSON.parse(fixture.state.assetBodies.get(assetName).toString("utf8"));
    receipt.releaseDigest = receipt.releaseDigest.startsWith("0")
      ? `1${receipt.releaseDigest.slice(1)}`
      : `0${receipt.releaseDigest.slice(1)}`;
    await replacePublishedAsset(
      fixture,
      assetName,
      Buffer.from(`${JSON.stringify(receipt, null, 2)}\n`, "utf8"),
    );

    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    assert.deepEqual(JSON.parse(execution.stdout).violations, [{
      code: "RELEASE_ASSET_VERIFICATION_FAILED",
      verificationCode: "RELEASE_RECEIPT_DRIFT",
    }]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects a valid rc.43 artifact set bound to a different source commit", async () => {
  const fixture = await createPublicationFixture();
  const driftedCommit = "a".repeat(40);
  try {
    await rewriteReleaseSourceIdentity(fixture, {
      commit: driftedCommit,
      tagObject: fixture.tagObjectSha,
    });

    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.equal(report.releaseArtifact.contractVerified, true);
    assert.equal(report.releaseArtifact.sourceBindingVerified, false);
    assert.equal(report.releaseArtifact.verified, false);
    assert.deepEqual(report.violations, [{
      code: "RELEASE_ASSET_SOURCE_BINDING_MISMATCH",
      expected: {
        product: { id: "intranet-script-core", version: "0.1.0-rc.43" },
        commit: fixture.commit,
        tag: { name: expectedTag, objectId: fixture.tagObjectSha, targetCommit: fixture.commit },
      },
      actual: {
        product: { id: "intranet-script-core", version: "0.1.0-rc.43" },
        commit: driftedCommit,
        tag: { name: expectedTag, objectId: fixture.tagObjectSha, targetCommit: driftedCommit },
      },
    }]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects a valid rc.43 artifact set bound to a different annotated tag object", async () => {
  const fixture = await createPublicationFixture();
  const driftedTagObject = "b".repeat(40);
  try {
    await rewriteReleaseSourceIdentity(fixture, {
      commit: fixture.commit,
      tagObject: driftedTagObject,
    });

    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.equal(report.releaseArtifact.contractVerified, true);
    assert.equal(report.releaseArtifact.sourceBindingVerified, false);
    assert.deepEqual(report.violations, [{
      code: "RELEASE_ASSET_SOURCE_BINDING_MISMATCH",
      expected: {
        product: { id: "intranet-script-core", version: "0.1.0-rc.43" },
        commit: fixture.commit,
        tag: { name: expectedTag, objectId: fixture.tagObjectSha, targetCommit: fixture.commit },
      },
      actual: {
        product: { id: "intranet-script-core", version: "0.1.0-rc.43" },
        commit: fixture.commit,
        tag: { name: expectedTag, objectId: driftedTagObject, targetCommit: fixture.commit },
      },
    }]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects a recursive tree not bound to the exact commit object", async () => {
  const fixture = await createPublicationFixture((state) => {
    state.tree.sha = "e".repeat(40);
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    assert.equal(execution.stderr, "", execution.stderr);
    const report = JSON.parse(execution.stdout);
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "REMOTE_TREE_OBJECT_MISMATCH",
      expected: report.tree.commitTreeSha,
      actual: "e".repeat(40),
    }]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects unknown CLI arguments before making an HTTP request", async () => {
  const fixture = await createPublicationFixture();
  try {
    const execution = await runVerifier(fixture, ["--unexpected", "value"]);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    assert.equal(execution.stderr, "", execution.stderr);
    assert.deepEqual(JSON.parse(execution.stdout), {
      schemaVersion: 1,
      verifier: "intranet-github-publication-test-evaluation",
      apiOrigin: "https://api.github.com",
      repositoryIdentity: repository,
      ok: false,
      violations: [{ code: "UNKNOWN_ARGUMENT", argument: "--unexpected" }],
      verificationMode: "injected-test",
      publicationVerdict: "NOT_ISSUED",
    });
    assert.deepEqual(fixture.requests, []);
  } finally {
    await fixture.close();
  }
});

test("the production publication CLI rejects an alternate API origin before making any request", async () => {
  const fixture = await createPublicationFixture();
  try {
    const execution = await runProductionCli(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    assert.equal(execution.stderr, "", execution.stderr);
    assert.deepEqual(JSON.parse(execution.stdout), {
      schemaVersion: 1,
      verifier: "intranet-github-publication",
      apiOrigin: "https://api.github.com",
      repositoryIdentity: repository,
      ok: false,
      violations: [{ code: "UNKNOWN_ARGUMENT", argument: "--api-base" }],
      verificationMode: "canonical-production",
      publicationVerdict: "FAIL",
    });
    assert.deepEqual(fixture.requests, []);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects a different repository identity before making any request", async () => {
  const fixture = await createPublicationFixture();
  try {
    const execution = await runVerifier(fixture, [], "attacker/intranet-script-core");
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    assert.equal(execution.stderr, "", execution.stderr);
    const report = JSON.parse(execution.stdout);
    assert.equal(report.apiOrigin, "https://api.github.com");
    assert.equal(report.repositoryIdentity, repository);
    assert.deepEqual(report.violations, [{
      code: "REPOSITORY_ARGUMENT_MISMATCH",
      argument: "--repository",
      expected: repository,
      actual: "attacker/intranet-script-core",
    }]);
    assert.deepEqual(fixture.requests, []);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects an API redirect without following it", async () => {
  const fixture = await createPublicationFixture((state) => {
    state.repositoryRedirect = "/redirected-repository";
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    assert.equal(execution.stderr, "", execution.stderr);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.violations, [{
      code: "VERIFICATION_ERROR",
      message: "GitHub API redirect rejected",
    }]);
    assert.ok(fixture.requests.includes(`GET /repos/${repository}`));
    assert.equal(fixture.requests.includes("GET /redirected-repository"), false);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier ignores untrusted browser download URLs and requests assets by canonical API identity", async () => {
  const fixture = await createPublicationFixture((state) => {
    state.rejectNoncanonicalFetch = true;
    for (const release of [state.frozenRc4Release, state.frozenRc7Release, state.frozenRc8Release]) {
      for (const asset of release.assets) {
        asset.browser_download_url = `https://attacker.invalid/${encodeURIComponent(asset.name)}`;
      }
    }
  });
  try {
    for (const asset of fixture.state.release.assets) {
      asset.browser_download_url = `https://attacker.invalid/${encodeURIComponent(asset.name)}`;
    }
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 0, `${execution.stdout}\n${execution.stderr}`);
    assert.equal(execution.stderr, "", execution.stderr);
    assert.equal(JSON.parse(execution.stdout).ok, true);
    assert.ok(fixture.state.requestedUrls.length > 0);
    assert.ok(fixture.state.requestedUrls.every((url) => new URL(url).origin === "https://api.github.com"));
  } finally {
    await fixture.close();
  }
});

test("the publication verifier follows one explicit HTTPS GitHub release-asset CDN hop", async () => {
  const fixture = await createPublicationFixture((state) => {
    state.assetRedirectOrigin = "https://release-assets.githubusercontent.com";
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 0, `${execution.stdout}\n${execution.stderr}`);
    assert.equal(execution.stderr, "", execution.stderr);
    assert.equal(JSON.parse(execution.stdout).ok, true);
    assert.ok(fixture.state.requestedUrls.some(
      (url) => new URL(url).origin === "https://release-assets.githubusercontent.com",
    ));
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects an untrusted release-asset redirect before a second request", async () => {
  const fixture = await createPublicationFixture((state) => {
    state.assetRedirectOrigin = "https://attacker.invalid";
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    assert.equal(execution.stderr, "", execution.stderr);
    assert.deepEqual(JSON.parse(execution.stdout).violations, [{
      code: "VERIFICATION_ERROR",
      message: "GitHub release asset redirect rejected",
    }]);
    assert.equal(fixture.state.requestedUrls.some(
      (url) => new URL(url).origin === "https://attacker.invalid",
    ), false);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects a second release-asset redirect without a third request", async () => {
  const fixture = await createPublicationFixture((state) => {
    state.assetRedirectOrigin = "https://release-assets.githubusercontent.com";
    state.assetSecondRedirectOrigin = "https://attacker.invalid";
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    assert.equal(execution.stderr, "", execution.stderr);
    assert.deepEqual(JSON.parse(execution.stdout).violations, [{
      code: "VERIFICATION_ERROR",
      message: "GitHub release asset redirect rejected",
    }]);
    assert.equal(fixture.state.requestedUrls.some(
      (url) => new URL(url).origin === "https://attacker.invalid",
    ), false);
    assert.equal(fixture.requests.some((request) => request.includes("/second-release-asset-hop/")), false);
  } finally {
    await fixture.close();
  }
});
