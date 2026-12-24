"use strict";

// ----------------------------------------------------------------------------

// Games
const V_GAME_GTA_III = 1;
const V_GAME_GTA_VC = 2;
const V_GAME_GTA_SA = 3;
const V_GAME_GTA_UG = 4;
const V_GAME_GTA_IV = 5;
const V_GAME_GTA_IV_EFLC = 6;
const V_GAME_GTA_V = 50;
const V_GAME_MAFIA_ONE = 10;
const V_GAME_MAFIA_TWO = 11;
const V_GAME_MAFIA_THREE = 12;
const V_GAME_MAFIA_ONE_DE = 13;

// ----------------------------------------------------------------------------

// Settings (see docs/config.txt)
const COLOUR_MIN = 32;              // Lowest value of each R/G/B channel
const COLOUR_MAX = 255;             // Highest value of each R/G/B channel
const RED_MIN_R = 100;              // Red filter applies only above this R value
const RED_MAX_OTHER_RATIO = 0.45;   // Reject if both G and B are below R * ratio
const PED_SPAWN_DELAY_MS = 500;     // Delay before the colour is copied to the ped

// ----------------------------------------------------------------------------

addEventHandler("OnPlayerJoined", function(event, client) {
	client.setData("v.colour", getRandomColour(), true);
});

// ----------------------------------------------------------------------------

bindEventHandler("OnResourceStart", thisResource, function(event, resource) {
	getClients().forEach(function(client) {
		let colour = getRandomColour();
		client.setData("v.colour", colour, true);
		if(client.player != null) {
			client.player.setData("v.colour", colour, true);
		}
	});

	if(server.game == V_GAME_GTA_IV) {
		triggerNetworkEvent("v.colour", null);
	}
});

// ----------------------------------------------------------------------------

bindEventHandler("OnResourceStop", thisResource, function(event, resource) {
	getClients().forEach(function(client) {
		client.removeData("v.colour");
		if(client.player != null) {
			client.player.removeData("v.colour");
		}
	});

	if(server.game == V_GAME_GTA_IV) {
		triggerNetworkEvent("v.colour", null);
	}
});

// ----------------------------------------------------------------------------

addEventHandler("OnPedSpawn", function(event, ped) {
	if(ped.isType(ELEMENT_PLAYER)) {
		// The ped may not be assigned to its client yet, so wait a moment
		setTimeout(function() {
			let client = getPlayerClient(ped);
			if(client != null) {
				let colour = client.getData("v.colour");
				if(colour == null) {
					// Safety net: never copy an empty value to the ped
					colour = getRandomColour();
					client.setData("v.colour", colour, true);
				}
				ped.setData("v.colour", colour, true);

				if(server.game == V_GAME_GTA_IV) {
					triggerNetworkEvent("v.colour", null);
				}
			}
		}, PED_SPAWN_DELAY_MS);
	}
});

// ----------------------------------------------------------------------------

function getPlayerClient(player) {
	let clients = getClients();
	for(let i in clients) {
		if(clients[i].player == player) {
			return clients[i];
		}
	}

	return null;
}

// ----------------------------------------------------------------------------

function getRandomColour() {
	// The attempt limit prevents a server freeze if the settings reject every colour
	for(let attempt = 0; attempt < 100; attempt++) {
		let r = getRandom(COLOUR_MIN, COLOUR_MAX);
		let g = getRandom(COLOUR_MIN, COLOUR_MAX);
		let b = getRandom(COLOUR_MIN, COLOUR_MAX);

		if(!isReddish(r, g, b)) {
			return toColour(r, g, b, 255);
		}
	}

	return toColour(255, 255, 255, 255);
}

// ----------------------------------------------------------------------------

// Red (including dark and light shades) is excluded from player colours
function isReddish(r, g, b) {
	let limit = r * RED_MAX_OTHER_RATIO;
	return r > RED_MIN_R && g < limit && b < limit;
}

// ----------------------------------------------------------------------------

function getRandom(min, max) {
	return Math.floor(Math.random() * (max - min + 1)) + min;
}

// ----------------------------------------------------------------------------