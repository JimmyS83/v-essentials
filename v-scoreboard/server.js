"use strict";

// ----------------------------------------------------------------------------

// Configuration (see docs/config.txt)
let pingUpdateInterval = 3000; // ms between ping updates

// ----------------------------------------------------------------------------

bindEventHandler("OnResourceStart", thisResource, function(event, resource) {
	updatePlayerScoreboard();
	setInterval(updatePlayerScoreboard, pingUpdateInterval);
});

// ----------------------------------------------------------------------------

function updatePlayerScoreboard() {
	getClients().forEach((client) => {
		// Synced data goes to every client, so only send it when it changed
		let ping = client.ping;
		if(client.getData("v.ping") !== ping) {
			client.setData("v.ping", ping, true);
		}
	});
}

// ----------------------------------------------------------------------------

addNetworkHandler("v.ivinfo.", function(client, episode, gameMode) {
	// The values come from the client, so accept integers only
	if(!Number.isInteger(episode) || !Number.isInteger(gameMode)) {
		return;
	}

	client.setData("v.ivinfo", [episode, gameMode], true);
});

// ----------------------------------------------------------------------------
