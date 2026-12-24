"use strict";

// ----------------------------------------------------------------------------
// weapondrop (server)
// Killed peds/players drop the weapon they were holding as a temporary pickup.
// Only pickups created by this resource are ever tracked/destroyed, so the
// normal pickups that are part of the map are never touched.
// ----------------------------------------------------------------------------

const V_GAME_GTA_VC = 2;

let scriptConfig = {};
let configFileName = "config.json";

// ----------------------------------------------------------------------------

// Default config (config.json is created/completed on start; missing values are filled in)
let defaultConfig = {
	enabled: true,
	dropFromPlayers: true,
	dropFromPolice: true,
	dropFromCivilians: true,
	dropMelee: true,         // knives, bats, katana, chainsaw ...
	despawnSeconds: 25,      // 0 = pickups stay until collected / resource stop / limit reached
	maxPickups: 50,          // when exceeded, the oldest dropped pickup is removed
	pickupType: 3,           // 3 = PICKUP_ONCE (one-time, no respawn). 4 = disappears after 20s, 5 = after 120s
	heightOffset: -0.5,      // added to the dead ped's Z so the pickup isn't floating
	policeSkins: [1, 2, 3, 4], // Police Officer, SWAT, FBI, Army
};

// Weapon ID (see v-spawn / v-sandbox) => pickup model ID (GTA Connected wiki: GTA Vice City - Pickups Models)
let weaponPickupModels = {
	1: 259,  // Brass Knuckles
	2: 260,  // Screwdriver
	3: 261,  // Golf Club
	4: 262,  // Nitestick
	5: 263,  // Knife
	6: 264,  // Baseball Bat
	7: 265,  // Hammer
	8: 266,  // Meat Cleaver
	9: 267,  // Machete
	10: 268, // Katana
	11: 269, // Chainsaw
	12: 270, // Grenade
	14: 271, // Teargas
	15: 272, // Molotov Cocktail
	17: 274, // Colt .45
	18: 275, // Python
	19: 277, // Shotgun
	20: 278, // Spaz Shotgun
	21: 279, // Stubby Shotgun
	22: 281, // Tec-9 (the wiki table lists this model ID as "9", 281 is the ID that is missing from it)
	23: 282, // Uzi
	24: 283, // Ingram (listed as "24" in the wiki table)
	25: 284, // MP5
	26: 280, // M4
	27: 276, // Ruger
	28: 285, // Sniper Rifle
	29: 286, // Laser Sniper
	30: 287, // RPG
	31: 288, // Flame Thrower
	32: 289, // M60
	33: 290, // Minigun
};

let meleeWeaponIds = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];

// ----------------------------------------------------------------------------

let droppedPickups = [];   // { pickup, removed }
let handledPeds = {};      // ped id => true, prevents duplicate drops for one death

// ----------------------------------------------------------------------------

bindEventHandler("OnResourceStart", thisResource, function (event, resource) {
	loadScriptConfig();
	fixMissingConfigStuff();

	if (server.game != V_GAME_GTA_VC) {
		console.warn(`[${thisResource.name}] This resource only supports GTA Vice City. It will do nothing on this game.`);
	}
});

// ----------------------------------------------------------------------------

bindEventHandler("OnResourceStop", thisResource, function (event, resource) {
	droppedPickups.forEach(function (entry) {
		removeDrop(entry);
	});
	droppedPickups = [];
});

// ----------------------------------------------------------------------------

// Sent by the client that syncs the dead ped (or by the player himself)
addNetworkHandler("v.weapondrop", function (client, pedId, weaponId, skinId, isPlayerPed, x, y, z) {
	if (server.game != V_GAME_GTA_VC || !scriptConfig.enabled) {
		return;
	}

	let ped = getElementFromId(pedId);
	if (ped == null) {
		return;
	}

	// Only accept the report from the client that owns the ped
	if (ped.syncer != client && client.player != ped) {
		return;
	}

	if (handledPeds[pedId]) {
		return;
	}
	handledPeds[pedId] = true;
	setTimeout(function () {
		delete handledPeds[pedId];
	}, 30000);

	weaponId = Number(weaponId);
	let model = weaponPickupModels[weaponId];
	if (typeof model == "undefined") {
		return;
	}

	if (!scriptConfig.dropMelee && meleeWeaponIds.indexOf(weaponId) != -1) {
		return;
	}

	// Who died: player, police or other civilian
	if (isPlayerPed) {
		if (!scriptConfig.dropFromPlayers) {
			return;
		}
	} else if (scriptConfig.policeSkins.indexOf(Number(skinId)) != -1) {
		if (!scriptConfig.dropFromPolice) {
			return;
		}
	} else if (!scriptConfig.dropFromCivilians) {
		return;
	}

	createDrop(model, new Vec3(Number(x), Number(y), Number(z) + Number(scriptConfig.heightOffset)));
});

// ----------------------------------------------------------------------------

function createDrop(model, position) {
	// Keep the number of our own pickups under the limit (oldest first)
	while (scriptConfig.maxPickups > 0 && droppedPickups.length >= scriptConfig.maxPickups) {
		removeDrop(droppedPickups.shift());
	}

	let pickup = gta.createPickup(model, position, Number(scriptConfig.pickupType));
	if (pickup == null) {
		return;
	}
	addToWorld(pickup);

	let entry = { pickup: pickup, removed: false };
	droppedPickups.push(entry);

	if (scriptConfig.despawnSeconds > 0) {
		setTimeout(function () {
			removeDrop(entry);
			let index = droppedPickups.indexOf(entry);
			if (index != -1) {
				droppedPickups.splice(index, 1);
			}
		}, Number(scriptConfig.despawnSeconds) * 1000);
	}
}

// ----------------------------------------------------------------------------

function removeDrop(entry) {
	if (entry == null || entry.removed) {
		return;
	}
	entry.removed = true;

	try {
		destroyElement(entry.pickup); // already collected pickups may be gone already
	} catch (err) {
	}
}

// ----------------------------------------------------------------------------

function loadScriptConfig() {
	let configFile = loadTextFile(configFileName);
	if (configFile == null || configFile == "") {
		console.log(`[${thisResource.name}] ${configFileName} not found. A new one will be created ...`);
		scriptConfig = {};
		return true;
	}

	scriptConfig = JSON.parse(configFile);
	if (scriptConfig == null) {
		console.error(`[${thisResource.name}] Could not parse ${configFileName}. Using defaults instead ...`);
		scriptConfig = {};
	}

	return true;
}

// ----------------------------------------------------------------------------

function saveScriptConfig() {
	let configText = JSON.stringify(scriptConfig, null, '\t');
	if (!configText) {
		console.log(`[${thisResource.name}] Config file could not be stringified`);
		return false;
	}

	saveTextFile(configFileName, configText);
	console.log(`[${thisResource.name}] Config file saved`);
}

// ----------------------------------------------------------------------------

function fixMissingConfigStuff() {
	let oldConfig = JSON.stringify(scriptConfig, null, '\t');

	for (let key in defaultConfig) {
		if (typeof scriptConfig[key] == "undefined") {
			scriptConfig[key] = defaultConfig[key];
		}
	}

	if (JSON.stringify(scriptConfig, null, '\t') != oldConfig) {
		saveScriptConfig();
	}
}

// ----------------------------------------------------------------------------
