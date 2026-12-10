/* global Hls */

import {
	decodeShareUrl,
	LiveReplay
} from "../lib/lib.livereplay.js";

const

	UTC = false,

	MAX_BUFFER_LENGTH_MAX = 300,
	MAX_BUFFER_LENGTH_ADD = 30,
	MIN_CUE_IN = 0,
	MAX_CUE_OUT = 1e12,

	HLSOPTIONS = {
		enableWorker: true,
		maxBufferLength: MAX_BUFFER_LENGTH_MAX,
		maxBufferSize: 0,           // grow until the following
		maxMaxBufferLength: 600,    // 10 minutes abs max buffer
		maxBufferHole: 1,
		startFragPrefetch: true,

		maxRetry: 5,				// Maximum number of retries
		retryDelay: 1000,           // Delay between retries in milliseconds
		maxRetryDelay: 10000        // Max delay
	},

	VIDEO_OBJECT_FOR_FULLSCREEN = (navigator.userAgent||"").indexOf("Safari") > 0 ? "hlsPlayer" : "container";


// Function to parse URL parameters
function _getQueryVariable(variable) {

	const
		query = window.location.search.substring(1),
		vars = query.split("&");

	for (let i = 0; i < vars.length; i++) {
		const pair = vars[i].split("=");
		if (decodeURIComponent(pair[0]) === variable) {
			return decodeURIComponent(pair[1]);
		}
	}
	console.log("URL parameter '%s' not set", variable);
}

function formatTime(seconds, wallclock) {

	if (wallclock) {

		const
			absoluteTime = new Date(wallclock + seconds * 1000), // Add playback time (seconds) to the start time (wallclock in ms)

			// Format wallclock time (HH:MM:SS)
			hours = UTC ? absoluteTime.getUTCHours() : absoluteTime.getHours(),
			minutes = UTC ? absoluteTime.getUTCMinutes() : absoluteTime.getMinutes(),
			secs = UTC ? absoluteTime.getUTCSeconds() : absoluteTime.getSeconds();

		// Return formatted time as HH:MM:SS
		return `${hours < 10 ? '0' : ''}${hours}:${minutes < 10 ? '0' : ''}${minutes}:${secs < 10 ? '0' : ''}${secs}`;
	}

	const
		hours = Math.floor(seconds / 3600),
		minutes = Math.floor((seconds % 3600) / 60),
		secs = Math.floor(seconds % 60);

	let
		timeString = `${minutes}:${secs < 10 ? '0' : ''}${secs}`;

	if (hours > 0) {
		timeString = `${hours}:${minutes < 10 ? '0' : ''}${timeString}`;
	}

	return timeString;
}

