"use strict";

let scriptConfig = {};
let configFileName = "config.json"; // Local config file (gitignored, not committed). Missing values are filled in with defaults
let spawnsFileName = "spawns.json"; // Spawn points of the running game: [{x, y, z, heading?, name?}]. itemspawn files work as they are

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

// Delays in milliseconds
const respawnFadeDelay = 3000; // Death -> start of the camera fade out
const respawnSpawnDelay = 1200; // Fade out -> spawn, keep it slightly longer than fadeCameraTime
const respawnFadeInDelay = 500; // Spawn -> start of the camera fade in, gives the client time to spawn
const spawnWeaponsDelay = 1000; // Spawn -> weapons are sent to the client

const deleteRadius = 6.0; // Metres, /delspawn without a name
const listLimit = 10; // Names shown by /listspawns

// Set when config.json is invalid, so the user's file is never overwritten with defaults
let configBroken = false;

// Content of spawns.json. Unusable entries stay in it, so saving does not lose them
let spawnPoints = [];

// Set when spawns.json is invalid, so it is never overwritten
let spawnsBroken = false;

// Client index -> token of the pending death respawn (prevents a double respawn)
const pendingRespawns = new Map();

// Client index -> token of the latest spawn (drops outdated weapon hand-outs)
const latestSpawns = new Map();

// Client index -> time of the last /respawn
const lastRespawnCommands = new Map();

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
	loadSpawns();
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
	latestSpawns.delete(client.index);
	lastRespawnCommands.delete(client.index);
	assignedPlayerSkins.delete(client.index);
});

// ----------------------------------------------------------------------------

