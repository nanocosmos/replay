/**
 * Live Clipping and Share — nanocosmos branded page.
 * Used by index.html (full page) and hls-play.html (same tool without header/footer, for frames).
 * Same logic as the original hls-play.js, in the nanocosmos product theme:
 * plays a Live Replay recording with hls.js and builds share / embed / ffmpeg links
 * for a selected interval.
 *
 * URL parameters: ?streamname=<name>&session=<timestamp ms>[&debug=1]
 */

/* global Hls */

import {LiveReplay, getSessionFromFilename} from "../../lib/lib.livereplay.js";

const
	TAG = "[Clipping]",
	MINLEN = 2,          // minimum clip length in seconds
	UTC = false,

	params = new URLSearchParams(window.location.search),
	stream = params.get("streamname") || "",
	sessionParam = params.get("session") || "",
	DEBUG = params.get("debug") === "1",

	// Share and embed links open the hosted Live Replay player, which this repo does not ship.
	REPLAY_CONFIG = {
		BUCKET_URL: "https://bintu-vod.nanocosmos.de/vod/replay",
		PAGE_ROOT: "https://replay.nanocosmos.de",
		PAGE_PATH: "live-replay/replayer",
		EMBED_PATH: "live-replay/replayer",
		DEBUG,
		USEORGA: false
	},

	// hls.js configuration (unchanged from the original demo, debug now opt-in)
	HLSOPTIONS = {
		enableWorker: true,
		maxBufferSize: 0,
		maxBufferLength: 600,
		maxMaxBufferLength: 1200,
		maxBufferHole: 1,
		startLevel: 0,
		maxRetry: 5,
		retryDelay: 1000,
		maxRetryDelay: 10000,
		startFragPrefetch: true,
		debug: DEBUG
	},

	$ = (id) => document.getElementById(id);

let
	cueInTime = null,
	cueOutTime = null,
	sessionTimestamp,
	video,
	hls,
	liveReplay,
	timer;

/* ---------- status ---------- */

function setStatus(text, attn = false) {
	const el = $("status");
	el.textContent = text || "";
	el.style.display = text ? "" : "none";
	el.classList.toggle("status-strip--attn", !!attn);
}

/* ---------- time helpers ---------- */

function pad(n) {
	return (n < 10 ? "0" : "") + n;
}

