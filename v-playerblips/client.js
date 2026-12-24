"use strict";

// ----------------------------------------------------------------------------

// In all games except Mafia 2 the blips are created by server.js only.
// Mafia 2 has no blip elements, so other players go on the game's own map instead (the game keeps it through skin changes)

function isMafiaTwo() {
	return typeof GAME_MAFIA_TWO != "undefined" && game.game == GAME_MAFIA_TWO;
}

// ----------------------------------------------------------------------------

addEventHandler("OnPedSpawn", function (event, ped) {
	if (isMafiaTwo() && ped != localPlayer && ped.isType(ELEMENT_PLAYER)) {
		ped.onRadar = true;
	}
});

// ----------------------------------------------------------------------------

bindEventHandler("OnResourceStart", thisResource, function (event, resource) {
	if (isMafiaTwo()) {
		getElementsByType(ELEMENT_PLAYER).forEach(function (ped) {
			if (ped != localPlayer) {
				ped.onRadar = true;
			}
		});
	}
});

// ----------------------------------------------------------------------------

bindEventHandler("OnResourceStop", thisResource, function (event, resource) {
	if (isMafiaTwo()) {
		getElementsByType(ELEMENT_PLAYER).forEach(function (ped) {
			ped.onRadar = false;
		});
	}
});

// ----------------------------------------------------------------------------
