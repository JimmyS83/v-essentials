"use strict";

// ----------------------------------------------------------------------------

// Games
const V_GAME_GTA_III = 1;
const V_GAME_MAFIA_ONE = 10;

// ----------------------------------------------------------------------------

// Configuration (see docs/config.txt)
const nametagDistance = 50.0;
const nametagWidth = 70;
const nametagFontFile = "pricedown.ttf";
const nametagFontSize = 15.0;
const afkFontSize = 18.0;
const afkText = "PAUSED";
const armourSendInterval = 500; // ms

// ----------------------------------------------------------------------------

let nametagFont = null;
let afkStatusFont = null;
let afkTextSize = null; // Cached size of the AFK text

// ----------------------------------------------------------------------------

// Every font gets its own stream, so the second font never reads from an
// already consumed stream. Falls back to Roboto if the custom font fails.
function loadFont(size) {
	let font = null;
	let fontFile = null;

	try {
		fontFile = openFile(nametagFontFile, false);
		if (fontFile != null) {
			font = lucasFont.createFont(fontFile, size);
		}
	} catch (e) {
		console.error(`[${thisResource.name}] Could not create font from ${nametagFontFile}: ${e}`);
	} finally {
		if (fontFile != null) {
			fontFile.close();
		}
	}

	if (font == null) {
		console.warn(`[${thisResource.name}] Using fallback font (size ${size})`);
		try {
			font = lucasFont.createDefaultFont(size, "Roboto", "Light");
		} catch (e) {
			console.error(`[${thisResource.name}] Could not create fallback font: ${e}`);
		}
	}

	return font;
}

// ----------------------------------------------------------------------------

// Remote armour is shared through the server. The value is sent until the server
// confirms it through element data. No element is passed as an argument, because
// the server may fail to resolve it (e.g. before the player is fully spawned).
function sendArmour() {
	if (localPlayer == null || game.game == V_GAME_MAFIA_ONE) {
		return;
	}

	try {
		let armour = Math.round(localPlayer.armour);
		if (localPlayer.getData("v.armour") !== armour) {
			triggerNetworkEvent("v.nametags.armour", armour);
		}
	} catch (e) {
		// Ped not spawned (e.g. during respawn), try again on the next tick
	}
}

// ----------------------------------------------------------------------------

addEventHandler("OnResourceReady", function (event, resource) {
	if (resource != thisResource) {
		return;
	}

	nametagFont = loadFont(nametagFontSize);
	afkStatusFont = loadFont(afkFontSize);
	setInterval(sendArmour, armourSendInterval);
});

// ----------------------------------------------------------------------------

