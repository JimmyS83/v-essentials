"use strict";

let scriptConfig = {};
let configFileName = "config.json"; // Local config file (gitignored, not committed). Missing values are filled in with defaults

// ----------------------------------------------------------------------------

let gameIdentifierStrings = {
	[V_GAME_GTA_III]: "gta:iii",
	[V_GAME_GTA_VC]: "gta:vc",
	[V_GAME_GTA_SA]: "gta:sa",
	[V_GAME_GTA_IV]: "gta:iv",
	[V_GAME_MAFIA_ONE]: "mafia:one",
	[V_GAME_MAFIA_TWO]: "mafia:two",
};

// ----------------------------------------------------------------------------

let defaultSpawns = {
	"gta:iii": [[1449.19, -197.21, 55.62, 0.0, "Leone Mansion"]],
	"gta:vc": [[-379.16, -535.27, 17.28, 0.0, "Vercetti Estate"]],
	"gta:sa": [[2495.03, -1685.66, 13.51, 0.0, "CJ's House, Grove Street"]],
	"gta:iv": [[900.94, -506.06, 15.04, 0.0, "Hove Beach Safe House"]],
	"mafia:one": [[-1981.51, -4.66, 29.37, 0.0, "Freeride Default Spawn"]],
	"mafia:two": [[-421.75, 479.31, 0.05, 0.0, "Empire Bay Default Spawn"]],
};

let defaultSkins = {
	"gta:iii": [-1],
	"gta:vc": [-1],
	"gta:sa": [-1],
	"gta:iv": [-1],
	"mafia:one": [-1],
	"mafia:two": [-1],
};

// Weapons given on every spawn: [weaponId, ammo]. Edit spawnWeapons in config.json (it is JSON, so no comments there)
// Vice City weapon IDs for spawnWeapons in config.json (format: [weaponId, ammo]):
//    0 = Fist (melee, ammo does not matter)
//    1 = Brass Knuckles (melee, ammo does not matter)
//    2 = Screwdriver (melee, ammo does not matter)
//    3 = Golf Club (melee, ammo does not matter)
//    4 = Nitestick (melee, ammo does not matter)
//    5 = Knife (melee, ammo does not matter)
//    6 = Baseball Bat (melee, ammo does not matter)
//    7 = Hammer (melee, ammo does not matter)
//    8 = Meat Cleaver (melee, ammo does not matter)
//    9 = Machete (melee, ammo does not matter)
//   10 = Katana (melee, ammo does not matter)
//   11 = Chainsaw (melee, ammo does not matter)
//   12 = Grenade (thrown)
//   13 = Remote Grenade (thrown)
//   14 = Teargas (thrown)
//   15 = Molotov Cocktail (thrown)
//   16 = Missile
//   17 = Colt .45
//   18 = Python
//   19 = Shotgun
//   20 = Spaz Shotgun
//   21 = Stubby Shotgun
//   22 = Tec-9
//   23 = Uzi
//   24 = Ingram
//   25 = MP5
//   26 = M4
//   27 = Ruger
//   28 = Sniper Rifle
//   29 = Laser Sniper
//   30 = RPG
//   31 = Flame Thrower
//   32 = M60
//   33 = Minigun
//
let defaultSpawnWeapons = {
	"gta:iii": [],
	"gta:vc": [[17, 100], [23, 300]], // Colt .45 + Uzi
	"gta:sa": [],
	"gta:iv": [],
	"mafia:one": [],
	"mafia:two": [],
};

let defaultBlockedSkins = {
	"gta:iii": [],
	"gta:vc": [],
	"gta:sa": [],
	"gta:iv": [0, -1],
	"mafia:one": [],
	"mafia:two": [],
};

// ----------------------------------------------------------------------------

// GTA III and VC report death through the built-in onPedWasted, other games need v-fixes
const hasNativeDeathEvent = (server.game == V_GAME_GTA_III || server.game == V_GAME_GTA_VC);

// Client indexes waiting for a respawn (prevents a double respawn)
const pendingRespawns = new Set();

// One skin per player session; reused for every spawn until the player disconnects
const assignedPlayerSkins = new Map();

// ----------------------------------------------------------------------------

bindEventHandler("OnResourceStart", thisResource, function (event, resource) {
	if (!hasNativeDeathEvent) {
		let fixesResource = findResourceByName("v-fixes");
		if (fixesResource != null) {
			if (!fixesResource.isStarted) {
				fixesResource.start();
			}
		} else {
			console.warn(`The ${thisResource.name} needs the v-fixes resource for death respawn to work properly.`);
		}
	}

	loadScriptConfig();
	fixMissingConfigStuff();
});

// ----------------------------------------------------------------------------

if (hasNativeDeathEvent) {
	addEventHandler("onPedWasted", function (event, ped) {
		if (!ped.isType(ELEMENT_PLAYER)) {
			return;
		}

		let client = getClientFromPed(ped);
		if (client) {
			respawnAfterDeath(client);
		}
	});
} else {
	addEventHandler("onPlayerDeathEx", function (event, client) {
		if (server.game == V_GAME_GTA_IV && game.ivGamemode != -1 && game.ivGamemode != 33) {
			return;
		}

		respawnAfterDeath(client);
	});
}

