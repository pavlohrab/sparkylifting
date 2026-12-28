# SparkyLifting

SparkyLifting will be an Android app that tells people who lift, swim or play water polo what to do in today's workout. We are still building it, and there is no release yet.

Your workouts will stay on your phone. Later you can also keep them on your own SparkyFitness server.

## What works today

The app opens and shows its name, and nothing in it can be used yet. Parts for later screens, such as the exercise catalog and the rules for the next weight, are already in `src/` with their tests.

## Run the tests

You need Node.js 24, pnpm 10 and JDK 17. Node.js 24 includes Corepack, so `corepack enable` gives you pnpm. In the folder of the repository, run:

```bash
pnpm install
pnpm test
```

The tests of the exercise media are skipped until you have built the media.

## Build the app

The APK is for Android 9 and later. To build it you also need git, ffmpeg and the Android SDK. Accept its licenses with `~/Android/Sdk/cmdline-tools/latest/bin/sdkmanager --licenses`, and Gradle downloads the parts that are missing. The build script looks for the SDK in `~/Android/Sdk`, unless `ANDROID_HOME` is set. If your SDK is elsewhere, change `~/Android/Sdk` in that command too.

### Get the exercise media

The exercise animations are not in the repository. This command downloads 518 MB of GIFs once and makes the animations from them:

```bash
node scripts/build-media.mjs
```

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

You can also start the `release` workflow by hand, on the Actions page. It makes no release and keeps the APK with the run. A run on `main` also saves the exercise media for the next tag, and GitHub drops them after 7 days without use.

## SparkyFitness

The rules for the next weight are copied from [SparkyFitness](https://github.com/CodeWithCJ/SparkyFitness). This is not an official app of that project.

## License and credit

The source is public under the [license of SparkyFitness](LICENSE), which does not allow commercial use.

The exercises and animations come from the [Open Exercises Dataset](https://github.com/laurentwu/open-exercises-dataset) by Laurent Wu (CC BY 4.0).
