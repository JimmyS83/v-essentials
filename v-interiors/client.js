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

bindEventHandler("OnResourceStart", thisResource, function (event, resource) {
	if (game.game != V_GAME_GTA_VC) {
		console.error("[Interiors] This script only supports GTA Vice City!");
		console.log("[Interiors] This resource will now stop.");
		thisResource.stop();
	}
});

// ----------------------------------------------------------------------------

// Settings (see docs/config.txt)
const ENTRY_POINT_CHECK_INTERVAL = 50;		// ms between checks. Some entry points have a range of only 0.5, so keep it short
const REARM_DISTANCE = 2.0;					// extra distance (on top of the range) to walk away before any entry point triggers again
const FADE_DURATION = 0.5;					// seconds, used for both fade out and fade in
const ALLOW_IN_VEHICLE = false;				// allow entry points to trigger while the player sits in a vehicle
const CHECK_INTERIOR_ON_EXIT = true;		// teleport exits only work while the player is in the matching interior
const RESET_INTERIOR_ON_RESPAWN = false;		// put the player back to the outside world (interior 0) after (re)spawn

// ----------------------------------------------------------------------------

// Entry point columns
const EP_NAME = 0;
const EP_POSITION = 1;			// outside trigger position
const EP_RANGE = 2;
const EP_INTERIOR = 3;
const EP_HEADING = 4;			// heading (radians) when coming out at EP_POSITION
const EP_TELEPORT = 5;			// inside position, or false
const EP_TELEPORT_HEADING = 6;	// heading (radians) when arriving at EP_TELEPORT

const NO_ENTRY_POINT = -1;		// ready to trigger
const UNKNOWN_ENTRY_POINT = -2;	// after start/respawn: find out where the player stands without triggering

let currentEntryPoint = UNKNOWN_ENTRY_POINT;
let transitionActive = false;
let playerWasGone = false;		// true while the player is dead or not spawned
let entryPoints = [
	false,
	false,

	[ // GTA Vice City
		// Name									Position							Range 	Int		Angle		(Optional) Teleport (for places with blocked doors)
		["North Point Mall", new Vec3(379.66, 998.47, 18.76), 2.0, 4, 3.13, new Vec3(379.62, 1007.00, 19.22), 0.05],
		["North Point Mall", new Vec3(448.95, 999.73, 18.79), 2.0, 4, -3.10, new Vec3(448.24, 1007.20, 19.18), 0.05],
		["North Point Mall", new Vec3(352.85, 1124.52, 18.64), 2.0, 4, 1.61, new Vec3(361.72, 1124.93, 18.93), -1.58],
		["North Point Mall", new Vec3(379.68, 1253.29, 18.85), 2.0, 4, 0.04, new Vec3(379.79, 1246.83, 19.16), -3.06],
		["North Point Mall", new Vec3(448.17, 1253.27, 18.70), 2.0, 4, 0.00, new Vec3(448.60, 1246.43, 19.06), -3.11],
		["North Point Mall", new Vec3(475.04, 1124.36, 17.95), 2.0, 4, 1.65, new Vec3(468.24, 1123.66, 18.34), 1.54],
		["Malibu Club", new Vec3(489.83, -76.49, 11.48), 2.0, 17, 0.79, false, 0.00],
		["Washington Beach Police Station", new Vec3(396.38, -472.96, 12.34), 2.0, 12, 2.40, new Vec3(394.74, -475.02, 12.34), 2.46],
		["Ocean Beach Apartment", new Vec3(26.67, -1328.89, 13.00), 0.5, 11, -0.04, false, 0.00],
		["Ocean View Hotel", new Vec3(228.53, -1277.12, 12.07), 2.0, 1, 1.41, false, 0.00],
		["Biker Bar", new Vec3(-597.41, 651.84, 11.30), 1.0, 11, 0.15, new Vec3(-597.25, 650.79, 11.67), -3.03],
		["Vercetti Mansion Roof Entrance", new Vec3(-340.46, -573.75, 36.94), 1.0, 2, 1.50, false, 0.00],
		["Vercetti Mansion Basement Entrance", new Vec3(-353.67, -590.41, 11.60), 3.12, 2, 0.05, new Vec3(-353.86, -582.82, 11.60), -3.11],
		["Vercetti Mansion Main Entrance", new Vec3(-379.14, -551.65, 19.32), 1.5, 2, 0.10, new Vec3(-378.40, -557.84, 19.57), -3.11],
		["Ammunation Range and Training Area", new Vec3(-667.79, 1217.51, 11.10), 2.0, 10, 0.00, false, 0.00],
		["Bank", new Vec3(-894.52, -341.16, 13.45), 2.0, 3, -1.54, new Vec3(-901.16, -341.15, 13.38), 1.54],
		["Downtown Roof Building", new Vec3(-830.77, 1312.15, 11.54), 2.0, 0, -2.82, new Vec3(-811.81, 1354.21, 66.46), 1.55],
		["Washington Beach VCPD Roof", new Vec3(386.46, -473.03, 21.57), 0.5, 12, 0.93, new Vec3(379.35, -493.53, 12.33), 2.46],
		["Poll Position", new Vec3(97.53, -1472.06, 10.43), 0.5, 5, -2.43, new Vec3(95.68, -1469.00, 10.56), 0.51],
		["Rosenberg's Office", new Vec3(120.82, -827.98, 10.62), 0.5, 6, 0.87, new Vec3(137.12, -1370.16, 13.18), 1.19],
		["Bloodring Arena", new Vec3(-1080.49, 1331.16, 13.91), 3.0, 15, -1.54, new Vec3(-1443.58, 933.22, 262.39), -1.54],
		//["Downtown Police Station", 			new Vec3(-656.88, 762.48, 11.60), 	2.0, 	12, 	0.60,		false, 0.0],
		["Auntie Poulet's House", new Vec3(-962.72, 146.11, 9.395), 0.5, 12, -3.0, new Vec3(-962.83, 146.96, 9.395), 0.0],
	],

	[ // GTA San Andreas
		// Name									Position							Range 	Int		Angle		(Optional) Teleport (for places with blocked doors)
		//["North Point Mall", 					new Vec3(379.66, 998.47, 18.76), 	2.0, 	4, 		3.13,		new Vec3(379.62, 1007.00, 19.22), 0.05],
	],
];