// ----------------------------------------------------------------------------

addEventHandler("onPlayerQuit", function (event, client) {
	pendingRespawns.delete(client.index);
	assignedPlayerSkins.delete(client.index);
});

// ----------------------------------------------------------------------------

function respawnAfterDeath(client) {
	let index = client.index;
	if (pendingRespawns.has(index)) {
		return;
	}
	pendingRespawns.add(index);

	// One-shot timeouts only, nothing runs while nobody is dead
	setTimeout(function () {
		// Entry is gone if the player left in the meantime
		if (!pendingRespawns.has(index)) {
			return;
		}

		if (typeof fadeCamera != "undefined") {
			fadeCamera(client, false, scriptConfig.fadeCameraTime);
		}

		setTimeout(function () {
			if (!pendingRespawns.delete(index)) {
				return;
			}

			spawnPlayerEx(client);
			if (typeof fadeCamera != "undefined") {
				fadeCamera(client, true, scriptConfig.fadeCameraTime);
			}
		}, 1000);
	}, 1000);
}

// ----------------------------------------------------------------------------

addEventHandler("onPlayerJoined", function (event, client) {
	if (typeof fadeCamera != "undefined") {
		fadeCamera(client, true, scriptConfig.fadeCameraTime);
	}
	spawnPlayerEx(client);
});

// ----------------------------------------------------------------------------

function getClientFromPed(ped) {
	let clients = getClients();
	for (let i in clients) {
		if (clients[i].player == ped) {
			return clients[i];
		}
	}

	return false;
}

// ----------------------------------------------------------------------------

function getSkinName(skinId) {
	// Names are in shared.js: [id, name, flag]
	let skin = (skins[server.game] || []).find(entry => entry[0] == skinId);
	return skin ? skin[1] : `skin ${skinId}`;
}

// ----------------------------------------------------------------------------

addNetworkHandler("OnMapLoaded", function (client, mapName) {
	let mapKey = String(mapName).toUpperCase();
	let skinId = getPlayerSkinId(client);
	console.log(`[${thisResource.name}] ${client.name} spawned as ${getSkinName(skinId)}`);
	if (typeof mapSpawnPoints[mapKey] !== "undefined") {
		spawnPlayer(client, mapSpawnPoints[mapKey], 0.0, skinId);
	} else {
		let spawnData = getRandomSpawnPoint();
		spawnPlayer(client, new Vec3(spawnData.x, spawnData.y, spawnData.z), Number(spawnData.heading), skinId);
	}
});

// ----------------------------------------------------------------------------

function getRandomSpawnPoint() {
	let spawns = scriptConfig.spawns[gameIdentifierStrings[server.game]];
	return spawns[Math.floor(Math.random() * spawns.length)];
}

// ----------------------------------------------------------------------------

function getSpawnSkinId() {
	let skins = scriptConfig.skins[gameIdentifierStrings[server.game]];
	return (skins.indexOf(-1) != -1) ? getRandomSkin(server.game) : skins[Math.floor(Math.random() * skins.length)];
}

// Assign a random/configured skin once per connection and reuse it for all subsequent spawns
function getPlayerSkinId(client) {
	let index = client.index;
	if (!assignedPlayerSkins.has(index)) {
		assignedPlayerSkins.set(index, getSpawnSkinId());
	}
	return assignedPlayerSkins.get(index);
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

	if (typeof scriptConfig.fadeCameraTime == "undefined") {
		scriptConfig.fadeCameraTime = 0.5; // In seconds
	}

	if (typeof scriptConfig.spawns == "undefined") {
		scriptConfig.spawns = {};
	}

	if (typeof scriptConfig.spawns[gameIdentifierStrings[server.game]] == "undefined") {
		scriptConfig.spawns[gameIdentifierStrings[server.game]] = [];
		for (let i in defaultSpawns[gameIdentifierStrings[server.game]]) {
			scriptConfig.spawns[gameIdentifierStrings[server.game]].push({
				x: defaultSpawns[gameIdentifierStrings[server.game]][i][0],
				y: defaultSpawns[gameIdentifierStrings[server.game]][i][1],
				z: defaultSpawns[gameIdentifierStrings[server.game]][i][2],
				heading: defaultSpawns[gameIdentifierStrings[server.game]][i][3],
				name: defaultSpawns[gameIdentifierStrings[server.game]][i][4],
			});
		}
	}

	if (typeof scriptConfig.skins == "undefined") {
		scriptConfig.skins = {};
	}

	if (typeof scriptConfig.skins[gameIdentifierStrings[server.game]] == "undefined") {
		scriptConfig.skins[gameIdentifierStrings[server.game]] = [];
		for (let i in defaultSkins[gameIdentifierStrings[server.game]]) {
			scriptConfig.skins[gameIdentifierStrings[server.game]].push(defaultSkins[gameIdentifierStrings[server.game]][i]);
		}
	}

	if (typeof scriptConfig.spawnWeapons == "undefined") {
		scriptConfig.spawnWeapons = {};
	}

	if (typeof scriptConfig.spawnWeapons[gameIdentifierStrings[server.game]] == "undefined") {
		scriptConfig.spawnWeapons[gameIdentifierStrings[server.game]] = [];
		for (let i in defaultSpawnWeapons[gameIdentifierStrings[server.game]]) {
			scriptConfig.spawnWeapons[gameIdentifierStrings[server.game]].push(defaultSpawnWeapons[gameIdentifierStrings[server.game]][i]);
		}
	}

	if (typeof scriptConfig.blockedSkins == "undefined") {
		scriptConfig.blockedSkins = {};
	}

	if (typeof scriptConfig.blockedSkins[gameIdentifierStrings[server.game]] == "undefined") {
		scriptConfig.blockedSkins[gameIdentifierStrings[server.game]] = [];
		for (let i in defaultBlockedSkins[gameIdentifierStrings[server.game]]) {
			scriptConfig.blockedSkins[gameIdentifierStrings[server.game]].push(defaultBlockedSkins[gameIdentifierStrings[server.game]][i]);
		}
	}

	let newConfig = JSON.stringify(scriptConfig, null, '\t');
	if (oldConfig != newConfig) {
		console.log(`[${thisResource.name}] Fixed missing config stuff`);
		saveScriptConfig();
	}
}