function formatTime(seconds, wallclock) {
	if (wallclock) {
		const t = new Date(wallclock + seconds * 1000);
		return UTC
			? `${pad(t.getUTCHours())}:${pad(t.getUTCMinutes())}:${pad(t.getUTCSeconds())}`
			: `${pad(t.getHours())}:${pad(t.getMinutes())}:${pad(t.getSeconds())}`;
	}
	const
		h = Math.floor(seconds / 3600),
		m = Math.floor((seconds % 3600) / 60),
		s = Math.floor(seconds % 60);
	return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

/* ---------- cue points ---------- */

function setCueIn(time) {
	if (time === null) cueInTime = null;
	else cueInTime = time >= 0 ? time : video.currentTime;

	$("start-time").value = cueInTime !== null ? formatTime(cueInTime, sessionTimestamp) : "";
	refreshOutputs();
}

function setCueOut(time) {
	if (time === null) cueOutTime = null;
	else {
		const t = time >= 0 ? time : video.currentTime;
		if (cueInTime !== null && t <= cueInTime + MINLEN) {
			setStatus(`The end point must be after the start point. Minimum clip length is ${MINLEN} seconds.`, true);
			$("end-time").value = cueOutTime !== null ? formatTime(cueOutTime, sessionTimestamp) : "";
			return;
		}
		cueOutTime = t;
	}

	$("end-time").value = cueOutTime !== null ? formatTime(cueOutTime, sessionTimestamp) : "";
	refreshOutputs();
}

/* ---------- outputs ---------- */

function setOutput(id, value, placeholder) {
	const el = $(id);
	const copy = document.querySelector(`[data-copy="${id}"]`);

	el.textContent = value || placeholder;
	if (el.tagName === "A") {
		if (value) el.href = value;
		else el.removeAttribute("href");
	}
	if (copy) copy.disabled = !value;
	el.dataset.value = value || "";
}

function refreshOutputs() {
	if (!liveReplay) return "";

	// Only ask the lib for links once both points exist: its getEmbedUrl throws
	// "Invalid time value" when just one of them is set.
	const
		both = cueInTime !== null && cueOutTime !== null,
		shareUrl = both ? liveReplay.getShareUrl(cueInTime, cueOutTime, sessionTimestamp) : "",
		embedUrl = both ? liveReplay.getEmbedUrl(cueInTime, cueOutTime, sessionTimestamp) : "",
		ffmpeg = both ? liveReplay.getFFMPEGCommandLine(cueInTime, cueOutTime, sessionTimestamp) : "";

	setOutput("url-share", shareUrl, "Set a start and an end point to get a share link.");
	setOutput("url-embed", embedUrl, "Set a start and an end point to get an embed link.");
	setOutput("cmd-ffmpeg", ffmpeg, "—");

	const hasClip = !!ffmpeg;
	$("info-time").textContent = hasClip ? formatTime(cueOutTime - cueInTime) : "—";
	$("share").disabled = !hasClip;

	return shareUrl;
}

function share(customCueIn, customCueOut) {
	if (customCueIn < 0) {
		setStatus("The video has not played long enough to share that interval yet.", true);
		return;
	}

	if (customCueIn >= 0) setCueIn(customCueIn);
	if (customCueOut >= cueInTime) {
		cueOutTime = customCueOut;
		$("end-time").value = formatTime(cueOutTime, sessionTimestamp);
	}

	if (cueInTime !== null && cueOutTime !== null) {
		const url = refreshOutputs();
		if (url) window.open(url, "share");
	} else {
		setStatus("Set both a start and an end point before sharing.", true);
	}
}

async function copyOutput(button) {
	const value = $(button.dataset.copy).dataset.value;
	if (!value) return;
	try {
		await navigator.clipboard.writeText(value);
		const label = button.textContent;
		button.textContent = "Copied";
		setTimeout(() => (button.textContent = label), 1200);
	} catch (e) {
		setStatus("Copy failed — select the text and copy it manually.", true);
	}
}

/* ---------- manual cue entry (HH:MM:SS wall clock) ---------- */

function onCueInput(e, setter, currentValue) {
	if (!e.target.value) {
		setter(null);
		return;
	}

	const parts = e.target.value.trim().split(":").map((s) => Number.parseFloat(s));

	if (parts.length === 3 && sessionTimestamp && parts.every((n) => !isNaN(n))) {
		const [h, m, s] = parts, d = new Date(sessionTimestamp);
		if (UTC) {
			d.setUTCHours(h, m, s);
		} else {
			d.setHours(h, m, s);
		}
		const offset = d.valueOf() - sessionTimestamp;
		if (offset >= 0) {
			setter(offset / 1000);
			e.target.blur();
			return;
		}
	}

	setStatus("Enter the time as HH:MM:SS within the recorded session.", true);
	setter(currentValue);
	e.target.blur();
}

/* ---------- playback ---------- */

function handleFatalError(data) {
	if (data) {
		console.error(TAG, data.error, data.response, data.frag);
		const f = data.frag;
		setStatus(
			(f ? `Segment ${f.start.toFixed(1)}–${(f.start + f.duration).toFixed(1)} s could not be loaded. ` : "")
			+ (data.error ? data.error.message : data.details), true);
	} else {
		setStatus("");
	}
}

async function initTimestamp() {
	sessionTimestamp = getSessionFromFilename(sessionParam);
	if (!sessionTimestamp) {
		const meta = await liveReplay.load();
		sessionTimestamp = meta.session;
	}
}

function startClock() {
	const
		position = $("timelive"),
		wallclock = $("wallclocktime");

	clearInterval(timer);
	timer = setInterval(() => {
		const behind = hls ? hls.liveSyncPosition - video.currentTime : NaN;
		position.textContent = isNaN(behind)
			? "—"
			: behind > 0 ? `${formatTime(behind)} behind live` : "At live edge";
		wallclock.textContent = formatTime(video.currentTime, sessionTimestamp);
	}, 250);
}

async function play() {
	setStatus(`Loading the replay for ${stream}…`);

	liveReplay = new LiveReplay(stream, REPLAY_CONFIG);
	try {
		await initTimestamp();
	} catch (e) {
		console.error(TAG, e);
	}

	const url = liveReplay.getResolvedHlsUrl(sessionTimestamp);
	console.log(TAG, "HLS URL", url, "session", sessionTimestamp);

	if (window.Hls && Hls.isSupported()) {
		hls = new Hls(HLSOPTIONS);
		hls.loadSource(url);
		hls.attachMedia(video);

		hls.on(Hls.Events.MANIFEST_PARSED, () => {
			setStatus("");
			video.play().catch(() => {});
		});

		hls.on(Hls.Events.ERROR, (event, data) => {
			if (!data.fatal) return;
			switch (data.type) {
				case Hls.ErrorTypes.NETWORK_ERROR:
					console.warn(TAG, "Network error", data);
					if (data.details === Hls.ErrorDetails.MANIFEST_LOAD_ERROR) {
						setStatus(`No recording found for stream ${stream}. Check the stream name and session.`, true);
					} else {
						handleFatalError(data);
					}
					break;
				case Hls.ErrorTypes.MEDIA_ERROR:
					console.warn(TAG, "Media error, trying to recover…");
					hls.recoverMediaError();
					break;
				default:
					hls.destroy();
					setStatus("Playback stopped after an unrecoverable error.", true);
			}
		});

		video.addEventListener("seeking", () => {
			handleFatalError(null);
			if (!hls.started) hls.startLoad(video.currentTime);
			if (video.paused) video.play().catch(() => {});
		});

	} else if (video.canPlayType("application/vnd.apple.mpegurl")) {
		video.src = url;
		video.addEventListener("loadedmetadata", () => {
			setStatus("");
			video.play().catch(() => {});
		});
	} else {
		setStatus("This browser cannot play HLS.", true);
		return;
	}

	startClock();
	refreshOutputs();
}

/* ---------- wiring ---------- */

function init() {
	video = $("hlsPlayer");

	// Framed by demo/index.html, which has its own stream field: ?hidestream=1 hides this one.
	if (params.get("hidestream") === "1") $("stream-section").hidden = true;

	$("in-stream").value = stream;
	$("in-session").value = sessionParam;

	$("stream-form").addEventListener("submit", (e) => {
		e.preventDefault();
		const next = new URLSearchParams();
		const name = $("in-stream").value.trim();
		const session = $("in-session").value.trim();
		if (!name) {
			setStatus("Enter a stream name to load its replay.", true);
			return;
		}
		next.set("streamname", name);
		if (session) next.set("session", session);
		if (DEBUG) next.set("debug", "1");
		window.location.search = next.toString();
	});

	$("cuein").addEventListener("click", () => setCueIn());
	$("cueout").addEventListener("click", () => setCueOut());
	$("clear").addEventListener("click", () => {
		cueInTime = null;
		cueOutTime = null;
		$("start-time").value = "";
		$("end-time").value = "";
		refreshOutputs();
	});

	$("share").addEventListener("click", () => share());
	$("share10").addEventListener("click", () => share(0, 10));
	$("share30").addEventListener("click", () => share(0, 30));
	$("sharelast10").addEventListener("click", () => share(video.currentTime - 10, video.currentTime));
	$("sharelast30").addEventListener("click", () => share(video.currentTime - 30, video.currentTime));

	$("rew30").addEventListener("click", () => {
		if (video.currentTime) video.currentTime = Math.max(0, video.currentTime - 30);
	});
	$("fwd30").addEventListener("click", () => {
		if (video.currentTime) video.currentTime = Math.min(video.duration || Infinity, video.currentTime + 30);
	});

	$("start-time").addEventListener("change", (e) => onCueInput(e, setCueIn, cueInTime));
	$("end-time").addEventListener("change", (e) => onCueInput(e, setCueOut, cueOutTime));

	document.querySelectorAll("[data-copy]").forEach((b) => b.addEventListener("click", () => copyOutput(b)));

	const clipButtons = ["cuein", "cueout", "share10", "share30", "sharelast10", "sharelast30", "rew30", "fwd30", "clear"];

	if (!stream) {
		clipButtons.forEach((id) => ($(id).disabled = true));
		setStatus("Enter a stream name to load its Live Replay recording.");
		$("in-stream").focus();
		return;
	}

	play();
}

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
else init();
