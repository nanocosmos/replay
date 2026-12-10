import {LiveReplay, VERSION} from "../lib/lib.livereplay.js";

const
	TAG = "demo";

let
	BINTU_API = "bintu.nanocosmos.de";

let
	_timer,
	_liveReplay,
	_state;

// Function to parse URL parameters
function getQueryVariable(variable) {

	const
		query = window.location.search.substring(1),
		vars = query.split("&");

	for (let i = 0; i < vars.length; i++) {
		const pair = vars[i].split("=");
		if (decodeURIComponent(pair[0]) === variable) {
			return decodeURIComponent(pair[1]);
		}
	}
	console.log("Query variable %s not found", variable);

}

function setStatus(text, attn = false) {
	const el = document.getElementById("error");
	el.textContent = text;
	el.hidden = !text;
	el.classList.toggle("status-strip--attn", attn);
}

// Grow a same-origin iframe to its content height, so the page scrolls instead of the frame.
function autoHeight(iframe) {
	let observer;
	iframe.addEventListener("load", () => {
		if (observer) observer.disconnect();
		const doc = iframe.contentDocument;
		if (!doc || !doc.body) return;
		const fit = () => { iframe.style.height = doc.documentElement.scrollHeight + "px"; };
		observer = new ResizeObserver(fit);
		observer.observe(doc.body);
		fit();
	});
}

// loads the playlist to check that it exists
// (no real need to load the playlist - hls.js will do it for us,
// but this way we can just avoid starting everything if the playlist
// does not exist)

async function updateInfo() {
	if (_liveReplay) {
		_state = await _liveReplay.load();
		document.documentElement.classList
			.toggle("invalidstream", !_state || !_state.url);
	}
}

// right pane (h5live player)
function playVideo(stream, token) {

	const
		iframe = document.getElementById("iframe");

	const src = `nanoplay/nano-play.html?streamname=${encodeURIComponent(stream)}&bintu=${BINTU_API}&jwtoken=${token}`;
	iframe.hidden = false;
	if (!iframe.src.endsWith(src)) iframe.src = src;
	document.documentElement.classList.add("withstream");

}

// show the PVR iframe
function showPVR(streamname, sessionTimestamp = 0) {

	const
		iframe = document.getElementById("pvrFrame");

	if (streamname) {
		const src = `clipping/hls-play.html?streamname=${encodeURIComponent(streamname)}&session=${sessionTimestamp}&hidestream=1`;
		iframe.hidden = false;
		// only reload when the stream or session changed
		if (!iframe.src.endsWith(src)) iframe.src = src;
	} else {
		iframe.hidden = true;
		iframe.src = "about:blank";
	}
}

// debounce run stream
function postRunStream(stream) {

	clearTimeout(_timer);

	if (stream && stream.length >= 11)
		_timer = setTimeout(runStream, 500, stream);

}

// runs one stream: loads it in the video players
async function runStream(stream) {

	clearTimeout(_timer);

	// Update button initially
	if (stream) {

		_liveReplay = new LiveReplay(stream);

		await updateInfo();

		const
			token = getQueryVariable("jwtoken") || "";

		playVideo(stream, token);

		if (_state.url) {
			showPVR(stream, _state.session);
			setStatus("");
		} else {
			showPVR(null);
			setStatus("No recording found for this stream yet. Check the stream name; the page checks again every 10 seconds.", true);
			_timer = setTimeout(runStream, 10000, stream);
		}

		// support CMD+R to reload current stream
		window.history.replaceState(undefined, undefined, "?streamname=" + stream + "&bintu=" + BINTU_API+(token?"&jwtoken="+token:""));

	}
}

function demo() {

	BINTU_API = getQueryVariable("bintu") || BINTU_API;

	const
		initial = getQueryVariable("streamname") || "";

	document.getElementById("package-version").textContent = `Live Replay library ${VERSION}`;
	autoHeight(document.getElementById("pvrFrame"));
	autoHeight(document.getElementById("iframe"));

	if (!initial) setStatus("Enter a stream name to start.");
	document.getElementById("streamNameInput").value = initial;
	document.getElementById("streamNameInput")
		.addEventListener("input", (e) => postRunStream(e.target.value));

	if (initial) postRunStream(initial);

}

window.addEventListener('load', demo);
