# SparkyLifting

SparkyLifting will be an Android app that tells people who lift, swim or play water polo what to do in today's workout. We are still building it, and there is no release yet.

Your workouts stay on your phone. Later you can also keep them on your own SparkyFitness server.

## What works today

The app opens and shows its name, and nothing in it can be used yet. Parts for later screens, such as the exercise catalog and the rules for the next weight, are already in `src/` with their tests.

## Run the tests

You need Node.js 24, pnpm 10 and JDK 17. In the folder of the repository, run:

```bash
pnpm install
pnpm test
```

The tests of the exercise media are skipped until you have built the media.

## Build the app

The APK is for Android 9 and later. To build it you also need git, ffmpeg and the Android SDK. The build script looks for the SDK in `~/Android/Sdk`, unless `ANDROID_HOME` is set.

### Get the exercise media

The exercise animations are not in the repository. This command downloads 518 MB of GIFs once and makes the animations from them:

```bash
node scripts/build-media.mjs
```

### Make your signing key

The build signs the app with your own key, which you create once.

1. Make the folder for the key and open it.

   ```bash
   mkdir -p ~/.config/sparkylifting
   cd ~/.config/sparkylifting
   ```

2. Create the key with `keytool`, which comes with the JDK. It asks you for a new password and a few details about you, and you confirm them with `yes`.

   ```bash
   keytool -genkeypair -keystore release.keystore -alias sparkylifting -keyalg RSA -keysize 2048 -validity 10000
   ```

3. In the same folder, make a text file called `release.password` that holds only that password.

### Make the APK

Go back to the folder of the repository and run:

```bash
pnpm release
```

The first run stops and prints the certificate of your key. Put it into `"certificate"` in `scripts/apk-allowed.json` and run the command again. The script prints the path of the APK at the end.

The APK is for `arm64-v8a` phones. For an emulator on a regular PC, run `ABIS=x86_64 pnpm release`.

## SparkyFitness

The rules for the next weight are copied from [SparkyFitness](https://github.com/CodeWithCJ/SparkyFitness). This is not an official app of that project. The rules are not medical advice, so ask a doctor or physiotherapist if something hurts.

## License and credit

The source is public under the [license of SparkyFitness](LICENSE), which does not allow commercial use.

The exercises and animations come from the [Open Exercises Dataset](https://github.com/laurentwu/open-exercises-dataset) by Laurent Wu (CC BY 4.0).
