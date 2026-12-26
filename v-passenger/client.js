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
const PASSENGER_KEY = SDLK_g;
const PASSENGER_KEY_STATE = KEYSTATE_UP;
const KEY_MAX_DISTANCE = 6.0;				// Key press only, 0 = unlimited
const BLOCK_WHILE_CURSOR_VISIBLE = true;	// Key press only
const BLOCK_LOCKED_VEHICLES = true;			// Key press only
const EXIT_WITH_KEY = true;						// Passenger can leave the vehicle with the same key
const MAFIA_TWO_MAX_DISTANCE = 6.0;

// ----------------------------------------------------------------------------

bindEventHandler("OnResourceStart", thisResource, function(event, resource) {
	if(game.game == V_GAME_MAFIA_ONE) {
		console.warn(`[${thisResource.name}] This resource does not work on Mafia 1, which has it's own passenger entry mechanism`);
		event.preventDefault();
		return false;
	}

	bindKey(PASSENGER_KEY, PASSENGER_KEY_STATE, onPassengerKey);
});

// ----------------------------------------------------------------------------

bindEventHandler("OnResourceStop", thisResource, function(event, resource) {
	unbindKey(PASSENGER_KEY);
});

// ----------------------------------------------------------------------------

// In case other resources want to use this
exportFunction("enterPassenger", enterVehicleAsPassenger);
addNetworkHandler("v.passenger", function(pedId) { enterVehicleAsPassenger(getElementFromId(pedId)); });

// ----------------------------------------------------------------------------

// The key handler receives a key event as its argument, so it must not be bound
// directly to enterVehicleAsPassenger (the event would be used as the ped)
function onPassengerKey() {
	// The cursor is shown while a menu or other GUI is in use
	if(BLOCK_WHILE_CURSOR_VISIBLE && gui.cursorEnabled) {
		return;
	}

	if(localPlayer != null && localPlayer.vehicle != null) {
		// Seat 0 is the driver, who keeps using the game's own exit key
		if(EXIT_WITH_KEY && localPlayer.vehicle.getOccupant(0) != localPlayer) {
			localPlayer.exitVehicle();
		}
		return;
	}

	enterVehicleAsPassenger(localPlayer, KEY_MAX_DISTANCE, BLOCK_LOCKED_VEHICLES);
}

// ----------------------------------------------------------------------------

// maxDistance 0 = unlimited. Exported and network calls use no limit and ignore locks by default.
function enterVehicleAsPassenger(ped = localPlayer, maxDistance = 0, respectLock = false) {
	if(ped == null || ped.vehicle != null || ped.health <= 0) {
		return false;
	}

	let vehicle = getClosestVehicle(ped);
	if(vehicle == null) {
		return false;
	}

	let distance = vehicle.position.distance(ped.position);
	if(maxDistance > 0 && distance > maxDistance) {
		return false;
	}

	if(respectLock && vehicle.locked) {
		return false;
	}

	if(game.game == V_GAME_GTA_SA) {
		// GTA SA crashes when entering as passenger, just warp directly into the car instead
		for(let seatIndex = 1; seatIndex < 8; seatIndex++) { // seat index starts from 1
			if(vehicle.getOccupant(seatIndex) === null) {
				ped.warpIntoVehicle(vehicle, seatIndex);
				return true;
			}
		}
	} else if(game.game <= V_GAME_GTA_VC) {
		ped.enterVehicle(vehicle, false); // false = not as driver
		return true;
	} else if(game.game == V_GAME_MAFIA_TWO) {
		// Mafia 2 has no passenger entry of its own, so walk to the first free passenger seat (0 is the driver)
		if(distance > MAFIA_TWO_MAX_DISTANCE) {
			return false;
		}

		for(let seatIndex = 1; seatIndex < vehicle.seatCount; seatIndex++) {
			if(vehicle.getOccupant(seatIndex) == null) {
				ped.enterVehicle(vehicle, seatIndex);
				return true;
			}
		}
	} else if(game.game == V_GAME_GTA_IV) {
		let seatOffsets = [
			new Vec3(1.0, 0.0, 0.0),
			new Vec3(-1.0, -0.3, 0.0),
			new Vec3(1.0, -0.3, 0.0)
		];

		// Pick the free passenger seat closest to the ped
		let closestSeat = 0;
		let closestSeatDistance = Infinity;
		for(let seat = 1; seat <= seatOffsets.length; seat++) {
			if(!natives.isCarPassengerSeatFree(vehicle, seat)) {
				continue;
			}

			let seatDistance = natives.getOffsetFromCarInWorldCoords(vehicle, seatOffsets[seat - 1]).distance(ped.position);
			if(seatDistance < closestSeatDistance) {
				closestSeat = seat;
				closestSeatDistance = seatDistance;
			}
		}

		if(closestSeat != 0) {
			natives.disablePlayerAutoVehicleExit(ped, true);
			natives.taskEnterCarAsPassenger(ped, vehicle, 5000, closestSeat);
			return true;
		}
	}

	return false;
}

// ----------------------------------------------------------------------------

// Closest vehicle in the same dimension as the ped, or null if there is none
function getClosestVehicle(ped) {
	let closestVehicle = null;
	let closestDistance = Infinity;

	for(let vehicle of getElementsByType(ELEMENT_VEHICLE)) {
		if(vehicle.dimension != ped.dimension) {
			continue;
		}

		let distance = vehicle.position.distance(ped.position);
		if(distance < closestDistance) {
			closestVehicle = vehicle;
			closestDistance = distance;
		}
	}

	return closestVehicle;
}

// ----------------------------------------------------------------------------
