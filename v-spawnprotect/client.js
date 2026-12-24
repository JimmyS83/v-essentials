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

let scriptConfig = null;
let configNetworkEventName = "v.spawnprotect.config"; // Network event used to get the config from the server

// ----------------------------------------------------------------------------

let gameIdentifiers = [
    "invalid",
    "gta:iii",
    "gta:vc",
    "gta:sa",
    "invalid",
    "gta:iv",
    "gta:eflc",
    "invalid",
    "invalid",
    "invalid",
    "mafia:one",
    "mafia:two",
    "mafia:three",
    "mafia:one_de",
];

// ----------------------------------------------------------------------------

const timerNetworkEventName = "v.spawnprotect.timer";
const areaNetworkEventName = "v.spawnprotect.area";
const nametagNetworkEventName = "v.spawnprotect.nametag";

let spawnProtectionCheckInterval = 1000; // Milliseconds between area checks (area/both only)
const areaSpawnDelay = 3000; // Never touch the ped right after startup/spawn
let useProofsOnClassicGames = true; // Set to false to disable spawn protection on GTA III/VC/SA if the game crashes

let spawnProtectionMessageFont = null;
let spawnProtectionFallbackFont = null;
let spawnProtectionMessageText = `SPAWN PROTECTION ENABLED`;
let spawnProtectionMessageColour = COLOUR_ORANGE;

let timerActive = false;
let inArea = false;
let appliedState = false; // What the current ped really has
let readyAt = 0; // Don't touch the ped before this time
let pendingSync = null;
let firstTimerSpawn = true;
let areaModeStarted = false;
let protectedAreas = []; // [{ position, range, ivGamemode }] for the current game only
const highlightedNames = new Map(); // player name -> nametag colour, only while protected

// ----------------------------------------------------------------------------

bindEventHandler("OnResourceStart", thisResource, (event, resource) => {
	exportFunction("isPlayerInSpawnProtectionArea", isPlayerProtected);
	exportFunction("canSpawnVehiclesInProtectedArea", canSpawnVehiclesInProtectedArea);
});

// ----------------------------------------------------------------------------

bindEventHandler("OnResourceReady", thisResource, (event, resource) => {
	triggerNetworkEvent(configNetworkEventName);
});

// ----------------------------------------------------------------------------

bindEventHandler("OnResourceStop", thisResource, (event, resource) => {
	if (appliedState && localPlayer != null) {
		setInvulnerable(false);
	}
});

// ----------------------------------------------------------------------------

addNetworkHandler(configNetworkEventName, (configText) => {
	scriptConfig = JSON.parse(configText);
	if (scriptConfig == null) {
		console.error(`[${thisResource.name}] Could not parse config received from server`);
		return false;
	}

	if (scriptConfig.showSpawnProtectionMessage) {
		createMessageFonts();
		addEventHandler("OnDrawnHUD", drawProtectionMessage);
	}

	// A ped that appears later than the nametag event gets the colour when it shows up
	if (scriptConfig.highlightNametag && scriptConfig.builtInNametags) {
		addEventHandler("OnPedSpawn", (event, ped) => recolourPed(ped));
		addEventHandler("OnElementStreamIn", (event, element) => recolourPed(element));
	}

	// Nothing below exists in "timer" mode: no area list, no interval
	if (scriptConfig.protectionMethod != "timer") {
		startAreaMode();
	}
});

// ----------------------------------------------------------------------------

addNetworkHandler(timerNetworkEventName, (enabled) => {
	timerActive = enabled;

	if (enabled) {
		let delay = (scriptConfig != null) ? scriptConfig.timerApplyDelay : 500;
		readyAt = Date.now() + (firstTimerSpawn ? areaSpawnDelay : delay);
		firstTimerSpawn = false;
		appliedState = false; // Fresh ped
	}

	syncProtection();
});

// ----------------------------------------------------------------------------

addNetworkHandler(nametagNetworkEventName, (name, colour, enabled) => {
	if (enabled) {
		highlightedNames.set(name, colour);
	} else {
		highlightedNames.delete(name);
	}

	let client = getClients().find((other) => other.name == name);
	if (client != null) {
		setBuiltInNametag(client.player, name, colour);
	}
});

// ----------------------------------------------------------------------------

function recolourPed(element) {
	// Cheapest tests first: this runs for every element that streams in
	if (highlightedNames.size == 0 || element == null || !element.isType(ELEMENT_PLAYER)) {
		return;
	}

	let client = getClients().find((other) => other.player == element);
	if (client != null && highlightedNames.has(client.name)) {
		setBuiltInNametag(element, client.name, highlightedNames.get(client.name));
	}
}

// ----------------------------------------------------------------------------

function setBuiltInNametag(ped, name, colour) {
	if (ped != null && ped != localPlayer && typeof ped.setNametag == "function") {
		ped.setNametag(name, colour);
	}
}

// ----------------------------------------------------------------------------