// ----------------------------------------------------------------------------

addCommandHandler("addspawn", function (command, params, client) {
	if (!client.administrator) {
		return false;
	}

	if (client.player == null) {
		messageClient('You need to be spawned first!', client, COLOUR_RED);
		return false;
	}

	let spawnPosition = client.player.position;
	let spawnRotation = client.player.heading;

	let name = "";
	if (params.length == 0) {
		messageClient('Provide a name for the spawn: /addspawn <name>', client, COLOUR_RED);
		return false;
	}

	name = params;

	scriptConfig.spawns[gameIdentifierStrings[server.game]].push({
		x: spawnPosition.x,
		y: spawnPosition.y,
		z: spawnPosition.z,
		heading: spawnRotation,
		name: name,
	});
	saveScriptConfig();

	messageClient(`Spawn ${name} added`, client, COLOUR_YELLOW);
});

// ----------------------------------------------------------------------------

addCommandHandler("delspawn", function (command, params, client) {
	if (!client.administrator) {
		return false;
	}

	let index = scriptConfig.spawns[gameIdentifierStrings[server.game]].findIndex(spawn => spawn.name.toLowerCase().indexOf(params.toLowerCase()) != -1);
	if (params == "" || index == -1) {
		messageClient(`Spawn not found! Use /listspawns to see them`, client, COLOUR_RED);
		return false;
	}

	let name = scriptConfig.spawns[gameIdentifierStrings[server.game]][index].name;
	scriptConfig.spawns[gameIdentifierStrings[server.game]].splice(index, 1);
	saveScriptConfig();

	messageClient(`Spawn ${name} deleted`, client, COLOUR_YELLOW);
});

// ----------------------------------------------------------------------------

addCommandHandler("listspawns", function (command, params, client) {
	if (!client.administrator) {
		return false;
	}

	let spawnList = scriptConfig.spawns[gameIdentifierStrings[server.game]].map(spawn => spawn.name);
	messageClient(`Spawns: ${spawnList.join(", ")}`, client, COLOUR_YELLOW);
});

// ----------------------------------------------------------------------------

addCommandHandler("respawn", function (command, params, client) {
	//if (!client.administrator) {
	//	return false;
	//}

	if (client.player == null) {
		messageClient('You need to be spawned first!', client, COLOUR_RED);
		return false;
	}
	
	pendingRespawns.delete(client.index);
	if (typeof fadeCamera != "undefined") {
		fadeCamera(client, true, scriptConfig.fadeCameraTime);
	}

	spawnPlayerEx(client);
});

// ----------------------------------------------------------------------------

function spawnPlayerEx(client) {
	let skinId = getPlayerSkinId(client);
	let spawnIndex = Math.floor(Math.random() * scriptConfig.spawns[gameIdentifierStrings[server.game]].length);
	let spawnData = scriptConfig.spawns[gameIdentifierStrings[server.game]][spawnIndex];

	spawnPlayer(client,
		new Vec3(spawnData.x, spawnData.y, spawnData.z),
		Number(spawnData.heading),
		skinId
	);

	// Give the spawn weapons on the client once the ped exists (client side giveWeapon is what /gun uses)
	let spawnWeapons = scriptConfig.spawnWeapons[gameIdentifierStrings[server.game]];
	if (spawnWeapons != null && spawnWeapons.length > 0) {
		setTimeout(function () {
			triggerNetworkEvent("v.spawn.weapons", client, JSON.stringify(spawnWeapons));
		}, 1500);
	}
}

// ----------------------------------------------------------------------------
