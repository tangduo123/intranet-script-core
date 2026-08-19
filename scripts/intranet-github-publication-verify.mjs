#!/usr/bin/env node

import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { verifyReleaseArtifacts } from "./intranet-release-cli.mjs";

const EXPECTED_DESCRIPTION = "Turn a test case into a Playwright script with OpenCode.";
const EXPECTED_TAG = "intranet-script-core-0.1.0-rc.43";
const EXPECTED_RELEASE_NAME = "intranet-script-core 0.1.0-rc.43";
const EXPECTED_RELEASE_TARGET = "main";
const CANONICAL_GITHUB_API_ORIGIN = "https://api.github.com";
const EXPECTED_REPOSITORY = "tangduo123/intranet-script-core";
const FROZEN_RC4 = Object.freeze({
  commit: "eb7c9965947a789f1893c9cef39d34ace3256792",
  tag: "intranet-script-core-0.1.0-rc.4",
  tagObject: "d26e41a66313ccaba65b011a650597fb1fcb9e38",
  tree: "e63a7c39e68c4fa42c1f7358873b0097c5eb299d",
});
const FROZEN_RC5 = Object.freeze({
  commit: "ee16f4d379e439f75633f1f5f7b8c0205e60d025",
  tag: "intranet-script-core-0.1.0-rc.5",
  tree: "50d8f43e3a60cfe7d8fd7a4f24fa341c3ee12940",
});
const FROZEN_RC6 = Object.freeze({
  commit: "00eb67d62263348ac825caa285067fac7922ace5",
  tag: "intranet-script-core-0.1.0-rc.6",
  tree: "3b1285464205f56bfc1f98176c150aea131591a2",
});
const FROZEN_RC7 = Object.freeze({
  commit: "6492d7386e31e956b2ba031d80e911464d847e52",
  tag: "intranet-script-core-0.1.0-rc.7",
  tagObject: "622f6a663d1e5d1ce08077810ce94cb2edc5f80b",
  tree: "244bf39d1effe13e34a5a3ef8aa3cc9dca36bcf7",
});
const FROZEN_RC8 = Object.freeze({
  commit: "d9f0fecc5244d8738b773212f953f1a0992a6938",
  tag: "intranet-script-core-0.1.0-rc.8",
  tagObject: "d77cc75cf51f6e479430df7ea0b9caebefa85736",
  tree: "08cf2a38b6b8480a4caeec8a74c423fdb4eeedbf",
});
const FAILED_RC9 = Object.freeze({
  commit: "526ed145314c3261e7876567c06b3c90de5afead",
  tag: "intranet-script-core-0.1.0-rc.9",
  tagObject: "311d214bd65ed194880630bfff39a458ae7f095f",
  tree: "134d83408fd263d8e0adf2d129ce173cfb42cb12",
});
const FAILED_RC10 = Object.freeze({
  commit: "2c1965768958b2f8b4a78656f8096e49e1259c01",
  tag: "intranet-script-core-0.1.0-rc.10",
  tagObject: "b7db19306174ecd41f4907f680acbacfb2ed89c0",
  tree: "882b7e4e5a4f06d1a0cce9cc0bab6807d88cba03",
});
const FAILED_RC11 = Object.freeze({
  commit: "4e21ae65318d9e9695a68b9aa6efec3616cad8af",
  tag: "intranet-script-core-0.1.0-rc.11",
  tagObject: "46dc6cd6f69e8e7f89be265526022e9adaea979e",
  tree: "09efe6ea3b5d7cc72592460a7e6eb41670ddc861",
});
const FAILED_RC12 = Object.freeze({
  commit: "cf3202aadc3226d9f6d09e807c541b9c6fbf1119",
  tag: "intranet-script-core-0.1.0-rc.12",
  candidateMirrorTagObject: "9d8711fb859e06e41f28f309516adfe60f674d50",
  tree: "19eafc1bafe2130c2465f9731865109cf1d5d857",
});
const FAILED_RC13 = Object.freeze({
  commit: "f90958016e2e8c9da7b88843ba9ec2ea911aaa62",
  tag: "intranet-script-core-0.1.0-rc.13",
  candidateMirrorTagObject: "885d9c1e81f9517e68ed47efd48de8b8902af71a",
  tree: "6c54ae04f53377dd36dadbfa16e998ed463114aa",
});
const FROZEN_RC14 = Object.freeze({
  commit: "969a6cf3d62d9d70d759511964099a607b788fc0",
  parent: FAILED_RC13.commit,
  tag: "intranet-script-core-0.1.0-rc.14",
  tagObject: "57914213f0891869bc89b00d89638dc02bb84317",
  tree: "669621e38ba255fe13c29ec699c1f674432d05cc",
});
const FROZEN_RC15 = Object.freeze({
  commit: "fb53468ece6419d9fca6aaac06a909b536800105",
  parent: FROZEN_RC14.commit,
  tag: "intranet-script-core-0.1.0-rc.15",
  tagObject: "5ebb95f9faf5bc42841795d6aa9451de09a47896",
  tree: "af7c57743e8323764f198899bed41666c47f33a5",
});
const FROZEN_RC16 = Object.freeze({
  commit: "93517497e2964be85d3493c66235d2e64850b9a2",
  parent: FROZEN_RC15.commit,
  tag: "intranet-script-core-0.1.0-rc.16",
  tagObject: "664fed989b66b782ceef741b44459848a320724b",
  tree: "b8153a4694ad8bc01380df9b96720ee78305857b",
});
const FROZEN_RC17 = Object.freeze({
  commit: "823bb55b28c8dae455eb3738e91ecc139fd499d9",
  parent: FROZEN_RC16.commit,
  tag: "intranet-script-core-0.1.0-rc.17",
  tagObject: "cd42fb4b3af79a0434ba37c7874be9daaf9f31cd",
  tree: "7936256ab41d38d7cb20e023ab4be118f9924873",
});
const FROZEN_RC18 = Object.freeze({
  commit: "5cfcc53d218fcbf7d61a4af8c63cefed11012394",
  parent: FROZEN_RC17.commit,
  tag: "intranet-script-core-0.1.0-rc.18",
  tagObject: "c35f274cb64c2619c5ecb801e133d47f4330b25b",
  tree: "12e7b96052c563a32d45a004b51cb3350a84248d",
});
const FAILED_RC20 = Object.freeze({
  commit: "2cdf0206d29122b1eccf6b54d1f30d7b378b92b8",
  parent: FROZEN_RC18.commit,
  tag: "intranet-script-core-0.1.0-rc.20",
  candidateMirrorTagObject: "cc2ff0db51e2337644dc19ddbfa0c3769dd0fdce",
  tree: "7ff80fd69df90d129e86b8042ba431d74ccb3a00",
});
const FROZEN_RC21 = Object.freeze({
  commit: "25228c1375cb818a5c27a76306c5a0826bf4928d",
  parent: FAILED_RC20.commit,
  tag: "intranet-script-core-0.1.0-rc.21",
  tagObject: "3644ac34e934d6e7d34053e59d9bba5bb876aeb0",
  tree: "21dc4c58a568e2220a823e9a0f3597216e07d72e",
});
const FROZEN_RC22 = Object.freeze({
  commit: "7609627ee01c675e66c479915a8aae4ff7a66dad",
  parent: FROZEN_RC21.commit,
  tag: "intranet-script-core-0.1.0-rc.22",
  tagObject: "5f28ce8efe09a4958e7c4d54f33d1e82084004e5",
  tree: "8d0687c0683c11ba288410d1a12d4b6b3d4ff474",
});
const FROZEN_RC23 = Object.freeze({
  commit: "4d8a5c52cf86347ced4bb402a6b81056f7939abb",
  parent: FROZEN_RC22.commit,
  tag: "intranet-script-core-0.1.0-rc.23",
  tagObject: "2a79d5c79ba065ac605e36ee32bed688e8947f25",
  tree: "920a1a1122f5bb3997b4571f79b34933bad00fa4",
});
const FAILED_RC24 = Object.freeze({
  commit: "3ced4b16e6bd4c160b15491679ae0c934612b8b8",
  parent: FROZEN_RC23.commit,
  tag: "intranet-script-core-0.1.0-rc.24",
  tree: "fa265f7a36ad88bc0626d46bae73b09b7160bf72",
});
const FROZEN_RC25 = Object.freeze({
  commit: "04912110a77752bdcaf5a72e0f8da641e1a7481a",
  parent: FAILED_RC24.commit,
  tag: "intranet-script-core-0.1.0-rc.25",
  tagObject: "edced85a7ad467bb7d514e5a39f021da2fd6f489",
  tree: "6fda1e4c018ea9c0e06fce558043e31561569a05",
});
const FROZEN_RC26 = Object.freeze({
  commit: "d00c5af0ae833975abe5c7f79951a95b4c2abcdd",
  parent: FROZEN_RC25.commit,
  tag: "intranet-script-core-0.1.0-rc.26",
  tagObject: "adb03a05a0c41532245ba04c16e26ae8ffa0c2c1",
  tree: "e52660f5b7b92fc7a4667fbb2b63a47c04964ae3",
});
const FROZEN_RC27 = Object.freeze({
  commit: "ed0594b6a8b08abb75a2d9b851f87842d720365d",
  parent: FROZEN_RC26.commit,
  tag: "intranet-script-core-0.1.0-rc.27",
  tagObject: "6c7ee3ff4b6bf597dacc2e7586ef0dfbc0e11c3d",
  tree: "48bb135cc57b4874ce70109ed3a886ca4528ee3f",
});
const FAILED_RC28 = Object.freeze({
  archiveSha256: "a7c33c08fdb87966fa47163633e97bdefdc6fb2c3fee808939c48fab8392fafc",
  archiveSize: 397072262,
  buildReceiptSha256: "c193e34cff32633b21caf0fc8fc6f8e9cd4f56a03d863028a960911518ed84cb",
  candidateMirrorTagObject: "4b78795122c32e5620bdce30ce2f7bbc3edec611",
  checksumSha256: "1824aa12459815e63bb958c64990b498f487740810e7aac83945755f03204c53",
  commit: "90efccc28a5ade03fcda9691e625c81df29ca0c2",
  parent: FROZEN_RC27.commit,
  releaseDigest: "3f95dc63da72ba5bb4ae1ada66c41c034913a74a315c7e3f5fc4f3c8a965e886",
  tag: "intranet-script-core-0.1.0-rc.28",
  tree: "078de194b8d9864da91a1b271a947cf3e0532b85",
});
const FAILED_RC29 = Object.freeze({
  commit: "705bd35e44fdb9a0a7d00c62249472fc91fe2535",
  parent: FAILED_RC28.commit,
  tag: "intranet-script-core-0.1.0-rc.29",
  tree: "41f8516e02e1bad643d8b8fc2df74884369a1a13",
});
const FAILED_RC30 = Object.freeze({
  archiveSha256: "ae378a5bb0acd5edf6257233e36f7817a2b8ff25f2518689836b76ed57476200",
  archiveSize: 397072262,
  buildReceiptSha256: "f391f9026f88d79c5379ecfa9668be3bcaccc178d758df0d35b3f7624ad15369",
  candidateMirrorTagObject: "6ff387d546b8131ae93be6ca79a5946b650b6068",
  checksumSha256: "fb6476b54f1b60e4118afbcc5e5578cae786c7e0115b5ba46fd4a3ed3ab4539c",
  commit: "69b16d9bb80c3291c48199d9d5c4359f6f4ee37d",
  commitCount: 26,
  parent: FAILED_RC29.commit,
  releaseDigest: "4bb4771ebc7c077d360eb13e5a175e84c000419c34e8499be9122dbdf58da066",
  tag: "intranet-script-core-0.1.0-rc.30",
  tree: "f9b2b51b510738f3493d1754e78273316d1707e9",
});
const FROZEN_RC31 = Object.freeze({
  commit: "dffc954474db4ec050760b83a2a990a93d5149a9",
  commitCount: 27,
  parent: FAILED_RC30.commit,
  tag: "intranet-script-core-0.1.0-rc.31",
  tagObject: "668018a6f80ee676f8580d6217a5dd45430474a4",
  tree: "feee2f57754fa2a6664c91b041d881fd0acd3f13",
});
const FROZEN_RC32 = Object.freeze({
  commit: "205a085568c511e3d127b84a3e9ed110d4bc925e",
  commitCount: 28,
  parent: FROZEN_RC31.commit,
  tag: "intranet-script-core-0.1.0-rc.32",
  tagObject: "f2775946490380c5252cbd362d5350f56b2c70cb",
  tree: "0fd0a0fe8c7650d6a761472d429e8cd0b46a4b51",
});
const FAILED_RC33 = Object.freeze({
  candidateMirrorTagObject: "728362710b3b580e3ec80b6a67b1825cd3ce78bc",
  commit: "773b6c730a6a98f2eef5e9b41ad2947c6c9f17b6",
  commitCount: 29,
  parent: FROZEN_RC32.commit,
  tag: "intranet-script-core-0.1.0-rc.33",
  tree: "e5763992f85a7399f82505fa3afaabdf88ce4ae2",
});
const FAILED_RC34 = Object.freeze({
  candidateMirrorTagObject: "9475247804a232d4f7e5867f8cd01a2d77ef8a25",
  commit: "c429bf69ea24a3a5325789701fca52faae9b0568",
  commitCount: 30,
  parent: FAILED_RC33.commit,
  tag: "intranet-script-core-0.1.0-rc.34",
  tree: "49f81200864566686f01abf9a209671483aeff51",
});
const FAILED_RC35 = Object.freeze({
  commit: "08d4ca928d4eec5e96506cdaf726c64f14837924",
  commitCount: 31,
  parent: FAILED_RC34.commit,
  tag: "intranet-script-core-0.1.0-rc.35",
  tree: "b2d7f3c2a5fe53bc69c56ed7d3eee1f17b85ef55",
});
const FAILED_RC36 = Object.freeze({
  commit: "d22ac9fdce1144f8b67bfee3b365559ee92f5b9b",
  commitCount: 32,
  parent: FAILED_RC35.commit,
  tag: "intranet-script-core-0.1.0-rc.36",
  tree: "748bd9a1df0c92e70a59c3bf2d898ac98121e578",
});
const FAILED_RC37 = Object.freeze({
  commit: "6e092da2ab2c27ffc0153e47c9f4d14bf7bf66ec",
  commitCount: 33,
  parent: FAILED_RC36.commit,
  tag: "intranet-script-core-0.1.0-rc.37",
  tree: "1fab8a7b5b6e355ee0bb72b6490e864b4fdc1267",
});
const FAILED_RC38 = Object.freeze({
  commit: "f9a79c6dfe4d914ad9bb849bb923f91d2caa800d",
  commitCount: 34,
  parent: FAILED_RC37.commit,
  tag: "intranet-script-core-0.1.0-rc.38",
  tree: "347164fd98766ba32fb229fb155e7881b2e9546c",
});
const FAILED_RC39 = Object.freeze({
  commit: "04082eb7ad7b0488fd814e13daaacfc66babe713",
  commitCount: 35,
  parent: FAILED_RC38.commit,
  tag: "intranet-script-core-0.1.0-rc.39",
  tree: "388a7e6e3e9fe467355e0fbef64290a6185fc20a",
});
const FAILED_RC40 = Object.freeze({
  commit: "1a3a670ba0a2663116f933b1731e7a391d60c139",
  commitCount: 36,
  parent: FAILED_RC39.commit,
  tag: "intranet-script-core-0.1.0-rc.40",
  tree: "036367028847ab8a1819f0534898deaf276c1c4a",
});
const FAILED_RC41 = Object.freeze({
  commit: "51e31037a997df6ff50cfca015234c384e4ba23f",
  commitCount: 37,
  parent: FAILED_RC40.commit,
  tag: "intranet-script-core-0.1.0-rc.41",
  tree: "ca19c37ae99dfd53d6a648bc161202d8a5a2708d",
});
const FAILED_RC42 = Object.freeze({
  commit: "e95fd44c8706a4a774986ddffe007ee600d85a44",
  commitCount: 38,
  parent: FAILED_RC41.commit,
  tag: "intranet-script-core-0.1.0-rc.42",
  tree: "b35baf0917bbcae065e48ef89e1b62aaee5e9228",
});
const FAILED_RC20_R3_EVIDENCE = Object.freeze({
  commit: "c90a902e3071db4058f5c2c0794ca895af96a564",
  parent: FROZEN_RC18.commit,
  tag: FAILED_RC20.tag,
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
const FROZEN_RC4_PUBLICATION = Object.freeze({
  id: 363705657,
  bodySha256: "e3482f7fa44a10b0dfb2d76362fb9dc4530ca712bdb31eb495b495b4551fb86f",
  createdAt: "2026-08-02T04:51:20Z",
  name: "intranet-script-core 0.1.0-rc.4",
  publishedAt: "2026-08-02T05:22:05Z",
  releaseDigest: "df11b4a54fc4f896b35d04f6182dd76e83ba28d77faaeb08f9dc3bbb8073b72b",
  targetCommitish: FROZEN_RC4.commit,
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
const FROZEN_RC7_PUBLICATION = Object.freeze({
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
const FROZEN_RC8_PUBLICATION = Object.freeze({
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
const FROZEN_RC14_PUBLICATION = Object.freeze({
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
const FROZEN_RC15_PUBLICATION = Object.freeze({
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
const FROZEN_RC16_PUBLICATION = Object.freeze({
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
const FROZEN_RC17_PUBLICATION = Object.freeze({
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
const FROZEN_RC18_PUBLICATION = Object.freeze({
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
const FROZEN_RC21_PUBLICATION = Object.freeze({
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
const FROZEN_RC22_PUBLICATION = Object.freeze({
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
const FROZEN_RC23_PUBLICATION = Object.freeze({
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
const FROZEN_RC25_PUBLICATION = Object.freeze({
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
const FROZEN_RC26_PUBLICATION = Object.freeze({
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
const FROZEN_RC27_PUBLICATION = Object.freeze({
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
const FROZEN_RC31_PUBLICATION = Object.freeze({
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
const FROZEN_RC32_PUBLICATION = Object.freeze({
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
const REQUIRED_ARGUMENTS = [
  "--repository",
  "--expected-commit",
  "--expected-tag",
  "--release-notes",
  "--assets-directory",
  "--local-root",
];
const KNOWN_ARGUMENTS = new Set(REQUIRED_ARGUMENTS);
const withdrawnHostName = ["co", "dex"].join("");
const withdrawnTrackerName = ["ji", "ra"].join("");
const FORBIDDEN_ROOTS = new Set([
  ".agents",
  ".claude",
  `.${withdrawnHostName}`,
  ".mcp.json",
  "claude.md",
  "data",
  "legacy",
  `mock-${withdrawnTrackerName}`,
  "specs",
  "test-data",
  "tests",
]);
const FORBIDDEN_PATH_FRAGMENTS = ["at" + "lassian", "claude", withdrawnHostName, withdrawnTrackerName, "j" + "ql"];

function sha256(value) {
  return createHash("sha256").update(value).digest("hex");
}

function normalizeLf(value) {
  return value.replace(/\r\n?/gu, "\n");
}

function asciiReplacementBytes(value) {
  const bytes = Buffer.alloc(value.length);
  for (let index = 0; index < value.length; index += 1) {
    const codeUnit = value.charCodeAt(index);
    bytes[index] = codeUnit <= 0x7f ? codeUnit : 0x3f;
  }
  return bytes;
}

function resolveGitHubToken(environment) {
  for (const name of ["GH_TOKEN", "GITHUB_TOKEN"]) {
    const value = environment?.[name];
    if (typeof value !== "string" || value.length === 0) continue;
    if (!/^[\x21-\x7e]+$/u.test(value)) {
      throw new Error("GitHub token environment value rejected");
    }
    return value;
  }
  return "";
}

function githubApiHeaders(accept, token) {
  return {
    accept,
    ...(token ? { authorization: `Bearer ${token}` } : {}),
    "user-agent": "intranet-script-core-publication-verifier",
    "x-github-api-version": "2022-11-28",
  };
}

class PolicyRejection extends Error {
  constructor(violations) {
    super("publication verification argument policy rejected");
    this.violations = violations;
  }
}

class GitHubRateLimitError extends Error {
  constructor(status) {
    super("GitHub API rate limit exceeded");
    this.status = status;
  }
}

function throwIfGitHubApiRateLimited(response) {
  const remaining = response?.headers?.get?.("x-ratelimit-remaining") ?? null;
  if (response?.status === 429 || (response?.status === 403 && remaining === "0")) {
    throw new GitHubRateLimitError(response.status);
  }
}

function parseOptions(argv) {
  const options = new Map();
  const violations = [];
  for (let index = 0; index < argv.length; index += 2) {
    const argument = argv[index];
    if (!KNOWN_ARGUMENTS.has(argument)) {
      violations.push({ code: "UNKNOWN_ARGUMENT", argument: String(argument) });
      continue;
    }
    if (options.has(argument)) {
      violations.push({ code: "DUPLICATE_ARGUMENT", argument });
      continue;
    }
    const value = argv[index + 1];
    if (typeof value !== "string" || value.length === 0) {
      violations.push({ code: "ARGUMENT_VALUE_MISSING", argument });
      continue;
    }
    options.set(argument, value);
  }
  for (const argument of REQUIRED_ARGUMENTS) {
    if (!options.has(argument) && !violations.some((violation) => violation.argument === argument)) {
      violations.push({ code: "REQUIRED_ARGUMENT_MISSING", argument });
    }
  }
  const repositoryName = options.get("--repository") ?? "";
  if (repositoryName && !/^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?\/[a-z0-9_.-]+$/iu.test(repositoryName)) {
    violations.push({ code: "REPOSITORY_ARGUMENT_INVALID", argument: "--repository" });
  } else if (repositoryName && repositoryName !== EXPECTED_REPOSITORY) {
    violations.push({
      code: "REPOSITORY_ARGUMENT_MISMATCH",
      argument: "--repository",
      expected: EXPECTED_REPOSITORY,
      actual: repositoryName,
    });
  }
  const expectedCommit = options.get("--expected-commit") ?? "";
  if (expectedCommit && !/^[0-9a-f]{40}$/iu.test(expectedCommit)) {
    violations.push({ code: "COMMIT_ARGUMENT_INVALID", argument: "--expected-commit" });
  }
  const expectedTag = options.get("--expected-tag") ?? "";
  if (expectedTag && expectedTag !== EXPECTED_TAG) {
    violations.push({ code: "TAG_ARGUMENT_INVALID", argument: "--expected-tag", expected: EXPECTED_TAG });
  }
  if (violations.length > 0) throw new PolicyRejection(violations);
  return options;
}

function git(root, args) {
  const execution = spawnSync("git", ["-C", root, ...args], {
    encoding: "utf8",
    windowsHide: true,
  });
  if (execution.error) throw execution.error;
  if (execution.status !== 0) {
    throw new Error(execution.stderr.trim() || `git ${args.join(" ")} exited ${execution.status}`);
  }
  return execution.stdout;
}

function gitBytes(root, args) {
  const execution = spawnSync("git", ["-C", root, ...args], {
    windowsHide: true,
  });
  if (execution.error) throw execution.error;
  if (execution.status !== 0) throw new Error(`git ${args[0] ?? "command"} failed`);
  return Buffer.from(execution.stdout);
}

function localBlobs(root, revision = "HEAD") {
  return git(root, ["ls-tree", "-r", "-z", revision])
    .split("\0")
    .filter(Boolean)
    .map((record) => {
      const tab = record.indexOf("\t");
      const [mode, type, objectSha] = record.slice(0, tab).split(" ");
      return { mode, type, sha: objectSha, path: record.slice(tab + 1) };
    })
    .filter(({ type }) => type === "blob")
    .sort((left, right) => left.path.localeCompare(right.path, "en"));
}

function forbiddenPathReason(treePath) {
  const normalized = treePath.normalize("NFKC").toLowerCase();
  const segments = normalized.split("/");
  if (
    normalized.startsWith("/")
    || normalized.includes("\\")
    || segments.some((segment) => segment === "" || segment === "." || segment === "..")
  ) return "invalid-path";
  if (FORBIDDEN_ROOTS.has(segments[0])) return "forbidden-root";
  if (FORBIDDEN_PATH_FRAGMENTS.some((fragment) => normalized.includes(fragment))) {
    return "host-or-mother-repository-name";
  }
  return "";
}

function apiUrl(pathname, search = "") {
  if (typeof pathname !== "string" || !pathname.startsWith("/") || pathname.startsWith("//")) {
    throw new Error("GitHub API path rejected");
  }
  const url = new URL(pathname, `${CANONICAL_GITHUB_API_ORIGIN}/`);
  url.search = search;
  assertCanonicalApiUrl(url);
  return url;
}

function assertCanonicalApiUrl(value) {
  const url = value instanceof URL ? value : new URL(value);
  if (
    url.origin !== CANONICAL_GITHUB_API_ORIGIN
    || url.username
    || url.password
    || url.hash
  ) {
    throw new Error("GitHub API origin rejected");
  }
  return url;
}

class CanonicalApiTransportError extends Error {}

async function fetchCanonicalApi(fetchImpl, url, init) {
  const canonicalUrl = assertCanonicalApiUrl(url);
  if (typeof fetchImpl !== "function") throw new CanonicalApiTransportError();
  let response;
  try {
    response = await fetchImpl(canonicalUrl, { ...init, redirect: "manual" });
  } catch {
    throw new CanonicalApiTransportError();
  }
  if ((response.status >= 300 && response.status < 400) || response.redirected === true) {
    throw new Error("GitHub API redirect rejected");
  }
  return response;
}

async function fetchJson(fetchImpl, url, token) {
  let response;
  try {
    response = await fetchCanonicalApi(fetchImpl, url, {
      headers: githubApiHeaders("application/vnd.github+json", token),
    });
  } catch (error) {
    if (error instanceof CanonicalApiTransportError) {
      throw new Error("GitHub API request failed");
    }
    throw error;
  }
  throwIfGitHubApiRateLimited(response);
  if (!response.ok) throw new Error(`GET ${url.pathname} returned HTTP ${response.status}`);
  try {
    return await response.json();
  } catch {
    throw new Error("GitHub API response invalid");
  }
}

const MAX_ASSET_RETRIES = 2;
const MAX_ADDITIONAL_ASSET_API_REQUESTS = 1;

class RetryableAssetTransportError extends Error {}
class LocalAssetFileError extends Error {}

function parseContentLength(response) {
  const value = response.headers?.get?.("content-length") ?? null;
  if (value === null) return null;
  return /^(?:0|[1-9][0-9]*)$/u.test(value) ? Number(value) : Number.NaN;
}

function validateAssetBodyResponse(response, offset, expectedSize) {
  if ((response.status >= 300 && response.status < 400) || response.redirected === true) {
    throw new Error("GitHub release asset redirect rejected");
  }
  if (offset === 0 && response.status === 200) {
    const contentLength = parseContentLength(response);
    if (contentLength !== null && contentLength !== expectedSize) {
      throw new Error("GitHub release asset size rejected");
    }
    return;
  }
  const contentRange = /^bytes ([0-9]+)-([0-9]+)\/([0-9]+)$/u.exec(
    response.headers?.get?.("content-range") ?? "",
  );
  const start = Number(contentRange?.[1]);
  const end = Number(contentRange?.[2]);
  const total = Number(contentRange?.[3]);
  const contentLength = parseContentLength(response);
  if (
    response.status !== 206
    || !contentRange
    || start !== offset
    || end !== expectedSize - 1
    || total !== expectedSize
    || (contentLength !== null && contentLength !== expectedSize - offset)
  ) {
    throw new Error("GitHub release asset range rejected");
  }
}

async function fetchAssetResponse(fetchImpl, url, token, offset) {
  const canonicalUrl = assertCanonicalApiUrl(url);
  if (typeof fetchImpl !== "function") throw new Error("GitHub API transport unavailable");
  let response;
  try {
    response = await fetchImpl(canonicalUrl, {
      headers: {
        ...githubApiHeaders("application/octet-stream", token),
        "accept-encoding": "identity",
        ...(offset > 0 ? { range: `bytes=${offset}-` } : {}),
      },
      redirect: "manual",
    });
  } catch {
    throw new RetryableAssetTransportError("GitHub release asset request failed");
  }
  throwIfGitHubApiRateLimited(response);
  if (response.status === 302) {
    let redirectUrl;
    try {
      redirectUrl = new URL(response.headers.get("location") ?? "");
    } catch {
      redirectUrl = null;
    }
    if (
      !redirectUrl
      || redirectUrl.origin !== "https://release-assets.githubusercontent.com"
      || redirectUrl.username
      || redirectUrl.password
      || redirectUrl.port
      || redirectUrl.hash
      || !redirectUrl.pathname.startsWith("/github-production-release-asset/")
    ) {
      throw new Error("GitHub release asset redirect rejected");
    }
    try {
      response = await fetchImpl(redirectUrl, {
        headers: {
          "accept-encoding": "identity",
          ...(offset > 0 ? { range: `bytes=${offset}-` } : {}),
          "user-agent": "intranet-script-core-publication-verifier",
        },
        redirect: "manual",
      });
    } catch {
      throw new RetryableAssetTransportError("GitHub release asset request failed");
    }
    if ((response.status >= 300 && response.status < 400) || response.redirected === true) {
      throw new Error("GitHub release asset redirect rejected");
    }
  } else if ((response.status >= 300 && response.status < 400) || response.redirected === true) {
    throw new Error("GitHub release asset redirect rejected");
  }
  if ([408, 425, 500, 502, 503, 504].includes(response.status)) {
    throw new RetryableAssetTransportError("GitHub release asset request failed");
  }
  if (!response.ok) throw new Error(`asset download returned HTTP ${response.status}`);
  return response;
}

function consumeAssetRetry(retryState, assetRetries) {
  if (
    assetRetries >= MAX_ASSET_RETRIES
    || retryState.additionalApiRequests >= MAX_ADDITIONAL_ASSET_API_REQUESTS
  ) return false;
  retryState.additionalApiRequests += 1;
  return true;
}

async function fetchAsset(fetchImpl, url, token, { expectedSize, retryState }) {
  if (!Number.isSafeInteger(expectedSize) || expectedSize <= 0) {
    throw new Error("GitHub release asset size rejected");
  }
  const chunks = [];
  let downloadedSize = 0;
  let assetRetries = 0;
  while (downloadedSize < expectedSize) {
    let response;
    try {
      response = await fetchAssetResponse(fetchImpl, url, token, downloadedSize);
      validateAssetBodyResponse(response, downloadedSize, expectedSize);
    } catch (error) {
      if (error instanceof GitHubRateLimitError) throw error;
      if (
        error instanceof RetryableAssetTransportError
        && consumeAssetRetry(retryState, assetRetries)
      ) {
        assetRetries += 1;
        continue;
      }
      throw error instanceof RetryableAssetTransportError
        ? new Error("GitHub release asset request failed")
        : error;
    }

    const reader = response.body?.getReader?.();
    if (!reader) throw new Error("GitHub release asset response failed");
    let retry = false;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) {
          if (downloadedSize !== expectedSize) {
            throw new RetryableAssetTransportError("GitHub release asset response failed");
          }
          break;
        }
        const chunk = Buffer.from(value);
        if (chunk.length === 0) continue;
        if (downloadedSize + chunk.length > expectedSize) {
          throw new Error("GitHub release asset size rejected");
        }
        chunks.push(chunk);
        downloadedSize += chunk.length;
      }
      await reader.cancel().catch(() => {});
    } catch (error) {
      await reader.cancel().catch(() => {});
      const retryableError = error instanceof RetryableAssetTransportError
        || !(error instanceof Error && error.message === "GitHub release asset size rejected");
      if (retryableError && downloadedSize === expectedSize) {
        throw new Error("GitHub release asset response failed");
      }
      if (
        retryableError
        && consumeAssetRetry(retryState, assetRetries)
      ) {
        assetRetries += 1;
        retry = true;
      } else if (retryableError) {
        throw new Error("GitHub release asset response failed");
      } else {
        throw error;
      }
    }
    if (!retry && downloadedSize === expectedSize) break;
  }
  return Buffer.concat(chunks, expectedSize);
}

async function hashStableFile(filePath) {
  let handle;
  try {
    const before = await fs.lstat(filePath);
    if (!before.isFile() || before.isSymbolicLink() || before.nlink !== 1) {
      throw new LocalAssetFileError("Local release asset rejected");
    }
    handle = await fs.open(filePath, "r");
    const opened = await handle.stat();
    if (
      !opened.isFile()
      || opened.nlink !== 1
      || opened.dev !== before.dev
      || opened.ino !== before.ino
      || opened.size !== before.size
      || opened.mtimeMs !== before.mtimeMs
      || opened.ctimeMs !== before.ctimeMs
    ) {
      throw new LocalAssetFileError("Local release asset rejected");
    }
    const digest = createHash("sha256");
    const buffer = Buffer.allocUnsafe(1024 * 1024);
    let offset = 0;
    while (offset < opened.size) {
      const { bytesRead } = await handle.read(buffer, 0, Math.min(buffer.length, opened.size - offset), offset);
      if (bytesRead === 0) throw new LocalAssetFileError("Local release asset changed");
      digest.update(buffer.subarray(0, bytesRead));
      offset += bytesRead;
    }
    const after = await handle.stat();
    const pathAfter = await fs.lstat(filePath);
    if (
      after.dev !== opened.dev
      || after.ino !== opened.ino
      || after.size !== opened.size
      || after.nlink !== 1
      || after.mtimeMs !== opened.mtimeMs
      || after.ctimeMs !== opened.ctimeMs
      || !pathAfter.isFile()
      || pathAfter.isSymbolicLink()
      || pathAfter.nlink !== 1
      || pathAfter.dev !== opened.dev
      || pathAfter.ino !== opened.ino
      || pathAfter.size !== opened.size
      || pathAfter.mtimeMs !== opened.mtimeMs
      || pathAfter.ctimeMs !== opened.ctimeMs
    ) {
      throw new LocalAssetFileError("Local release asset changed");
    }
    return { size: opened.size, sha256: digest.digest("hex") };
  } catch (error) {
    if (error instanceof LocalAssetFileError) throw error;
    throw new LocalAssetFileError("Local release asset unavailable");
  } finally {
    await handle?.close().catch(() => {});
  }
}

function releaseNotesFileRejection(code) {
  return new PolicyRejection([{ code, argument: "--release-notes" }]);
}

async function readStableReleaseNotes(filePath) {
  let handle;
  try {
    const before = await fs.lstat(filePath);
    if (!before.isFile() || before.isSymbolicLink() || before.nlink !== 1) {
      throw releaseNotesFileRejection("RELEASE_NOTES_FILE_UNSAFE");
    }
    handle = await fs.open(filePath, "r");
    const opened = await handle.stat();
    if (
      !opened.isFile()
      || opened.nlink !== 1
      || opened.dev !== before.dev
      || opened.ino !== before.ino
      || opened.size !== before.size
      || opened.mtimeMs !== before.mtimeMs
      || opened.ctimeMs !== before.ctimeMs
    ) {
      throw releaseNotesFileRejection("RELEASE_NOTES_FILE_UNSAFE");
    }
    const bytes = Buffer.allocUnsafe(opened.size);
    let offset = 0;
    while (offset < opened.size) {
      const { bytesRead } = await handle.read(bytes, offset, opened.size - offset, offset);
      if (bytesRead === 0) throw releaseNotesFileRejection("RELEASE_NOTES_FILE_CHANGED");
      offset += bytesRead;
    }
    const after = await handle.stat();
    const pathAfter = await fs.lstat(filePath);
    if (
      after.dev !== opened.dev
      || after.ino !== opened.ino
      || after.size !== opened.size
      || after.nlink !== 1
      || after.mtimeMs !== opened.mtimeMs
      || after.ctimeMs !== opened.ctimeMs
      || !pathAfter.isFile()
      || pathAfter.isSymbolicLink()
      || pathAfter.nlink !== 1
      || pathAfter.dev !== opened.dev
      || pathAfter.ino !== opened.ino
      || pathAfter.size !== opened.size
      || pathAfter.mtimeMs !== opened.mtimeMs
      || pathAfter.ctimeMs !== opened.ctimeMs
    ) {
      throw releaseNotesFileRejection("RELEASE_NOTES_FILE_CHANGED");
    }
    return bytes;
  } catch (error) {
    if (error instanceof PolicyRejection) throw error;
    throw releaseNotesFileRejection("RELEASE_NOTES_FILE_UNAVAILABLE");
  } finally {
    await handle?.close().catch(() => {});
  }
}

async function fetchAssetToFile(fetchImpl, url, token, {
  destinationPath,
  expectedSize,
  retryState,
}) {
  if (!Number.isSafeInteger(expectedSize) || expectedSize <= 0) {
    throw new Error("GitHub release asset size rejected");
  }
  let handle;
  const digest = createHash("sha256");
  let downloadedSize = 0;
  let assetRetries = 0;
  try {
    try {
      handle = await fs.open(destinationPath, "wx", 0o600);
    } catch {
      throw new LocalAssetFileError("Downloaded release asset staging failed");
    }
    while (downloadedSize < expectedSize) {
      let response;
      try {
        response = await fetchAssetResponse(fetchImpl, url, token, downloadedSize);
        validateAssetBodyResponse(response, downloadedSize, expectedSize);
      } catch (error) {
        if (error instanceof GitHubRateLimitError) throw error;
        if (
          error instanceof RetryableAssetTransportError
          && consumeAssetRetry(retryState, assetRetries)
        ) {
          assetRetries += 1;
          continue;
        }
        throw error instanceof RetryableAssetTransportError
          ? new Error("GitHub release asset request failed")
          : error;
      }

      const reader = response.body?.getReader?.();
      if (!reader) throw new Error("GitHub release asset response failed");
      let retry = false;
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) {
            if (downloadedSize !== expectedSize) {
              throw new RetryableAssetTransportError("GitHub release asset response failed");
            }
            break;
          }
          const chunk = Buffer.from(value);
          if (chunk.length === 0) continue;
          if (downloadedSize + chunk.length > expectedSize) {
            throw new Error("GitHub release asset size rejected");
          }
          let chunkOffset = 0;
          while (chunkOffset < chunk.length) {
            let bytesWritten;
            try {
              ({ bytesWritten } = await handle.write(
                chunk,
                chunkOffset,
                chunk.length - chunkOffset,
                downloadedSize,
              ));
            } catch {
              throw new LocalAssetFileError("Downloaded release asset staging failed");
            }
            if (!Number.isSafeInteger(bytesWritten) || bytesWritten <= 0) {
              throw new LocalAssetFileError("Downloaded release asset staging failed");
            }
            digest.update(chunk.subarray(chunkOffset, chunkOffset + bytesWritten));
            chunkOffset += bytesWritten;
            downloadedSize += bytesWritten;
          }
        }
        await reader.cancel().catch(() => {});
      } catch (error) {
        await reader.cancel().catch(() => {});
        if (error instanceof LocalAssetFileError) throw error;
        const retryableError = error instanceof RetryableAssetTransportError
          || !(error instanceof Error && error.message === "GitHub release asset size rejected");
        if (retryableError && downloadedSize === expectedSize) {
          throw new Error("GitHub release asset response failed");
        }
        if (retryableError && consumeAssetRetry(retryState, assetRetries)) {
          assetRetries += 1;
          retry = true;
        } else if (retryableError) {
          throw new Error("GitHub release asset response failed");
        } else {
          throw error;
        }
      }
      if (!retry && downloadedSize === expectedSize) break;
    }
    return { size: downloadedSize, sha256: digest.digest("hex") };
  } catch (error) {
    if (error instanceof LocalAssetFileError) throw error;
    throw error;
  } finally {
    await handle?.close().catch(() => {});
  }
}

async function verifyFrozenPublication({
  codePrefix,
  downloadAsset,
  downloadSmallAssets = true,
  publication,
  release,
  source,
  version,
  violations,
}) {
  const normalizedBodyText = normalizeLf(release.body ?? "");
  const normalizedBody = Buffer.from(normalizedBodyText, "utf8");
  const bodyBytes = normalizedBody.length;
  const bodyCharacters = normalizedBodyText.length;
  const bodySha256 = sha256(normalizedBody);
  const bodyAsciiReplacementSha256 = sha256(asciiReplacementBytes(normalizedBodyText));
  const expectedReleaseIdentity = {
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
  };
  const actualReleaseIdentity = {
    id: release.id ?? null,
    name: release.name ?? null,
    tagName: release.tag_name ?? null,
    targetCommitish: release.target_commitish ?? null,
    prerelease: release.prerelease ?? null,
    draft: release.draft ?? null,
    ...(typeof publication.immutable === "boolean" ? { immutable: release.immutable ?? null } : {}),
    createdAt: release.created_at ?? null,
    publishedAt: release.published_at ?? null,
    ...(typeof publication.updatedAt === "string" ? { updatedAt: release.updated_at ?? null } : {}),
  };
  if (JSON.stringify(actualReleaseIdentity) !== JSON.stringify(expectedReleaseIdentity)) {
    violations.push({
      code: `${codePrefix}_RELEASE_IDENTITY_MISMATCH`,
      expected: expectedReleaseIdentity,
      actual: actualReleaseIdentity,
    });
  }
  if (bodySha256 !== publication.bodySha256) {
    violations.push({
      code: `${codePrefix}_RELEASE_BODY_MISMATCH`,
      expectedSha256: publication.bodySha256,
      actualSha256: bodySha256,
    });
  }
  if (Number.isSafeInteger(publication.bodyBytes) && bodyBytes !== publication.bodyBytes) {
    violations.push({
      code: `${codePrefix}_RELEASE_BODY_SIZE_MISMATCH`,
      expectedBytes: publication.bodyBytes,
      actualBytes: bodyBytes,
    });
  }
  if (Number.isSafeInteger(publication.bodyCharacters) && bodyCharacters !== publication.bodyCharacters) {
    violations.push({
      code: `${codePrefix}_RELEASE_BODY_CHARACTER_COUNT_MISMATCH`,
      expectedCharacters: publication.bodyCharacters,
      actualCharacters: bodyCharacters,
    });
  }
  if (
    typeof publication.bodyAsciiReplacementSha256 === "string"
    && bodyAsciiReplacementSha256 !== publication.bodyAsciiReplacementSha256
  ) {
    violations.push({
      code: `${codePrefix}_RELEASE_BODY_ASCII_REPLACEMENT_MISMATCH`,
      expectedSha256: publication.bodyAsciiReplacementSha256,
      actualSha256: bodyAsciiReplacementSha256,
    });
  }

  const releaseAssets = Array.isArray(release.assets)
    ? [...release.assets].sort((left, right) => String(left.name).localeCompare(String(right.name), "en"))
    : [];
  const expectedAssetNames = publication.assets.map(({ name }) => name);
  const remoteAssetNames = releaseAssets.map(({ name }) => String(name));
  if (JSON.stringify(remoteAssetNames) !== JSON.stringify(expectedAssetNames)) {
    violations.push({
      code: `${codePrefix}_ASSET_SET_MISMATCH`,
      expected: expectedAssetNames,
      actual: remoteAssetNames,
    });
  }

  const assets = [];
  const downloadedBodies = new Map();
  for (const expectedAsset of publication.assets) {
    const asset = releaseAssets.find(({ name }) => name === expectedAsset.name);
    const apiDigestMatch = /^sha256:([0-9a-f]{64})$/iu.exec(String(asset?.digest ?? ""));
    const apiSha256 = apiDigestMatch?.[1]?.toLowerCase() ?? null;
    const shouldDownload = downloadSmallAssets && expectedAsset.name !== `${source.tag}.zip`;
    const observation = {
      id: asset?.id ?? null,
      name: expectedAsset.name,
      apiSize: asset?.size ?? null,
      expectedSize: expectedAsset.size,
      apiSha256,
      expectedSha256: expectedAsset.sha256,
      createdAt: asset?.created_at ?? null,
      updatedAt: asset?.updated_at ?? null,
      downloaded: false,
      downloadedSize: null,
      downloadedSha256: null,
    };
    assets.push(observation);
    const expectedMetadata = {
      id: expectedAsset.id,
      name: expectedAsset.name,
      size: expectedAsset.size,
      state: "uploaded",
      sha256: expectedAsset.sha256,
      createdAt: expectedAsset.createdAt,
      updatedAt: expectedAsset.updatedAt,
    };
    const actualMetadata = {
      id: asset?.id ?? null,
      name: asset?.name ?? null,
      size: asset?.size ?? null,
      state: asset?.state ?? null,
      sha256: apiSha256,
      createdAt: asset?.created_at ?? null,
      updatedAt: asset?.updated_at ?? null,
    };
    if (JSON.stringify(actualMetadata) !== JSON.stringify(expectedMetadata)) {
      violations.push({
        code: `${codePrefix}_ASSET_METADATA_MISMATCH`,
        name: expectedAsset.name,
        expected: expectedMetadata,
        actual: actualMetadata,
      });
    }
    if (!asset || !shouldDownload) continue;
    try {
      const body = await downloadAsset(asset);
      observation.downloaded = true;
      observation.downloadedSize = body.length;
      observation.downloadedSha256 = sha256(body);
      downloadedBodies.set(expectedAsset.name, body);
      if (body.length !== expectedAsset.size || observation.downloadedSha256 !== expectedAsset.sha256) {
        violations.push({
          code: `${codePrefix}_ASSET_CONTENT_MISMATCH`,
          name: expectedAsset.name,
          expectedSize: expectedAsset.size,
          downloadedSize: body.length,
          expectedSha256: expectedAsset.sha256,
          downloadedSha256: observation.downloadedSha256,
        });
      }
    } catch (error) {
      if (error instanceof GitHubRateLimitError) throw error;
      violations.push({
        code: `${codePrefix}_ASSET_DOWNLOAD_FAILED`,
        name: expectedAsset.name,
        message: error instanceof Error ? error.message : String(error),
      });
    }
  }

  let releaseDigest = downloadSmallAssets ? null : publication.releaseDigest;
  const receiptName = `${source.tag}.build-receipt.json`;
  const receiptBody = downloadedBodies.get(receiptName);
  if (receiptBody) {
    let receipt = null;
    try {
      receipt = JSON.parse(receiptBody.toString("utf8"));
    } catch {
      receipt = null;
    }
    releaseDigest = receipt?.releaseDigest ?? null;
    const archiveAsset = publication.assets.find(({ name }) => name === `${source.tag}.zip`);
    const expectedReceiptIdentity = {
      schemaVersion: "intranet-release-build-receipt.v1",
      productId: "intranet-script-core",
      productVersion: version,
      archiveName: `${source.tag}.zip`,
      archiveSha256: archiveAsset?.sha256 ?? null,
      releaseDigest: publication.releaseDigest,
      commit: source.commit,
      tagName: source.tag,
      tagObject: source.tagObject,
      tagTargetCommit: source.commit,
    };
    const actualReceiptIdentity = {
      schemaVersion: receipt?.schemaVersion ?? null,
      productId: receipt?.product?.id ?? null,
      productVersion: receipt?.product?.version ?? null,
      archiveName: receipt?.archiveName ?? null,
      archiveSha256: receipt?.archiveSha256 ?? null,
      releaseDigest: receipt?.releaseDigest ?? null,
      commit: receipt?.sourceIdentity?.commit ?? null,
      tagName: receipt?.sourceIdentity?.tag?.name ?? null,
      tagObject: receipt?.sourceIdentity?.tag?.objectId ?? null,
      tagTargetCommit: receipt?.sourceIdentity?.tag?.targetCommit ?? null,
    };
    if (JSON.stringify(actualReceiptIdentity) !== JSON.stringify(expectedReceiptIdentity)) {
      violations.push({
        code: `${codePrefix}_RECEIPT_IDENTITY_MISMATCH`,
        expected: expectedReceiptIdentity,
        actual: actualReceiptIdentity,
      });
    }
  }

  return {
    release: {
      ...actualReleaseIdentity,
      ...(Number.isSafeInteger(publication.bodyBytes)
        ? { expectedBodyBytes: publication.bodyBytes, bodyBytes }
        : {}),
      ...(Number.isSafeInteger(publication.bodyCharacters)
        ? { expectedBodyCharacters: publication.bodyCharacters, bodyCharacters }
        : {}),
      ...(typeof publication.bodyAsciiReplacementSha256 === "string"
        ? {
            expectedBodyAsciiReplacementSha256: publication.bodyAsciiReplacementSha256,
            bodyAsciiReplacementSha256,
          }
        : {}),
      expectedBodySha256: publication.bodySha256,
      bodySha256,
    },
    releaseDigest,
    assets,
  };
}

async function verify(argv, fetchImpl, environment = {}) {
  const options = parseOptions(argv);
  const token = resolveGitHubToken(environment);
  const repositoryName = options.get("--repository") ?? "";
  const expectedCommit = (options.get("--expected-commit") ?? "").toLowerCase();
  const expectedTag = options.get("--expected-tag") ?? "";
  const localRoot = path.resolve(options.get("--local-root") ?? "");
  const releaseNotesPath = path.resolve(options.get("--release-notes") ?? "");
  const expectedReleaseNotesPath = path.join(localRoot, "RELEASE-NOTES.md");
  if (releaseNotesPath !== expectedReleaseNotesPath) {
    throw new PolicyRejection([{
      code: "RELEASE_NOTES_PATH_MISMATCH",
      argument: "--release-notes",
      expectedRelativePath: "RELEASE-NOTES.md",
    }]);
  }
  const notesBytes = await readStableReleaseNotes(releaseNotesPath);
  const localCommit = git(localRoot, ["rev-parse", "--verify", "HEAD^{commit}"]).trim().toLowerCase();
  let committedNotesBytes;
  try {
    committedNotesBytes = gitBytes(localRoot, ["cat-file", "blob", `${localCommit}:RELEASE-NOTES.md`]);
  } catch {
    throw new PolicyRejection([{
      code: "RELEASE_NOTES_COMMITTED_BLOB_UNAVAILABLE",
      argument: "--release-notes",
    }]);
  }
  if (!notesBytes.equals(committedNotesBytes)) {
    throw new PolicyRejection([{
      code: "RELEASE_NOTES_COMMITTED_BLOB_MISMATCH",
      expectedSha256: sha256(committedNotesBytes),
      actualSha256: sha256(notesBytes),
    }]);
  }
  const notes = committedNotesBytes.toString("utf8");
  const assetsRoot = path.resolve(options.get("--assets-directory") ?? "");
  const repositoryPath = `/repos/${repositoryName}`;
  const getJson = (url) => fetchJson(fetchImpl, url, token);
  const assetRetryState = { additionalApiRequests: 0 };
  const downloadAsset = (asset) => {
    if (!Number.isSafeInteger(asset?.id) || asset.id <= 0) {
      throw new Error("GitHub release asset identity rejected");
    }
    return fetchAsset(fetchImpl, apiUrl(`${repositoryPath}/releases/assets/${asset.id}`), token, {
      expectedSize: asset.size,
      retryState: assetRetryState,
    });
  };
  const downloadAssetToFile = (asset, destinationPath) => {
    if (!Number.isSafeInteger(asset?.id) || asset.id <= 0) {
      throw new Error("GitHub release asset identity rejected");
    }
    return fetchAssetToFile(
      fetchImpl,
      apiUrl(`${repositoryPath}/releases/assets/${asset.id}`),
      token,
      {
        destinationPath,
        expectedSize: asset.size,
        retryState: assetRetryState,
      },
    );
  };

  const [
    repository,
    refs,
    commitObject,
    frozenRc32CommitObject,
    frozenRc31CommitObject,
    frozenRc27CommitObject,
    frozenRc26CommitObject,
    frozenRc25CommitObject,
    failedRc24CommitObject,
    frozenRc23CommitObject,
    frozenRc22CommitObject,
    frozenRc21CommitObject,
    failedRc20CommitObject,
    frozenRc18CommitObject,
    frozenRc17CommitObject,
    frozenRc16CommitObject,
    frozenRc15CommitObject,
    frozenRc14CommitObject,
    failedRc13CommitObject,
    failedRc12CommitObject,
    failedRc11CommitObject,
    failedRc10CommitObject,
    failedRc9CommitObject,
    frozenRc8CommitObject,
    frozenRc7CommitObject,
    frozenRc6CommitObject,
    frozenRc5CommitObject,
    frozenRc4CommitObject,
    releases,
  ] = await Promise.all([
    getJson(apiUrl(repositoryPath)),
    getJson(apiUrl(`${repositoryPath}/git/refs`, "per_page=100")),
    getJson(apiUrl(`${repositoryPath}/git/commits/${expectedCommit}`)),
    getJson(apiUrl(`${repositoryPath}/git/commits/${FROZEN_RC32.commit}`)),
    getJson(apiUrl(`${repositoryPath}/git/commits/${FROZEN_RC31.commit}`)),
    getJson(apiUrl(`${repositoryPath}/git/commits/${FROZEN_RC27.commit}`)),
    getJson(apiUrl(`${repositoryPath}/git/commits/${FROZEN_RC26.commit}`)),
    getJson(apiUrl(`${repositoryPath}/git/commits/${FROZEN_RC25.commit}`)),
    getJson(apiUrl(`${repositoryPath}/git/commits/${FAILED_RC24.commit}`)),
    getJson(apiUrl(`${repositoryPath}/git/commits/${FROZEN_RC23.commit}`)),
    getJson(apiUrl(`${repositoryPath}/git/commits/${FROZEN_RC22.commit}`)),
    getJson(apiUrl(`${repositoryPath}/git/commits/${FROZEN_RC21.commit}`)),
    getJson(apiUrl(`${repositoryPath}/git/commits/${FAILED_RC20.commit}`)),
    getJson(apiUrl(`${repositoryPath}/git/commits/${FROZEN_RC18.commit}`)),
    getJson(apiUrl(`${repositoryPath}/git/commits/${FROZEN_RC17.commit}`)),
    getJson(apiUrl(`${repositoryPath}/git/commits/${FROZEN_RC16.commit}`)),
    getJson(apiUrl(`${repositoryPath}/git/commits/${FROZEN_RC15.commit}`)),
    getJson(apiUrl(`${repositoryPath}/git/commits/${FROZEN_RC14.commit}`)),
    getJson(apiUrl(`${repositoryPath}/git/commits/${FAILED_RC13.commit}`)),
    getJson(apiUrl(`${repositoryPath}/git/commits/${FAILED_RC12.commit}`)),
    getJson(apiUrl(`${repositoryPath}/git/commits/${FAILED_RC11.commit}`)),
    getJson(apiUrl(`${repositoryPath}/git/commits/${FAILED_RC10.commit}`)),
    getJson(apiUrl(`${repositoryPath}/git/commits/${FAILED_RC9.commit}`)),
    getJson(apiUrl(`${repositoryPath}/git/commits/${FROZEN_RC8.commit}`)),
    getJson(apiUrl(`${repositoryPath}/git/commits/${FROZEN_RC7.commit}`)),
    getJson(apiUrl(`${repositoryPath}/git/commits/${FROZEN_RC6.commit}`)),
    getJson(apiUrl(`${repositoryPath}/git/commits/${FROZEN_RC5.commit}`)),
    getJson(apiUrl(`${repositoryPath}/git/commits/${FROZEN_RC4.commit}`)),
    getJson(apiUrl(`${repositoryPath}/releases`, "per_page=100")),
  ]);
  const headRefs = Array.isArray(refs)
    ? refs.filter(({ ref }) => String(ref ?? "").startsWith("refs/heads/"))
    : [];
  const tagRefs = Array.isArray(refs)
    ? refs.filter(({ ref }) => String(ref ?? "").startsWith("refs/tags/"))
    : [];
  const mainRef = Array.isArray(headRefs)
    ? headRefs.find(({ ref }) => ref === "refs/heads/main") ?? {}
    : {};
  const releaseByTag = new Map(
    (Array.isArray(releases) ? releases : []).map((candidate) => [String(candidate?.tag_name ?? ""), candidate]),
  );
  const publishedRelease = (tag) => releaseByTag.get(tag) ?? {};
  const releasePresence = (tag) => ({
    exists: releaseByTag.has(tag),
    value: releaseByTag.get(tag) ?? null,
  });
  const release = publishedRelease(expectedTag);
  const frozenRc32Release = publishedRelease(FROZEN_RC32.tag);
  const frozenRc31Release = publishedRelease(FROZEN_RC31.tag);
  const frozenRc27Release = publishedRelease(FROZEN_RC27.tag);
  const frozenRc26Release = publishedRelease(FROZEN_RC26.tag);
  const frozenRc25Release = publishedRelease(FROZEN_RC25.tag);
  const frozenRc23Release = publishedRelease(FROZEN_RC23.tag);
  const frozenRc22Release = publishedRelease(FROZEN_RC22.tag);
  const frozenRc21Release = publishedRelease(FROZEN_RC21.tag);
  const frozenRc18Release = publishedRelease(FROZEN_RC18.tag);
  const frozenRc17Release = publishedRelease(FROZEN_RC17.tag);
  const frozenRc16Release = publishedRelease(FROZEN_RC16.tag);
  const frozenRc15Release = publishedRelease(FROZEN_RC15.tag);
  const frozenRc14Release = publishedRelease(FROZEN_RC14.tag);
  const frozenRc8Release = publishedRelease(FROZEN_RC8.tag);
  const frozenRc7Release = publishedRelease(FROZEN_RC7.tag);
  const frozenRc4Release = publishedRelease(FROZEN_RC4.tag);
  const failedRc5Release = releasePresence(FROZEN_RC5.tag);
  const failedRc6Release = releasePresence(FROZEN_RC6.tag);
  const failedRc9Release = releasePresence(FAILED_RC9.tag);
  const failedRc10Release = releasePresence(FAILED_RC10.tag);
  const failedRc11Release = releasePresence(FAILED_RC11.tag);
  const failedRc12Release = releasePresence(FAILED_RC12.tag);
  const failedRc13Release = releasePresence(FAILED_RC13.tag);
  const failedRc20Release = releasePresence(FAILED_RC20.tag);
  const failedRc24Release = releasePresence(FAILED_RC24.tag);
  const failedRc28Release = releasePresence(FAILED_RC28.tag);
  const failedRc29Release = releasePresence(FAILED_RC29.tag);
  const failedRc30Release = releasePresence(FAILED_RC30.tag);
  const failedRc33Release = releasePresence(FAILED_RC33.tag);
  const failedRc34Release = releasePresence(FAILED_RC34.tag);
  const failedRc35Release = releasePresence(FAILED_RC35.tag);
  const failedRc36Release = releasePresence(FAILED_RC36.tag);
  const failedRc37Release = releasePresence(FAILED_RC37.tag);
  const failedRc38Release = releasePresence(FAILED_RC38.tag);
  const failedRc39Release = releasePresence(FAILED_RC39.tag);
  const failedRc40Release = releasePresence(FAILED_RC40.tag);
  const failedRc41Release = releasePresence(FAILED_RC41.tag);
  const failedRc42Release = releasePresence(FAILED_RC42.tag);
  const commitTreeSha = String(commitObject.tree?.sha ?? "").toLowerCase();
  const remoteTree = await getJson(apiUrl(`${repositoryPath}/git/trees/${commitTreeSha}`, "recursive=1"));
  const expectedTagRef = tagRefs.find(({ ref }) => ref === `refs/tags/${expectedTag}`);
  const frozenRc32TagRef = tagRefs.find(({ ref }) => ref === `refs/tags/${FROZEN_RC32.tag}`);
  const frozenRc31TagRef = tagRefs.find(({ ref }) => ref === `refs/tags/${FROZEN_RC31.tag}`);
  const frozenRc27TagRef = tagRefs.find(({ ref }) => ref === `refs/tags/${FROZEN_RC27.tag}`);
  const frozenRc26TagRef = tagRefs.find(({ ref }) => ref === `refs/tags/${FROZEN_RC26.tag}`);
  const frozenRc25TagRef = tagRefs.find(({ ref }) => ref === `refs/tags/${FROZEN_RC25.tag}`);
  const frozenRc23TagRef = tagRefs.find(({ ref }) => ref === `refs/tags/${FROZEN_RC23.tag}`);
  const frozenRc22TagRef = tagRefs.find(({ ref }) => ref === `refs/tags/${FROZEN_RC22.tag}`);
  const frozenRc21TagRef = tagRefs.find(({ ref }) => ref === `refs/tags/${FROZEN_RC21.tag}`);
  const frozenRc18TagRef = tagRefs.find(({ ref }) => ref === `refs/tags/${FROZEN_RC18.tag}`);
  const frozenRc17TagRef = tagRefs.find(({ ref }) => ref === `refs/tags/${FROZEN_RC17.tag}`);
  const frozenRc16TagRef = tagRefs.find(({ ref }) => ref === `refs/tags/${FROZEN_RC16.tag}`);
  const frozenRc15TagRef = tagRefs.find(({ ref }) => ref === `refs/tags/${FROZEN_RC15.tag}`);
  const frozenRc14TagRef = tagRefs.find(({ ref }) => ref === `refs/tags/${FROZEN_RC14.tag}`);
  const frozenRc4TagRef = tagRefs.find(({ ref }) => ref === `refs/tags/${FROZEN_RC4.tag}`);
  const frozenRc7TagRef = tagRefs.find(({ ref }) => ref === `refs/tags/${FROZEN_RC7.tag}`);
  const frozenRc8TagRef = tagRefs.find(({ ref }) => ref === `refs/tags/${FROZEN_RC8.tag}`);
  const failedRc5TagRef = tagRefs.find(({ ref }) => ref === `refs/tags/${FROZEN_RC5.tag}`);
  const failedRc6TagRef = tagRefs.find(({ ref }) => ref === `refs/tags/${FROZEN_RC6.tag}`);
  const failedRc9TagRef = tagRefs.find(({ ref }) => ref === `refs/tags/${FAILED_RC9.tag}`);
  const failedRc10TagRef = tagRefs.find(({ ref }) => ref === `refs/tags/${FAILED_RC10.tag}`);
  const failedRc11TagRef = tagRefs.find(({ ref }) => ref === `refs/tags/${FAILED_RC11.tag}`);
  const failedRc12TagRef = tagRefs.find(({ ref }) => ref === `refs/tags/${FAILED_RC12.tag}`);
  const failedRc13TagRef = tagRefs.find(({ ref }) => ref === `refs/tags/${FAILED_RC13.tag}`);
  const failedRc20TagRef = tagRefs.find(({ ref }) => ref === `refs/tags/${FAILED_RC20.tag}`);
  const failedRc24TagRef = tagRefs.find(({ ref }) => ref === `refs/tags/${FAILED_RC24.tag}`);
  const failedRc28TagRef = tagRefs.find(({ ref }) => ref === `refs/tags/${FAILED_RC28.tag}`);
  const failedRc29TagRef = tagRefs.find(({ ref }) => ref === `refs/tags/${FAILED_RC29.tag}`);
  const failedRc30TagRef = tagRefs.find(({ ref }) => ref === `refs/tags/${FAILED_RC30.tag}`);
  const failedRc33TagRef = tagRefs.find(({ ref }) => ref === `refs/tags/${FAILED_RC33.tag}`);
  const failedRc34TagRef = tagRefs.find(({ ref }) => ref === `refs/tags/${FAILED_RC34.tag}`);
  const failedRc35TagRef = tagRefs.find(({ ref }) => ref === `refs/tags/${FAILED_RC35.tag}`);
  const failedRc36TagRef = tagRefs.find(({ ref }) => ref === `refs/tags/${FAILED_RC36.tag}`);
  const failedRc37TagRef = tagRefs.find(({ ref }) => ref === `refs/tags/${FAILED_RC37.tag}`);
  const failedRc38TagRef = tagRefs.find(({ ref }) => ref === `refs/tags/${FAILED_RC38.tag}`);
  const failedRc39TagRef = tagRefs.find(({ ref }) => ref === `refs/tags/${FAILED_RC39.tag}`);
  const failedRc40TagRef = tagRefs.find(({ ref }) => ref === `refs/tags/${FAILED_RC40.tag}`);
  const failedRc41TagRef = tagRefs.find(({ ref }) => ref === `refs/tags/${FAILED_RC41.tag}`);
  const failedRc42TagRef = tagRefs.find(({ ref }) => ref === `refs/tags/${FAILED_RC42.tag}`);
  const tagObject = expectedTagRef?.object?.type === "tag"
    ? await getJson(apiUrl(`${repositoryPath}/git/tags/${expectedTagRef.object.sha}`))
    : null;
  const frozenRc27TagObject = (
    frozenRc27TagRef?.object?.type === "tag"
    && frozenRc27TagRef.object.sha === FROZEN_RC27.tagObject
  )
    ? await getJson(apiUrl(`${repositoryPath}/git/tags/${FROZEN_RC27.tagObject}`))
    : null;
  const frozenRc26TagObject = (
    frozenRc26TagRef?.object?.type === "tag"
    && frozenRc26TagRef.object.sha === FROZEN_RC26.tagObject
  )
    ? await getJson(apiUrl(`${repositoryPath}/git/tags/${FROZEN_RC26.tagObject}`))
    : null;
  const frozenRc25TagObject = (
    frozenRc25TagRef?.object?.type === "tag"
    && frozenRc25TagRef.object.sha === FROZEN_RC25.tagObject
  )
    ? await getJson(apiUrl(`${repositoryPath}/git/tags/${FROZEN_RC25.tagObject}`))
    : null;
  const frozenRc23TagObject = (
    frozenRc23TagRef?.object?.type === "tag"
    && frozenRc23TagRef.object.sha === FROZEN_RC23.tagObject
  )
    ? await getJson(apiUrl(`${repositoryPath}/git/tags/${FROZEN_RC23.tagObject}`))
    : null;
  const frozenRc22TagObject = (
    frozenRc22TagRef?.object?.type === "tag"
    && frozenRc22TagRef.object.sha === FROZEN_RC22.tagObject
  )
    ? await getJson(apiUrl(`${repositoryPath}/git/tags/${FROZEN_RC22.tagObject}`))
    : null;
  const frozenRc21TagObject = (
    frozenRc21TagRef?.object?.type === "tag"
    && frozenRc21TagRef.object.sha === FROZEN_RC21.tagObject
  )
    ? await getJson(apiUrl(`${repositoryPath}/git/tags/${FROZEN_RC21.tagObject}`))
    : null;
  const frozenRc18TagObject = (
    frozenRc18TagRef?.object?.type === "tag"
    && frozenRc18TagRef.object.sha === FROZEN_RC18.tagObject
  )
    ? await getJson(apiUrl(`${repositoryPath}/git/tags/${FROZEN_RC18.tagObject}`))
    : null;
  const frozenRc17TagObject = (
    frozenRc17TagRef?.object?.type === "tag"
    && frozenRc17TagRef.object.sha === FROZEN_RC17.tagObject
  )
    ? await getJson(apiUrl(`${repositoryPath}/git/tags/${FROZEN_RC17.tagObject}`))
    : null;
  const frozenRc16TagObject = (
    frozenRc16TagRef?.object?.type === "tag"
    && frozenRc16TagRef.object.sha === FROZEN_RC16.tagObject
  )
    ? await getJson(apiUrl(`${repositoryPath}/git/tags/${FROZEN_RC16.tagObject}`))
    : null;
  const frozenRc15TagObject = (
    frozenRc15TagRef?.object?.type === "tag"
    && frozenRc15TagRef.object.sha === FROZEN_RC15.tagObject
  )
    ? await getJson(apiUrl(`${repositoryPath}/git/tags/${FROZEN_RC15.tagObject}`))
    : null;
  const frozenRc14TagObject = (
    frozenRc14TagRef?.object?.type === "tag"
    && frozenRc14TagRef.object.sha === FROZEN_RC14.tagObject
  )
    ? await getJson(apiUrl(`${repositoryPath}/git/tags/${FROZEN_RC14.tagObject}`))
    : null;
  const frozenRc7TagObject = (
    frozenRc7TagRef?.object?.type === "tag"
    && frozenRc7TagRef.object.sha === FROZEN_RC7.tagObject
  )
    ? await getJson(apiUrl(`${repositoryPath}/git/tags/${FROZEN_RC7.tagObject}`))
    : null;
  const frozenRc8TagObject = (
    frozenRc8TagRef?.object?.type === "tag"
    && frozenRc8TagRef.object.sha === FROZEN_RC8.tagObject
  )
    ? await getJson(apiUrl(`${repositoryPath}/git/tags/${FROZEN_RC8.tagObject}`))
    : null;
  const frozenRc4TagObject = (
    frozenRc4TagRef?.object?.type === "tag"
    && frozenRc4TagRef.object.sha === FROZEN_RC4.tagObject
  )
    ? await getJson(apiUrl(`${repositoryPath}/git/tags/${FROZEN_RC4.tagObject}`))
    : null;
  const localTagObject = git(localRoot, ["rev-parse", `refs/tags/${expectedTag}`]).trim().toLowerCase();
  const localTree = localBlobs(localRoot, localCommit);
  const remoteBlobs = remoteTree.tree
    .filter(({ type }) => type === "blob")
    .map(({ mode, path: treePath, sha }) => ({ mode, path: treePath, sha }))
    .sort((left, right) => left.path.localeCompare(right.path, "en"));
  const localPathBlobs = localTree.map(({ path: treePath, sha }) => ({ path: treePath, sha }));
  const remotePathBlobs = remoteBlobs.map(({ path: treePath, sha }) => ({ path: treePath, sha }));
  const localTreeDigest = sha256(Buffer.from(`${JSON.stringify(localPathBlobs)}\n`, "utf8"));
  const remoteTreeDigest = sha256(Buffer.from(`${JSON.stringify(remotePathBlobs)}\n`, "utf8"));
  const violations = [];
  if (String(repository.full_name ?? "").toLowerCase() !== repositoryName.toLowerCase()) {
    violations.push({
      code: "REPOSITORY_IDENTITY_MISMATCH",
      expected: repositoryName,
      actual: repository.full_name ?? null,
    });
  }
  if (repository.private !== false || repository.visibility !== "public") {
    violations.push({
      code: "REPOSITORY_NOT_PUBLIC",
      private: repository.private ?? null,
      visibility: repository.visibility ?? null,
    });
  }
  if (repository.default_branch !== "main") {
    violations.push({ code: "DEFAULT_BRANCH_MISMATCH", expected: "main", actual: repository.default_branch ?? null });
  }
  if (repository.description !== EXPECTED_DESCRIPTION) {
    violations.push({
      code: "REPOSITORY_DESCRIPTION_MISMATCH",
      expected: EXPECTED_DESCRIPTION,
      actual: repository.description ?? null,
    });
  }
  if (
    mainRef.ref !== "refs/heads/main"
    || mainRef.object?.type !== "commit"
    || String(mainRef.object?.sha ?? "").toLowerCase() !== expectedCommit
  ) {
    violations.push({
      code: "REMOTE_MAIN_COMMIT_MISMATCH",
      expected: expectedCommit,
      actual: String(mainRef.object?.sha ?? "").toLowerCase() || null,
    });
  }
  const headNames = Array.isArray(headRefs)
    ? headRefs.map(({ ref }) => String(ref ?? "").replace(/^refs\/heads\//u, ""))
      .sort((left, right) => left.localeCompare(right, "en"))
    : [];
  if (headNames.length !== 1 || headNames[0] !== "main") {
    violations.push({ code: "HEAD_SET_MISMATCH", expected: ["main"], actual: headNames });
  }
  if (localCommit !== expectedCommit) {
    violations.push({ code: "LOCAL_HEAD_COMMIT_MISMATCH", expected: expectedCommit, actual: localCommit });
  }
  if (String(commitObject.sha ?? "").toLowerCase() !== expectedCommit || !/^[0-9a-f]{40}$/u.test(commitTreeSha)) {
    violations.push({
      code: "REMOTE_COMMIT_OBJECT_MISMATCH",
      expected: expectedCommit,
      actual: String(commitObject.sha ?? "").toLowerCase() || null,
    });
  }
  const currentParents = Array.isArray(commitObject.parents)
    ? commitObject.parents.map(({ sha }) => String(sha ?? "").toLowerCase())
    : [];
  if (currentParents.length !== 1 || currentParents[0] !== FAILED_RC42.commit) {
    violations.push({
      code: "REMOTE_RC43_PARENT_MISMATCH",
      expected: [FAILED_RC42.commit],
      actual: currentParents,
    });
  }
  const frozenRc32Parents = Array.isArray(frozenRc32CommitObject.parents)
    ? frozenRc32CommitObject.parents.map(({ sha }) => String(sha ?? "").toLowerCase())
    : [];
  if (
    String(frozenRc32CommitObject.sha ?? "").toLowerCase() !== FROZEN_RC32.commit
    || String(frozenRc32CommitObject.tree?.sha ?? "").toLowerCase() !== FROZEN_RC32.tree
    || frozenRc32Parents.length !== 1
    || frozenRc32Parents[0] !== FROZEN_RC32.parent
  ) {
    violations.push({
      code: "FROZEN_RC32_COMMIT_MISMATCH",
      expected: { commit: FROZEN_RC32.commit, tree: FROZEN_RC32.tree, parents: [FROZEN_RC32.parent] },
      actual: {
        commit: String(frozenRc32CommitObject.sha ?? "").toLowerCase() || null,
        tree: String(frozenRc32CommitObject.tree?.sha ?? "").toLowerCase() || null,
        parents: frozenRc32Parents,
      },
    });
  }
  const frozenRc31Parents = Array.isArray(frozenRc31CommitObject.parents)
    ? frozenRc31CommitObject.parents.map(({ sha }) => String(sha ?? "").toLowerCase())
    : [];
  if (
    String(frozenRc31CommitObject.sha ?? "").toLowerCase() !== FROZEN_RC31.commit
    || String(frozenRc31CommitObject.tree?.sha ?? "").toLowerCase() !== FROZEN_RC31.tree
    || frozenRc31Parents.length !== 1
    || frozenRc31Parents[0] !== FROZEN_RC31.parent
  ) {
    violations.push({
      code: "FROZEN_RC31_COMMIT_MISMATCH",
      expected: { commit: FROZEN_RC31.commit, tree: FROZEN_RC31.tree, parents: [FROZEN_RC31.parent] },
      actual: {
        commit: String(frozenRc31CommitObject.sha ?? "").toLowerCase() || null,
        tree: String(frozenRc31CommitObject.tree?.sha ?? "").toLowerCase() || null,
        parents: frozenRc31Parents,
      },
    });
  }
  const frozenRc27Parents = Array.isArray(frozenRc27CommitObject.parents)
    ? frozenRc27CommitObject.parents.map(({ sha }) => String(sha ?? "").toLowerCase())
    : [];
  if (
    String(frozenRc27CommitObject.sha ?? "").toLowerCase() !== FROZEN_RC27.commit
    || String(frozenRc27CommitObject.tree?.sha ?? "").toLowerCase() !== FROZEN_RC27.tree
    || frozenRc27Parents.length !== 1
    || frozenRc27Parents[0] !== FROZEN_RC27.parent
  ) {
    violations.push({
      code: "FROZEN_RC27_COMMIT_MISMATCH",
      expected: { commit: FROZEN_RC27.commit, tree: FROZEN_RC27.tree, parents: [FROZEN_RC27.parent] },
      actual: {
        commit: String(frozenRc27CommitObject.sha ?? "").toLowerCase() || null,
        tree: String(frozenRc27CommitObject.tree?.sha ?? "").toLowerCase() || null,
        parents: frozenRc27Parents,
      },
    });
  }
  const frozenRc26Parents = Array.isArray(frozenRc26CommitObject.parents)
    ? frozenRc26CommitObject.parents.map(({ sha }) => String(sha ?? "").toLowerCase())
    : [];
  if (
    String(frozenRc26CommitObject.sha ?? "").toLowerCase() !== FROZEN_RC26.commit
    || String(frozenRc26CommitObject.tree?.sha ?? "").toLowerCase() !== FROZEN_RC26.tree
    || frozenRc26Parents.length !== 1
    || frozenRc26Parents[0] !== FROZEN_RC26.parent
  ) {
    violations.push({
      code: "FROZEN_RC26_COMMIT_MISMATCH",
      expected: { commit: FROZEN_RC26.commit, tree: FROZEN_RC26.tree, parents: [FROZEN_RC26.parent] },
      actual: {
        commit: String(frozenRc26CommitObject.sha ?? "").toLowerCase() || null,
        tree: String(frozenRc26CommitObject.tree?.sha ?? "").toLowerCase() || null,
        parents: frozenRc26Parents,
      },
    });
  }
  const frozenRc25Parents = Array.isArray(frozenRc25CommitObject.parents)
    ? frozenRc25CommitObject.parents.map(({ sha }) => String(sha ?? "").toLowerCase())
    : [];
  if (
    String(frozenRc25CommitObject.sha ?? "").toLowerCase() !== FROZEN_RC25.commit
    || String(frozenRc25CommitObject.tree?.sha ?? "").toLowerCase() !== FROZEN_RC25.tree
    || frozenRc25Parents.length !== 1
    || frozenRc25Parents[0] !== FROZEN_RC25.parent
  ) {
    violations.push({
      code: "FROZEN_RC25_COMMIT_MISMATCH",
      expected: { commit: FROZEN_RC25.commit, tree: FROZEN_RC25.tree, parents: [FROZEN_RC25.parent] },
      actual: {
        commit: String(frozenRc25CommitObject.sha ?? "").toLowerCase() || null,
        tree: String(frozenRc25CommitObject.tree?.sha ?? "").toLowerCase() || null,
        parents: frozenRc25Parents,
      },
    });
  }
  const failedRc24Parents = Array.isArray(failedRc24CommitObject.parents)
    ? failedRc24CommitObject.parents.map(({ sha }) => String(sha ?? "").toLowerCase())
    : [];
  if (
    String(failedRc24CommitObject.sha ?? "").toLowerCase() !== FAILED_RC24.commit
    || String(failedRc24CommitObject.tree?.sha ?? "").toLowerCase() !== FAILED_RC24.tree
    || failedRc24Parents.length !== 1
    || failedRc24Parents[0] !== FAILED_RC24.parent
  ) {
    violations.push({
      code: "FAILED_RC24_COMMIT_MISMATCH",
      expected: { commit: FAILED_RC24.commit, tree: FAILED_RC24.tree, parents: [FAILED_RC24.parent] },
      actual: {
        commit: String(failedRc24CommitObject.sha ?? "").toLowerCase() || null,
        tree: String(failedRc24CommitObject.tree?.sha ?? "").toLowerCase() || null,
        parents: failedRc24Parents,
      },
    });
  }
  const frozenRc23Parents = Array.isArray(frozenRc23CommitObject.parents)
    ? frozenRc23CommitObject.parents.map(({ sha }) => String(sha ?? "").toLowerCase())
    : [];
  if (
    String(frozenRc23CommitObject.sha ?? "").toLowerCase() !== FROZEN_RC23.commit
    || String(frozenRc23CommitObject.tree?.sha ?? "").toLowerCase() !== FROZEN_RC23.tree
    || frozenRc23Parents.length !== 1
    || frozenRc23Parents[0] !== FROZEN_RC23.parent
  ) {
    violations.push({
      code: "FROZEN_RC23_COMMIT_MISMATCH",
      expected: { commit: FROZEN_RC23.commit, tree: FROZEN_RC23.tree, parents: [FROZEN_RC23.parent] },
      actual: {
        commit: String(frozenRc23CommitObject.sha ?? "").toLowerCase() || null,
        tree: String(frozenRc23CommitObject.tree?.sha ?? "").toLowerCase() || null,
        parents: frozenRc23Parents,
      },
    });
  }
  const frozenRc22Parents = Array.isArray(frozenRc22CommitObject.parents)
    ? frozenRc22CommitObject.parents.map(({ sha }) => String(sha ?? "").toLowerCase())
    : [];
  if (
    String(frozenRc22CommitObject.sha ?? "").toLowerCase() !== FROZEN_RC22.commit
    || String(frozenRc22CommitObject.tree?.sha ?? "").toLowerCase() !== FROZEN_RC22.tree
    || frozenRc22Parents.length !== 1
    || frozenRc22Parents[0] !== FROZEN_RC22.parent
  ) {
    violations.push({
      code: "FROZEN_RC22_COMMIT_MISMATCH",
      expected: { commit: FROZEN_RC22.commit, tree: FROZEN_RC22.tree, parents: [FROZEN_RC22.parent] },
      actual: {
        commit: String(frozenRc22CommitObject.sha ?? "").toLowerCase() || null,
        tree: String(frozenRc22CommitObject.tree?.sha ?? "").toLowerCase() || null,
        parents: frozenRc22Parents,
      },
    });
  }
  const frozenRc21Parents = Array.isArray(frozenRc21CommitObject.parents)
    ? frozenRc21CommitObject.parents.map(({ sha }) => String(sha ?? "").toLowerCase())
    : [];
  if (
    String(frozenRc21CommitObject.sha ?? "").toLowerCase() !== FROZEN_RC21.commit
    || String(frozenRc21CommitObject.tree?.sha ?? "").toLowerCase() !== FROZEN_RC21.tree
    || frozenRc21Parents.length !== 1
    || frozenRc21Parents[0] !== FROZEN_RC21.parent
  ) {
    violations.push({
      code: "FROZEN_RC21_COMMIT_MISMATCH",
      expected: { commit: FROZEN_RC21.commit, tree: FROZEN_RC21.tree, parents: [FROZEN_RC21.parent] },
      actual: {
        commit: String(frozenRc21CommitObject.sha ?? "").toLowerCase() || null,
        tree: String(frozenRc21CommitObject.tree?.sha ?? "").toLowerCase() || null,
        parents: frozenRc21Parents,
      },
    });
  }
  const failedRc20Parents = Array.isArray(failedRc20CommitObject.parents)
    ? failedRc20CommitObject.parents.map(({ sha }) => String(sha ?? "").toLowerCase())
    : [];
  if (
    String(failedRc20CommitObject.sha ?? "").toLowerCase() !== FAILED_RC20.commit
    || String(failedRc20CommitObject.tree?.sha ?? "").toLowerCase() !== FAILED_RC20.tree
    || failedRc20Parents.length !== 1
    || failedRc20Parents[0] !== FAILED_RC20.parent
  ) {
    violations.push({
      code: "FAILED_RC20_COMMIT_MISMATCH",
      expected: {
        commit: FAILED_RC20.commit,
        tree: FAILED_RC20.tree,
        parents: [FAILED_RC20.parent],
      },
      actual: {
        commit: String(failedRc20CommitObject.sha ?? "").toLowerCase() || null,
        tree: String(failedRc20CommitObject.tree?.sha ?? "").toLowerCase() || null,
        parents: failedRc20Parents,
      },
    });
  }
  const frozenRc18Parents = Array.isArray(frozenRc18CommitObject.parents)
    ? frozenRc18CommitObject.parents.map(({ sha }) => String(sha ?? "").toLowerCase())
    : [];
  if (
    String(frozenRc18CommitObject.sha ?? "").toLowerCase() !== FROZEN_RC18.commit
    || String(frozenRc18CommitObject.tree?.sha ?? "").toLowerCase() !== FROZEN_RC18.tree
    || frozenRc18Parents.length !== 1
    || frozenRc18Parents[0] !== FROZEN_RC18.parent
  ) {
    violations.push({
      code: "FROZEN_RC18_COMMIT_MISMATCH",
      expected: { commit: FROZEN_RC18.commit, tree: FROZEN_RC18.tree, parents: [FROZEN_RC18.parent] },
      actual: {
        commit: String(frozenRc18CommitObject.sha ?? "").toLowerCase() || null,
        tree: String(frozenRc18CommitObject.tree?.sha ?? "").toLowerCase() || null,
        parents: frozenRc18Parents,
      },
    });
  }
  const frozenRc17Parents = Array.isArray(frozenRc17CommitObject.parents)
    ? frozenRc17CommitObject.parents.map(({ sha }) => String(sha ?? "").toLowerCase())
    : [];
  if (
    String(frozenRc17CommitObject.sha ?? "").toLowerCase() !== FROZEN_RC17.commit
    || String(frozenRc17CommitObject.tree?.sha ?? "").toLowerCase() !== FROZEN_RC17.tree
    || frozenRc17Parents.length !== 1
    || frozenRc17Parents[0] !== FROZEN_RC17.parent
  ) {
    violations.push({
      code: "FROZEN_RC17_COMMIT_MISMATCH",
      expected: { commit: FROZEN_RC17.commit, tree: FROZEN_RC17.tree, parents: [FROZEN_RC17.parent] },
      actual: {
        commit: String(frozenRc17CommitObject.sha ?? "").toLowerCase() || null,
        tree: String(frozenRc17CommitObject.tree?.sha ?? "").toLowerCase() || null,
        parents: frozenRc17Parents,
      },
    });
  }
  const frozenRc16Parents = Array.isArray(frozenRc16CommitObject.parents)
    ? frozenRc16CommitObject.parents.map(({ sha }) => String(sha ?? "").toLowerCase())
    : [];
  if (
    String(frozenRc16CommitObject.sha ?? "").toLowerCase() !== FROZEN_RC16.commit
    || String(frozenRc16CommitObject.tree?.sha ?? "").toLowerCase() !== FROZEN_RC16.tree
    || frozenRc16Parents.length !== 1
    || frozenRc16Parents[0] !== FROZEN_RC16.parent
  ) {
    violations.push({
      code: "FROZEN_RC16_COMMIT_MISMATCH",
      expected: { commit: FROZEN_RC16.commit, tree: FROZEN_RC16.tree, parents: [FROZEN_RC16.parent] },
      actual: {
        commit: String(frozenRc16CommitObject.sha ?? "").toLowerCase() || null,
        tree: String(frozenRc16CommitObject.tree?.sha ?? "").toLowerCase() || null,
        parents: frozenRc16Parents,
      },
    });
  }
  const frozenRc15Parents = Array.isArray(frozenRc15CommitObject.parents)
    ? frozenRc15CommitObject.parents.map(({ sha }) => String(sha ?? "").toLowerCase())
    : [];
  if (
    String(frozenRc15CommitObject.sha ?? "").toLowerCase() !== FROZEN_RC15.commit
    || String(frozenRc15CommitObject.tree?.sha ?? "").toLowerCase() !== FROZEN_RC15.tree
    || frozenRc15Parents.length !== 1
    || frozenRc15Parents[0] !== FROZEN_RC15.parent
  ) {
    violations.push({
      code: "FROZEN_RC15_COMMIT_MISMATCH",
      expected: { commit: FROZEN_RC15.commit, tree: FROZEN_RC15.tree, parents: [FROZEN_RC15.parent] },
      actual: {
        commit: String(frozenRc15CommitObject.sha ?? "").toLowerCase() || null,
        tree: String(frozenRc15CommitObject.tree?.sha ?? "").toLowerCase() || null,
        parents: frozenRc15Parents,
      },
    });
  }
  const frozenRc14Parents = Array.isArray(frozenRc14CommitObject.parents)
    ? frozenRc14CommitObject.parents.map(({ sha }) => String(sha ?? "").toLowerCase())
    : [];
  if (
    String(frozenRc14CommitObject.sha ?? "").toLowerCase() !== FROZEN_RC14.commit
    || String(frozenRc14CommitObject.tree?.sha ?? "").toLowerCase() !== FROZEN_RC14.tree
    || frozenRc14Parents.length !== 1
    || frozenRc14Parents[0] !== FROZEN_RC14.parent
  ) {
    violations.push({
      code: "FROZEN_RC14_COMMIT_MISMATCH",
      expected: { commit: FROZEN_RC14.commit, tree: FROZEN_RC14.tree, parents: [FROZEN_RC14.parent] },
      actual: {
        commit: String(frozenRc14CommitObject.sha ?? "").toLowerCase() || null,
        tree: String(frozenRc14CommitObject.tree?.sha ?? "").toLowerCase() || null,
        parents: frozenRc14Parents,
      },
    });
  }
  const failedRc13Parents = Array.isArray(failedRc13CommitObject.parents)
    ? failedRc13CommitObject.parents.map(({ sha }) => String(sha ?? "").toLowerCase())
    : [];
  if (
    String(failedRc13CommitObject.sha ?? "").toLowerCase() !== FAILED_RC13.commit
    || String(failedRc13CommitObject.tree?.sha ?? "").toLowerCase() !== FAILED_RC13.tree
    || failedRc13Parents.length !== 1
    || failedRc13Parents[0] !== FAILED_RC12.commit
  ) {
    violations.push({
      code: "FAILED_RC13_COMMIT_MISMATCH",
      expected: { commit: FAILED_RC13.commit, tree: FAILED_RC13.tree, parents: [FAILED_RC12.commit] },
      actual: {
        commit: String(failedRc13CommitObject.sha ?? "").toLowerCase() || null,
        tree: String(failedRc13CommitObject.tree?.sha ?? "").toLowerCase() || null,
        parents: failedRc13Parents,
      },
    });
  }
  const failedRc12Parents = Array.isArray(failedRc12CommitObject.parents)
    ? failedRc12CommitObject.parents.map(({ sha }) => String(sha ?? "").toLowerCase())
    : [];
  if (
    String(failedRc12CommitObject.sha ?? "").toLowerCase() !== FAILED_RC12.commit
    || String(failedRc12CommitObject.tree?.sha ?? "").toLowerCase() !== FAILED_RC12.tree
    || failedRc12Parents.length !== 1
    || failedRc12Parents[0] !== FAILED_RC11.commit
  ) {
    violations.push({
      code: "FAILED_RC12_COMMIT_MISMATCH",
      expected: { commit: FAILED_RC12.commit, tree: FAILED_RC12.tree, parents: [FAILED_RC11.commit] },
      actual: {
        commit: String(failedRc12CommitObject.sha ?? "").toLowerCase() || null,
        tree: String(failedRc12CommitObject.tree?.sha ?? "").toLowerCase() || null,
        parents: failedRc12Parents,
      },
    });
  }
  const failedRc11Parents = Array.isArray(failedRc11CommitObject.parents)
    ? failedRc11CommitObject.parents.map(({ sha }) => String(sha ?? "").toLowerCase())
    : [];
  if (
    String(failedRc11CommitObject.sha ?? "").toLowerCase() !== FAILED_RC11.commit
    || String(failedRc11CommitObject.tree?.sha ?? "").toLowerCase() !== FAILED_RC11.tree
    || failedRc11Parents.length !== 1
    || failedRc11Parents[0] !== FAILED_RC10.commit
  ) {
    violations.push({
      code: "FAILED_RC11_COMMIT_MISMATCH",
      expected: { commit: FAILED_RC11.commit, tree: FAILED_RC11.tree, parents: [FAILED_RC10.commit] },
      actual: {
        commit: String(failedRc11CommitObject.sha ?? "").toLowerCase() || null,
        tree: String(failedRc11CommitObject.tree?.sha ?? "").toLowerCase() || null,
        parents: failedRc11Parents,
      },
    });
  }
  const failedRc10Parents = Array.isArray(failedRc10CommitObject.parents)
    ? failedRc10CommitObject.parents.map(({ sha }) => String(sha ?? "").toLowerCase())
    : [];
  if (
    String(failedRc10CommitObject.sha ?? "").toLowerCase() !== FAILED_RC10.commit
    || String(failedRc10CommitObject.tree?.sha ?? "").toLowerCase() !== FAILED_RC10.tree
    || failedRc10Parents.length !== 1
    || failedRc10Parents[0] !== FAILED_RC9.commit
  ) {
    violations.push({
      code: "FAILED_RC10_COMMIT_MISMATCH",
      expected: { commit: FAILED_RC10.commit, tree: FAILED_RC10.tree, parents: [FAILED_RC9.commit] },
      actual: {
        commit: String(failedRc10CommitObject.sha ?? "").toLowerCase() || null,
        tree: String(failedRc10CommitObject.tree?.sha ?? "").toLowerCase() || null,
        parents: failedRc10Parents,
      },
    });
  }
  const failedRc9Parents = Array.isArray(failedRc9CommitObject.parents)
    ? failedRc9CommitObject.parents.map(({ sha }) => String(sha ?? "").toLowerCase())
    : [];
  if (
    String(failedRc9CommitObject.sha ?? "").toLowerCase() !== FAILED_RC9.commit
    || String(failedRc9CommitObject.tree?.sha ?? "").toLowerCase() !== FAILED_RC9.tree
    || failedRc9Parents.length !== 1
    || failedRc9Parents[0] !== FROZEN_RC8.commit
  ) {
    violations.push({
      code: "FAILED_RC9_COMMIT_MISMATCH",
      expected: { commit: FAILED_RC9.commit, tree: FAILED_RC9.tree, parents: [FROZEN_RC8.commit] },
      actual: {
        commit: String(failedRc9CommitObject.sha ?? "").toLowerCase() || null,
        tree: String(failedRc9CommitObject.tree?.sha ?? "").toLowerCase() || null,
        parents: failedRc9Parents,
      },
    });
  }
  const frozenRc8Parents = Array.isArray(frozenRc8CommitObject.parents)
    ? frozenRc8CommitObject.parents.map(({ sha }) => String(sha ?? "").toLowerCase())
    : [];
  if (
    String(frozenRc8CommitObject.sha ?? "").toLowerCase() !== FROZEN_RC8.commit
    || String(frozenRc8CommitObject.tree?.sha ?? "").toLowerCase() !== FROZEN_RC8.tree
    || frozenRc8Parents.length !== 1
    || frozenRc8Parents[0] !== FROZEN_RC7.commit
  ) {
    violations.push({
      code: "FROZEN_RC8_COMMIT_MISMATCH",
      expected: { commit: FROZEN_RC8.commit, tree: FROZEN_RC8.tree, parents: [FROZEN_RC7.commit] },
      actual: {
        commit: String(frozenRc8CommitObject.sha ?? "").toLowerCase() || null,
        tree: String(frozenRc8CommitObject.tree?.sha ?? "").toLowerCase() || null,
        parents: frozenRc8Parents,
      },
    });
  }
  const frozenRc7Parents = Array.isArray(frozenRc7CommitObject.parents)
    ? frozenRc7CommitObject.parents.map(({ sha }) => String(sha ?? "").toLowerCase())
    : [];
  if (
    String(frozenRc7CommitObject.sha ?? "").toLowerCase() !== FROZEN_RC7.commit
    || String(frozenRc7CommitObject.tree?.sha ?? "").toLowerCase() !== FROZEN_RC7.tree
    || frozenRc7Parents.length !== 1
    || frozenRc7Parents[0] !== FROZEN_RC6.commit
  ) {
    violations.push({
      code: "FROZEN_RC7_COMMIT_MISMATCH",
      expected: { commit: FROZEN_RC7.commit, tree: FROZEN_RC7.tree, parents: [FROZEN_RC6.commit] },
      actual: {
        commit: String(frozenRc7CommitObject.sha ?? "").toLowerCase() || null,
        tree: String(frozenRc7CommitObject.tree?.sha ?? "").toLowerCase() || null,
        parents: frozenRc7Parents,
      },
    });
  }
  const frozenRc6Parents = Array.isArray(frozenRc6CommitObject.parents)
    ? frozenRc6CommitObject.parents.map(({ sha }) => String(sha ?? "").toLowerCase())
    : [];
  if (
    String(frozenRc6CommitObject.sha ?? "").toLowerCase() !== FROZEN_RC6.commit
    || String(frozenRc6CommitObject.tree?.sha ?? "").toLowerCase() !== FROZEN_RC6.tree
    || frozenRc6Parents.length !== 1
    || frozenRc6Parents[0] !== FROZEN_RC5.commit
  ) {
    violations.push({
      code: "FROZEN_RC6_COMMIT_MISMATCH",
      expected: { commit: FROZEN_RC6.commit, tree: FROZEN_RC6.tree, parents: [FROZEN_RC5.commit] },
      actual: {
        commit: String(frozenRc6CommitObject.sha ?? "").toLowerCase() || null,
        tree: String(frozenRc6CommitObject.tree?.sha ?? "").toLowerCase() || null,
        parents: frozenRc6Parents,
      },
    });
  }
  const frozenRc5Parents = Array.isArray(frozenRc5CommitObject.parents)
    ? frozenRc5CommitObject.parents.map(({ sha }) => String(sha ?? "").toLowerCase())
    : [];
  if (
    String(frozenRc5CommitObject.sha ?? "").toLowerCase() !== FROZEN_RC5.commit
    || String(frozenRc5CommitObject.tree?.sha ?? "").toLowerCase() !== FROZEN_RC5.tree
    || frozenRc5Parents.length !== 1
    || frozenRc5Parents[0] !== FROZEN_RC4.commit
  ) {
    violations.push({
      code: "FROZEN_RC5_COMMIT_MISMATCH",
      expected: { commit: FROZEN_RC5.commit, tree: FROZEN_RC5.tree, parents: [FROZEN_RC4.commit] },
      actual: {
        commit: String(frozenRc5CommitObject.sha ?? "").toLowerCase() || null,
        tree: String(frozenRc5CommitObject.tree?.sha ?? "").toLowerCase() || null,
        parents: frozenRc5Parents,
      },
    });
  }
  const frozenRc4Parents = Array.isArray(frozenRc4CommitObject.parents)
    ? frozenRc4CommitObject.parents.map(({ sha }) => String(sha ?? "").toLowerCase())
    : [];
  if (
    String(frozenRc4CommitObject.sha ?? "").toLowerCase() !== FROZEN_RC4.commit
    || String(frozenRc4CommitObject.tree?.sha ?? "").toLowerCase() !== FROZEN_RC4.tree
    || frozenRc4Parents.length !== 0
  ) {
    violations.push({
      code: "FROZEN_RC4_COMMIT_MISMATCH",
      expected: { commit: FROZEN_RC4.commit, tree: FROZEN_RC4.tree, parents: [] },
      actual: {
        commit: String(frozenRc4CommitObject.sha ?? "").toLowerCase() || null,
        tree: String(frozenRc4CommitObject.tree?.sha ?? "").toLowerCase() || null,
        parents: frozenRc4Parents,
      },
    });
  }
  const tagNames = tagRefs
    .map(({ ref }) => String(ref ?? "").replace(/^refs\/tags\//u, ""))
    .sort((left, right) => left.localeCompare(right, "en"));
  const expectedTagNames = [
    FROZEN_RC4.tag,
    FROZEN_RC7.tag,
    FROZEN_RC8.tag,
    FROZEN_RC14.tag,
    FROZEN_RC15.tag,
    FROZEN_RC16.tag,
    FROZEN_RC17.tag,
    FROZEN_RC18.tag,
    FROZEN_RC21.tag,
    FROZEN_RC22.tag,
    FROZEN_RC23.tag,
    FROZEN_RC25.tag,
    FROZEN_RC26.tag,
    FROZEN_RC27.tag,
    FROZEN_RC31.tag,
    FROZEN_RC32.tag,
    expectedTag,
  ]
    .sort((left, right) => left.localeCompare(right, "en"));
  if (
    tagNames.length !== expectedTagNames.length
    || tagNames.some((name, index) => name !== expectedTagNames[index])
  ) {
    violations.push({ code: "TAG_SET_MISMATCH", expected: expectedTagNames, actual: tagNames });
  }
  const releaseTagNames = Array.isArray(releases)
    ? releases.map(({ tag_name: tagName }) => String(tagName ?? ""))
      .sort((left, right) => left.localeCompare(right, "en"))
    : [];
  if (
    releaseTagNames.length !== expectedTagNames.length
    || releaseTagNames.some((name, index) => name !== expectedTagNames[index])
  ) {
    violations.push({ code: "RELEASE_SET_MISMATCH", expected: expectedTagNames, actual: releaseTagNames });
  }
  if (failedRc5TagRef) {
    violations.push({
      code: "FAILED_RC5_TAG_PUBLISHED",
      tag: FROZEN_RC5.tag,
      objectType: failedRc5TagRef.object?.type ?? null,
      objectSha: failedRc5TagRef.object?.sha ?? null,
    });
  }
  if (failedRc6TagRef) {
    violations.push({
      code: "FAILED_RC6_TAG_PUBLISHED",
      tag: FROZEN_RC6.tag,
      objectType: failedRc6TagRef.object?.type ?? null,
      objectSha: failedRc6TagRef.object?.sha ?? null,
    });
  }
  if (failedRc9TagRef) {
    violations.push({
      code: "FAILED_RC9_TAG_PUBLISHED",
      tag: FAILED_RC9.tag,
      objectType: failedRc9TagRef.object?.type ?? null,
      objectSha: failedRc9TagRef.object?.sha ?? null,
    });
  }
  if (failedRc10TagRef) {
    violations.push({
      code: "FAILED_RC10_TAG_PUBLISHED",
      tag: FAILED_RC10.tag,
      objectType: failedRc10TagRef.object?.type ?? null,
      objectSha: failedRc10TagRef.object?.sha ?? null,
    });
  }
  if (failedRc11TagRef) {
    violations.push({
      code: "FAILED_RC11_TAG_PUBLISHED",
      tag: FAILED_RC11.tag,
      objectType: failedRc11TagRef.object?.type ?? null,
      objectSha: failedRc11TagRef.object?.sha ?? null,
    });
  }
  if (failedRc12TagRef) {
    violations.push({
      code: "FAILED_RC12_TAG_PUBLISHED",
      tag: FAILED_RC12.tag,
      objectType: failedRc12TagRef.object?.type ?? null,
      objectSha: failedRc12TagRef.object?.sha ?? null,
    });
  }
  if (failedRc13TagRef) {
    violations.push({
      code: "FAILED_RC13_TAG_PUBLISHED",
      tag: FAILED_RC13.tag,
      objectType: failedRc13TagRef.object?.type ?? null,
      objectSha: failedRc13TagRef.object?.sha ?? null,
    });
  }
  if (failedRc20TagRef) {
    violations.push({
      code: "FAILED_RC20_TAG_PUBLISHED",
      tag: FAILED_RC20.tag,
      objectType: failedRc20TagRef.object?.type ?? null,
      objectSha: failedRc20TagRef.object?.sha ?? null,
    });
  }
  if (failedRc24TagRef) {
    violations.push({
      code: "FAILED_RC24_TAG_PUBLISHED",
      tag: FAILED_RC24.tag,
      objectType: failedRc24TagRef.object?.type ?? null,
      objectSha: failedRc24TagRef.object?.sha ?? null,
    });
  }
  if (failedRc28TagRef) {
    violations.push({
      code: "FAILED_RC28_TAG_PUBLISHED",
      tag: FAILED_RC28.tag,
      objectType: failedRc28TagRef.object?.type ?? null,
      objectSha: failedRc28TagRef.object?.sha ?? null,
    });
  }
  if (failedRc29TagRef) {
    violations.push({
      code: "FAILED_RC29_TAG_PUBLISHED",
      tag: FAILED_RC29.tag,
      objectType: failedRc29TagRef.object?.type ?? null,
      objectSha: failedRc29TagRef.object?.sha ?? null,
    });
  }
  if (failedRc30TagRef) {
    violations.push({
      code: "FAILED_RC30_TAG_PUBLISHED",
      tag: FAILED_RC30.tag,
      objectType: failedRc30TagRef.object?.type ?? null,
      objectSha: failedRc30TagRef.object?.sha ?? null,
    });
  }
  if (failedRc33TagRef) {
    violations.push({
      code: "FAILED_RC33_TAG_PUBLISHED",
      tag: FAILED_RC33.tag,
      objectType: failedRc33TagRef.object?.type ?? null,
      objectSha: failedRc33TagRef.object?.sha ?? null,
    });
  }
  if (failedRc34TagRef) {
    violations.push({
      code: "FAILED_RC34_TAG_PUBLISHED",
      tag: FAILED_RC34.tag,
      objectType: failedRc34TagRef.object?.type ?? null,
      objectSha: failedRc34TagRef.object?.sha ?? null,
    });
  }
  if (failedRc35TagRef) {
    violations.push({
      code: "FAILED_RC35_TAG_PUBLISHED",
      tag: FAILED_RC35.tag,
      objectType: failedRc35TagRef.object?.type ?? null,
      objectSha: failedRc35TagRef.object?.sha ?? null,
    });
  }
  if (failedRc36TagRef) {
    violations.push({
      code: "FAILED_RC36_TAG_PUBLISHED",
      tag: FAILED_RC36.tag,
      objectType: failedRc36TagRef.object?.type ?? null,
      objectSha: failedRc36TagRef.object?.sha ?? null,
    });
  }
  if (failedRc37TagRef) {
    violations.push({
      code: "FAILED_RC37_TAG_PUBLISHED",
      tag: FAILED_RC37.tag,
      objectType: failedRc37TagRef.object?.type ?? null,
      objectSha: failedRc37TagRef.object?.sha ?? null,
    });
  }
  if (failedRc38TagRef) {
    violations.push({
      code: "FAILED_RC38_TAG_PUBLISHED",
      tag: FAILED_RC38.tag,
      objectType: failedRc38TagRef.object?.type ?? null,
      objectSha: failedRc38TagRef.object?.sha ?? null,
    });
  }
  if (failedRc39TagRef) {
    violations.push({
      code: "FAILED_RC39_TAG_PUBLISHED",
      tag: FAILED_RC39.tag,
      objectType: failedRc39TagRef.object?.type ?? null,
      objectSha: failedRc39TagRef.object?.sha ?? null,
    });
  }
  if (failedRc40TagRef) {
    violations.push({
      code: "FAILED_RC40_TAG_PUBLISHED",
      tag: FAILED_RC40.tag,
      objectType: failedRc40TagRef.object?.type ?? null,
      objectSha: failedRc40TagRef.object?.sha ?? null,
    });
  }
  if (failedRc41TagRef) {
    violations.push({
      code: "FAILED_RC41_TAG_PUBLISHED",
      tag: FAILED_RC41.tag,
      objectType: failedRc41TagRef.object?.type ?? null,
      objectSha: failedRc41TagRef.object?.sha ?? null,
    });
  }
  if (failedRc42TagRef) {
    violations.push({
      code: "FAILED_RC42_TAG_PUBLISHED",
      tag: FAILED_RC42.tag,
      objectType: failedRc42TagRef.object?.type ?? null,
      objectSha: failedRc42TagRef.object?.sha ?? null,
    });
  }
  if (!expectedTagRef) {
    violations.push({ code: "EXPECTED_TAG_MISSING", tag: expectedTag });
  } else if (expectedTagRef.object?.type !== "tag") {
    violations.push({
      code: "TAG_NOT_ANNOTATED",
      tag: expectedTag,
      actualType: expectedTagRef.object?.type ?? null,
    });
  } else if (String(expectedTagRef.object.sha ?? "").toLowerCase() !== localTagObject) {
    violations.push({
      code: "TAG_OBJECT_IDENTITY_MISMATCH",
      tag: expectedTag,
      expected: localTagObject,
      actual: String(expectedTagRef.object.sha ?? "").toLowerCase() || null,
    });
  } else if (
    tagObject?.sha !== expectedTagRef.object.sha
    || tagObject?.tag !== expectedTag
    || tagObject?.object?.type !== "commit"
    || String(tagObject?.object?.sha ?? "").toLowerCase() !== expectedCommit
  ) {
    violations.push({
      code: "TAG_OBJECT_MISMATCH",
      tag: expectedTag,
      expectedCommit,
      actualCommit: String(tagObject?.object?.sha ?? "").toLowerCase() || null,
    });
  }
  if (!frozenRc31TagRef) {
    violations.push({ code: "FROZEN_RC31_TAG_MISSING", tag: FROZEN_RC31.tag });
  } else if (frozenRc31TagRef.object?.type !== "tag") {
    violations.push({
      code: "FROZEN_RC31_TAG_NOT_ANNOTATED",
      tag: FROZEN_RC31.tag,
      actualType: frozenRc31TagRef.object?.type ?? null,
    });
  } else if (frozenRc31TagRef.object.sha !== FROZEN_RC31.tagObject) {
    violations.push({
      code: "FROZEN_RC31_TAG_OBJECT_MISMATCH",
      tag: FROZEN_RC31.tag,
      expected: FROZEN_RC31.tagObject,
      actual: frozenRc31TagRef.object.sha ?? null,
    });
  }
  if (!frozenRc32TagRef) {
    violations.push({ code: "FROZEN_RC32_TAG_MISSING", tag: FROZEN_RC32.tag });
  } else if (frozenRc32TagRef.object?.type !== "tag") {
    violations.push({
      code: "FROZEN_RC32_TAG_NOT_ANNOTATED",
      tag: FROZEN_RC32.tag,
      actualType: frozenRc32TagRef.object?.type ?? null,
    });
  } else if (frozenRc32TagRef.object.sha !== FROZEN_RC32.tagObject) {
    violations.push({
      code: "FROZEN_RC32_TAG_OBJECT_MISMATCH",
      tag: FROZEN_RC32.tag,
      expected: FROZEN_RC32.tagObject,
      actual: frozenRc32TagRef.object.sha ?? null,
    });
  }
  if (!frozenRc4TagRef) {
    violations.push({ code: "FROZEN_RC4_TAG_MISSING", tag: FROZEN_RC4.tag });
  } else if (frozenRc4TagRef.object?.type !== "tag") {
    violations.push({
      code: "FROZEN_RC4_TAG_NOT_ANNOTATED",
      tag: FROZEN_RC4.tag,
      actualType: frozenRc4TagRef.object?.type ?? null,
    });
  } else if (frozenRc4TagRef.object.sha !== FROZEN_RC4.tagObject) {
    violations.push({
      code: "FROZEN_RC4_TAG_OBJECT_MISMATCH",
      tag: FROZEN_RC4.tag,
      expected: FROZEN_RC4.tagObject,
      actual: frozenRc4TagRef.object.sha ?? null,
    });
  } else if (
    frozenRc4TagObject?.sha !== FROZEN_RC4.tagObject
    || frozenRc4TagObject?.tag !== FROZEN_RC4.tag
    || frozenRc4TagObject?.object?.type !== "commit"
    || String(frozenRc4TagObject?.object?.sha ?? "").toLowerCase() !== FROZEN_RC4.commit
  ) {
    violations.push({
      code: "FROZEN_RC4_TAG_TARGET_MISMATCH",
      tag: FROZEN_RC4.tag,
      expectedCommit: FROZEN_RC4.commit,
      actualCommit: String(frozenRc4TagObject?.object?.sha ?? "").toLowerCase() || null,
    });
  }
  if (!frozenRc7TagRef) {
    violations.push({ code: "FROZEN_RC7_TAG_MISSING", tag: FROZEN_RC7.tag });
  } else if (frozenRc7TagRef.object?.type !== "tag") {
    violations.push({
      code: "FROZEN_RC7_TAG_NOT_ANNOTATED",
      tag: FROZEN_RC7.tag,
      actualType: frozenRc7TagRef.object?.type ?? null,
    });
  } else if (frozenRc7TagRef.object.sha !== FROZEN_RC7.tagObject) {
    violations.push({
      code: "FROZEN_RC7_TAG_OBJECT_MISMATCH",
      tag: FROZEN_RC7.tag,
      expected: FROZEN_RC7.tagObject,
      actual: frozenRc7TagRef.object.sha ?? null,
    });
  } else if (
    frozenRc7TagObject?.sha !== FROZEN_RC7.tagObject
    || frozenRc7TagObject?.tag !== FROZEN_RC7.tag
    || frozenRc7TagObject?.object?.type !== "commit"
    || String(frozenRc7TagObject?.object?.sha ?? "").toLowerCase() !== FROZEN_RC7.commit
  ) {
    violations.push({
      code: "FROZEN_RC7_TAG_TARGET_MISMATCH",
      tag: FROZEN_RC7.tag,
      expectedCommit: FROZEN_RC7.commit,
      actualCommit: String(frozenRc7TagObject?.object?.sha ?? "").toLowerCase() || null,
    });
  }
  if (!frozenRc8TagRef) {
    violations.push({ code: "FROZEN_RC8_TAG_MISSING", tag: FROZEN_RC8.tag });
  } else if (frozenRc8TagRef.object?.type !== "tag") {
    violations.push({
      code: "FROZEN_RC8_TAG_NOT_ANNOTATED",
      tag: FROZEN_RC8.tag,
      actualType: frozenRc8TagRef.object?.type ?? null,
    });
  } else if (frozenRc8TagRef.object.sha !== FROZEN_RC8.tagObject) {
    violations.push({
      code: "FROZEN_RC8_TAG_OBJECT_MISMATCH",
      tag: FROZEN_RC8.tag,
      expected: FROZEN_RC8.tagObject,
      actual: frozenRc8TagRef.object.sha ?? null,
    });
  } else if (
    frozenRc8TagObject?.sha !== FROZEN_RC8.tagObject
    || frozenRc8TagObject?.tag !== FROZEN_RC8.tag
    || frozenRc8TagObject?.object?.type !== "commit"
    || String(frozenRc8TagObject?.object?.sha ?? "").toLowerCase() !== FROZEN_RC8.commit
  ) {
    violations.push({
      code: "FROZEN_RC8_TAG_TARGET_MISMATCH",
      tag: FROZEN_RC8.tag,
      expectedCommit: FROZEN_RC8.commit,
      actualCommit: String(frozenRc8TagObject?.object?.sha ?? "").toLowerCase() || null,
    });
  }
  if (!frozenRc14TagRef) {
    violations.push({ code: "FROZEN_RC14_TAG_MISSING", tag: FROZEN_RC14.tag });
  } else if (frozenRc14TagRef.object?.type !== "tag") {
    violations.push({
      code: "FROZEN_RC14_TAG_NOT_ANNOTATED",
      tag: FROZEN_RC14.tag,
      actualType: frozenRc14TagRef.object?.type ?? null,
    });
  } else if (frozenRc14TagRef.object.sha !== FROZEN_RC14.tagObject) {
    violations.push({
      code: "FROZEN_RC14_TAG_OBJECT_MISMATCH",
      tag: FROZEN_RC14.tag,
      expected: FROZEN_RC14.tagObject,
      actual: frozenRc14TagRef.object.sha ?? null,
    });
  } else if (
    frozenRc14TagObject?.sha !== FROZEN_RC14.tagObject
    || frozenRc14TagObject?.tag !== FROZEN_RC14.tag
    || frozenRc14TagObject?.object?.type !== "commit"
    || String(frozenRc14TagObject?.object?.sha ?? "").toLowerCase() !== FROZEN_RC14.commit
  ) {
    violations.push({
      code: "FROZEN_RC14_TAG_TARGET_MISMATCH",
      tag: FROZEN_RC14.tag,
      expectedCommit: FROZEN_RC14.commit,
      actualCommit: String(frozenRc14TagObject?.object?.sha ?? "").toLowerCase() || null,
    });
  }
  if (!frozenRc15TagRef) {
    violations.push({ code: "FROZEN_RC15_TAG_MISSING", tag: FROZEN_RC15.tag });
  } else if (frozenRc15TagRef.object?.type !== "tag") {
    violations.push({
      code: "FROZEN_RC15_TAG_NOT_ANNOTATED",
      tag: FROZEN_RC15.tag,
      actualType: frozenRc15TagRef.object?.type ?? null,
    });
  } else if (frozenRc15TagRef.object.sha !== FROZEN_RC15.tagObject) {
    violations.push({
      code: "FROZEN_RC15_TAG_OBJECT_MISMATCH",
      tag: FROZEN_RC15.tag,
      expected: FROZEN_RC15.tagObject,
      actual: frozenRc15TagRef.object.sha ?? null,
    });
  } else if (
    frozenRc15TagObject?.sha !== FROZEN_RC15.tagObject
    || frozenRc15TagObject?.tag !== FROZEN_RC15.tag
    || frozenRc15TagObject?.object?.type !== "commit"
    || String(frozenRc15TagObject?.object?.sha ?? "").toLowerCase() !== FROZEN_RC15.commit
  ) {
    violations.push({
      code: "FROZEN_RC15_TAG_TARGET_MISMATCH",
      tag: FROZEN_RC15.tag,
      expectedCommit: FROZEN_RC15.commit,
      actualCommit: String(frozenRc15TagObject?.object?.sha ?? "").toLowerCase() || null,
    });
  }
  if (!frozenRc16TagRef) {
    violations.push({ code: "FROZEN_RC16_TAG_MISSING", tag: FROZEN_RC16.tag });
  } else if (frozenRc16TagRef.object?.type !== "tag") {
    violations.push({
      code: "FROZEN_RC16_TAG_NOT_ANNOTATED",
      tag: FROZEN_RC16.tag,
      actualType: frozenRc16TagRef.object?.type ?? null,
    });
  } else if (frozenRc16TagRef.object.sha !== FROZEN_RC16.tagObject) {
    violations.push({
      code: "FROZEN_RC16_TAG_OBJECT_MISMATCH",
      tag: FROZEN_RC16.tag,
      expected: FROZEN_RC16.tagObject,
      actual: frozenRc16TagRef.object.sha ?? null,
    });
  } else if (
    frozenRc16TagObject?.sha !== FROZEN_RC16.tagObject
    || frozenRc16TagObject?.tag !== FROZEN_RC16.tag
    || frozenRc16TagObject?.object?.type !== "commit"
    || String(frozenRc16TagObject?.object?.sha ?? "").toLowerCase() !== FROZEN_RC16.commit
  ) {
    violations.push({
      code: "FROZEN_RC16_TAG_TARGET_MISMATCH",
      tag: FROZEN_RC16.tag,
      expectedCommit: FROZEN_RC16.commit,
      actualCommit: String(frozenRc16TagObject?.object?.sha ?? "").toLowerCase() || null,
    });
  }
  if (!frozenRc17TagRef) {
    violations.push({ code: "FROZEN_RC17_TAG_MISSING", tag: FROZEN_RC17.tag });
  } else if (frozenRc17TagRef.object?.type !== "tag") {
    violations.push({
      code: "FROZEN_RC17_TAG_NOT_ANNOTATED",
      tag: FROZEN_RC17.tag,
      actualType: frozenRc17TagRef.object?.type ?? null,
    });
  } else if (frozenRc17TagRef.object.sha !== FROZEN_RC17.tagObject) {
    violations.push({
      code: "FROZEN_RC17_TAG_OBJECT_MISMATCH",
      tag: FROZEN_RC17.tag,
      expected: FROZEN_RC17.tagObject,
      actual: frozenRc17TagRef.object.sha ?? null,
    });
  } else if (
    frozenRc17TagObject?.sha !== FROZEN_RC17.tagObject
    || frozenRc17TagObject?.tag !== FROZEN_RC17.tag
    || frozenRc17TagObject?.object?.type !== "commit"
    || String(frozenRc17TagObject?.object?.sha ?? "").toLowerCase() !== FROZEN_RC17.commit
  ) {
    violations.push({
      code: "FROZEN_RC17_TAG_TARGET_MISMATCH",
      tag: FROZEN_RC17.tag,
      expectedCommit: FROZEN_RC17.commit,
      actualCommit: String(frozenRc17TagObject?.object?.sha ?? "").toLowerCase() || null,
    });
  }
  if (!frozenRc18TagRef) {
    violations.push({ code: "FROZEN_RC18_TAG_MISSING", tag: FROZEN_RC18.tag });
  } else if (frozenRc18TagRef.object?.type !== "tag") {
    violations.push({
      code: "FROZEN_RC18_TAG_NOT_ANNOTATED",
      tag: FROZEN_RC18.tag,
      actualType: frozenRc18TagRef.object?.type ?? null,
    });
  } else if (frozenRc18TagRef.object.sha !== FROZEN_RC18.tagObject) {
    violations.push({
      code: "FROZEN_RC18_TAG_OBJECT_MISMATCH",
      tag: FROZEN_RC18.tag,
      expected: FROZEN_RC18.tagObject,
      actual: frozenRc18TagRef.object.sha ?? null,
    });
  } else if (
    frozenRc18TagObject?.sha !== FROZEN_RC18.tagObject
    || frozenRc18TagObject?.tag !== FROZEN_RC18.tag
    || frozenRc18TagObject?.object?.type !== "commit"
    || String(frozenRc18TagObject?.object?.sha ?? "").toLowerCase() !== FROZEN_RC18.commit
  ) {
    violations.push({
      code: "FROZEN_RC18_TAG_TARGET_MISMATCH",
      tag: FROZEN_RC18.tag,
      expectedCommit: FROZEN_RC18.commit,
      actualCommit: String(frozenRc18TagObject?.object?.sha ?? "").toLowerCase() || null,
    });
  }
  if (!frozenRc21TagRef) {
    violations.push({ code: "FROZEN_RC21_TAG_MISSING", tag: FROZEN_RC21.tag });
  } else if (frozenRc21TagRef.object?.type !== "tag") {
    violations.push({
      code: "FROZEN_RC21_TAG_NOT_ANNOTATED",
      tag: FROZEN_RC21.tag,
      actualType: frozenRc21TagRef.object?.type ?? null,
    });
  } else if (frozenRc21TagRef.object.sha !== FROZEN_RC21.tagObject) {
    violations.push({
      code: "FROZEN_RC21_TAG_OBJECT_MISMATCH",
      tag: FROZEN_RC21.tag,
      expected: FROZEN_RC21.tagObject,
      actual: frozenRc21TagRef.object.sha ?? null,
    });
  } else if (
    frozenRc21TagObject?.sha !== FROZEN_RC21.tagObject
    || frozenRc21TagObject?.tag !== FROZEN_RC21.tag
    || frozenRc21TagObject?.object?.type !== "commit"
    || String(frozenRc21TagObject?.object?.sha ?? "").toLowerCase() !== FROZEN_RC21.commit
  ) {
    violations.push({
      code: "FROZEN_RC21_TAG_TARGET_MISMATCH",
      tag: FROZEN_RC21.tag,
      expectedCommit: FROZEN_RC21.commit,
      actualCommit: String(frozenRc21TagObject?.object?.sha ?? "").toLowerCase() || null,
    });
  }
  if (!frozenRc22TagRef) {
    violations.push({ code: "FROZEN_RC22_TAG_MISSING", tag: FROZEN_RC22.tag });
  } else if (frozenRc22TagRef.object?.type !== "tag") {
    violations.push({
      code: "FROZEN_RC22_TAG_NOT_ANNOTATED",
      tag: FROZEN_RC22.tag,
      actualType: frozenRc22TagRef.object?.type ?? null,
    });
  } else if (frozenRc22TagRef.object.sha !== FROZEN_RC22.tagObject) {
    violations.push({
      code: "FROZEN_RC22_TAG_OBJECT_MISMATCH",
      tag: FROZEN_RC22.tag,
      expected: FROZEN_RC22.tagObject,
      actual: frozenRc22TagRef.object.sha ?? null,
    });
  } else if (
    frozenRc22TagObject?.sha !== FROZEN_RC22.tagObject
    || frozenRc22TagObject?.tag !== FROZEN_RC22.tag
    || frozenRc22TagObject?.object?.type !== "commit"
    || String(frozenRc22TagObject?.object?.sha ?? "").toLowerCase() !== FROZEN_RC22.commit
  ) {
    violations.push({
      code: "FROZEN_RC22_TAG_TARGET_MISMATCH",
      tag: FROZEN_RC22.tag,
      expectedCommit: FROZEN_RC22.commit,
      actualCommit: String(frozenRc22TagObject?.object?.sha ?? "").toLowerCase() || null,
    });
  }
  if (!frozenRc23TagRef) {
    violations.push({ code: "FROZEN_RC23_TAG_MISSING", tag: FROZEN_RC23.tag });
  } else if (frozenRc23TagRef.object?.type !== "tag") {
    violations.push({
      code: "FROZEN_RC23_TAG_NOT_ANNOTATED",
      tag: FROZEN_RC23.tag,
      actualType: frozenRc23TagRef.object?.type ?? null,
    });
  } else if (frozenRc23TagRef.object.sha !== FROZEN_RC23.tagObject) {
    violations.push({
      code: "FROZEN_RC23_TAG_OBJECT_MISMATCH",
      tag: FROZEN_RC23.tag,
      expected: FROZEN_RC23.tagObject,
      actual: frozenRc23TagRef.object.sha ?? null,
    });
  } else if (
    frozenRc23TagObject?.sha !== FROZEN_RC23.tagObject
    || frozenRc23TagObject?.tag !== FROZEN_RC23.tag
    || frozenRc23TagObject?.object?.type !== "commit"
    || String(frozenRc23TagObject?.object?.sha ?? "").toLowerCase() !== FROZEN_RC23.commit
  ) {
    violations.push({
      code: "FROZEN_RC23_TAG_TARGET_MISMATCH",
      tag: FROZEN_RC23.tag,
      expectedCommit: FROZEN_RC23.commit,
      actualCommit: String(frozenRc23TagObject?.object?.sha ?? "").toLowerCase() || null,
    });
  }
  if (!frozenRc25TagRef) {
    violations.push({ code: "FROZEN_RC25_TAG_MISSING", tag: FROZEN_RC25.tag });
  } else if (frozenRc25TagRef.object?.type !== "tag") {
    violations.push({
      code: "FROZEN_RC25_TAG_NOT_ANNOTATED",
      tag: FROZEN_RC25.tag,
      actualType: frozenRc25TagRef.object?.type ?? null,
    });
  } else if (frozenRc25TagRef.object.sha !== FROZEN_RC25.tagObject) {
    violations.push({
      code: "FROZEN_RC25_TAG_OBJECT_MISMATCH",
      tag: FROZEN_RC25.tag,
      expected: FROZEN_RC25.tagObject,
      actual: frozenRc25TagRef.object.sha ?? null,
    });
  } else if (
    frozenRc25TagObject?.sha !== FROZEN_RC25.tagObject
    || frozenRc25TagObject?.tag !== FROZEN_RC25.tag
    || frozenRc25TagObject?.object?.type !== "commit"
    || String(frozenRc25TagObject?.object?.sha ?? "").toLowerCase() !== FROZEN_RC25.commit
  ) {
    violations.push({
      code: "FROZEN_RC25_TAG_TARGET_MISMATCH",
      tag: FROZEN_RC25.tag,
      expectedCommit: FROZEN_RC25.commit,
      actualCommit: String(frozenRc25TagObject?.object?.sha ?? "").toLowerCase() || null,
    });
  }
  if (!frozenRc26TagRef) {
    violations.push({ code: "FROZEN_RC26_TAG_MISSING", tag: FROZEN_RC26.tag });
  } else if (frozenRc26TagRef.object?.type !== "tag") {
    violations.push({
      code: "FROZEN_RC26_TAG_NOT_ANNOTATED",
      tag: FROZEN_RC26.tag,
      actualType: frozenRc26TagRef.object?.type ?? null,
    });
  } else if (frozenRc26TagRef.object.sha !== FROZEN_RC26.tagObject) {
    violations.push({
      code: "FROZEN_RC26_TAG_OBJECT_MISMATCH",
      tag: FROZEN_RC26.tag,
      expected: FROZEN_RC26.tagObject,
      actual: frozenRc26TagRef.object.sha ?? null,
    });
  } else if (
    frozenRc26TagObject?.sha !== FROZEN_RC26.tagObject
    || frozenRc26TagObject?.tag !== FROZEN_RC26.tag
    || frozenRc26TagObject?.object?.type !== "commit"
    || String(frozenRc26TagObject?.object?.sha ?? "").toLowerCase() !== FROZEN_RC26.commit
  ) {
    violations.push({
      code: "FROZEN_RC26_TAG_TARGET_MISMATCH",
      tag: FROZEN_RC26.tag,
      expectedCommit: FROZEN_RC26.commit,
      actualCommit: String(frozenRc26TagObject?.object?.sha ?? "").toLowerCase() || null,
    });
  }
  if (!frozenRc27TagRef) {
    violations.push({ code: "FROZEN_RC27_TAG_MISSING", tag: FROZEN_RC27.tag });
  } else if (frozenRc27TagRef.object?.type !== "tag") {
    violations.push({
      code: "FROZEN_RC27_TAG_NOT_ANNOTATED",
      tag: FROZEN_RC27.tag,
      actualType: frozenRc27TagRef.object?.type ?? null,
    });
  } else if (frozenRc27TagRef.object.sha !== FROZEN_RC27.tagObject) {
    violations.push({
      code: "FROZEN_RC27_TAG_OBJECT_MISMATCH",
      tag: FROZEN_RC27.tag,
      expected: FROZEN_RC27.tagObject,
      actual: frozenRc27TagRef.object.sha ?? null,
    });
  } else if (
    frozenRc27TagObject?.sha !== FROZEN_RC27.tagObject
    || frozenRc27TagObject?.tag !== FROZEN_RC27.tag
    || frozenRc27TagObject?.object?.type !== "commit"
    || String(frozenRc27TagObject?.object?.sha ?? "").toLowerCase() !== FROZEN_RC27.commit
  ) {
    violations.push({
      code: "FROZEN_RC27_TAG_TARGET_MISMATCH",
      tag: FROZEN_RC27.tag,
      expectedCommit: FROZEN_RC27.commit,
      actualCommit: String(frozenRc27TagObject?.object?.sha ?? "").toLowerCase() || null,
    });
  }
  if (remoteTree.truncated !== false) {
    violations.push({ code: "REMOTE_TREE_TRUNCATED", actual: remoteTree.truncated });
  }
  if (String(remoteTree.sha ?? "").toLowerCase() !== commitTreeSha) {
    violations.push({
      code: "REMOTE_TREE_OBJECT_MISMATCH",
      expected: commitTreeSha,
      actual: String(remoteTree.sha ?? "").toLowerCase() || null,
    });
  }
  const seenRemotePaths = new Set();
  for (const entry of [...remoteTree.tree].sort((left, right) => left.path.localeCompare(right.path, "en"))) {
    if (seenRemotePaths.has(entry.path)) {
      violations.push({ code: "DUPLICATE_REMOTE_PATH", path: entry.path });
    }
    seenRemotePaths.add(entry.path);
    const reason = forbiddenPathReason(entry.path);
    if (reason) violations.push({ code: "FORBIDDEN_REMOTE_PATH", path: entry.path, reason });
  }
  if (remoteTreeDigest !== localTreeDigest) {
    violations.push({
      code: "REMOTE_LOCAL_TREE_MISMATCH",
      remoteBlobCount: remotePathBlobs.length,
      localBlobCount: localPathBlobs.length,
      remotePathBlobSha256: remoteTreeDigest,
      localPathBlobSha256: localTreeDigest,
    });
  }
  const expectedAssetNames = [
    `${expectedTag}.build-receipt.json`,
    `${expectedTag}.zip`,
    `${expectedTag}.zip.sha256`,
  ].sort((left, right) => left.localeCompare(right, "en"));
  const releaseAssets = Array.isArray(release.assets)
    ? [...release.assets].sort((left, right) => String(left.name).localeCompare(String(right.name), "en"))
    : [];
  const remoteAssetNames = releaseAssets.map(({ name }) => String(name));
  if (JSON.stringify(remoteAssetNames) !== JSON.stringify(expectedAssetNames)) {
    violations.push({
      code: "REMOTE_ASSET_SET_MISMATCH",
      expected: expectedAssetNames,
      actual: remoteAssetNames,
    });
  }
  const localAssetEntries = await fs.readdir(assetsRoot, { withFileTypes: true });
  const localAssetNames = localAssetEntries
    .map(({ name }) => name)
    .sort((left, right) => left.localeCompare(right, "en"));
  if (
    JSON.stringify(localAssetNames) !== JSON.stringify(expectedAssetNames)
    || localAssetEntries.some((entry) => !entry.isFile() || entry.isSymbolicLink())
  ) {
    violations.push({ code: "LOCAL_ASSET_SET_MISMATCH", expected: expectedAssetNames, actual: localAssetNames });
  }
  const assets = [];
  let releaseArtifactVerification = null;
  let releaseArtifactReceipt = null;
  let releaseArtifactSourceBindingVerified = false;
  let releaseArtifactTreeBindingVerified = false;
  let releaseArtifactAnnotatedTagBindingVerified = false;
  let verificationRoot = null;
  try {
    try {
      verificationRoot = await fs.mkdtemp(path.join(os.tmpdir(), "intranet-publication-assets-"));
    } catch {
      throw new LocalAssetFileError("Downloaded release asset staging failed");
    }
    await fs.chmod(verificationRoot, 0o700).catch(() => {});
    for (const name of expectedAssetNames) {
      const asset = releaseAssets.find((candidate) => candidate.name === name);
      if (!asset) continue;
      const localIdentity = await hashStableFile(path.join(assetsRoot, asset.name));
      const downloadedIdentity = await downloadAssetToFile(asset, path.join(verificationRoot, asset.name));
      const verifiedAsset = {
        name: asset.name,
        apiSize: asset.size,
        localSize: localIdentity.size,
        downloadedSize: downloadedIdentity.size,
        localSha256: localIdentity.sha256,
        downloadedSha256: downloadedIdentity.sha256,
        byteIdentical: localIdentity.size === downloadedIdentity.size
          && localIdentity.sha256 === downloadedIdentity.sha256,
      };
      assets.push(verifiedAsset);
      if (
        !Number.isSafeInteger(verifiedAsset.apiSize)
        || verifiedAsset.apiSize < 0
        || verifiedAsset.apiSize !== verifiedAsset.localSize
        || verifiedAsset.apiSize !== verifiedAsset.downloadedSize
      ) {
        violations.push({
          code: "ASSET_SIZE_MISMATCH",
          name: asset.name,
          apiSize: verifiedAsset.apiSize,
          localSize: verifiedAsset.localSize,
          downloadedSize: verifiedAsset.downloadedSize,
        });
      }
      if (!verifiedAsset.byteIdentical) {
        violations.push({
          code: "ASSET_DIGEST_MISMATCH",
          name: asset.name,
          localSha256: verifiedAsset.localSha256,
          downloadedSha256: verifiedAsset.downloadedSha256,
        });
      }
    }
    if (
      JSON.stringify(remoteAssetNames) === JSON.stringify(expectedAssetNames)
      && JSON.stringify(localAssetNames) === JSON.stringify(expectedAssetNames)
      && assets.length === expectedAssetNames.length
      && assets.every(({ byteIdentical }) => byteIdentical)
    ) {
      try {
        releaseArtifactVerification = await verifyReleaseArtifacts({
          archivePath: path.join(verificationRoot, `${expectedTag}.zip`),
          checksumPath: path.join(verificationRoot, `${expectedTag}.zip.sha256`),
          receiptPath: path.join(verificationRoot, `${expectedTag}.build-receipt.json`),
        });
        releaseArtifactReceipt = JSON.parse(
          await fs.readFile(path.join(verificationRoot, `${expectedTag}.build-receipt.json`), "utf8"),
        );
        const expectedSourceBinding = {
          product: { id: "intranet-script-core", version: "0.1.0-rc.43" },
          commit: expectedCommit,
          tag: { name: expectedTag, objectId: localTagObject, targetCommit: expectedCommit },
        };
        const actualSourceBinding = {
          product: releaseArtifactVerification.product,
          commit: releaseArtifactReceipt.sourceIdentity.commit,
          tag: releaseArtifactReceipt.sourceIdentity.tag,
        };
        releaseArtifactSourceBindingVerified = (
          actualSourceBinding.product?.id === expectedSourceBinding.product.id
          && actualSourceBinding.product?.version === expectedSourceBinding.product.version
          && actualSourceBinding.commit === expectedSourceBinding.commit
          && actualSourceBinding.tag?.name === expectedSourceBinding.tag.name
          && actualSourceBinding.tag?.objectId === expectedSourceBinding.tag.objectId
          && actualSourceBinding.tag?.targetCommit === expectedSourceBinding.tag.targetCommit
        );
        releaseArtifactTreeBindingVerified = (
          String(commitObject.sha ?? "").toLowerCase() === expectedCommit
          && String(remoteTree.sha ?? "").toLowerCase() === commitTreeSha
          && remoteTree.truncated === false
          && remoteTreeDigest === localTreeDigest
        );
        releaseArtifactAnnotatedTagBindingVerified = (
          expectedTagRef?.object?.type === "tag"
          && String(expectedTagRef.object.sha ?? "").toLowerCase() === localTagObject
          && String(tagObject?.sha ?? "").toLowerCase() === localTagObject
          && tagObject?.tag === expectedTag
          && tagObject?.object?.type === "commit"
          && String(tagObject.object.sha ?? "").toLowerCase() === expectedCommit
        );
        if (!releaseArtifactSourceBindingVerified) {
          violations.push({
            code: "RELEASE_ASSET_SOURCE_BINDING_MISMATCH",
            expected: expectedSourceBinding,
            actual: actualSourceBinding,
          });
        }
      } catch (error) {
        violations.push({
          code: "RELEASE_ASSET_VERIFICATION_FAILED",
          verificationCode: typeof error?.code === "string" ? error.code : "RELEASE_VERIFY_FAILED",
        });
      }
    }
  } finally {
    if (verificationRoot !== null) {
      const resolvedVerificationRoot = path.resolve(verificationRoot);
      const resolvedTemporaryRoot = path.resolve(os.tmpdir());
      if (
        path.dirname(resolvedVerificationRoot) !== resolvedTemporaryRoot
        || !path.basename(resolvedVerificationRoot).startsWith("intranet-publication-assets-")
      ) {
        throw new LocalAssetFileError("Downloaded release asset cleanup rejected");
      }
      try {
        await fs.rm(resolvedVerificationRoot, {
          recursive: true,
          force: true,
          maxRetries: 3,
          retryDelay: 100,
        });
      } catch {
        throw new LocalAssetFileError("Downloaded release asset cleanup failed");
      }
    }
  }
  const normalizedNotes = normalizeLf(notes);
  const normalizedBody = normalizeLf(release.body ?? "");
  const notesDigest = sha256(Buffer.from(normalizedNotes, "utf8"));
  const bodyDigest = sha256(Buffer.from(normalizedBody, "utf8"));
  if (release.tag_name !== expectedTag) {
    violations.push({ code: "RELEASE_TAG_MISMATCH", expected: expectedTag, actual: release.tag_name ?? null });
  }
  const expectedReleaseIdentity = {
    name: EXPECTED_RELEASE_NAME,
    targetCommitish: EXPECTED_RELEASE_TARGET,
  };
  const actualReleaseIdentity = {
    name: release.name ?? null,
    targetCommitish: release.target_commitish ?? null,
  };
  if (JSON.stringify(actualReleaseIdentity) !== JSON.stringify(expectedReleaseIdentity)) {
    violations.push({
      code: "RELEASE_IDENTITY_MISMATCH",
      expected: expectedReleaseIdentity,
      actual: actualReleaseIdentity,
    });
  }
  if (release.prerelease !== true || release.draft !== false) {
    violations.push({
      code: "RELEASE_STATE_MISMATCH",
      expected: { prerelease: true, draft: false },
      actual: { prerelease: release.prerelease ?? null, draft: release.draft ?? null },
    });
  }
  if (bodyDigest !== notesDigest) {
    violations.push({ code: "RELEASE_BODY_MISMATCH", notesSha256: notesDigest, bodySha256: bodyDigest });
  }
  if (failedRc5Release.exists) {
    violations.push({
      code: "FAILED_RC5_RELEASE_PUBLISHED",
      tag: FROZEN_RC5.tag,
      releaseId: failedRc5Release.value?.id ?? null,
    });
  }
  if (failedRc6Release.exists) {
    violations.push({
      code: "FAILED_RC6_RELEASE_PUBLISHED",
      tag: FROZEN_RC6.tag,
      releaseId: failedRc6Release.value?.id ?? null,
    });
  }
  if (failedRc9Release.exists) {
    violations.push({
      code: "FAILED_RC9_RELEASE_PUBLISHED",
      tag: FAILED_RC9.tag,
      releaseId: failedRc9Release.value?.id ?? null,
    });
  }
  if (failedRc10Release.exists) {
    violations.push({
      code: "FAILED_RC10_RELEASE_PUBLISHED",
      tag: FAILED_RC10.tag,
      releaseId: failedRc10Release.value?.id ?? null,
    });
  }
  if (failedRc11Release.exists) {
    violations.push({
      code: "FAILED_RC11_RELEASE_PUBLISHED",
      tag: FAILED_RC11.tag,
      releaseId: failedRc11Release.value?.id ?? null,
    });
  }
  if (failedRc12Release.exists) {
    violations.push({
      code: "FAILED_RC12_RELEASE_PUBLISHED",
      tag: FAILED_RC12.tag,
      releaseId: failedRc12Release.value?.id ?? null,
    });
  }
  if (failedRc13Release.exists) {
    violations.push({
      code: "FAILED_RC13_RELEASE_PUBLISHED",
      tag: FAILED_RC13.tag,
      releaseId: failedRc13Release.value?.id ?? null,
    });
  }
  if (failedRc20Release.exists) {
    violations.push({
      code: "FAILED_RC20_RELEASE_PUBLISHED",
      tag: FAILED_RC20.tag,
      releaseId: failedRc20Release.value?.id ?? null,
    });
  }
  if (failedRc24Release.exists) {
    violations.push({
      code: "FAILED_RC24_RELEASE_PUBLISHED",
      tag: FAILED_RC24.tag,
      releaseId: failedRc24Release.value?.id ?? null,
    });
  }
  if (failedRc28Release.exists) {
    violations.push({
      code: "FAILED_RC28_RELEASE_PUBLISHED",
      tag: FAILED_RC28.tag,
      releaseId: failedRc28Release.value?.id ?? null,
    });
  }
  if (failedRc29Release.exists) {
    violations.push({
      code: "FAILED_RC29_RELEASE_PUBLISHED",
      tag: FAILED_RC29.tag,
      releaseId: failedRc29Release.value?.id ?? null,
    });
  }
  if (failedRc30Release.exists) {
    violations.push({
      code: "FAILED_RC30_RELEASE_PUBLISHED",
      tag: FAILED_RC30.tag,
      releaseId: failedRc30Release.value?.id ?? null,
    });
  }
  if (failedRc33Release.exists) {
    violations.push({
      code: "FAILED_RC33_RELEASE_PUBLISHED",
      tag: FAILED_RC33.tag,
      releaseId: failedRc33Release.value?.id ?? null,
    });
  }
  if (failedRc34Release.exists) {
    violations.push({
      code: "FAILED_RC34_RELEASE_PUBLISHED",
      tag: FAILED_RC34.tag,
      releaseId: failedRc34Release.value?.id ?? null,
    });
  }
  if (failedRc35Release.exists) {
    violations.push({
      code: "FAILED_RC35_RELEASE_PUBLISHED",
      tag: FAILED_RC35.tag,
      releaseId: failedRc35Release.value?.id ?? null,
    });
  }
  if (failedRc36Release.exists) {
    violations.push({
      code: "FAILED_RC36_RELEASE_PUBLISHED",
      tag: FAILED_RC36.tag,
      releaseId: failedRc36Release.value?.id ?? null,
    });
  }
  if (failedRc37Release.exists) {
    violations.push({
      code: "FAILED_RC37_RELEASE_PUBLISHED",
      tag: FAILED_RC37.tag,
      releaseId: failedRc37Release.value?.id ?? null,
    });
  }
  if (failedRc38Release.exists) {
    violations.push({
      code: "FAILED_RC38_RELEASE_PUBLISHED",
      tag: FAILED_RC38.tag,
      releaseId: failedRc38Release.value?.id ?? null,
    });
  }
  if (failedRc39Release.exists) {
    violations.push({
      code: "FAILED_RC39_RELEASE_PUBLISHED",
      tag: FAILED_RC39.tag,
      releaseId: failedRc39Release.value?.id ?? null,
    });
  }
  if (failedRc40Release.exists) {
    violations.push({
      code: "FAILED_RC40_RELEASE_PUBLISHED",
      tag: FAILED_RC40.tag,
      releaseId: failedRc40Release.value?.id ?? null,
    });
  }
  if (failedRc41Release.exists) {
    violations.push({
      code: "FAILED_RC41_RELEASE_PUBLISHED",
      tag: FAILED_RC41.tag,
      releaseId: failedRc41Release.value?.id ?? null,
    });
  }
  if (failedRc42Release.exists) {
    violations.push({
      code: "FAILED_RC42_RELEASE_PUBLISHED",
      tag: FAILED_RC42.tag,
      releaseId: failedRc42Release.value?.id ?? null,
    });
  }

  const frozenRc4Publication = await verifyFrozenPublication({
    codePrefix: "FROZEN_RC4",
    downloadAsset,
    downloadSmallAssets: false,
    publication: FROZEN_RC4_PUBLICATION,
    release: frozenRc4Release,
    source: FROZEN_RC4,
    version: "0.1.0-rc.4",
    violations,
  });
  const frozenRc7Publication = await verifyFrozenPublication({
    codePrefix: "FROZEN_RC7",
    downloadAsset,
    downloadSmallAssets: false,
    publication: FROZEN_RC7_PUBLICATION,
    release: frozenRc7Release,
    source: FROZEN_RC7,
    version: "0.1.0-rc.7",
    violations,
  });
  const frozenRc8Publication = await verifyFrozenPublication({
    codePrefix: "FROZEN_RC8",
    downloadAsset,
    downloadSmallAssets: false,
    publication: FROZEN_RC8_PUBLICATION,
    release: frozenRc8Release,
    source: FROZEN_RC8,
    version: "0.1.0-rc.8",
    violations,
  });
  const frozenRc14Publication = await verifyFrozenPublication({
    codePrefix: "FROZEN_RC14",
    downloadAsset,
    downloadSmallAssets: false,
    publication: FROZEN_RC14_PUBLICATION,
    release: frozenRc14Release,
    source: FROZEN_RC14,
    version: "0.1.0-rc.14",
    violations,
  });
  const frozenRc15Publication = await verifyFrozenPublication({
    codePrefix: "FROZEN_RC15",
    downloadAsset,
    downloadSmallAssets: false,
    publication: FROZEN_RC15_PUBLICATION,
    release: frozenRc15Release,
    source: FROZEN_RC15,
    version: "0.1.0-rc.15",
    violations,
  });
  const frozenRc16Publication = await verifyFrozenPublication({
    codePrefix: "FROZEN_RC16",
    downloadAsset,
    downloadSmallAssets: false,
    publication: FROZEN_RC16_PUBLICATION,
    release: frozenRc16Release,
    source: FROZEN_RC16,
    version: "0.1.0-rc.16",
    violations,
  });
  const frozenRc17Publication = await verifyFrozenPublication({
    codePrefix: "FROZEN_RC17",
    downloadAsset,
    downloadSmallAssets: false,
    publication: FROZEN_RC17_PUBLICATION,
    release: frozenRc17Release,
    source: FROZEN_RC17,
    version: "0.1.0-rc.17",
    violations,
  });
  const frozenRc18Publication = await verifyFrozenPublication({
    codePrefix: "FROZEN_RC18",
    downloadAsset,
    downloadSmallAssets: false,
    publication: FROZEN_RC18_PUBLICATION,
    release: frozenRc18Release,
    source: FROZEN_RC18,
    version: "0.1.0-rc.18",
    violations,
  });
  const frozenRc21Publication = await verifyFrozenPublication({
    codePrefix: "FROZEN_RC21",
    downloadAsset,
    publication: FROZEN_RC21_PUBLICATION,
    release: frozenRc21Release,
    source: FROZEN_RC21,
    version: "0.1.0-rc.21",
    violations,
  });
  const frozenRc22Publication = await verifyFrozenPublication({
    codePrefix: "FROZEN_RC22",
    downloadAsset,
    publication: FROZEN_RC22_PUBLICATION,
    release: frozenRc22Release,
    source: FROZEN_RC22,
    version: "0.1.0-rc.22",
    violations,
  });
  const frozenRc23Publication = await verifyFrozenPublication({
    codePrefix: "FROZEN_RC23",
    downloadAsset,
    publication: FROZEN_RC23_PUBLICATION,
    release: frozenRc23Release,
    source: FROZEN_RC23,
    version: "0.1.0-rc.23",
    violations,
  });
  const frozenRc25Publication = await verifyFrozenPublication({
    codePrefix: "FROZEN_RC25",
    downloadAsset,
    publication: FROZEN_RC25_PUBLICATION,
    release: frozenRc25Release,
    source: FROZEN_RC25,
    version: "0.1.0-rc.25",
    violations,
  });
  const frozenRc26Publication = await verifyFrozenPublication({
    codePrefix: "FROZEN_RC26",
    downloadAsset,
    publication: FROZEN_RC26_PUBLICATION,
    release: frozenRc26Release,
    source: FROZEN_RC26,
    version: "0.1.0-rc.26",
    violations,
  });
  const frozenRc27Publication = await verifyFrozenPublication({
    codePrefix: "FROZEN_RC27",
    downloadAsset,
    downloadSmallAssets: false,
    publication: FROZEN_RC27_PUBLICATION,
    release: frozenRc27Release,
    source: FROZEN_RC27,
    version: "0.1.0-rc.27",
    violations,
  });
  const frozenRc31Publication = await verifyFrozenPublication({
    codePrefix: "FROZEN_RC31",
    downloadAsset,
    downloadSmallAssets: false,
    publication: FROZEN_RC31_PUBLICATION,
    release: frozenRc31Release,
    source: FROZEN_RC31,
    version: "0.1.0-rc.31",
    violations,
  });
  const frozenRc32Publication = await verifyFrozenPublication({
    codePrefix: "FROZEN_RC32",
    downloadAsset,
    downloadSmallAssets: false,
    publication: FROZEN_RC32_PUBLICATION,
    release: frozenRc32Release,
    source: FROZEN_RC32,
    version: "0.1.0-rc.32",
    violations,
  });

  return {
    schemaVersion: 1,
    verifier: "intranet-github-publication",
    apiOrigin: CANONICAL_GITHUB_API_ORIGIN,
    repositoryIdentity: EXPECTED_REPOSITORY,
    ok: violations.length === 0,
    repository: {
      name: repositoryName,
      public: repository.private === false && repository.visibility === "public",
      defaultBranch: repository.default_branch,
      description: { expected: EXPECTED_DESCRIPTION, actual: repository.description },
    },
    main: {
      expectedCommit,
      remoteCommit: mainRef.object.sha.toLowerCase(),
      localCommit,
      expectedParent: FAILED_RC42.commit,
      remoteParents: currentParents,
    },
    heads: {
      expected: ["main"],
      actual: headNames,
    },
    tree: {
      commitTreeSha,
      remoteTreeSha: String(remoteTree.sha ?? "").toLowerCase() || null,
      truncated: remoteTree.truncated,
      remoteBlobCount: remoteBlobs.length,
      localBlobCount: localTree.length,
      remotePathBlobSha256: remoteTreeDigest,
      localPathBlobSha256: localTreeDigest,
    },
    tag: {
      expected: expectedTag,
      refCount: tagRefs.length,
      annotated: expectedTagRef?.object?.type === "tag",
      objectSha: expectedTagRef?.object?.sha ?? null,
      localObjectSha: localTagObject,
      commit: String(tagObject?.object?.sha ?? "").toLowerCase() || null,
    },
    releaseTags: {
      expected: expectedTagNames,
      actual: releaseTagNames,
    },
    frozenRc4: {
      commit: FROZEN_RC4.commit,
      remoteCommit: String(frozenRc4CommitObject.sha ?? "").toLowerCase() || null,
      tree: FROZEN_RC4.tree,
      remoteTree: String(frozenRc4CommitObject.tree?.sha ?? "").toLowerCase() || null,
      parents: frozenRc4Parents,
      tag: FROZEN_RC4.tag,
      tagObject: frozenRc4TagRef?.object?.sha ?? null,
      annotated: frozenRc4TagRef?.object?.type === "tag",
      tagCommit: String(frozenRc4TagObject?.object?.sha ?? "").toLowerCase() || null,
      ...frozenRc4Publication,
    },
    frozenRc5: {
      commit: FROZEN_RC5.commit,
      remoteCommit: String(frozenRc5CommitObject.sha ?? "").toLowerCase() || null,
      tree: FROZEN_RC5.tree,
      remoteTree: String(frozenRc5CommitObject.tree?.sha ?? "").toLowerCase() || null,
      parents: frozenRc5Parents,
      tag: FROZEN_RC5.tag,
      tagPublished: Boolean(failedRc5TagRef),
      releasePublished: failedRc5Release.exists,
      releaseId: failedRc5Release.value?.id ?? null,
    },
    frozenRc6: {
      commit: FROZEN_RC6.commit,
      remoteCommit: String(frozenRc6CommitObject.sha ?? "").toLowerCase() || null,
      tree: FROZEN_RC6.tree,
      remoteTree: String(frozenRc6CommitObject.tree?.sha ?? "").toLowerCase() || null,
      parents: frozenRc6Parents,
      tag: FROZEN_RC6.tag,
      tagPublished: Boolean(failedRc6TagRef),
      releasePublished: failedRc6Release.exists,
      releaseId: failedRc6Release.value?.id ?? null,
    },
    frozenRc7: {
      commit: FROZEN_RC7.commit,
      remoteCommit: String(frozenRc7CommitObject.sha ?? "").toLowerCase() || null,
      tree: FROZEN_RC7.tree,
      remoteTree: String(frozenRc7CommitObject.tree?.sha ?? "").toLowerCase() || null,
      parents: frozenRc7Parents,
      tag: FROZEN_RC7.tag,
      tagObject: frozenRc7TagRef?.object?.sha ?? null,
      annotated: frozenRc7TagRef?.object?.type === "tag",
      tagCommit: String(frozenRc7TagObject?.object?.sha ?? "").toLowerCase() || null,
      ...frozenRc7Publication,
    },
    frozenRc8: {
      commit: FROZEN_RC8.commit,
      remoteCommit: String(frozenRc8CommitObject.sha ?? "").toLowerCase() || null,
      tree: FROZEN_RC8.tree,
      remoteTree: String(frozenRc8CommitObject.tree?.sha ?? "").toLowerCase() || null,
      parents: frozenRc8Parents,
      tag: FROZEN_RC8.tag,
      tagObject: frozenRc8TagRef?.object?.sha ?? null,
      annotated: frozenRc8TagRef?.object?.type === "tag",
      tagCommit: String(frozenRc8TagObject?.object?.sha ?? "").toLowerCase() || null,
      ...frozenRc8Publication,
    },
    failedRc9: {
      commit: FAILED_RC9.commit,
      remoteCommit: String(failedRc9CommitObject.sha ?? "").toLowerCase() || null,
      tree: FAILED_RC9.tree,
      remoteTree: String(failedRc9CommitObject.tree?.sha ?? "").toLowerCase() || null,
      parents: failedRc9Parents,
      tag: FAILED_RC9.tag,
      tagObject: FAILED_RC9.tagObject,
      tagPublished: Boolean(failedRc9TagRef),
      releasePublished: failedRc9Release.exists,
      releaseId: failedRc9Release.value?.id ?? null,
    },
    failedRc10: {
      commit: FAILED_RC10.commit,
      remoteCommit: String(failedRc10CommitObject.sha ?? "").toLowerCase() || null,
      tree: FAILED_RC10.tree,
      remoteTree: String(failedRc10CommitObject.tree?.sha ?? "").toLowerCase() || null,
      parents: failedRc10Parents,
      tag: FAILED_RC10.tag,
      tagObject: FAILED_RC10.tagObject,
      tagPublished: Boolean(failedRc10TagRef),
      releasePublished: failedRc10Release.exists,
      releaseId: failedRc10Release.value?.id ?? null,
    },
    failedRc11: {
      commit: FAILED_RC11.commit,
      remoteCommit: String(failedRc11CommitObject.sha ?? "").toLowerCase() || null,
      tree: FAILED_RC11.tree,
      remoteTree: String(failedRc11CommitObject.tree?.sha ?? "").toLowerCase() || null,
      parents: failedRc11Parents,
      tag: FAILED_RC11.tag,
      tagObject: FAILED_RC11.tagObject,
      tagPublished: Boolean(failedRc11TagRef),
      releasePublished: failedRc11Release.exists,
      releaseId: failedRc11Release.value?.id ?? null,
    },
    failedRc12: {
      commit: FAILED_RC12.commit,
      remoteCommit: String(failedRc12CommitObject.sha ?? "").toLowerCase() || null,
      tree: FAILED_RC12.tree,
      remoteTree: String(failedRc12CommitObject.tree?.sha ?? "").toLowerCase() || null,
      parents: failedRc12Parents,
      tag: FAILED_RC12.tag,
      candidateMirrorTagObject: FAILED_RC12.candidateMirrorTagObject,
      tagPublished: Boolean(failedRc12TagRef),
      releasePublished: failedRc12Release.exists,
      releaseId: failedRc12Release.value?.id ?? null,
    },
    failedRc13: {
      commit: FAILED_RC13.commit,
      remoteCommit: String(failedRc13CommitObject.sha ?? "").toLowerCase() || null,
      tree: FAILED_RC13.tree,
      remoteTree: String(failedRc13CommitObject.tree?.sha ?? "").toLowerCase() || null,
      parents: failedRc13Parents,
      tag: FAILED_RC13.tag,
      candidateMirrorTagObject: FAILED_RC13.candidateMirrorTagObject,
      tagPublished: Boolean(failedRc13TagRef),
      releasePublished: failedRc13Release.exists,
      releaseId: failedRc13Release.value?.id ?? null,
    },
    frozenRc14: {
      commit: FROZEN_RC14.commit,
      remoteCommit: String(frozenRc14CommitObject.sha ?? "").toLowerCase() || null,
      tree: FROZEN_RC14.tree,
      remoteTree: String(frozenRc14CommitObject.tree?.sha ?? "").toLowerCase() || null,
      parents: frozenRc14Parents,
      tag: FROZEN_RC14.tag,
      tagObject: frozenRc14TagRef?.object?.sha ?? null,
      annotated: frozenRc14TagRef?.object?.type === "tag",
      tagCommit: String(frozenRc14TagObject?.object?.sha ?? "").toLowerCase() || null,
      ...frozenRc14Publication,
    },
    frozenRc15: {
      commit: FROZEN_RC15.commit,
      remoteCommit: String(frozenRc15CommitObject.sha ?? "").toLowerCase() || null,
      tree: FROZEN_RC15.tree,
      remoteTree: String(frozenRc15CommitObject.tree?.sha ?? "").toLowerCase() || null,
      parents: frozenRc15Parents,
      tag: FROZEN_RC15.tag,
      tagObject: frozenRc15TagRef?.object?.sha ?? null,
      annotated: frozenRc15TagRef?.object?.type === "tag",
      tagCommit: String(frozenRc15TagObject?.object?.sha ?? "").toLowerCase() || null,
      ...frozenRc15Publication,
    },
    frozenRc16: {
      commit: FROZEN_RC16.commit,
      remoteCommit: String(frozenRc16CommitObject.sha ?? "").toLowerCase() || null,
      tree: FROZEN_RC16.tree,
      remoteTree: String(frozenRc16CommitObject.tree?.sha ?? "").toLowerCase() || null,
      parents: frozenRc16Parents,
      tag: FROZEN_RC16.tag,
      tagObject: frozenRc16TagRef?.object?.sha ?? null,
      annotated: frozenRc16TagRef?.object?.type === "tag",
      tagCommit: String(frozenRc16TagObject?.object?.sha ?? "").toLowerCase() || null,
      ...frozenRc16Publication,
    },
    frozenRc17: {
      commit: FROZEN_RC17.commit,
      remoteCommit: String(frozenRc17CommitObject.sha ?? "").toLowerCase() || null,
      tree: FROZEN_RC17.tree,
      remoteTree: String(frozenRc17CommitObject.tree?.sha ?? "").toLowerCase() || null,
      parents: frozenRc17Parents,
      tag: FROZEN_RC17.tag,
      tagObject: frozenRc17TagRef?.object?.sha ?? null,
      annotated: frozenRc17TagRef?.object?.type === "tag",
      tagCommit: String(frozenRc17TagObject?.object?.sha ?? "").toLowerCase() || null,
      ...frozenRc17Publication,
    },
    frozenRc18: {
      commit: FROZEN_RC18.commit,
      remoteCommit: String(frozenRc18CommitObject.sha ?? "").toLowerCase() || null,
      tree: FROZEN_RC18.tree,
      remoteTree: String(frozenRc18CommitObject.tree?.sha ?? "").toLowerCase() || null,
      parents: frozenRc18Parents,
      tag: FROZEN_RC18.tag,
      tagObject: frozenRc18TagRef?.object?.sha ?? null,
      annotated: frozenRc18TagRef?.object?.type === "tag",
      tagCommit: String(frozenRc18TagObject?.object?.sha ?? "").toLowerCase() || null,
      ...frozenRc18Publication,
    },
    failedRc20: {
      commit: FAILED_RC20.commit,
      remoteCommit: String(failedRc20CommitObject.sha ?? "").toLowerCase() || null,
      tree: FAILED_RC20.tree,
      remoteTree: String(failedRc20CommitObject.tree?.sha ?? "").toLowerCase() || null,
      parents: failedRc20Parents,
      tag: FAILED_RC20.tag,
      candidateMirrorTagObject: FAILED_RC20.candidateMirrorTagObject,
      tagPublished: Boolean(failedRc20TagRef),
      releasePublished: failedRc20Release.exists,
      releaseId: failedRc20Release.value?.id ?? null,
      localEvidence: { r3: FAILED_RC20_R3_EVIDENCE },
    },
    frozenRc21: {
      commit: FROZEN_RC21.commit,
      remoteCommit: String(frozenRc21CommitObject.sha ?? "").toLowerCase() || null,
      tree: FROZEN_RC21.tree,
      remoteTree: String(frozenRc21CommitObject.tree?.sha ?? "").toLowerCase() || null,
      parents: frozenRc21Parents,
      tag: FROZEN_RC21.tag,
      tagObject: frozenRc21TagRef?.object?.sha ?? null,
      annotated: frozenRc21TagRef?.object?.type === "tag",
      tagCommit: String(frozenRc21TagObject?.object?.sha ?? "").toLowerCase() || null,
      ...frozenRc21Publication,
    },
    frozenRc22: {
      commit: FROZEN_RC22.commit,
      remoteCommit: String(frozenRc22CommitObject.sha ?? "").toLowerCase() || null,
      tree: FROZEN_RC22.tree,
      remoteTree: String(frozenRc22CommitObject.tree?.sha ?? "").toLowerCase() || null,
      parents: frozenRc22Parents,
      tag: FROZEN_RC22.tag,
      tagObject: frozenRc22TagRef?.object?.sha ?? null,
      annotated: frozenRc22TagRef?.object?.type === "tag",
      tagCommit: String(frozenRc22TagObject?.object?.sha ?? "").toLowerCase() || null,
      ...frozenRc22Publication,
    },
    frozenRc23: {
      commit: FROZEN_RC23.commit,
      remoteCommit: String(frozenRc23CommitObject.sha ?? "").toLowerCase() || null,
      tree: FROZEN_RC23.tree,
      remoteTree: String(frozenRc23CommitObject.tree?.sha ?? "").toLowerCase() || null,
      parents: frozenRc23Parents,
      tag: FROZEN_RC23.tag,
      tagObject: frozenRc23TagRef?.object?.sha ?? null,
      annotated: frozenRc23TagRef?.object?.type === "tag",
      tagCommit: String(frozenRc23TagObject?.object?.sha ?? "").toLowerCase() || null,
      ...frozenRc23Publication,
    },
    failedRc24: {
      commit: FAILED_RC24.commit,
      remoteCommit: String(failedRc24CommitObject.sha ?? "").toLowerCase() || null,
      tree: FAILED_RC24.tree,
      remoteTree: String(failedRc24CommitObject.tree?.sha ?? "").toLowerCase() || null,
      parents: failedRc24Parents,
      tag: FAILED_RC24.tag,
      tagPublished: Boolean(failedRc24TagRef),
      releasePublished: failedRc24Release.exists,
      releaseId: failedRc24Release.value?.id ?? null,
    },
    failedRc28: {
      ...FAILED_RC28,
      tagPublished: Boolean(failedRc28TagRef),
      releasePublished: failedRc28Release.exists,
      releaseId: failedRc28Release.value?.id ?? null,
    },
    failedRc29: {
      ...FAILED_RC29,
      tagPublished: Boolean(failedRc29TagRef),
      releasePublished: failedRc29Release.exists,
      releaseId: failedRc29Release.value?.id ?? null,
    },
    failedRc30: {
      ...FAILED_RC30,
      tagPublished: Boolean(failedRc30TagRef),
      releasePublished: failedRc30Release.exists,
      releaseId: failedRc30Release.value?.id ?? null,
    },
    failedRc33: {
      ...FAILED_RC33,
      tagPublished: Boolean(failedRc33TagRef),
      releasePublished: failedRc33Release.exists,
      releaseId: failedRc33Release.value?.id ?? null,
    },
    failedRc34: {
      ...FAILED_RC34,
      tagPublished: Boolean(failedRc34TagRef),
      releasePublished: failedRc34Release.exists,
      releaseId: failedRc34Release.value?.id ?? null,
    },
    failedRc35: {
      ...FAILED_RC35,
      tagPublished: Boolean(failedRc35TagRef),
      releasePublished: failedRc35Release.exists,
      releaseId: failedRc35Release.value?.id ?? null,
    },
    failedRc36: {
      ...FAILED_RC36,
      tagPublished: Boolean(failedRc36TagRef),
      releasePublished: failedRc36Release.exists,
      releaseId: failedRc36Release.value?.id ?? null,
    },
    failedRc37: {
      ...FAILED_RC37,
      tagPublished: Boolean(failedRc37TagRef),
      releasePublished: failedRc37Release.exists,
      releaseId: failedRc37Release.value?.id ?? null,
    },
    failedRc38: {
      ...FAILED_RC38,
      tagPublished: Boolean(failedRc38TagRef),
      releasePublished: failedRc38Release.exists,
      releaseId: failedRc38Release.value?.id ?? null,
    },
    failedRc39: {
      ...FAILED_RC39,
      tagPublished: Boolean(failedRc39TagRef),
      releasePublished: failedRc39Release.exists,
      releaseId: failedRc39Release.value?.id ?? null,
    },
    failedRc40: {
      ...FAILED_RC40,
      tagPublished: Boolean(failedRc40TagRef),
      releasePublished: failedRc40Release.exists,
      releaseId: failedRc40Release.value?.id ?? null,
    },
    failedRc41: {
      ...FAILED_RC41,
      tagPublished: Boolean(failedRc41TagRef),
      releasePublished: failedRc41Release.exists,
      releaseId: failedRc41Release.value?.id ?? null,
    },
    failedRc42: {
      ...FAILED_RC42,
      tagPublished: Boolean(failedRc42TagRef),
      releasePublished: failedRc42Release.exists,
      releaseId: failedRc42Release.value?.id ?? null,
    },
    frozenRc25: {
      commit: FROZEN_RC25.commit,
      remoteCommit: String(frozenRc25CommitObject.sha ?? "").toLowerCase() || null,
      tree: FROZEN_RC25.tree,
      remoteTree: String(frozenRc25CommitObject.tree?.sha ?? "").toLowerCase() || null,
      parents: frozenRc25Parents,
      tag: FROZEN_RC25.tag,
      tagObject: frozenRc25TagRef?.object?.sha ?? null,
      annotated: frozenRc25TagRef?.object?.type === "tag",
      tagCommit: String(frozenRc25TagObject?.object?.sha ?? "").toLowerCase() || null,
      ...frozenRc25Publication,
    },
    frozenRc26: {
      commit: FROZEN_RC26.commit,
      remoteCommit: String(frozenRc26CommitObject.sha ?? "").toLowerCase() || null,
      tree: FROZEN_RC26.tree,
      remoteTree: String(frozenRc26CommitObject.tree?.sha ?? "").toLowerCase() || null,
      parents: frozenRc26Parents,
      tag: FROZEN_RC26.tag,
      tagObject: frozenRc26TagRef?.object?.sha ?? null,
      annotated: frozenRc26TagRef?.object?.type === "tag",
      tagCommit: String(frozenRc26TagObject?.object?.sha ?? "").toLowerCase() || null,
      ...frozenRc26Publication,
    },
    frozenRc27: {
      commit: FROZEN_RC27.commit,
      remoteCommit: String(frozenRc27CommitObject.sha ?? "").toLowerCase() || null,
      tree: FROZEN_RC27.tree,
      remoteTree: String(frozenRc27CommitObject.tree?.sha ?? "").toLowerCase() || null,
      parents: frozenRc27Parents,
      tag: FROZEN_RC27.tag,
      tagObject: frozenRc27TagRef?.object?.sha ?? null,
      annotated: frozenRc27TagRef?.object?.type === "tag",
      tagCommit: String(frozenRc27TagObject?.object?.sha ?? "").toLowerCase() || null,
      ...frozenRc27Publication,
    },
    frozenRc31: {
      commit: FROZEN_RC31.commit,
      remoteCommit: String(frozenRc31CommitObject.sha ?? "").toLowerCase() || null,
      tree: FROZEN_RC31.tree,
      remoteTree: String(frozenRc31CommitObject.tree?.sha ?? "").toLowerCase() || null,
      parents: frozenRc31Parents,
      tag: FROZEN_RC31.tag,
      tagObject: frozenRc31TagRef?.object?.sha ?? null,
      annotated: frozenRc31TagRef?.object?.type === "tag",
      tagCommit: (
        frozenRc31TagRef?.object?.type === "tag"
        && frozenRc31TagRef.object.sha === FROZEN_RC31.tagObject
      ) ? FROZEN_RC31.commit : null,
      ...frozenRc31Publication,
    },
    frozenRc32: {
      commit: FROZEN_RC32.commit,
      remoteCommit: String(frozenRc32CommitObject.sha ?? "").toLowerCase() || null,
      tree: FROZEN_RC32.tree,
      remoteTree: String(frozenRc32CommitObject.tree?.sha ?? "").toLowerCase() || null,
      parents: frozenRc32Parents,
      tag: FROZEN_RC32.tag,
      tagObject: frozenRc32TagRef?.object?.sha ?? null,
      annotated: frozenRc32TagRef?.object?.type === "tag",
      tagCommit: (
        frozenRc32TagRef?.object?.type === "tag"
        && frozenRc32TagRef.object.sha === FROZEN_RC32.tagObject
      ) ? FROZEN_RC32.commit : null,
      ...frozenRc32Publication,
    },
    release: {
      id: release.id,
      name: release.name ?? null,
      tagName: release.tag_name,
      targetCommitish: release.target_commitish ?? null,
      prerelease: release.prerelease,
      draft: release.draft,
      createdAt: release.created_at ?? null,
      publishedAt: release.published_at ?? null,
      notesSha256: notesDigest,
      bodySha256: bodyDigest,
    },
    assets,
    releaseArtifact: {
      verified: releaseArtifactVerification !== null
        && releaseArtifactSourceBindingVerified
        && releaseArtifactTreeBindingVerified
        && releaseArtifactAnnotatedTagBindingVerified,
      contractVerified: releaseArtifactVerification !== null,
      sourceBindingVerified: releaseArtifactSourceBindingVerified,
      treeBindingVerified: releaseArtifactTreeBindingVerified,
      annotatedTagBindingVerified: releaseArtifactAnnotatedTagBindingVerified,
      product: releaseArtifactVerification?.product ?? null,
      archive: releaseArtifactVerification ? {
        name: releaseArtifactVerification.archiveName,
        sha256: releaseArtifactVerification.archiveSha256,
        payloadFileCount: releaseArtifactVerification.payloadFileCount,
      } : null,
      releaseDigest: releaseArtifactVerification?.releaseDigest ?? null,
      source: releaseArtifactReceipt ? {
        commit: releaseArtifactReceipt.sourceIdentity.commit,
        tree: commitTreeSha,
        tag: {
          ...releaseArtifactReceipt.sourceIdentity.tag,
          annotated: expectedTagRef?.object?.type === "tag",
        },
      } : null,
    },
    sourceArchives: {
      verified: false,
      reason: "GitHub API commits, annotated tags, and the current recursive tree are bound; automatic source archives are not downloaded or treated as release assets.",
    },
    violations,
  };
}

async function captureGitHubPublicationEvaluation(argv, fetchImpl, environment = {}) {
  try {
    return await verify(argv, fetchImpl, environment);
  } catch (error) {
    return {
      schemaVersion: 1,
      verifier: "intranet-github-publication",
      apiOrigin: CANONICAL_GITHUB_API_ORIGIN,
      repositoryIdentity: EXPECTED_REPOSITORY,
      ok: false,
      violations: error instanceof PolicyRejection
        ? error.violations
        : error instanceof GitHubRateLimitError
          ? [{ code: "GITHUB_API_RATE_LIMITED", status: error.status }]
          : [{ code: "VERIFICATION_ERROR", message: error instanceof Error ? error.message : String(error) }],
    };
  }
}

export async function evaluateGitHubPublicationWithInjectedFetch(argv, { environment = {}, fetchImpl } = {}) {
  const report = await captureGitHubPublicationEvaluation(argv, fetchImpl, environment);
  return {
    ...report,
    verifier: "intranet-github-publication-test-evaluation",
    verificationMode: "injected-test",
    publicationVerdict: "NOT_ISSUED",
  };
}

async function runProductionGitHubPublicationVerification(argv) {
  const report = await captureGitHubPublicationEvaluation(argv, globalThis.fetch, process.env);
  return {
    ...report,
    verifier: "intranet-github-publication",
    verificationMode: "canonical-production",
    publicationVerdict: report.ok ? "PASS" : "FAIL",
  };
}

const isProductionCli = Boolean(
  process.argv[1]
  && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
);
if (isProductionCli) {
  const report = await runProductionGitHubPublicationVerification(process.argv.slice(2));
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  process.exitCode = report.publicationVerdict === "PASS" ? 0 : 1;
}