async function init() {

	const
		// The SHARE Hashed parameters
		shareCode = _getQueryVariable("share"),

		// The unpacked JSON parameters: session, streamName, cueIn, cueOut
		shareParams = decodeShareUrl(shareCode),

		// Use Share Params: When there is a VALID sharecode (there's a session and a stream name)
		useShareParams = shareParams.streamName,

		sessionOffset = (fromMs, session, defaultValue) => session && fromMs ? !isNaN(fromMs) ? (fromMs - session) / 1000 : defaultValue : defaultValue,

		providedStreamname = (useShareParams ? shareParams.streamName : _getQueryVariable("streamname")) || "",

		isNativeAbr = providedStreamname.endsWith("-abr"),

		streamname = isNativeAbr ? providedStreamname.split("-abr")[0] : providedStreamname;

	if (!streamname)
		throwErrorWithMessage(shareCode
			? "This share link is damaged or incomplete."
			: "The link has no clip in it. Open a share link, or add ?streamname=… to the address.");

	if (useShareParams && !shareParams.session)
		throwErrorWithMessage("This share link has no session, so the clip cannot be found.");

	const
		liveReplay = new LiveReplay(providedStreamname);

	let
		cueIn, cueOut, session, bestHlsUrl;

	// Obtain session, cueIn, cueOut from either the Share-encoded parameters
	// or the regular QueryString

	if (useShareParams) {

		// These come encoded in the hash

		session = shareParams.session;
		cueIn = shareParams.cueIn;
		cueOut = shareParams.cueOut;
		bestHlsUrl = liveReplay.getResolvedHlsUrl(session);

	} else {


		// UPDATED APPROACH
		// regular queryString uses "from" and "to" as a Javascript ISO Date String rather than the Cue Offsets.
		// Together with the SESSION TIMESTAMP we can obtain the relative cue.


		// PREVIOUS APPROACH:
		//   regular queryString uses "from" and "to" in UTC rather than the Cue Offsets
		//   but we know the SESSION TIMESTAMP so it's just a matter of substracting it to
		//   get (approx) cues.

		// If NO session timestamp is provided - liveReplay.laod will load the CURRENT playlist
		// that will have a timestamp inside

		const
			requestedSession = parseInt(_getQueryVariable("session"), 10);

		if (requestedSession) {
			if (isNativeAbr) {

				// Native ABR (streamname-abr) assumes this
				console.log("- Using session as ABR Session timestamp");
				bestHlsUrl = await liveReplay.findBestHlsUrl(requestedSession);

			} else {
				console.warn("- Cannot auto-find ABR Playlist from a transcode session timestamp");
				bestHlsUrl = liveReplay.getHlsUrl(requestedSession);
			}


		} else {
			// For the current playlist - we can add "-abr"
			console.log("- Current playlist - will look for ABR");
			bestHlsUrl = await liveReplay.findBestHlsUrl();
		}

		session = parseInt(_getQueryVariable("session"), 10) || (await liveReplay.load()).session;
		cueIn = sessionOffset(new Date(_getQueryVariable("from")).valueOf(), session, MIN_CUE_IN);
		cueOut = sessionOffset(new Date(_getQueryVariable("to")).valueOf(), session, MAX_CUE_OUT);

		/* Old convention used raw timestamps on from, like from=18278763784
		cueIn = sessionOffset(parseInt(_getQueryVariable("from"), 10), session, MIN_CUE_IN);
		cueOut = sessionOffset(parseInt(_getQueryVariable("to"), 10), session, MAX_CUE_OUT);
		 */
	}

	// check cueIn and cueOut bounds

	cueIn = Math.max(MIN_CUE_IN, cueIn || MIN_CUE_IN);
	cueOut = Math.max(cueIn + 1, cueOut || MAX_CUE_OUT)

	if (!session) {
		console.warn("Cannot find session information, UTC times will not be displayed");
	}

	return {
		url: bestHlsUrl,
		session,
		cueIn,
		cueOut
	};

}

// ---------------------------------------------------------------------------
// UI
// ---------------------------------------------------------------------------

const
	$ = (id) => document.getElementById(id),
	SEEK_STEP = 5,          // seconds for arrow keys
	HIDE_CONTROLS_MS = 2500;

function showError(title, message) {
	document.body.classList.remove("loading");
	document.body.classList.add("witherror");
	$("errorTitle").textContent = title;
	$("error").textContent = message;
}

// Readable text for hls.js fatal errors (instead of codes like "manifestLoadError").
function describeHlsError(data) {
	switch (data && data.details) {
		case Hls.ErrorDetails.MANIFEST_LOAD_ERROR:
		case Hls.ErrorDetails.MANIFEST_LOAD_TIMEOUT:
		case Hls.ErrorDetails.MANIFEST_PARSING_ERROR:
			return "The recording for this clip is not available (any more).";
		case Hls.ErrorDetails.FRAG_LOAD_ERROR:
		case Hls.ErrorDetails.FRAG_LOAD_TIMEOUT:
			return "Part of the recording could not be loaded. Check the connection and reload.";
		default:
			return "The video could not be played" + (data && data.details ? ` (${data.details}).` : ".");
	}
}

function requestFullscreen(container, video) {
	const fsElement = document.fullscreenElement || document.webkitFullscreenElement;
	if (fsElement) {
		(document.exitFullscreen || document.webkitExitFullscreen).call(document);
		return;
	}
	// Container first, so the custom controls stay visible (desktop browsers, Android, iPad).
	// iPhone Safari has no element fullscreen: fall back to the video's native fullscreen.
	const req = container.requestFullscreen || container.webkitRequestFullscreen;
	if (req) {
		const result = req.call(container);
		if (result && result.catch) result.catch(() => video.webkitEnterFullscreen && video.webkitEnterFullscreen());
	} else if (video.webkitEnterFullscreen) {
		video.webkitEnterFullscreen();
	}
}

