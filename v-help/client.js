"use strict";

// ----------------------------------------------------------------------------
// Settings (see docs/config.txt)

const CONFIG = {
	// Resource names used to detect which features are available
	resources: {
		sandbox: "v-sandbox",
		admin: "v-admin",
		runcode: "v-runcode",
		afk: "v-afk",
		spawn: "v-spawn",
		passenger: "v-passenger",
		radarzoom: "radarzoom",
		itemspawn: "itemspawn",
		hudToggle: "v-hudtoggle",
		cheatKeys: "cheatkeys"
	},

	// Set to false if your v-spawn allows every player to use /respawn
	respawnAdminOnly: false
};

// Grey colour tag used for headings and hints
const GREY = "[#666666]";

// ----------------------------------------------------------------------------

addCommandHandler("help", function (command, params) {
	const topic = (params || "").trim().toLowerCase();

	switch (topic) {
		case "veh":
		case "v":
		case "car":
		case "vehicle":
			if (checkAvailable(CONFIG.resources.sandbox)) {
				showLines([
					"/veh, /vehicle, /car, /v, /spawncar, /spawnveh, /addcar, /addveh",
					"/veh_fix, /veh_delete, /veh_siren, /veh_alarm, /veh_horn, /veh_lock, /veh_engine, /veh_wander",
					"/veh_light, /veh_panel, /veh_door, /veh_wheel, /veh_doors, /veh_god, /veh_lights, /veh_radio",
					"/veh_mission, /veh_rgb, /veh_colour1, /veh_colour2, /veh_colour3, /veh_colour4",
					"/veh_collisions, /veh_cruisespeed, /veh_drivingstyle, /veh_handling, /veh_driveto, /veh_scale"
				]);
			}
			break;

		case "ped":
		case "civ":
		case "c":
		case "npc":
		case "bot":
		case "civilian":
			if (checkAvailable(CONFIG.resources.sandbox)) {
				showLines([
					GREY + "/ped <id/name> [#FFFFFF]to spawn a ped.",
					GREY + "The following commands can be used on any ped:",
					"/ped_follow /ped_crouch /ped_gun /ped_nogun /ped_aimatme",
					"/ped_wander /ped_enterveh /ped_exitveh /ped_walkstyle /ped_armour /ped_health /ped_god",
					"/ped_jump /ped_walkfwd /ped_runfwd /ped_stats /ped_threat /ped_nothreat /ped_resurrect",
					"/ped_coll /ped_hailtaxi /ped_aimatplr /ped_aimatveh"
				]);
			}
			break;

		case "plr":
		case "player":
			if (checkAvailable(CONFIG.resources.sandbox)) {
				showLines([
					GREY + "The following commands can be used on your player:",
					"/skin /health /armour /gun /goto /god /input /clear /collisions /interior /vw",
					"/warpinveh /stars /stamina"
				]);
			}
			break;

		case "other":
			if (checkAvailable(CONFIG.resources.sandbox)) {
				showLines([
					GREY + "Other commands (world, effects, camera):",
					"/time /weather /gamespeed /trafficdensity /civdensity",
					"/explosion /playsound /campos /fade"
				]);
			}
			break;

		case "admin":
			if (checkAvailable(CONFIG.resources.admin)) {
				showLines([
					GREY + "The following commands require admin access:",
					"/kick /ban /unban /a /announce /ip /geoip /makeadmin",
					"/trainers /scripts /blockscript /reloadadmins /reloadbans"
				]);
			}
			break;

		case "code":
			if (checkAvailable(CONFIG.resources.runcode)) {
				if (localClient.administrator) {
					showLines([
						GREY + "The following commands can be used for code execution:",
						"/jse /sse /lse /jsr /ssr /lsr"
					]);
				} else {
					showLines([GREY + "Code execution commands are for admins only."]);
				}
			}
			break;

		case "afk":
			if (checkAvailable(CONFIG.resources.afk)) {
				showLines([GREY + "AFK status is set automatically when your game window loses focus."]);
			}
			break;

		case "keys":
			showKeys();
			break;

		case "spawn":
			if (checkAvailable(CONFIG.resources.spawn)) {
				showSpawnHelp();
			}
			break;

		default:
			showMainHelpList();
			break;
	}
});

