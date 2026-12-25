"use strict";

// Delay before syncing a freshly spawned ped, so client.player is already assigned
const SPAWN_SYNC_DELAY_MS = 500;

// ----------------------------------------------------------------------------

addEvent("OnPlayerGameFocused", 1); // When game is focused (game is now the active window)
addEvent("OnPlayerGameDefocused", 1); // When the game is defocused (game is NOT the active window anymore, player probably ALT+TAB to something else)

// ----------------------------------------------------------------------------

// Stores the AFK state on the client and on its player element (if spawned)
function setAfkData(client, afk) {
	client.setData("v.afk", afk, true);
	if (client.player != null) {
		client.player.setData("v.afk", afk, true);
	}
}

// ----------------------------------------------------------------------------

addEventHandler("OnPlayerJoined", (event, client) => {
	// Do not overwrite a state which may have been received already
	if (client.getData("v.afk") == null) {
		setAfkData(client, 0);
	}
});

// ----------------------------------------------------------------------------

// A new player element has no data, so copy the state from the client
addEventHandler("OnPedSpawn", (event, ped) => {
	if (!ped.isType(ELEMENT_PLAYER)) {
		return;
	}

	setTimeout(() => {
		let clients = getClients();
		for (let i in clients) {
			if (clients[i].player == ped) {
				setAfkData(clients[i], clients[i].getData("v.afk") || 0);
				break;
			}
		}
	}, SPAWN_SYNC_DELAY_MS);
});

// ----------------------------------------------------------------------------

bindEventHandler("OnResourceStart", thisResource, (event, resource) => {
	let clients = getClients();
	for (let i in clients) {
		setAfkData(clients[i], clients[i].getData("v.afk") || 0);
	}
});

// ----------------------------------------------------------------------------

// Focus changes are not tracked while stopped, so do not leave stale AFK flags
bindEventHandler("OnResourceStop", thisResource, (event, resource) => {
	let clients = getClients();
	for (let i in clients) {
		setAfkData(clients[i], 0);
	}
});

// ----------------------------------------------------------------------------

addNetworkHandler("v.afk", (client, state) => {
	let afk = (state == true) ? 1 : 0;

	// Ignore repeated reports, so events are fired only on a real change
	if (client.getData("v.afk") == afk) {
		return;
	}

	setAfkData(client, afk);

	if (client.player != null) {
		console.log(`[${thisResource.name}] ${client.name}[${client.index}] is ${afk ? "now" : "no longer"} AFK`);
		triggerEvent(afk ? "OnPlayerGameDefocused" : "OnPlayerGameFocused", client, client);
	}
});

// ----------------------------------------------------------------------------