function run({url, cueIn, cueOut, session}) {

	if (!(url && cueIn >= 0 && cueOut && cueIn < cueOut)) {
		showError("This link is invalid", "The clip's start or end time is missing or out of range.");
		return;
	}

	let
		started = false,
		hideTimer,
		dragging = false;

	const
		stage = $("container"),
		video = $("hlsPlayer"),
		seek = $("stripHolder"),
		fill = $("stripper"),
		thumb = $("seekThumb"),
		currentTimeDisplay = $("currentTime"),
		durationDisplay = $("duration"),
		playButton = $("playButton"),
		bigPlay = $("bigPlay"),
		muteButton = $("muteButton"),
		fullScreenButton = $("fullScreenButton"),
		qualitySelector = $("qualitySelector"),
		qualityAuto = $("autoBitrate"),

		hls = new Hls({
			...HLSOPTIONS,
			maxBufferLength: Math.min(MAX_BUFFER_LENGTH_MAX, Math.round(cueOut - cueIn) + MAX_BUFFER_LENGTH_ADD),
			startPosition: cueIn
		}),

		setText = (el, text) => {
			if (el.textContent !== text) el.textContent = text;
		},
		endTime = () => Math.min(cueOut, isFinite(video.duration) ? video.duration : cueOut),

		updateStrip = () => {
			const
				end = endTime(),
				pct = end > cueIn ? Math.min(100, Math.max(0, ((video.currentTime - cueIn) / (end - cueIn)) * 100)) : 0;

			setText(currentTimeDisplay, formatTime(video.currentTime, session));
			setText(durationDisplay, formatTime(end, session));
			fill.style.width = `${pct}%`;
			thumb.style.left = `${pct}%`;
			seek.setAttribute("aria-valuenow", String(Math.round(pct)));
			seek.setAttribute("aria-valuetext", formatTime(video.currentTime, session));

			// quality label: currentLevel is -1 until hls.js has picked a level
			if (hls.levels.length > 1) {
				const level = hls.levels[hls.currentLevel];
				setText(qualityAuto, level ? `Auto (${level.height}p)` : "Auto");
				qualitySelector.hidden = false;
			} else {
				qualitySelector.hidden = true;
			}
		},

		updateState = () => {
			const playing = !video.paused && !video.ended;
			document.body.classList.toggle("is-playing", playing);
			stage.classList.toggle("is-paused", started && !playing);
			document.body.classList.toggle("is-unmuted", !video.muted);
			playButton.setAttribute("aria-label", playing ? "Pause" : "Play");
			muteButton.setAttribute("aria-label", video.muted ? "Unmute" : "Mute");
		},

		play = () => {
			if (video.currentTime >= cueOut - 0.1) video.currentTime = cueIn; // replay from the start
			const p = video.play();
			if (p && p.catch) p.catch((e) => console.warn("play()", e));
		},
		togglePlay = () => (video.paused || video.ended ? play() : video.pause()),
		toggleMute = () => {
			video.muted = !video.muted;
			updateState();
		},
		seekTo = (t) => {
			video.currentTime = Math.min(endTime(), Math.max(cueIn, t));
			updateStrip();
		},
		seekFromPointer = (clientX) => {
			const rect = seek.getBoundingClientRect();
			const pct = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
			seekTo(cueIn + pct * (endTime() - cueIn));
		},

		showControls = () => {
			stage.classList.add("show-controls");
			clearTimeout(hideTimer);
			hideTimer = setTimeout(() => {
				if (!dragging) stage.classList.remove("show-controls");
			}, HIDE_CONTROLS_MS);
		},

		markStarted = () => {
			if (started) return;
			started = true;
			document.body.classList.remove("loading", "witherror");
			updateState();
			updateStrip();
		};

	// ---- playback ----

	hls.loadSource(url);
	hls.attachMedia(video);

	hls.on(Hls.Events.MANIFEST_PARSED, () => {
		// Populate quality levels, highest first
		for (let i = hls.levels.length - 1; i >= 0; i--) {
			const option = document.createElement("option");
			option.value = String(i);
			option.textContent = `${hls.levels[i].height}p`;
			qualitySelector.appendChild(option);
		}

		video.muted = true;
		video.play()
			.catch((e) => console.warn("Autoplay blocked", e))
			.finally(markStarted); // blocked autoplay: show the big play button, not an error
	});

	hls.on(Hls.Events.ERROR, (e, data) => {
		// Non-fatal errors (e.g. bufferSeekOverHole) are recovered by hls.js itself.
		if (!data.fatal) {
			console.warn("hls.js (recovered)", data.details);
			return;
		}
		console.error("hls.js fatal", data);
		if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
			hls.recoverMediaError();
			return;
		}
		if (!started) showError("This clip cannot be played", describeHlsError(data));
	});

	qualitySelector.addEventListener("change", (e) => {
		hls.currentLevel = parseInt(e.target.value, 10);
	});

	video.addEventListener("playing", markStarted);
	["play", "pause", "ended", "volumechange"].forEach((ev) => video.addEventListener(ev, updateState));

	video.addEventListener("timeupdate", () => {
		if (!started) return;
		if (video.currentTime > cueOut) {
			video.pause();
			video.currentTime = cueOut;
		}
		if (!dragging) updateStrip();
	});

	video.addEventListener("seeking", () => {
		if (!started) return;
		if (video.currentTime < cueIn) video.currentTime = cueIn;
		else if (video.currentTime > cueOut) video.currentTime = cueOut;
	});

	// ---- controls ----

	playButton.addEventListener("click", togglePlay);
	bigPlay.addEventListener("click", play);
	muteButton.addEventListener("click", toggleMute);
	fullScreenButton.addEventListener("click", () => requestFullscreen(stage, video));
	video.addEventListener("click", () => {
		// touch: first tap shows the controls, mouse: click toggles play
		if (window.matchMedia("(hover: none)").matches && !stage.classList.contains("show-controls")) showControls();
		else togglePlay();
	});
	video.addEventListener("dblclick", () => requestFullscreen(stage, video));

	stage.addEventListener("pointermove", showControls);
	stage.addEventListener("pointerdown", showControls);

	// seek bar: click and drag (mouse, touch, pen)
	seek.addEventListener("pointerdown", (e) => {
		dragging = true;
		seek.classList.add("dragging");
		seek.setPointerCapture(e.pointerId);
		seekFromPointer(e.clientX);
	});
	seek.addEventListener("pointermove", (e) => {
		if (dragging) seekFromPointer(e.clientX);
	});
	const endDrag = () => {
		dragging = false;
		seek.classList.remove("dragging");
	};
	seek.addEventListener("pointerup", endDrag);
	seek.addEventListener("pointercancel", endDrag);

	// keyboard: space/k play-pause, arrows seek, m mute, f fullscreen
	document.addEventListener("keydown", (e) => {
		if (e.target.tagName === "SELECT" || e.metaKey || e.ctrlKey || e.altKey) return;
		const onButton = e.target.tagName === "BUTTON";
		switch (e.key) {
			case " ":
			case "k":
				if (onButton && e.key === " ") return; // let the focused button handle it
				e.preventDefault();
				togglePlay();
				break;
			case "ArrowLeft":
				e.preventDefault();
				seekTo(video.currentTime - SEEK_STEP);
				break;
			case "ArrowRight":
				e.preventDefault();
				seekTo(video.currentTime + SEEK_STEP);
				break;
			case "m":
				toggleMute();
				break;
			case "f":
				requestFullscreen(stage, video);
				break;
			default:
				return;
		}
		showControls();
	});

	updateState();
}

function throwErrorWithMessage(message) {
	throw new Error(message);
}

window.addEventListener("load", () => {
	init().then(run).catch((e) => {
		console.error(e);
		showError("This link is invalid", e.message);
	});
});
