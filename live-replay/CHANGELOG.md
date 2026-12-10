## [1.25.0]

### Replayer

Redesigned in the nanocosmos product theme (`replayer/`)

- full-bleed dark player, control bar with clip progress (click or drag), nanoStream mark, link-preview meta tags
- controls always visible on touch devices (they were hover-only and unreachable on phones)
- big play button when autoplay is blocked or the clip has ended
- keyboard: Space/K, arrow keys, M, F
- fullscreen: player container where supported (keeps the controls), native video fullscreen on iPhone. The old user-agent check matched Chrome and Edge too ("Safari" is in their user agent)
- fix: no parameters crashed with "Cannot read properties of undefined (reading 'endsWith')"
- fix: non-fatal hls.js errors (e.g. bufferSeekOverHole) could replace the video with an error screen
- fix: quality label threw while `hls.currentLevel` was -1
- readable error texts instead of hls.js codes; hls.js pinned to `@1` instead of `@latest`

### Clipping Demo App

Redesigned in the nanocosmos product theme (`demo/clipping/`)

- `index.html` is now the full tool on one page (it used to frame `hls-play.html`); same URL parameters (`streamname`, `session`)
- `hls-play.html` stays: the same tool without header and footer, for frames
- theme: `product-theme.css` (unmodified copy) + page styles in `hls-play.css`; logic stays in `hls-play.js`
- stream form, status line instead of `alert()`, copy buttons, Clear for the cue points
- hls.js debug logging only with `&debug=1`
- no longer throws "Invalid time value" when only a start point is set (links are built only once both points exist)

### Live and Clipping Demo App

Redesigned in the nanocosmos product theme (`demo/index.html`)

- header, stream field, replay (clipping tool) and live player side by side; stacked on narrow screens, live first
- frames grow to their content instead of scrolling inside; `hls-play.html?hidestream=1` hides the clipping tool's own stream field
- live player (`demo/nanoplay/`) moved from nanoPlayer 4 to nanoPlayer 5, with a live/offline badge and latency

## [1.24.0]

### Replayer

#### Fixed

- fullscreen on Safari

## [1.23.0]

### Clip And Share

#### Added

- support for ABR playback and multivariant playlists
  - no quality selector is displayed but the ABR information is used internally to generate the Share, FFMPEG and Embed Links

#### Fixed

- general fixes to make it functional from Bintu Console

### Replayer

#### Added

- support for ABR playback and multivariant playlists
- ABR quality selector control

#### Improved

- handling and reporting of HLS.js errors

### Library

#### Added

- support for ABR playback and multivariant playlists
- ABR playlist support for functions getFFMPEGCommandLine, getShareUrl, getEmbedUrl
- ABR related utility functions getResolvedHlsUrl, findBestHlsUrl, isNativeAbr

## [1.22.0]

#### Added

- Initial public release 
