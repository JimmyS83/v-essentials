"use strict";

// ----------------------------------------------------------------------------

let scriptConfig = null;
let configFileName = "config.json"; // Local config file (gitignored, not committed). Missing values are filled in with defaults
let configNetworkEventName = "v.spawnprotect.config"; // Network event used to send the config to clients

const timerNetworkEventName = "v.spawnprotect.timer"; // server -> owner: timer protection on/off
const areaNetworkEventName = "v.spawnprotect.area"; // client -> server: entered/left a protected area
const nametagNetworkEventName = "v.spawnprotect.nametag"; // server -> all: built-in nametag colour

const spawnLookupDelay = 100; // ms, client.player isn't guaranteed to be set inside OnPedSpawn

// client.index -> { timer, until, area, highlighted, recolour }
const protection = new Map();

let useTimer = false;
let useArea = false;

// ----------------------------------------------------------------------------

bindEventHandler("OnResourceStart", thisResource, (event, resource) => {
	if (!loadConfig()) {
		event.preventDefault();
		return false;
	}

	useTimer = scriptConfig.protectionMethod != "area";
	useArea = scriptConfig.protectionMethod != "timer";

	// Handlers are registered only when they are needed.
	// Area mode needs the spawn event too: a respawned player has a new ped, which has to be coloured again
	if (useTimer || scriptConfig.highlightNametag) {
		addEventHandler("OnPedSpawn", onPedSpawn);
	}

	if (useArea) {
		addNetworkHandler(areaNetworkEventName, onAreaStateChanged);
	}

	console.log(`[${thisResource.name}] Protection method: ${scriptConfig.protectionMethod}`);
});

// ----------------------------------------------------------------------------

bindEventHandler("OnResourceStop", thisResource, (event, resource) => {
	getClients().forEach((client) => {
		let state = protection.get(client.index);
		if (state != null && state.highlighted) {
			setHighlight(client, false);
		}
	});
});

// ----------------------------------------------------------------------------

// Clients request the config once their side of the resource is ready
addNetworkHandler(configNetworkEventName, (client) => {
	if (!sendConfigToClient(client)) {
		return;
	}
	sendHighlightsToClient(client);

	// The spawn may have happened before the client was able to receive the event
	let state = protection.get(client.index);
	if (state != null && state.until > Date.now()) {
		triggerNetworkEvent(timerNetworkEventName, client, true);
	}
});

// ----------------------------------------------------------------------------

addEventHandler("OnPlayerQuit", (event, client) => {
	let state = protection.get(client.index);
	if (state != null) {
		if (state.timer != null) {
			clearTimeout(state.timer);
		}
		clearRecolour(state);
		// Otherwise other clients keep the name as highlighted (e.g. after a reconnect)
		if (state.highlighted && scriptConfig.builtInNametags) {
			triggerNetworkEvent(nametagNetworkEventName, null, client.name, client.getData("v.colour") || COLOUR_WHITE, false);
		}
		protection.delete(client.index);
	}
});

// ----------------------------------------------------------------------------

function onPedSpawn(event, ped) {
	if (!ped.isType(ELEMENT_PLAYER)) {
		return;
	}

	setTimeout(() => {
		let client = getClients().find((c) => c.player == ped);
		if (client == null) {
			return;
		}
		if (useTimer) {
			startTimerProtection(client);
		} else {
			restoreHighlight(client);
		}
	}, spawnLookupDelay);
}

// ----------------------------------------------------------------------------

function startTimerProtection(client) {
	let state = getState(client.index);
	if (state.timer != null) {
		clearTimeout(state.timer); // Respawn while still protected: start over
	}

	let duration = scriptConfig.timerDuration * 1000;
	state.until = Date.now() + duration;
	state.timer = setTimeout(() => endTimerProtection(client), duration);

	triggerNetworkEvent(timerNetworkEventName, client, true);
	state.highlighted = false; // New ped, it has to be coloured again
	updateHighlight(client, state);
	scheduleRecolour(client, state);
}

// ----------------------------------------------------------------------------

// Area mode: the player respawned while still highlighted, so the new ped has to be coloured
function restoreHighlight(client) {
	let state = protection.get(client.index);
	if (state == null || !state.highlighted) {
		return;
	}

	setHighlight(client, true);
	scheduleRecolour(client, state);
}

// ----------------------------------------------------------------------------

function scheduleRecolour(client, state) {
	clearRecolour(state);
	if (!scriptConfig.highlightNametag) {
		return;
	}

	// Colour again later, because nametag colours set right at spawn get overwritten
	state.recolour = scriptConfig.recolourDelays
		.filter((delay) => !useTimer || delay < scriptConfig.timerDuration * 1000)
		.map((delay) => setTimeout(() => {
			if (state.highlighted) {
				setHighlight(client, true);
			}
		}, delay));
}

// ----------------------------------------------------------------------------

function clearRecolour(state) {
	state.recolour.forEach((timer) => clearTimeout(timer));
	state.recolour = [];
}

// ----------------------------------------------------------------------------