function respawnAfterDeath(client) {
	let index = client.index;
	if (pendingRespawns.has(index)) {
		return;
	}
	// The token identifies this respawn. It is replaced or removed if the player leaves or uses /respawn,
	// so an old timer can't act on a newer death or on another player who got the same index
	let token = {};
	pendingRespawns.set(index, token);

	// One-shot timeouts only, nothing runs while nobody is dead
	setTimeout(function () {
		if (pendingRespawns.get(index) !== token) {
			return;
		}

		if (typeof fadeCamera != "undefined") {
			fadeCamera(client, false, scriptConfig.fadeCameraTime);
		}

		setTimeout(function () {
			if (pendingRespawns.get(index) !== token) {
				return;
			}
			pendingRespawns.delete(index);

			spawnPlayerEx(client);
			let spawnToken = latestSpawns.get(index);

			// Stay black until the client has had time to replace the corpse with the new ped
			setTimeout(function () {
				// Skipped if the player left or was spawned again in the meantime
				if (latestSpawns.get(index) === spawnToken && typeof fadeCamera != "undefined") {
					fadeCamera(client, true, scriptConfig.fadeCameraTime);
				}
			}, respawnFadeInDelay);
		}, respawnSpawnDelay);
	}, respawnFadeDelay);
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

// Only the Mafia clients send this. Not registering it elsewhere stops modified clients from forcing a spawn
if (server.game >= V_GAME_MAFIA_ONE && server.game <= V_GAME_MAFIA_ONE_DE) {
	addNetworkHandler("OnMapLoaded", function (client, mapName) {
		let mapKey = String(mapName).toUpperCase();
		let skinId = getPlayerSkinId(client);
		console.log(`[${thisResource.name}] ${client.name} spawned as ${getSkinName(skinId)}`);
		if (Object.prototype.hasOwnProperty.call(mapSpawnPoints, mapKey)) {
			spawnPlayer(client, mapSpawnPoints[mapKey], 0.0, skinId);
		} else {
			let spawnData = pickSpawnPoint(client);
			spawnPlayer(client, new Vec3(Number(spawnData.x), Number(spawnData.y), Number(spawnData.z)), Number(spawnData.heading) || 0.0, skinId);
		}
	});
}

// ----------------------------------------------------------------------------

function defaultSpawnList() {
	return (defaultSpawns[gameIdentifierStrings[server.game]] || []).map(spawn => ({ x: spawn[0], y: spawn[1], z: spawn[2], heading: spawn[3], name: spawn[4] }));
}

// ----------------------------------------------------------------------------

function isValidSpawn(spawn) {
	return spawn != null && [spawn.x, spawn.y, spawn.z].every(value => value !== null && Number.isFinite(Number(value)));
}

// ----------------------------------------------------------------------------

// Spawns from spawns.json with usable coordinates, or the built-in default if there are none
function getSpawnList() {
	let spawns = spawnPoints.filter(isValidSpawn);
	return (spawns.length > 0) ? spawns : defaultSpawnList();
}

// ----------------------------------------------------------------------------

function loadSpawns() {
	spawnPoints = [];
	spawnsBroken = false;

	let file = loadTextFile(spawnsFileName);
	if (file == null || file == "") {
		// First start: take over the spawns from an older config.json, otherwise use the default
		let section = scriptConfig.spawns;
		let oldSpawns = isPlainObject(section) ? section[gameIdentifierStrings[server.game]] : null;
		spawnPoints = (Array.isArray(oldSpawns) && oldSpawns.length > 0) ? oldSpawns.slice() : defaultSpawnList();
		console.log(`[${thisResource.name}] ${spawnsFileName} not found, using ${spawnPoints.length} spawn(s) from config.json or the default`);
		// With an invalid config.json the old spawns can't be read, so don't create the file yet
		// (it would block taking them over after the config is fixed)
		if (!configBroken || Array.isArray(oldSpawns)) {
			saveSpawns();
		}
		return;
	}

	try {
		let parsed = JSON.parse(file.replace(/^\uFEFF/, "")); // Some editors add a BOM
		if (!Array.isArray(parsed)) {
			throw new Error("expected a list [ ... ]");
		}
		spawnPoints = parsed;
	} catch (err) {
		spawnsBroken = true;
		console.error(`[${thisResource.name}] Could not parse ${spawnsFileName} (${err.message}). Using the default spawn, the file is left untouched`);
		return;
	}

	let valid = spawnPoints.filter(isValidSpawn).length;
	console.log(`[${thisResource.name}] ${valid} spawn(s) loaded from ${spawnsFileName}`);
	if (valid != spawnPoints.length) {
		console.warn(`[${thisResource.name}] ${spawnPoints.length - valid} entry(ies) without numeric x, y, z are ignored`);
	}
}

// ----------------------------------------------------------------------------

function saveSpawns() {
	if (spawnsBroken) {
		console.warn(`[${thisResource.name}] ${spawnsFileName} is invalid, changes are not saved`);
		return false;
	}

	saveTextFile(spawnsFileName, JSON.stringify(spawnPoints, null, '\t'));
	return true;
}

// ----------------------------------------------------------------------------

function isSpawnOccupied(spawn, client) {
	let radius = scriptConfig.spawnClearRadius;
	return getClients().some(function (other) {
		if (other == null || other.index == client.index || other.player == null) {
			return false;
		}

		let position = other.player.position;
		let dx = position.x - Number(spawn.x);
		let dy = position.y - Number(spawn.y);
		let dz = position.z - Number(spawn.z);
		return dx * dx + dy * dy + dz * dz < radius * radius;
	});
}

// ----------------------------------------------------------------------------

// Random spawn point, preferring one with no other player on it
function pickSpawnPoint(client) {
	let spawns = getSpawnList();
	let freeSpawns = spawns.filter(spawn => !isSpawnOccupied(spawn, client));
	let pool = (freeSpawns.length > 0) ? freeSpawns : spawns;
	return pool[Math.floor(Math.random() * pool.length)];
}

// ----------------------------------------------------------------------------

function getSpawnSkinId() {
	let configured = scriptConfig.skins[gameIdentifierStrings[server.game]];
	let blocked = scriptConfig.blockedSkins[gameIdentifierStrings[server.game]];
	let allowed = configured.filter(skinId => skinId !== -1 && blocked.indexOf(skinId) == -1);

	if (configured.indexOf(-1) == -1 && allowed.length > 0) {
		return allowed[Math.floor(Math.random() * allowed.length)];
	}

	// Random skin. The number of attempts is limited in case nearly everything is blocked
	let skinId = getRandomSkin(server.game);
	for (let i = 0; i < 100 && blocked.indexOf(skinId) != -1; i++) {
		skinId = getRandomSkin(server.game);
	}
	return skinId;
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

function isPlainObject(value) {
	return value !== null && typeof value == "object" && !Array.isArray(value);
}

// ----------------------------------------------------------------------------

function loadScriptConfig() {
	scriptConfig = {};
	configBroken = false;

	let configFile = loadTextFile(configFileName);
	if (configFile == null || configFile == "") {
		console.log(`[${thisResource.name}] ${configFileName} not found. A new one will be created ...`);
		return;
	}

	try {
		let parsed = JSON.parse(configFile.replace(/^\uFEFF/, "")); // Some editors add a BOM
		if (!isPlainObject(parsed)) {
			throw new Error("the top level must be an object");
		}
		scriptConfig = parsed;
	} catch (err) {
		configBroken = true;
		console.error(`[${thisResource.name}] Could not parse ${configFileName} (${err.message}). Using defaults, the file is left untouched`);
	}
}

// ----------------------------------------------------------------------------

function saveScriptConfig() {
	if (configBroken) {
		console.warn(`[${thisResource.name}] ${configFileName} is invalid, changes are not saved`);
		return false;
	}

	saveTextFile(configFileName, JSON.stringify(scriptConfig, null, '\t'));
	console.log(`[${thisResource.name}] Config file saved`);
	return true;
}

// ----------------------------------------------------------------------------

// Make sure scriptConfig[section][current game] is an array
function fixConfigSection(section, defaultValue) {
	let gameKey = gameIdentifierStrings[server.game];

	if (typeof scriptConfig[section] == "undefined") {
		scriptConfig[section] = {};
	} else if (!isPlainObject(scriptConfig[section])) {
		console.error(`[${thisResource.name}] "${section}" in ${configFileName} must be an object. Using defaults`);
		configBroken = true;
		scriptConfig[section] = {};
	}

	if (!Array.isArray(scriptConfig[section][gameKey])) {
		if (typeof scriptConfig[section][gameKey] != "undefined") {
			console.error(`[${thisResource.name}] "${section}.${gameKey}" in ${configFileName} must be an array. Using defaults`);
			configBroken = true;
		}
		scriptConfig[section][gameKey] = JSON.parse(JSON.stringify(defaultValue || []));
	}
}

// ----------------------------------------------------------------------------

// Make sure a numeric setting exists and is not negative
function fixConfigNumber(key, defaultValue) {
	let value = scriptConfig[key];
	if (typeof value != "number" || !Number.isFinite(value) || value < 0) {
		scriptConfig[key] = defaultValue;
	}
}

// ----------------------------------------------------------------------------

function fixMissingConfigStuff() {
	let gameKey = gameIdentifierStrings[server.game];
	let oldConfig = JSON.stringify(scriptConfig);

	fixConfigNumber("fadeCameraTime", 0.5); // Seconds
	fixConfigNumber("spawnClearRadius", 3.0); // Metres, 0 = off
	fixConfigNumber("respawnCooldownTime", 0); // Seconds, 0 = off

	fixConfigSection("skins", defaultSkins[gameKey]);
	fixConfigSection("spawnWeapons", defaultSpawnWeapons[gameKey]);
	fixConfigSection("blockedSkins", defaultBlockedSkins[gameKey]);

	if (oldConfig != JSON.stringify(scriptConfig) && saveScriptConfig()) {
		console.log(`[${thisResource.name}] Fixed missing config stuff`);
	}
}

// ----------------------------------------------------------------------------

addCommandHandler("addspawn", function (command, params, client) {
	if (!client || !client.administrator) {
		return false;
	}

	if (client.player == null) {
		messageClient('You need to be spawned first!', client, COLOUR_RED);
		return false;
	}

	let spawnPosition = client.player.position;
	let spawnRotation = client.player.heading;

	let name = String(params || "").trim();
	if (name == "") {
		messageClient('Provide a name for the spawn: /addspawn <name>', client, COLOUR_RED);
		return false;
	}

	spawnPoints.push({
		x: spawnPosition.x,
		y: spawnPosition.y,
		z: spawnPosition.z,
		heading: spawnRotation,
		name: name,
	});
	let saved = saveSpawns();

	messageClient(`Spawn ${name} added${saved ? "" : " (NOT saved, spawns.json is invalid)"}`, client, COLOUR_YELLOW);
});

// ----------------------------------------------------------------------------

// Closest usable spawn within maxDistance metres of the position, or null
function findNearestSpawn(position, maxDistance) {
	let best = null;
	let bestDistance = maxDistance;
	spawnPoints.filter(isValidSpawn).forEach(function (spawn) {
		let distance = Math.hypot(position.x - Number(spawn.x), position.y - Number(spawn.y), position.z - Number(spawn.z));
		if (distance <= bestDistance) {
			best = spawn;
			bestDistance = distance;
		}
	});
	return best;
}

// ----------------------------------------------------------------------------

addCommandHandler("delspawn", function (command, params, client) {
	if (!client || !client.administrator) {
		return false;
	}

	let query = String(params || "").trim().toLowerCase();
	let getName = spawn => String((spawn && spawn.name) || "");
	let matches = [];

	if (query == "") {
		// No name: the spawn you are standing at (itemspawn points have no names)
		let nearest = (client.player != null) ? findNearestSpawn(client.player.position, deleteRadius) : null;
		if (nearest != null) {
			matches = [nearest];
		}
	} else {
		// An exact name wins, otherwise the partial name has to be unique
		matches = spawnPoints.filter(spawn => getName(spawn).toLowerCase() == query);
		if (matches.length == 0) {
			matches = spawnPoints.filter(spawn => getName(spawn).toLowerCase().indexOf(query) != -1);
			if (matches.length > 1) {
				messageClient(`More spawns match: ${matches.slice(0, 5).map(getName).join(", ")}`, client, COLOUR_RED);
				return false;
			}
		}
	}

	if (matches.length == 0) {
		messageClient(query == "" ? `No spawn nearby` : `Spawn not found! Use /listspawns to see them`, client, COLOUR_RED);
		return false;
	}

	if (spawnPoints.length == 1) {
		messageClient(`The last spawn can't be deleted`, client, COLOUR_RED);
		return false;
	}

	let name = getName(matches[0]) || "(unnamed)";
	spawnPoints.splice(spawnPoints.indexOf(matches[0]), 1);
	let saved = saveSpawns();

	messageClient(`Spawn ${name} deleted${saved ? "" : " (NOT saved, spawns.json is invalid)"}`, client, COLOUR_YELLOW);
});

// ----------------------------------------------------------------------------

addCommandHandler("listspawns", function (command, params, client) {
	if (!client || !client.administrator) {
		return false;
	}

	// Only named spawns are listed, a list of hundreds would flood the chat
	let spawns = spawnPoints.filter(isValidSpawn);
	let names = spawns.filter(spawn => spawn.name).map(spawn => spawn.name);
	let shown = names.slice(0, listLimit).join(", ") + (names.length > listLimit ? ", ..." : "");
	messageClient(`Spawns: ${spawns.length} (${spawns.length - names.length} unnamed)${names.length > 0 ? ": " + shown : ""}`, client, COLOUR_YELLOW);
});

// ----------------------------------------------------------------------------

addCommandHandler("respawn", function (command, params, client) {
	//if (!client.administrator) {
	//	return false;
	//}

	if (!client) {
		return false;
	}

	if (client.player == null) {
		messageClient('You need to be spawned first!', client, COLOUR_RED);
		return false;
	}

	let now = Date.now();
	let waitTime = scriptConfig.respawnCooldownTime * 1000 - (now - (lastRespawnCommands.get(client.index) || 0));
	if (waitTime > 0) {
		messageClient(`Wait ${Math.ceil(waitTime / 1000)} s before using /respawn again`, client, COLOUR_RED);
		return false;
	}
	lastRespawnCommands.set(client.index, now);

	pendingRespawns.delete(client.index);
	if (typeof fadeCamera != "undefined") {
		fadeCamera(client, true, scriptConfig.fadeCameraTime);
	}

	spawnPlayerEx(client);
});

// ----------------------------------------------------------------------------

function spawnPlayerEx(client) {
	let index = client.index;
	let skinId = getPlayerSkinId(client);
	let spawnData = pickSpawnPoint(client);

	spawnPlayer(client,
		new Vec3(Number(spawnData.x), Number(spawnData.y), Number(spawnData.z)),
		Number(spawnData.heading) || 0.0, // Radians
		skinId
	);

	let token = {};
	latestSpawns.set(index, token);

	// Give the spawn weapons on the client once the ped exists (client side giveWeapon is what /gun uses)
	let spawnWeapons = scriptConfig.spawnWeapons[gameIdentifierStrings[server.game]];
	if (spawnWeapons.length > 0) {
		setTimeout(function () {
			// Skipped if the player left or was spawned again in the meantime
			if (latestSpawns.get(index) !== token) {
				return;
			}
			triggerNetworkEvent("v.spawn.weapons", client, JSON.stringify(spawnWeapons));
		}, spawnWeaponsDelay);
	}
}

// ----------------------------------------------------------------------------
