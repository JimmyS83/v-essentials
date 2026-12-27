"use strict";

// ===========================================================================

let startTime = 0;

// ===========================================================================

bindEventHandler("OnResourceStart", thisResource, function (event, resource) {
	startTime = Date.now() / 1000;
});

// ===========================================================================

addNetworkHandler("v.audio.startTime", function (client) {
	// Client is asking for start time. The elapsed time (seconds) is sent, so it doesn't depend on the client's clock
	triggerNetworkEvent("v.audio.startTime", client, Date.now() / 1000 - startTime);
});

// ===========================================================================