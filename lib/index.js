"use strict";

const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");

const {
  findFlutterRoot,
  readPubspecName,
  readAndroidPackage,
  readIosBundleId,
  assertFlutterProject,
} = require("./detect");
const {
  createRl,
  ask,
  askYesNo,
  askRequired,
  askPath,
  pick,
} = require("./prompt");
const { copyTemplateTree, writeEnvFile, ensureGitignore } = require("./scaffold");

const PACKAGE_ROOT = path.resolve(__dirname, "..");
const TEMPLATES = path.join(PACKAGE_ROOT, "templates");

function printHelp() {
  console.log(`
flutter-fastlane-setup — scaffold Fastlane beta distribution into a Flutter app

Usage:
  npx flutter-fastlane-setup [options]
  npx github:sooryx/flutter-fastlane-setup [options]

Options:
  --dir <path>     Flutter project root (default: cwd, walks up for pubspec.yaml)
  --force          Overwrite existing Fastlane / Makefile / script files
  --android-only   Only scaffold android/
  --ios-only       Only scaffold ios/
  --skip-bundle    Skip \`bundle install\`
  --skip-env       Scaffold files only; do not prompt for secrets / write .env
  --yes            Non-interactive defaults where possible (still needs secrets unless --skip-env)
  -h, --help       Show help
`);
}

function parseArgs(argv) {
  const opts = {
    dir: process.cwd(),
    force: false,
    android: true,
    ios: true,
    skipBundle: false,
    skipEnv: false,
    yes: false,
    help: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    switch (a) {
      case "-h":
      case "--help":
        opts.help = true;
        break;
      case "--dir":
        opts.dir = argv[++i];
        break;
      case "--force":
        opts.force = true;
        break;
      case "--android-only":
        opts.ios = false;
        break;
      case "--ios-only":
        opts.android = false;
        break;
      case "--skip-bundle":
        opts.skipBundle = true;
        break;
      case "--skip-env":
        opts.skipEnv = true;
        break;
      case "--yes":
      case "-y":
        opts.yes = true;
        break;
      default:
        throw new Error(`Unknown argument: ${a}\nRun with --help`);
    }
  }
  return opts;
}

function runBundleInstall(platformDir) {
  console.log(`\n→ bundle install (${path.basename(platformDir)})`);
  const r = spawnSync("bundle", ["install"], {
    cwd: platformDir,
    stdio: "inherit",
    shell: process.platform === "win32",
  });
  if (r.error) {
    console.warn(`  skipped: ${r.error.message} (install Ruby Bundler)`);
    return false;
  }
  if (r.status !== 0) {
    console.warn(`  bundle install exited ${r.status}`);
    return false;
  }
  return true;
}

async function collectConfig(rl, root, opts) {
  const appName = readPubspecName(root);
  const detectedAndroid = readAndroidPackage(root);
  const detectedIos = readIosBundleId(root);

  console.log(`\nFlutter root: ${root}`);
  console.log(`App name (pubspec): ${appName}`);

  let platformChoice = "both";
  if (opts.android && opts.ios && !opts.yes) {
    platformChoice = await pick(rl, "Scaffold which platforms?", [
      "both",
      "android",
      "ios",
    ]);
  } else if (opts.android && !opts.ios) {
    platformChoice = "android";
  } else if (opts.ios && !opts.android) {
    platformChoice = "ios";
  }

  const doAndroid = platformChoice === "both" || platformChoice === "android";
  const doIos = platformChoice === "both" || platformChoice === "ios";

  const defaultAndroid = detectedAndroid || `com.example.${appName}`;
  const defaultIos = detectedIos || `com.example.${appName}`;

  let androidPackage = defaultAndroid;
  let iosBundleId = defaultIos;
  let iosTeamId = "";

  if (!opts.yes) {
    if (doAndroid) {
      androidPackage = await askRequired(
        rl,
        "Android applicationId / package name",
        defaultAndroid
      );
    }
    if (doIos) {
      iosBundleId = await askRequired(rl, "iOS bundle identifier", defaultIos);
      iosTeamId = await askRequired(rl, "Apple Team ID (10 chars)", "");
    }
  } else if (doIos && !opts.skipEnv) {
    // Secrets mode still needs a team id even with --yes.
    iosTeamId = await askRequired(rl, "Apple Team ID (10 chars)", "");
  } else if (doIos) {
    iosTeamId = "YOUR_TEAM_ID";
  }

  const ipaName = `${appName.replace(/[^a-zA-Z0-9._-]/g, "_")}.ipa`;

  const config = {
    APP_NAME: appName,
    ANDROID_PACKAGE_NAME: doAndroid ? androidPackage : detectedAndroid || "",
    IOS_BUNDLE_ID: doIos ? iosBundleId : detectedIos || "",
    IOS_TEAM_ID: iosTeamId,
    IPA_NAME: ipaName,
    SLACK_CONFIG_DIR: `~/.config/${appName}`,
    doAndroid,
    doIos,
  };

  if (opts.skipEnv) {
    return { ...config, env: null };
  }

  console.log("\n── Credentials (written only to local .env; gitignored) ──");

  const env = { android: null, ios: null };

  if (doAndroid) {
    console.log("\n[Android / Firebase App Distribution]");
    const creds = await askPath(
      rl,
      "Path to Firebase service-account JSON",
      { required: true }
    );
    const firebaseAppId = await askRequired(
      rl,
      "FIREBASE_ANDROID_APP_ID (1:…:android:…)",
      ""
    );
    const groups = await ask(
      rl,
      "FIREBASE_TESTER_GROUPS (alias, comma-separated; Enter to skip)",
      ""
    );
    env.android = {
      GOOGLE_APPLICATION_CREDENTIALS: creds,
      FIREBASE_ANDROID_APP_ID: firebaseAppId,
      FIREBASE_TESTER_GROUPS: groups,
      ANDROID_PACKAGE_NAME: androidPackage,
    };
  }

  if (doIos) {
    console.log("\n[iOS / App Store Connect API]");
    const keyId = await askRequired(rl, "ASC_KEY_ID", "");
    const issuerId = await askRequired(rl, "ASC_ISSUER_ID", "");
    const keyPath = await askPath(rl, "Path to AuthKey_XXXX.p8", {
      required: true,
    });
    env.ios = {
      ASC_KEY_ID: keyId,
      ASC_ISSUER_ID: issuerId,
      ASC_KEY_FILEPATH: keyPath,
      IOS_TEAM_ID: iosTeamId,
      IOS_BUNDLE_ID: iosBundleId,
    };
  }

  return { ...config, env };
}

