<p align="center">
  <a href="https://pavlohrab.github.io/sparkylifting/">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset=".github/readme/banner-dark.webp">
      <img src=".github/readme/banner.webp" alt="SparkyLifting: track your lifting and swimming" width="100%">
    </picture>
  </a>
</p>

<p align="center">
  <a href="https://pavlohrab.github.io/sparkylifting/"><b>Website</b></a>
  &nbsp;|&nbsp; <a href="#download"><b>Download</b></a>
  &nbsp;|&nbsp; <a href="#build-the-app"><b>Build the app</b></a>
</p>

SparkyLifting is a private, open-source Android app that tracks your lifting, swimming and cardio. Your workouts are saved on your phone. You can also connect your own [SparkyFitness](https://github.com/CodeWithCJ/SparkyFitness) server, and then your routines and workouts are saved there too.

<p align="center">
  <img src="site/a/barbell-bench-press.webp" alt="Bench press" width="24%">
  <img src="site/a/barbell-back-squat.webp" alt="Squat" width="24%">
  <img src="site/a/pull-up.webp" alt="Pull-up" width="24%">
  <img src="site/a/swim-breast.webp" alt="Breaststroke" width="24%">
</p>

## What it does

- The app suggests your next weight and tells you why.
- It has 1,157 exercises with animations and steps. You can start with a ready-made plan or build your own routine.
- When something hurts, today's workout gets lighter and your routine stays as it was.
- The body in Progress shows how many sets each muscle got this week.
- You can put swimming and water polo routines together from parts, such as freestyle or kicking with a board.
- On the treadmill, bike and other cardio machines, the app times each part of the workout for you.
- You can import your workouts and routines from Hevy.

<p align="center">
  <img src=".github/readme/screen-1.webp" alt="A running workout with ticked sets and the rest timer" width="24%">
  <img src=".github/readme/screen-2.webp" alt="Progress with the sets of each muscle this week" width="24%">
  <img src=".github/readme/screen-3.webp" alt="A running pool training with its parts" width="24%">
  <img src=".github/readme/screen-4.webp" alt="A running treadmill walk with its speed and the time left" width="24%">
</p>

## Download

You can download the app under [Releases](https://github.com/pavlohrab/sparkylifting/releases) when the first version is out. It needs Android 9 or later.

## Run the tests

You need Node.js 24, pnpm 10 and JDK 17. Node.js 24 includes Corepack, so `corepack enable` gives you pnpm. In the folder of the repository, run:

```bash
pnpm install
pnpm test
```

The tests of the exercise media are skipped until you have the media.

## Build the app

To build the APK you also need git and the Android SDK. Accept its licenses with `~/Android/Sdk/cmdline-tools/latest/bin/sdkmanager --licenses`, and Gradle downloads the parts that are missing. The build script looks for the SDK in `~/Android/Sdk`, unless `ANDROID_HOME` is set. If your SDK is elsewhere, change `~/Android/Sdk` in that command too.

### Get the exercise media

You only need this step to build the app yourself. The exercise animations take up 89 MB in the app and are not in the repository. This command downloads them from [their release](https://github.com/pavlohrab/sparkylifting/releases/tag/animations-1):

```bash
scripts/get-media.sh
```

To change the animations, make them from the original GIFs with `node scripts/build-media.mjs`, which needs git and ffmpeg and downloads 518 MB once.

### Make your signing key

1. Make the folder for the key and open it.

   ```bash
   mkdir -p -m 700 ~/.config/sparkylifting
   cd ~/.config/sparkylifting
   ```

2. Create the key with `keytool`, which comes with the JDK. Choose a password, press Enter at each question about you, and type `yes`.

   ```bash
   keytool -genkeypair -keystore release.keystore -alias sparkylifting -keyalg RSA -keysize 2048 -validity 10000
   ```

3. In the same folder, make a text file called `release.password` that holds only that password.

### Make the APK

Go back to the folder of the repository and run:

```bash
pnpm release
```

The first run stops and prints the certificate of your key, a line of 64 characters. Replace the value of `"certificate"` in `scripts/apk-allowed.json` with it and run `pnpm release` again.

The APK is for `arm64-v8a` phones. For an emulator on a regular PC, run `ABIS=x86_64 pnpm release`.

## Make a release

GitHub builds the signed APK for a tag. It needs your key in two secrets of the repository. With the [GitHub CLI](https://cli.github.com), run these in `~/.config/sparkylifting`:

```bash
base64 release.keystore | gh secret set RELEASE_KEYSTORE --repo pavlohrab/sparkylifting
gh secret set RELEASE_PASSWORD --repo pavlohrab/sparkylifting < release.password
```

Set `"version"` in `package.json`, commit it and push `main`. Then tag that commit and write the notes of the release into the tag:

```bash
git tag -a v1.2.3
git push origin v1.2.3
```

The release appears as a draft with the APK and its SHA-256, and you publish it on GitHub.

You can also start the `release` workflow by hand, on the Actions page. It makes no release and keeps the APK with the run.

## SparkyFitness

The rules for the next weight and the drawing of the body come from SparkyFitness. SparkyLifting is not an official app of that project.

## License and credit

The source is public under the [license of SparkyFitness](LICENSE), which does not allow commercial use.

The exercises and animations come from the [Open Exercises Dataset](https://github.com/laurentwu/open-exercises-dataset) by Laurent Wu (CC BY 4.0).