function endTimerProtection(client) {
	let state = protection.get(client.index);
	if (state == null) {
		return;
	}

	state.timer = null;
	state.until = 0;
	triggerNetworkEvent(timerNetworkEventName, client, false);
	updateHighlight(client, state);
}

// ----------------------------------------------------------------------------

function onAreaStateChanged(client, inArea) {
	let state = getState(client.index);
	state.area = (inArea == true);
	updateHighlight(client, state);
}

// ----------------------------------------------------------------------------

function getState(index) {
	let state = protection.get(index);
	if (state == null) {
		state = { timer: null, until: 0, area: false, highlighted: false, recolour: [] };
		protection.set(index, state);
	}
	return state;
}

// ----------------------------------------------------------------------------

// Sends something only when the visible state really changes
function updateHighlight(client, state) {
	let wanted = state.area || state.timer != null;
	if (!scriptConfig.highlightNametag || wanted == state.highlighted) {
		return;
	}

	state.highlighted = wanted;
	setHighlight(client, wanted);
}

// ----------------------------------------------------------------------------

function setHighlight(client, enabled) {
	let ped = client.player;
	let ownColour = client.getData("v.colour"); // Set by v-playercolours, if it runs
	let colour = enabled ? getHighlightColour() : (ownColour || COLOUR_WHITE);

	// Used by v-nametags. There is no ped while the player is dead
	if (ped != null) {
		if (enabled || ownColour) {
			ped.setData("v.colour", colour, true);
		} else {
			ped.removeData("v.colour");
		}
	}

	// Built-in nametags only. The name is sent instead of the ped: other clients may not have the new ped yet
	if (scriptConfig.builtInNametags) {
		triggerNetworkEvent(nametagNetworkEventName, null, client.name, colour, enabled);
	}
}

// ----------------------------------------------------------------------------

function getHighlightColour() {
	let rgb = scriptConfig.highlightColour;
	return toColour(rgb[0], rgb[1], rgb[2], 255);
}

// ----------------------------------------------------------------------------

// A client that joins later has to learn who is already highlighted (built-in nametags only)
function sendHighlightsToClient(client) {
	if (!scriptConfig.builtInNametags) {
		return;
	}

	getClients().forEach((other) => {
		let state = protection.get(other.index);
		if (other.index != client.index && state != null && state.highlighted) {
			triggerNetworkEvent(nametagNetworkEventName, client, other.name, getHighlightColour(), true);
		}
	});
}

// ----------------------------------------------------------------------------

function sendConfigToClient(client) {
	if (scriptConfig == null) {
		return false;
	}

	triggerNetworkEvent(configNetworkEventName, client, JSON.stringify(scriptConfig));
	return true;
}

// ----------------------------------------------------------------------------

function loadConfig() {
	let configFile = loadTextFile(configFileName);
	if (configFile == null || configFile == "") {
		console.log(`[${thisResource.name}] ${configFileName} not found. A new one will be created ...`);
		scriptConfig = {};
		fixMissingConfigStuff(false);
		return true;
	}

	// JSON.parse throws on invalid input
	try {
		scriptConfig = JSON.parse(configFile);
	} catch (err) {
		console.error(`[${thisResource.name}] ${err.message}`);
		scriptConfig = null;
	}
	if (scriptConfig == null) {
		console.error(`[${thisResource.name}] Could not parse ${configFileName}. Resource stopping ...`);
		return false;
	}

	fixMissingConfigStuff();
	return true;
}

// ----------------------------------------------------------------------------

// Fills in any missing config values with defaults, and saves the config file if anything changed
function fixMissingConfigStuff(checkOldConfig = true) {
	let oldConfig = JSON.stringify(scriptConfig, null, '\t');

	let defaults = {
		protectionMethod: "area", // area | timer | both
		timerDuration: 5, // seconds
		timerApplyDelay: 500, // ms after spawn before the client touches the ped
		highlightNametag: true,
		highlightColour: [255, 0, 0],
		builtInNametags: true, // false = only v-nametags is used, no nametag network events
		recolourDelays: [700, 2000], // ms after spawn
		spawnProtectionAreas: [],
		canSpawnVehiclesInProtectedArea: false,
		showSpawnProtectionMessage: true,
	};

	for (let key in defaults) {
		if (typeof scriptConfig[key] == "undefined") {
			scriptConfig[key] = defaults[key];
		}
	}

	if (["area", "timer", "both"].indexOf(scriptConfig.protectionMethod) == -1) {
		console.warn(`[${thisResource.name}] Unknown protectionMethod "${scriptConfig.protectionMethod}", using "area"`);
		scriptConfig.protectionMethod = "area";
	}

	let newConfig = JSON.stringify(scriptConfig, null, '\t');
	if (oldConfig != newConfig || !checkOldConfig) {
		console.log(`[${thisResource.name}] Fixed missing config stuff`);
		saveConfig();
	}
}

// ----------------------------------------------------------------------------

function saveConfig() {
	let configText = JSON.stringify(scriptConfig, null, '\t');
	if (!configText) {
		console.error(`[${thisResource.name}] Config could not be stringified`);
		return false;
	}

	saveTextFile(configFileName, configText);
	return true;
}

// ----------------------------------------------------------------------------