// Brings the ped in line with timerActive/inArea. Runs only on changes
function syncProtection() {
	if (pendingSync != null) {
		clearTimeout(pendingSync);
		pendingSync = null;
	}

	let wanted = timerActive || inArea;
	if (wanted == appliedState) {
		return;
	}

	let wait = readyAt - Date.now();
	try {
		if (wait <= 0 && localPlayer != null && localPlayer.health > 0) {
			setInvulnerable(wanted);
			appliedState = wanted;
			return;
		}
	} catch (err) {
		// The ped isn't spawned yet (or was just removed)
	}

	pendingSync = setTimeout(syncProtection, Math.max(250, wait));
}

// ----------------------------------------------------------------------------

function setInvulnerable(state) {
	if (game.game == V_GAME_GTA_IV) {
		if (typeof natives != "undefined" && typeof natives.setCharProofs == "function") {
			natives.setCharProofs(localPlayer, state, state, state, state, state);
		}
	} else if (game.game == V_GAME_MAFIA_TWO) {
		localPlayer.invulnerable = state;
	} else if (game.game <= V_GAME_GTA_SA && useProofsOnClassicGames && typeof localPlayer.setProofs == "function") {
		localPlayer.setProofs(state, state, state, state, state);
	}
}

// ----------------------------------------------------------------------------

function createMessageFonts() {
	let size = scriptConfig.font || 20.0; // Default font size

	try {
		let fontFile = openFile("pricedown.ttf", false);
		if (fontFile != null) {
			spawnProtectionMessageFont = lucasFont.createFont(fontFile, size);
			fontFile.close();
		} else {
			console.warn(`[${thisResource.name}] pricedown.ttf not found, using fallback font`);
		}
	} catch (e) {
		console.error(`[${thisResource.name}] Could not create pricedown font: ${e}`);
	}

	try {
		spawnProtectionFallbackFont = lucasFont.createDefaultFont(size, "Roboto", "Light");
	} catch (e) {
		console.error(`[${thisResource.name}] Could not create fallback font: ${e}`);
	}
}

// ----------------------------------------------------------------------------

function drawProtectionMessage(event, deltaTime) {
	// appliedState: show only once the ped really is protected (after the apply delay)
	if (!appliedState || (!timerActive && !inArea)) {
		return;
	}

	let font = spawnProtectionMessageFont || spawnProtectionFallbackFont;
	if (font != null) {
		font.render(spawnProtectionMessageText, [0, game.height - 60], game.width, 0.5, 0.0, font.size, spawnProtectionMessageColour, true, true, false, true);
	}
}

// ----------------------------------------------------------------------------
// Area method
// ----------------------------------------------------------------------------

function startAreaMode() {
	if (areaModeStarted) {
		return;
	}
	areaModeStarted = true;

	// Filtered and converted once, so the periodic check allocates nothing
	protectedAreas = scriptConfig.spawnProtectionAreas
		.filter((area) => doesGameMatch(area[0], game.game))
		.map((area) => ({
			position: Array.isArray(area[1]) ? new Vec3(area[1][0], area[1][1], area[1][2]) : area[1],
			range: area[2],
			ivGamemode: area[3],
		}));

	readyAt = Date.now() + areaSpawnDelay;

	// A new ped has no proofs, even if the previous one had them
	addEventHandler("OnPedSpawn", (event, ped) => {
		if (ped != localPlayer) {
			return;
		}

		// Also wait if the timer is still running (died while protected)
		readyAt = Date.now() + (timerActive ? scriptConfig.timerApplyDelay : areaSpawnDelay);
		appliedState = false;
		syncProtection();
	});

	setInterval(checkArea, spawnProtectionCheckInterval);
}

// ----------------------------------------------------------------------------

function checkArea() {
	let state = false;
	try {
		state = isInProtectedArea();
	} catch (err) {
		return; // No ped at the moment, try again on the next tick
	}

	if (state == inArea) {
		return;
	}

	inArea = state;
	if (scriptConfig.highlightNametag) {
		triggerNetworkEvent(areaNetworkEventName, state);
	}
	syncProtection();
}

// ----------------------------------------------------------------------------

function isInProtectedArea() {
	if (localPlayer == null) {
		return false;
	}

	let playerPosition = localPlayer.position;
	for (let i = 0; i < protectedAreas.length; i++) {
		let area = protectedAreas[i];
		if (playerPosition.distance(area.position) <= area.range) {
			if (game.game != V_GAME_GTA_IV || area.ivGamemode == game.ivGamemode) {
				return true;
			}
		}
	}

	return false;
}

// ----------------------------------------------------------------------------
// Exports
// ----------------------------------------------------------------------------

// Exported as isPlayerInSpawnProtectionArea, so other resources keep working
function isPlayerProtected() {
	return timerActive || inArea;
}

// ----------------------------------------------------------------------------

function canSpawnVehiclesInProtectedArea() {
	if (scriptConfig == null) {
		return false;
	}

	return scriptConfig.canSpawnVehiclesInProtectedArea;
}

// ----------------------------------------------------------------------------

function doesGameMatch(game1, game2) {
    let gameId = -1;
    if (isNaN(game1)) {
        gameId = gameIdentifiers.indexOf(game1.toLowerCase());
    } else {
        gameId = game1;
    }

    if (gameId == game2) {
        return true;
    }
    return false;
}

// ----------------------------------------------------------------------------