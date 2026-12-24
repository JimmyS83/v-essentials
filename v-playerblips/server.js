"use strict";

// ----------------------------------------------------------------------------

// Settings (see docs/config.txt)
const blipIcon = 0;                 // 0 = plain radar square
const blipSize = 2;
const blipDefaultColour = COLOUR_WHITE; // Used when no "v.colour" is set
const blipStreamInDistance = 999998;
const blipStreamOutDistance = 999999;   // Must be greater than the stream in distance

// ----------------------------------------------------------------------------

function isMafiaTwo() {
	return typeof GAME_MAFIA_TWO != "undefined" && server.game == GAME_MAFIA_TWO;
}

// ----------------------------------------------------------------------------

// Destroys blips attached to an element. With ownOnly, blips made by other resources are kept
function destroyBlipsAttachedTo(element, ownOnly) {
	// Iterate over a copy, destroying a blip may change the children list
	Array.from(element.children).forEach(function (child) {
		if (child.isType(ELEMENT_BLIP) && (!ownOnly || child.getData("v.playerblip"))) {
			destroyElement(child);
		}
	});
}

// ----------------------------------------------------------------------------

function getBlipColour(ped) {
	let colour = ped.getData("v.colour");
	if (colour == null) {
		let client = getClientFromPlayerElement(ped);
		if (client != null) {
			colour = client.getData("v.colour");
		}
	}

	// A missing value would otherwise become 0 or NaN
	return (colour != null) ? Number(colour) : blipDefaultColour;
}

// ----------------------------------------------------------------------------

function attachBlipToPed(ped) {
	// The ped must be streamed to everyone, or its blip can't follow it far away
	ped.streamInDistance = blipStreamInDistance;
	ped.streamOutDistance = blipStreamOutDistance;

	// Never stack several player blips on one ped (VC has a limited number of radar blips)
	destroyBlipsAttachedTo(ped, true);

	let blip = gta.createBlipAttachedTo(ped, blipIcon, blipSize, getBlipColour(ped), true, false);
	if (blip == null) {
		return null;
	}

	blip.setData("v.playerblip", true);
	blip.streamInDistance = blipStreamInDistance;
	blip.streamOutDistance = blipStreamOutDistance;

	return blip;
}

// ----------------------------------------------------------------------------

// Add blips to existing players
bindEventHandler("OnResourceStart", thisResource, (event, resource) => {
	// Mafia 2 has no blip elements, the client puts players on the game's own map instead
	if (isMafiaTwo()) {
		return;
	}

	getClients().forEach(function (client) {
		if (client.player != null) {
			attachBlipToPed(client.player);
		}
	});
});

// ----------------------------------------------------------------------------

// Remove our blips when the resource stops
bindEventHandler("OnResourceStop", thisResource, (event, resource) => {
	if (isMafiaTwo()) {
		return;
	}

	getClients().forEach(function (client) {
		if (client.player != null) {
			destroyBlipsAttachedTo(client.player, true);
		}
	});
});

// ----------------------------------------------------------------------------

// Add blips to players when they spawn
addEventHandler("OnPedSpawn", (event, ped) => {
	if (!isMafiaTwo() && ped.isType(ELEMENT_PLAYER)) {
		attachBlipToPed(ped);
	}
});

// ----------------------------------------------------------------------------

// Don't leave orphaned blips behind a destroyed element
addEventHandler("OnElementDestroy", (event, element) => {
	destroyBlipsAttachedTo(element, false);
});

// ----------------------------------------------------------------------------

// Stop players getting their own blips
addEventHandler("OnElementStreamIn", (event, element, client) => {
	if (element.isType(ELEMENT_BLIP)) {
		let attachee = element.parent;
		if (attachee != null && attachee == client.player) {
			event.preventDefault();
		}
	}
});

// ----------------------------------------------------------------------------