// ----------------------------------------------------------------------------

function isRunning(resourceName) {
	const resource = findResourceByName(resourceName);
	return resource != null && resource.isStarted;
}

// ----------------------------------------------------------------------------

// Like isRunning(), but also tells the player when the feature is missing
function checkAvailable(resourceName) {
	if (isRunning(resourceName)) {
		return true;
	}

	message("This feature is not available on this server.", COLOUR_YELLOW);
	return false;
}

// ----------------------------------------------------------------------------

function showLines(lines) {
	for (const line of lines) {
		message(line, COLOUR_WHITE);
	}
}

// ----------------------------------------------------------------------------

// Returns the descriptions of keys provided by the running resources
function getKeyList() {
	const keys = [];

	if (isRunning(CONFIG.resources.passenger)) {
		keys.push("[#FFFFFF]G: [#AAAAAA]Enter vehicle as passenger");
	}
	
	if (isRunning(CONFIG.resources.itemspawn)) {
		keys.push("[#FFFFFF]E: [#AAAAAA]Change weapon of the same type with pickup");
	}
	
	if (isRunning(CONFIG.resources.radarzoom)) {
		keys.push("[#FFFFFF]M: [#AAAAAA]Toggle Custom Map");
		keys.push("[#FFFFFF]N: [#AAAAAA]Toggle Custom Map rotation");
		keys.push("[#FFFFFF],: [#AAAAAA]Zoom Out Custom Map");
		keys.push("[#FFFFFF].: [#AAAAAA]Zoom In Custom Map");
	}

	if (isRunning(CONFIG.resources.hudToggle)) {
		keys.push("[#FFFFFF]F7: [#AAAAAA]Toggle HUD");
		keys.push("[#FFFFFF]F8: [#AAAAAA]Toggle Chat");
	}

	if (isRunning(CONFIG.resources.cheatKeys)) {
		keys.push("[#FFFFFF]2: [#AAAAAA]Speed Boost");
		keys.push("[#FFFFFF]3: [#AAAAAA]Stop");
		keys.push("[#FFFFFF]5: [#AAAAAA]Reverse");
		keys.push("[#FFFFFF]6: [#AAAAAA]Fix & Heal");
		keys.push("[#FFFFFF]7: [#AAAAAA]Jump");
	}

	return keys;
}

// ----------------------------------------------------------------------------

function showKeys() {
	const keys = getKeyList();
	message("Keys: " + (keys.length > 0 ? keys.join(" 🔹 ") : "[#AAAAAA]none"), COLOUR_WHITE);
}

// ----------------------------------------------------------------------------

function showSpawnHelp() {
	const isAdmin = localClient.administrator;
	const commands = [];

	if (isAdmin || !CONFIG.respawnAdminOnly) {
		commands.push("/respawn");
	}

	if (isAdmin) {
		commands.push("/addspawn", "/delspawn", "/listspawns");
	}

	if (commands.length == 0) {
		showLines([GREY + "Spawn commands are for admins only."]);
		return;
	}

	showLines([
		GREY + "The following commands can be used for spawns:",
		commands.join(" ")
	]);
}

// ----------------------------------------------------------------------------

function showMainHelpList() {
	message("❓  [#0088FF]HELP [#FFFF00]=================================================", COLOUR_YELLOW);

	const categories = [];

	if (isRunning(CONFIG.resources.sandbox)) {
		categories.push("vehicle", "ped", "player", "other");
	}

	if (getKeyList().length > 0) {
		categories.push("keys");
	}

	const optional = {
		admin: CONFIG.resources.admin,
		code: CONFIG.resources.runcode,
		afk: CONFIG.resources.afk,
		spawn: CONFIG.resources.spawn
	};

	for (const category in optional) {
		if (isRunning(optional[category])) {
			categories.push(category);
		}
	}

	message("Categories: [#FFFFFF]" + categories.join(" 🔹 "), toColour(200, 200, 200, 255));
	message("Use /help <name> for information", toColour(220, 220, 220, 255));
	message("Example: [#FFFFFF]/help vehicle", toColour(200, 200, 200, 255));
}

// ----------------------------------------------------------------------------
