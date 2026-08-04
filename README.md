# flutter-fastlane-setup

Scaffold **Fastlane beta distribution** into any Flutter project:

| Platform | Lane | Destination |
| --- | --- | --- |
| Android | `beta` | Firebase App Distribution |
| iOS | `beta` | TestFlight |
| both | `verify` | credential check (no build) |

Also drops a root `Makefile`, interactive `scripts/distribute_menu.sh`, and optional Slack notify helpers.

## Run with npx (recommended)

Push **this package folder** as the root of a GitHub repo (contents of
`packages/flutter-fastlane-setup/`, not the whole Flutter app), then from any
Flutter project:

```sh
cd /path/to/your_flutter_app
npx --yes github:YOUR_GITHUB_USER/flutter-fastlane-setup
```

After you publish to npm:

```sh
npx --yes flutter-fastlane-setup
```

### Local test (before publish)

```sh
# from this package directory
npm link
cd /path/to/your_flutter_app
flutter-fastlane-setup
```

Or without linking:

```sh
node /path/to/flutter-fastlane-setup/bin/flutter-fastlane-setup.js
```

## What it asks for

Interactive prompts (values written only to gitignored `.env` files):

**Android**

| Prompt | Env var |
| --- | --- |
| Firebase service-account JSON path | `GOOGLE_APPLICATION_CREDENTIALS` |
| Firebase Android app id (`1:…:android:…`) | `FIREBASE_ANDROID_APP_ID` |
| Tester group alias(es) | `FIREBASE_TESTER_GROUPS` |
| Package / applicationId | `ANDROID_PACKAGE_NAME` |

**iOS**

| Prompt | Env var |
| --- | --- |
| App Store Connect Key ID | `ASC_KEY_ID` |
| Issuer ID | `ASC_ISSUER_ID` |
| Path to `AuthKey_XXXX.p8` | `ASC_KEY_FILEPATH` |
| Apple Team ID | `IOS_TEAM_ID` |
| Bundle id | `IOS_BUNDLE_ID` |

Package / bundle ids are auto-detected from `build.gradle(.kts)` and
`project.pbxproj` when possible.

## What it creates

```
android/
  Gemfile
  key.properties.example
  fastlane/   Appfile  Fastfile  Pluginfile  .env.example  (.env if prompted)
ios/
  Gemfile
  fastlane/   Appfile  Fastfile  Pluginfile  .env.example  (.env if prompted)
Makefile
scripts/
  distribute_menu.sh
  slack_notify_release.sh
  slack.env.example
```

`.gitignore` gets Fastlane secret patterns appended if missing.

## CLI flags

```
npx flutter-fastlane-setup [options]

  --dir <path>     Flutter project root (default: cwd)
  --force          Overwrite existing scaffolded files
  --android-only   Skip iOS
  --ios-only       Skip Android
  --skip-bundle    Do not run bundle install
  --skip-env       Files only; do not prompt for secrets / write .env
  --yes            Less confirmation prompting
  -h, --help
```

## After setup

```sh
make                  # interactive: action → platform → ENV
make verify-android
make verify-ios
make beta-android ENV=staging
make beta-ios ENV=uat
```

Requires: Flutter SDK, Ruby + Bundler, Xcode (iOS), JDK 17 (Android).

## Publishing this package to GitHub

1. Create empty repo `flutter-fastlane-setup` on GitHub.
2. Copy **only** the contents of this directory to that repo root:

   ```sh
   cd packages/flutter-fastlane-setup
   # edit package.json → repository.url
   git init
   git add .
   git commit -m "chore: initial flutter-fastlane-setup"
   git remote add origin git@github.com:YOUR_USER/flutter-fastlane-setup.git
   git push -u origin main
   ```

3. Consumers run:

   ```sh
   npx --yes github:YOUR_USER/flutter-fastlane-setup
   ```

Optional: `npm publish` after setting a unique package name / scope.

## Credential setup (one-time)

### Firebase (Android)

1. Google Cloud → IAM → Service Accounts → create SA.
2. Role: **Firebase App Distribution Admin**.
3. Keys → JSON. Keep outside the app repo.
4. App id from Firebase Console / `google-services.json`.

### App Store Connect (iOS)

1. Users and Access → Integrations → App Store Connect API → key with **App Manager**.
2. Note Issuer ID + Key ID; download `.p8` once.
3. App must already exist in App Store Connect for the bundle id.

## Notes

- `APP_ENV` (`dev` / `staging` / `uat` / `prod`) is passed as
  `--dart-define=ENV=…`. Same bundle id for all envs.
- Play Store / App Store release lanes are scaffolded but gated until you set
  `PLAY_STORE_JSON_KEY` / `APPSTORE_RELEASE_ENABLED`.
- Running on a project that already has Fastlane: use `--force` to overwrite,
  or `--skip-env` to refresh templates without touching `.env`.
