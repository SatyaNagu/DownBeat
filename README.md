<div align="center">

<img src="docs/banner.png" alt="DownBeat: drop photos and a song, get a video cut to the beat" />

# DownBeat

**Drop photos and a song. Get a video cut to the beat.**

DownBeat listens to the song, finds where the music hits, and changes the photo on those hits.
Everything happens on your computer. No uploads, no accounts, no internet needed.

[![Latest release](https://img.shields.io/github/v/release/SatyaNagu/DownBeat?label=release&color=ff4f7b)](https://github.com/SatyaNagu/DownBeat/releases/latest)
[![Windows and macOS](https://img.shields.io/badge/runs%20on-Windows%20%7C%20macOS-b4a5ff)](#download-and-install)
[![Build check](https://github.com/SatyaNagu/DownBeat/actions/workflows/build.yml/badge.svg)](https://github.com/SatyaNagu/DownBeat/actions/workflows/build.yml)
[![MIT licence](https://img.shields.io/github/license/SatyaNagu/DownBeat?color=ffa24a)](LICENSE)

**Version 0.2 is out**, and it brings the [Mac version](#macos).

[**Download for Windows**](https://github.com/SatyaNagu/DownBeat/releases/download/v0.2.0/DownBeat_0.2.0_x64_en-US.msi) · [**Download for Mac**](https://github.com/SatyaNagu/DownBeat/releases/download/v0.2.0/DownBeat_0.2.0_universal.dmg) · [Watch the demo](docs/demo.mp4) · [See a finished video](docs/montage.mp4) · [User guide](#user-guide) · [Changelog](CHANGELOG.md)

<img src="docs/hero.png" alt="DownBeat with 36 photos and a song loaded: a sunset photo on the stage, the play button, the tempo, and a timeline with a strip of photos above the song's waveform" />

</div>

## What's new

**Version 0.2.0** is the first with a Mac download.

- **A Mac version.** One file for Apple Silicon and Intel Macs, built from the same code as the Windows app.
- **Sound that exports everywhere.** Where the system cannot encode AAC sound itself, as on Macs before macOS 26, an encoder that ships with DownBeat takes over.
- **A montage is never saved silent.** If the sound cannot be encoded at all, the export stops and says so.

| Version | Windows | Mac | What it brought |
| --- | :---: | :---: | --- |
| [0.2.0](https://github.com/SatyaNagu/DownBeat/releases/tag/v0.2.0) | ✓ | ✓ | The Mac version |
| [0.1.0](https://github.com/SatyaNagu/DownBeat/releases/tag/v0.1.0) | ✓ | | First release |

The full list of changes is in the [changelog](CHANGELOG.md).

## Demo

<div align="center">
<img src="docs/demo.gif" alt="DownBeat playing a montage: the photo on the stage changes on every beat while the playhead moves along the timeline" />
</div>

A GIF has no sound, and sound is the whole point. Two short videos with the music:

- [**docs/demo.mp4**](docs/demo.mp4): the app playing a montage, 20 seconds.
- [**docs/montage.mp4**](docs/montage.mp4): the video DownBeat exported from it.

The photos on this page are painted by code and the song is synthesised, so everything here is free to share.

## What it is

DownBeat is a small desktop app for Windows and macOS. You give it photos and one song. It works out the tempo, finds every drum hit, drop and stab in the song, and lays your photos out so each one arrives on a hit. Press play to watch it, then export an MP4.

There is one screen. The top half is the stage, where the video plays. Beside it are the few choices there are to make. The bottom half is the timeline: your photos in a row, the song under them, and a dot under every hit the photos cut to.

It is built for the person who wants a montage and does not want to learn a video editor. There are no tracks, no keyframes and no effects panel.

<img src="docs/empty.png" alt="DownBeat before anything is added: the stage reads Drop photos and a song, and the timeline shows a stand-in beat" />

## Features

- **Finds the beat itself.** Tempo, beats and hits are worked out from the sound alone, in a few seconds, on your computer.
- **Cuts on what you can hear.** A photo changes when a drum lands, not on a silent grid. Strong hits always count. A softer hit counts only when it keeps the rhythm going.
- **Fades where the music is calm.** In an intro or a held chord, nothing hits, so photos fade into each other instead of cutting.
- **Follows fast passages without strobing.** A drum roll is followed stroke by stroke, up to about eight photos a second, with the flash and glow turned down.
- **Three shapes.** Wide for a screen, square, and tall for a phone. All export at 1080p.
- **Any photo fits.** A photo close to the video's shape fills the frame. One that is far off, such as a tall photo in a wide video, is shown almost whole over a soft blur of itself instead of being cut down.
- **Bloom.** The bright parts of each photo glow in their own colours, harder on the beat. One switch.
- **Pick the part of the song.** Slide a window along the song to choose where the video starts, and pull its ends to set how long it runs.
- **Lengths that make sense.** Just long enough for every photo, 15, 30 or 60 seconds, or the whole song.
- **Arrange by hand.** Drag one photo onto another to swap them. Drag one up and out to remove it. Shuffle with one key.
- **A fade out you drag.** The ending fades over as long as you like, or not at all.
- **Fast export.** A 20-second video takes a few seconds. H.264 video with AAC sound, 30 frames a second.
- **Windows and Mac.** The same app on both, and the Mac build is universal: one file for Apple Silicon and Intel.
- **Private.** Your photos and your song never leave the computer. The app makes no network requests.
- **The room follows the photo.** The whole window is lit by the picture on screen, and its colours follow it.

## How it follows the music

| The music does this | The photos do this |
| --- | --- |
| A steady drum beat | A hard cut on every beat |
| A quiet intro, or a chord left to ring | Gentle fades, one every beat, two or four |
| A drum roll or a fast run | A cut on each stroke, up to about eight a second |
| A heavy hit after silence | A cut with a flash and a kick of the picture |
| Hi-hats, voices and held notes between the beats | Nothing. They are left alone |

Do you want the same pace all the way through instead? Choose **Free**: a photo a second, whatever the music does.

## Download and install

Each release holds two separate files, one per platform. Version 0.2.0 is the first with a Mac file; 0.1.0 is Windows only.

| Platform | File | Works on |
| --- | --- | --- |
| **Windows** | [DownBeat_0.2.0_x64_en-US.msi](https://github.com/SatyaNagu/DownBeat/releases/download/v0.2.0/DownBeat_0.2.0_x64_en-US.msi) | Windows 10 and 11, 64-bit |
| **macOS** | [DownBeat_0.2.0_universal.dmg](https://github.com/SatyaNagu/DownBeat/releases/download/v0.2.0/DownBeat_0.2.0_universal.dmg) | macOS 13.3 or newer, Apple Silicon and Intel |

Older versions are on the [Releases](https://github.com/SatyaNagu/DownBeat/releases) page.

### Windows

1. Download [DownBeat_0.2.0_x64_en-US.msi](https://github.com/SatyaNagu/DownBeat/releases/download/v0.2.0/DownBeat_0.2.0_x64_en-US.msi) (about 5 MB).
2. Run it. The installer is not code-signed, so Windows may show a "Windows protected your PC" notice. Choose **More info**, then **Run anyway**.
3. Windows asks for permission to install, because DownBeat is installed for everyone who uses the computer. Choose **Yes**.
4. Open DownBeat from the Start menu or the desktop shortcut.

**Coming from 0.1.0?** Close DownBeat, then run the new installer over it.

Requires Windows 10 or 11, 64-bit. DownBeat uses Microsoft's WebView2, which is built into Windows 11 and most up-to-date Windows 10 installs.

### macOS

1. Download [DownBeat_0.2.0_universal.dmg](https://github.com/SatyaNagu/DownBeat/releases/download/v0.2.0/DownBeat_0.2.0_universal.dmg). It works on both Apple Silicon and Intel Macs.
2. Open it and drag **DownBeat** into **Applications**.
3. Open DownBeat. The app is not notarised by Apple, so the first time macOS will refuse to open it. Go to **System Settings → Privacy & Security**, scroll down, and choose **Open Anyway**.

Requires macOS 13.3 or newer. That is the first version whose built-in browser engine can encode video.

The Mac build is produced automatically and has not been tested on real hardware by the author. The two places where Macs differ from Windows, blurring a photo and encoding sound, were tested on Windows with those abilities switched off, but that is not the same as a real Mac. Please [report](https://github.com/SatyaNagu/DownBeat/issues) anything that misbehaves.

### Linux

There is no Linux download. You can [run it in a browser](#build-it-yourself) from the source.

## User guide

### Make a montage

1. **Add photos and a song.** Drop them anywhere on the window, all at once or one after the other. Or use **Add photos** and **Add song** on the timeline.
2. **Wait a few seconds.** The stage says *Finding the beat* while DownBeat listens through the song. Then the tempo appears beside the play button.
3. **Press play.** `Space` works too. The photos cut to the music.
4. **Export.** Click **Export video**. The button fills as it renders, and the video is saved to your **Downloads** folder. The folder opens with the video selected, in Explorer on Windows and in Finder on a Mac.

Photos are put in order by file name. Camera file names count upwards, so that is the order they were taken in.

| Works with | Formats |
| --- | --- |
| Photos | JPG, PNG, WebP, GIF, BMP, AVIF. HEIC photos from an iPhone need converting to JPG first |
| Songs | MP3, WAV, M4A, AAC, FLAC, OGG |
| Export | MP4 (H.264 video, AAC sound), 30 frames a second |

### When the photo changes

- **On the beat.** Photos change on the hits in the music. This is what DownBeat is for.
- **Free.** A photo a second, whatever the music does. Use it for a song with no clear beat, or when you want every photo on screen for the same time.

### The shape of the video

Three buttons choose the shape. The stage and the whole window rearrange to suit it.

<table>
  <tr>
    <td width="33%"><img src="docs/wide.png" alt="The wide shape" /><br /><b>Wide, 16:9</b><br />1920 × 1080. For a TV, a laptop, YouTube.</td>
    <td width="33%"><img src="docs/square.png" alt="The square shape" /><br /><b>Square, 1:1</b><br />1080 × 1080. For a feed post.</td>
    <td width="33%"><img src="docs/tall.png" alt="The tall shape" /><br /><b>Tall, 9:16</b><br />1080 × 1920. For Reels, Shorts and stories.</td>
  </tr>
</table>

A photo close to the shape of the video fills the frame. A photo that is far off, such as a tall photo in a wide video, would lose too much that way. It is shown almost whole instead, over a blurred copy of itself.

<img src="docs/portrait.png" alt="A tall photo in a wide video: the photo is shown whole in the middle, with a soft blur of itself on either side" />

### Bloom

With **Bloom** on, the bright and vivid parts of each photo glow in their own colours. The glow is always there a little, grows on every hit, and is strongest on a cut that lands on one. Turn it off for a plain picture.

### The timeline

<img src="docs/timeline.png" alt="The timeline: a row of 36 photos, the song's waveform with a dot under every hit, and the Length lane with a window around the part of the song in use" />

The timeline has three lanes.

**Photos.** Every photo, as wide as the time it is on screen. The note under the count says how the photos match the song:

| It says | It means |
| --- | --- |
| Each shown once | The video is exactly as long as the photos need |
| 8 come round again | The video is longer than your photos last, so the first ones are shown again |
| 12 left out | The video is too short for all of them. Click **Fit all photos** to make room |

**Song.** The waveform, with a dot under every hit the photos cut to. Click anywhere on it to jump there. Clicking a photo jumps to the moment it appears.

**Length.** The whole song, small, with a window around the part the video uses.

| To do this | Do this |
| --- | --- |
| Choose where in the song the video starts | Drag the window along the song |
| Make the video longer or shorter | Pull either end of the window |
| Make it just long enough for every photo | Click **Fit photos** |
| Make it an exact length | Click **0:15**, **0:30** or **1:00** |
| Use the whole song | Click **Whole song** |
| Change how long the ending fades | Drag **Fade out** left or right |
| Turn the fade off or on | Click **Fade out** |

### Arranging photos

| To do this | Do this |
| --- | --- |
| Swap two photos | Drag one onto the other |
| Remove a photo | Drag it up and out of the row, or click it and press `X` (`Delete` works too) |
| Shuffle all of them | Press `S` |
| Add more | Click **Add**, or drop more files on the window |
| Change the song | Click **Change**, or drop another song on the window |

### Keyboard shortcuts

| Key | What it does |
| --- | --- |
| `Space` | Play or pause |
| `S` | Shuffle the photos |
| `X`, `Del` or `Backspace` | Remove the selected photo |
| `Esc` | Deselect the photo |

### What is remembered

DownBeat remembers your choices between visits: the pace, the shape, the fade, Bloom and the length. It does not keep your photos or your song. They are held in memory while the app is open and are gone when you close it.

## Known limits

- **The beat is found by rules, not by magic.** The rules were tuned by ear on a small set of songs in different styles. Most music with drums works well. A song with no clear beat, or a very busy one, may cut in places you would not choose. **Free** is there for those.
- **One song per video.** There is no way to join songs or add a voice-over.
- **Photos only.** Video clips cannot be added.
- **The Mac version is untested on a real Mac.** It is built by GitHub from the same code. See the note under [macOS](#macos).

Found a song it gets wrong? Please [open an issue](https://github.com/SatyaNagu/DownBeat/issues) and name the song.

## How it is built

| Part | Made with |
| --- | --- |
| Desktop shell, saving the video | [Tauri 2](https://tauri.app) and Rust |
| Interface | React 19 and TypeScript, bundled by Vite |
| Styling | Plain CSS |
| Finding the beat | Its own code, in a Web Worker |
| Drawing the video | The 2D canvas |
| Encoding the MP4 | WebCodecs, through [Mediabunny](https://mediabunny.dev), with its AAC encoder where the system has none |
| Type | Bricolage Grotesque and Figtree, bundled so the app works offline |

A few things worth knowing about how it works:

- **The beat comes from the samples alone.** The song is turned into a measure of how much new sound arrives at each moment. The tempo is the spacing at which that measure best repeats, and the beats are the evenly spaced times that line up best with it (the method in Ellis, *Beat Tracking by Dynamic Programming*, 2007). No service and no trained model is involved.
- **Hits are separate from beats.** The beats are a steady grid that carries on through quiet passages. The hits are only where something lands. Each one is measured by how much energy arrives in four wide bands, from bass to treble, and compared with the loudest hits near it, so a quiet verse still has hits of its own.
- **A softer hit has to earn its place.** A strong hit always counts. A softer one counts only if it comes back at the same place in the beat, or is part of a fast, even run. That is what keeps voices, held notes and hi-hats from moving the picture.
- **The plan is made before anything is drawn.** From the hits, DownBeat builds a list of cuts: which photo, from when to when, hard cut or fade. Two cuts are never closer than a fifth of a second. The preview and the export draw from the same plan, so what you see is what you get.
- **One function draws every frame.** Given a time, it draws that moment of the video: the photo with a slow push in, the kick on a hit, the bloom, darker corners, and a short flash on a cut. The preview calls it with the player's clock. The export calls it once for every frame.
- **Export does not wait for the song to play.** Frames are drawn and encoded as fast as the computer can go, so a video takes a fraction of its own length to render. Each photo is read again from its file at full size for the export.
- **One codebase, two platforms.** Windows and Mac share everything. The Mac's browser engine cannot blur a canvas or, before macOS 26, encode AAC sound, so DownBeat checks for both and does the work itself where needed: the blur pixel by pixel, the sound with an encoder that is loaded only then.
- **The shell is small.** The Rust side opens the window, keeps the app to a single running copy, and writes the finished video into Downloads without ever replacing a file that is already there.

## Build it yourself

You need [Node.js](https://nodejs.org) 22 or newer. For the desktop app you also need [Rust](https://rustup.rs) (stable), plus one thing per platform:

- **Windows:** the Visual Studio C++ build tools.
- **Mac:** the Xcode Command Line Tools, installed with `xcode-select --install`. The full Xcode app is not needed.

You only need a Mac if you want to build the Mac app on your own machine. The published Mac download is built by GitHub.

```bash
git clone https://github.com/SatyaNagu/DownBeat.git
cd DownBeat
npm install
```

```bash
# Run it in a browser (Chrome or Edge). This works on Windows, Mac and Linux.
npm run dev

# Run the real desktop app with live reload
npm run tauri dev

# Build the app and its installer
npm run tauri build
```

On Windows the installer is written to `src-tauri/target/release/bundle/msi/`.

On a Mac, build the universal app the way the release does:

```bash
rustup target add aarch64-apple-darwin x86_64-apple-darwin
npm run tauri build -- --target universal-apple-darwin --bundles app,dmg
```

The disk image is written to `src-tauri/target/universal-apple-darwin/release/bundle/dmg/`.

### Checking the beat

```bash
# Eight synthesised songs with known beats: dance, hip-hop, a ballad, trap, a tempo change and more
npm run check:beats

# Your own songs: prints where the cuts fall
npm run check:beats -- "path/to/song.mp3"
```

Reading your own songs this way needs [ffmpeg](https://ffmpeg.org) on your PATH.

### Publishing a release

Releases build themselves. Push a version tag and GitHub builds the Windows installer and the Mac disk image from source and attaches them to a new release:

```bash
git tag v0.2.0
git push origin v0.2.0
```

Bump the version in `package.json`, `src-tauri/Cargo.toml` and `src-tauri/tauri.conf.json` first, so the installers carry the same number, and update the download links on this page.

Each release gets two files: a Windows installer and a Mac disk image. If one platform fails to build, open the **Actions** tab, choose **Release**, then **Run workflow**, and enter the tag. The missing file is added to the same release.

Every push that touches the app is also test-built for Windows and Mac, without publishing anything. Tag a version only once that check is green.

## Project layout

```text
src/
  App.tsx                 the window: the stage, the controls, files in, export
  components/
    Timeline.tsx          the three lanes: photos, song, length
  audio/
    analyze.ts            finds the tempo, the beats and the hits
    analyze.worker.ts     runs that off the main thread
    player.ts             plays the song and keeps the one clock everything follows
  montage/
    plan.ts               turns hits into cuts: which photo, when, cut or fade
    render.ts             draws one frame of the video for a given time
    export.ts             draws every frame and encodes the MP4
  media/
    photos.ts             loads photos, their blur, their bloom, their colour
  styles.css              every style
src-tauri/
  src/lib.rs              the window, single instance, saving the video to Downloads
  tauri.conf.json         window and bundle settings
  icons/                  the app icon in every size
dev/
  check-beats.mjs         measures the cuts against songs with known beats
  songs.mjs               the eight synthesised test songs
  banner.js               draws the banner at the top of this page
docs/                     pictures and videos used on this page
logos/                    the logo and the four other designs it was chosen from
.github/workflows/
  build.yml               test-builds Windows and Mac on every push to main
  release.yml             builds both downloads and publishes them when a version tag is pushed
```

## Credits

Designed and built by [**SatyaNagu**](https://github.com/SatyaNagu).

## Licence

Released under the [MIT Licence](LICENSE). You are free to use, change and share it, as long as the copyright notice stays with it.
