# Changelog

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
