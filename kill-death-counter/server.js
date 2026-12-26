"use strict";

// ----------------------------------------------------------------------------

// Settings (see docs/config.txt)
const PED_SPAWN_DELAY_MS = 500; // Delay before the new ped is matched to its client
const MIN_SPAWN_GAP_MS = 1000;  // Spawns closer together than this count only once
const LOG_DEATHS = false;       // Print every counted death to the server console

// ----------------------------------------------------------------------------

// Client index -> time of the last spawn. No entry means the player has not spawned yet.
// The counts themselves live in the client data "v.deaths" and "v.kills".
const lastSpawnTime = new Map();

// ----------------------------------------------------------------------------

bindEventHandler("OnResourceStart", thisResource, function(event, resource) {
	getClients().forEach(function(client) {
		client.setData("v.deaths", 0, true);
		client.setData("v.kills", 0, true);

		// Already spawned, so the next spawn is a death
		if(client.player != null) {
			lastSpawnTime.set(client.index, 0);
		}
	});
});

// ----------------------------------------------------------------------------

bindEventHandler("OnResourceStop", thisResource, function(event, resource) {
	getClients().forEach(function(client) {
		client.removeData("v.deaths");
		client.removeData("v.kills");
	});
});

// ----------------------------------------------------------------------------

addEventHandler("OnPlayerJoined", function(event, client) {
	// Client indexes are reused, so drop anything left from the previous player
	lastSpawnTime.delete(client.index);
	client.setData("v.deaths", 0, true);
	client.setData("v.kills", 0, true);
});

// ----------------------------------------------------------------------------

addEventHandler("OnPlayerQuit", function(event, client) {
	lastSpawnTime.delete(client.index);
});

// ----------------------------------------------------------------------------

addEventHandler("OnPedWasted", function(event, ped, attacker, weapon, pedPiece) {
	if(attacker && ped.isType(ELEMENT_PLAYER)) {
		countKill(ped, attacker);
	}
});

// ----------------------------------------------------------------------------

addEventHandler("OnPedSpawn", function(event, ped) {
	if(!ped.isType(ELEMENT_PLAYER)) {
		return;
	}

	// The ped may not be assigned to its client yet, so wait a moment
	setTimeout(function() {
		let client = getClientFromPlayerElement(ped);
		if(client != null) {
			countSpawn(client);
		}
	}, PED_SPAWN_DELAY_MS);
});

// ----------------------------------------------------------------------------

function countKill(ped, attacker) {
	// The attacker can be a vehicle (run over), so credit its driver. The victim's own vehicle does not count
	if(attacker.isType(ELEMENT_VEHICLE)) {
		if(attacker == ped.vehicle) {
			return;
		}
		attacker = attacker.getOccupant(0);
	}

	// Suicides and kills by NPCs are not counted
	if(!attacker || attacker == ped || !attacker.isType(ELEMENT_PLAYER)) {
		return;
	}

	let client = getClientFromPlayerElement(attacker);
	if(client != null) {
		client.setData("v.kills", (client.getData("v.kills") || 0) + 1, true);
	}
}

// ----------------------------------------------------------------------------

function countSpawn(client) {
	let now = Date.now();
	let last = lastSpawnTime.get(client.index);

	if(last !== undefined && now - last < MIN_SPAWN_GAP_MS) {
		return;
	}
	lastSpawnTime.set(client.index, now);

	// The first spawn after joining is not a death
	if(last === undefined) {
		return;
	}

	let deaths = (client.getData("v.deaths") || 0) + 1;
	client.setData("v.deaths", deaths, true);

	if(LOG_DEATHS) {
		console.log(`[${thisResource.name}] ${client.name} respawned, deaths: ${deaths}`);
	}
}

// ----------------------------------------------------------------------------
