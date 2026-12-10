# Changelog

## Not released yet

- **Projects.** Every montage is kept as you make it, with its photos, its song and every setting. There is no save button. The last project is back on the stage when DownBeat opens. Everything stays on your computer.
- **A wall of projects.** Each project is a small stage in the shape of its own video. Point at one and it plays its photos at its own tempo. The first stage is empty: it is your next project. Type over a name to change it, hold the bin to delete. The way to the wall sits beside the logo: your projects as small prints lying one on another, which spread out under the pointer.
- **Photos slide in on the beat.** Each photo is thrown in on its hit, from a different side every time, and settles. A hard hit throws it further, a drum roll only nudges it. Slide starts at 0: drag its fader up to turn it on, or double click it for the usual amount. The fader sets how far, and its eye turns it off.
- **Films for each photo.** Click a photo and its films lie under it, each one shown on that very photo: Honey, Chrome, Cinema, Haze, Disposable, Instant, Super 8, Expired, Digicam, Tape, Noir and Sepia. One click puts a film on, As shot takes it off, and one button puts it on every photo. Grain and dust move as the video plays.
- **A grade for the whole video.** Light, Contrast, Warmth and Colour are faders on the desk, beside Slide and Bloom. Bloom can now be set, not only switched.
- **An eye on every edit.** Each fader and each film has an eye that takes the edit away and brings it back, and the change sweeps across the stage so the difference shows. The eye on the stage itself shows the whole video before any edit.
- **Export up to 4K, at 24, 30 or 60 frames a second.** One pad picks both: sizes run across it, frames a second run down it. Sizes your computer cannot encode go dark. The button says what will come out and about how large the file will be.
- **The window uses its room better.** In a shorter window the controls take two columns, so the stage keeps its height.

## 0.2.0

- **A Mac version.** DownBeat now has a download for macOS 13.3 and newer: one universal file for Apple Silicon and Intel Macs. On a Mac the finished video opens in Finder.
- **Sound exports on every system.** Macs before macOS 26 cannot encode AAC sound themselves. DownBeat now carries its own AAC encoder and uses it wherever the system has none. It is loaded only when needed.
- **Never a silent video.** If the sound cannot be encoded at all, the export stops and says so, instead of saving a video without its song.
- **Photos blur the same everywhere.** The soft copy behind a tall photo and the glow of Bloom relied on the canvas blurring what is drawn on it, which the Mac's browser engine cannot do. Where it cannot, DownBeat works the blur out itself, and the result matches.
- **Photo loading is sturdier.** If the system will not resize a photo as it reads it, DownBeat resizes it by drawing.

## 0.1.0

The first release.

- **Photos and a song in, a video out.** Drop them on the window, press play to watch, export an MP4.
- **Finds the beat itself.** Tempo, beats and hits are worked out from the sound alone, on your computer.
- **Cuts on the hits you can hear.** Strong hits always change the photo. A softer hit changes it only when it keeps the rhythm going. Where nothing hits, photos fade into each other.
- **Fast passages.** A drum roll is followed stroke by stroke, without strobing.
- **Two paces.** On the beat, or Free: a photo a second.
- **Three shapes.** Wide, square and tall, all at 1080p.
- **Bloom.** The bright parts of each photo glow in their own colours, harder on the beat.
- **A timeline with three lanes.** Photos, the song with a dot under every hit, and the part of the song the video uses.
- **Length.** Fit the photos, 15, 30 or 60 seconds, the whole song, or drag the ends yourself.
- **Arranging.** Drag a photo onto another to swap, drag it out to remove, shuffle with `S`.
- **Fade out.** Drag to set how long the ending fades.
- **Desktop app for Windows.** Exported videos are saved to Downloads, never over a file that is already there, and the folder opens on the new video.