// ----------------------------------------------------------------------------

setInterval(function () {
	if (game.game != V_GAME_GTA_VC) {
		return;
	}

	if (!isPlayerAlive()) {
		playerWasGone = true;
		return;
	}

	if (playerWasGone) {
		playerWasGone = false;
		currentEntryPoint = UNKNOWN_ENTRY_POINT;

		if (RESET_INTERIOR_ON_RESPAWN) {
			localPlayer.interior = 0;
			game.cameraInterior = 0;
		}
	}

	if (transitionActive) {
		return;
	}

	let points = entryPoints[game.game];
	let playerPosition = localPlayer.position;

	// Standing on an entry point right after start/respawn must not teleport the player
	if (currentEntryPoint == UNKNOWN_ENTRY_POINT) {
		currentEntryPoint = points.findIndex(point => isAt(playerPosition, point, point[EP_RANGE]));
		return;
	}

	// Still at the last used entry point, so no other one can be used yet
	if (currentEntryPoint != NO_ENTRY_POINT) {
		let point = points[currentEntryPoint];

		if (isAt(playerPosition, point, point[EP_RANGE] + REARM_DISTANCE)) {
			return;
		}

		currentEntryPoint = NO_ENTRY_POINT;
	}

	if (!ALLOW_IN_VEHICLE && localPlayer.vehicle != null) {
		return;
	}

	for (let i = 0; i < points.length; i++) {
		let point = points[i];
		let interior = point[EP_INTERIOR];
		let teleport = point[EP_TELEPORT];

		if (playerPosition.distance(point[EP_POSITION]) <= point[EP_RANGE]) {
			if (teleport) {
				startTransition(i, interior, teleport, point[EP_TELEPORT_HEADING]);
			} else {
				// Same spot is used for both directions, so toggle the interior
				startTransition(i, game.cameraInterior == interior ? 0 : interior);
			}
			return;
		}

		if (teleport && playerPosition.distance(teleport) <= point[EP_RANGE]) {
			// Some inside positions can also be reached from the outside world
			if (CHECK_INTERIOR_ON_EXIT && game.cameraInterior != interior) {
				continue;
			}

			startTransition(i, 0, point[EP_POSITION], point[EP_HEADING]);
			return;
		}
	}
}, ENTRY_POINT_CHECK_INTERVAL);

// ----------------------------------------------------------------------------

// Is the local player spawned and alive?
function isPlayerAlive() {
	// Reading a ped which exists but is not spawned yet throws "ped not spawned"
	try {
		return localPlayer != null && localPlayer.health > 0;
	} catch (error) {
		return false;
	}
}

// ----------------------------------------------------------------------------

// Is the position within the given range of either side of an entry point?
function isAt(position, point, range) {
	if (position.distance(point[EP_POSITION]) <= range) {
		return true;
	}

	return Boolean(point[EP_TELEPORT]) && position.distance(point[EP_TELEPORT]) <= range;
}

// ----------------------------------------------------------------------------

function startTransition(entryPointIndex, interiorID, position = null, heading = null) {
	currentEntryPoint = entryPointIndex;
	transitionActive = true;

	game.setPlayerControl(false);

	// Write only: reading "invincible" throws "Expected boolean for argument 1" in the game
	localPlayer.invincible = true;

	game.fadeCamera(false, FADE_DURATION, toColour(0, 0, 0, 255));
	setTimeout(switchInteriorAndFadeIn, FADE_DURATION * 1000, interiorID, position, heading);
}

// ----------------------------------------------------------------------------

function switchInteriorAndFadeIn(interiorID, position, heading) {
	// The player may have died or been removed during the fade
	if (isPlayerAlive()) {
		localPlayer.interior = interiorID;
		game.cameraInterior = interiorID;

		if (position !== null) {
			localPlayer.position = position;
		}

		// 0.0 is a valid heading
		if (heading !== null) {
			localPlayer.heading = heading;
		}
	}

	endTransition();
}

// ----------------------------------------------------------------------------

function endTransition() {
	game.fadeCamera(true, FADE_DURATION, toColour(0, 0, 0, 255));
	game.setPlayerControl(true);

	try {
		if (localPlayer != null) {
			localPlayer.invincible = false;
		}
	} catch (error) {
		// The ped is not spawned, there is nothing to restore
	}

	transitionActive = false;
}

// ----------------------------------------------------------------------------

// Never leave the player with a black screen and no control when the resource stops
bindEventHandler("OnResourceStop", thisResource, function (event, resource) {
	if (transitionActive) {
		endTransition();
	}
});

// ----------------------------------------------------------------------------
