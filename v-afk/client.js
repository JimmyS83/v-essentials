"use strict";

// Current focus state of the game window (assumed focused until told otherwise)
let isFocused = true;

// ----------------------------------------------------------------------------

addEventHandler("OnLostFocus", (event) => {
	isFocused = false;
	if (isConnected) {
		console.log(`[${thisResource.name}] AFK`);
		triggerNetworkEvent("v.afk", true);
	}
});

// ----------------------------------------------------------------------------

addEventHandler("OnFocus", (event) => {
	isFocused = true;
	if (isConnected) {
		console.log(`[${thisResource.name}] Not AFK`);
		triggerNetworkEvent("v.afk", false);
	}
});

// ----------------------------------------------------------------------------

// Focus may have been lost before the resource was ready (e.g. ALT+TAB while
// joining), so report it once. Only the AFK state needs to be reported.
bindEventHandler("OnResourceReady", thisResource, (event, resource) => {
	if (!isFocused && isConnected) {
		triggerNetworkEvent("v.afk", true);
	}
});

// ----------------------------------------------------------------------------
