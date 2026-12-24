"use strict";

// ----------------------------------------------------------------------------

// Games
const V_GAME_GTA_IV = 5;

// ----------------------------------------------------------------------------

bindEventHandler("OnResourceStart", thisResource, function (event, resource) {
	if (server.game == V_GAME_GTA_IV) {
		console.warn(`[${thisResource.name}] resource doesn't work on GTA IV. Stopping resource ...`);
		thisResource.stop();
		return false;
	}
});

// ----------------------------------------------------------------------------

// A client may only report its own armour, so the sender's ped is used. Element data also reaches players who join later.
addNetworkHandler("v.nametags.armour", function (client, armour) {
	if (client.player == null || typeof armour != "number" || !isFinite(armour)) {
		return;
	}

	client.player.setData("v.armour", Math.max(0, Math.min(200, armour)));
});

// ----------------------------------------------------------------------------