function androidEnvLines(env) {
  return [
    "# Generated by flutter-fastlane-setup — do not commit",
    `GOOGLE_APPLICATION_CREDENTIALS=${env.GOOGLE_APPLICATION_CREDENTIALS}`,
    `FIREBASE_ANDROID_APP_ID=${env.FIREBASE_ANDROID_APP_ID}`,
    env.FIREBASE_TESTER_GROUPS
      ? `FIREBASE_TESTER_GROUPS=${env.FIREBASE_TESTER_GROUPS}`
      : "# FIREBASE_TESTER_GROUPS=",
    `ANDROID_PACKAGE_NAME=${env.ANDROID_PACKAGE_NAME}`,
  ];
}

function iosEnvLines(env) {
  return [
    "# Generated by flutter-fastlane-setup — do not commit",
    `ASC_KEY_ID=${env.ASC_KEY_ID}`,
    `ASC_ISSUER_ID=${env.ASC_ISSUER_ID}`,
    `ASC_KEY_FILEPATH=${env.ASC_KEY_FILEPATH}`,
    `IOS_TEAM_ID=${env.IOS_TEAM_ID}`,
    `IOS_BUNDLE_ID=${env.IOS_BUNDLE_ID}`,
  ];
}

async function run(argv) {
  const opts = parseArgs(argv);
  if (opts.help) {
    printHelp();
    return;
  }

  const root = findFlutterRoot(opts.dir);
  assertFlutterProject(root);

  const rl = createRl();
  try {
    if (!opts.yes) {
      const ok = await askYesNo(
        rl,
        `Install Fastlane distribution into\n  ${root}\nContinue?`,
        true
      );
      if (!ok) {
        console.log("Aborted.");
        return;
      }
    }

    const config = await collectConfig(rl, root, opts);
    const force = opts.force;

    const templateVars = {
      APP_NAME: config.APP_NAME,
      ANDROID_PACKAGE_NAME: config.ANDROID_PACKAGE_NAME,
      IOS_BUNDLE_ID: config.IOS_BUNDLE_ID,
      IOS_TEAM_ID: config.IOS_TEAM_ID || "YOUR_TEAM_ID",
      IPA_NAME: config.IPA_NAME,
      SLACK_CONFIG_DIR: config.SLACK_CONFIG_DIR,
    };

    console.log("\n── Copying templates ──");

    if (config.doAndroid) {
      const r = copyTemplateTree(
        path.join(TEMPLATES, "android"),
        path.join(root, "android"),
        templateVars,
        { force }
      );
      console.log(`  android: wrote ${r.written.length}, skipped ${r.skipped.length}`);
      if (r.skipped.length && !force) {
        console.log("    (use --force to overwrite)");
      }
    }

    if (config.doIos) {
      const r = copyTemplateTree(
        path.join(TEMPLATES, "ios"),
        path.join(root, "ios"),
        templateVars,
        { force }
      );
      console.log(`  ios: wrote ${r.written.length}, skipped ${r.skipped.length}`);
    }

    const rootResult = copyTemplateTree(
      path.join(TEMPLATES, "root"),
      root,
      templateVars,
      { force }
    );
    console.log(
      `  root (Makefile/scripts): wrote ${rootResult.written.length}, skipped ${rootResult.skipped.length}`
    );

    if (ensureGitignore(root)) {
      console.log("  .gitignore: appended Fastlane secret patterns");
    } else {
      console.log("  .gitignore: already has Fastlane entries");
    }

    if (config.env) {
      console.log("\n── Writing .env files ──");
      if (config.env.android) {
        const p = path.join(root, "android/fastlane/.env");
        const wrote = writeEnvFile(p, androidEnvLines(config.env.android), {
          force,
        });
        console.log(wrote ? `  wrote ${p}` : `  skipped existing ${p} (use --force)`);
      }
      if (config.env.ios) {
        const p = path.join(root, "ios/fastlane/.env");
        const wrote = writeEnvFile(p, iosEnvLines(config.env.ios), { force });
        console.log(wrote ? `  wrote ${p}` : `  skipped existing ${p} (use --force)`);
      }
    }

    if (!opts.skipBundle) {
      const wantBundle =
        opts.yes ||
        (await askYesNo(rl, "Run bundle install for scaffolded platforms?", true));
      if (wantBundle) {
        if (config.doAndroid) {
          runBundleInstall(path.join(root, "android"));
        }
        if (config.doIos) {
          runBundleInstall(path.join(root, "ios"));
        }
      }
    }

    console.log(`
Done.

Next:
  make                  # interactive menu
  make verify-android   # check Firebase creds
  make verify-ios       # check App Store Connect creds
  make beta-android ENV=staging
  make beta-ios ENV=staging

Docs in package README. Secrets live in android/fastlane/.env and ios/fastlane/.env (gitignored).
`);
  } finally {
    rl.close();
  }
}

module.exports = { run };