function getDistance(pos1, pos2) {
	let dx = pos1[0] - pos2[0];
	let dy = pos1[1] - pos2[1];
	let dz = pos1[2] - pos2[2];
	return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

// ----------------------------------------------------------------------------

function drawNametag(screenPos, health, armour, text, alpha, colour, afk) {
	alpha *= 0.75;
	let width = nametagWidth;
	health = Math.max(0.0, Math.min(1.0, health));
	armour = Math.max(0.0, Math.min(1.0, armour));

	// Starts at bottom and works it's way up
	// -------------------------------------------
	// Health Bar

	if (health > 0.0) {
		let hx = screenPos.x - width / 2;
		let hy = screenPos.y - 10 / 2;
		let colourB = toColour(0, 0, 0, Math.floor(255.0 * alpha)); // Background colour (black)
		drawing.drawRectangle(null, [hx, hy], [width, 8], colourB, colourB, colourB, colourB);
		let colour = toColour(Math.floor(255.0 - (health * 255.0)), Math.floor(health * 255.0), 0, Math.floor(255.0 * alpha)); // Health bar colour (varies, depending on health)
		drawing.drawRectangle(null, [hx + 2, hy + 2], [(width - 4) * health, 10 - 6], colour, colour, colour, colour);
	}

	// Armour Bar
	if (armour > 0.0) {
		// Go up 10 pixels to draw the next part
		screenPos.y -= 10;
		let hx = screenPos.x - width / 2;
		let hy = screenPos.y - 10 / 2;
		let colourB = toColour(0, 0, 0, Math.floor(255.0 * alpha)); // Background colour (black)
		drawing.drawRectangle(null, [hx, hy], [width, 8], colourB, colourB, colourB, colourB);
		let colour = toColour(255, 255, 255, Math.floor(255.0 * alpha)); // Armour bar colour (white)
		drawing.drawRectangle(null, [hx + 2, hy + 2], [(width - 4) * armour, 10 - 6], colour, colour, colour, colour);
	}

	screenPos.y -= 20;

	// Nametag
	let size = nametagFont.measure(text, game.width, 0.0, 0.0, nametagFont.size, false, false);
	nametagFont.render(text, [screenPos.x - size[0] / 2, screenPos.y - size[1] / 2], game.width, 0.0, 0.0, nametagFont.size, colour, false, false, false, true);

	// Go up another 20 pixels for the next part
	screenPos.y -= 20;

	// AFK Status
	if (afk && afkStatusFont != null) {
		if (afkTextSize == null) {
			afkTextSize = afkStatusFont.measure(afkText, game.width, 0.0, 0.0, afkStatusFont.size, false, false);
		}
		afkStatusFont.render(afkText, [screenPos.x - afkTextSize[0] / 2, screenPos.y - afkTextSize[1] / 2], game.width, 0.0, 0.0, afkStatusFont.size, toColour(255, 0, 0, 255), false, false, false, true);
	}
}

// ----------------------------------------------------------------------------

function updateNametags(element, playerPos) {
	// Players in another dimension are not visible, so neither is their tag
	if (element.dimension != localPlayer.dimension) {
		return;
	}

	let elementPos = (game.game == V_GAME_MAFIA_ONE && typeof element.neckPosition != "undefined") ? element.neckPosition : element.position;

	if (game.game != V_GAME_MAFIA_ONE) {
		elementPos.z += 0.9;
	} else {
		elementPos.y += 0.4;
	}

	// Too far away to have a nametag, so skip the rest
	let distance = getDistance(playerPos, elementPos);
	if (distance >= nametagDistance) {
		return;
	}

	let screenPos = getScreenFromWorldPosition(elementPos);

	// Mafia 1 gives 0, 0 for anything behind the camera
	if (game.game == V_GAME_MAFIA_ONE) {
		if (screenPos.x == 0 && screenPos.y == 0) {
			return;
		}
	} else if (screenPos.z < 0.0) {
		return;
	}

	let health = element.health / 100.0;

	let armour = 0;
	if (game.game != V_GAME_MAFIA_ONE) {
		let syncedArmour = element.getData("v.armour");
		armour = (typeof syncedArmour == "number" ? syncedArmour : element.armour) / 100.0;
	}

	// Mickey Hamfists (GTA III) is ridiculously tall, so raise his nametag a bit
	screenPos.y -= (game.game == V_GAME_GTA_III && element.skin == 109) ? 20 : 5;

	let afk = element.getData("v.afk") > 0;
	let colour = element.getData("v.colour") || COLOUR_WHITE;

	drawNametag(screenPos, health, armour, element.name, 1.0 - distance / nametagDistance, colour, afk);
}

// ----------------------------------------------------------------------------

addEventHandler("OnDrawnHUD", function (event) {
	if (localPlayer == null || nametagFont == null) {
		return;
	}

	let peds = getElementsByType(ELEMENT_PLAYER);
	if (peds.length < 2) {
		return;
	}

	let playerPos;
	try {
		playerPos = (game.game == V_GAME_MAFIA_ONE) ? localPlayer.neckPosition : localPlayer.position;
	} catch (e) {
		return; // Local ped not spawned
	}
	for (let i in peds) {
		if (peds[i] != localPlayer) {
			// A player without a spawned ped must not stop the other nametags
			try {
				updateNametags(peds[i], playerPos);
			} catch (e) {
				// Ped not spawned, no nametag in this frame
			}
		}
	}
});

// ----------------------------------------------------------------------------