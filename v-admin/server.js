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
let configFileName = "config.json"; // Local config file (gitignored, not committed). Missing values are filled in with defaults
let logMessagePrefix = `[${thisResource.name}]`;

let pendingScriptRequests = new Map(); // target client index -> client who asked

// ----------------------------------------------------------------------------

bindEventHandler("onResourceStart", thisResource, (event, resource) => {
	loadConfig();
	server.unbanAllIPs();
	applyBansToServer();
	applyAdminPermissions();
	collectAllGarbage();
});

// ----------------------------------------------------------------------------

bindEventHandler("onResourceStop", thisResource, (event, resource) => {
	server.unbanAllIPs();
	saveConfig();
	removeBansFromServer();
	collectAllGarbage();

	getClients().forEach((client) => {
		client.removeData("v.admin"); // Remove admin data from all players
	});
});

// ----------------------------------------------------------------------------

addEventHandler("onPlayerJoin", (event, client) => {
});

// ----------------------------------------------------------------------------

addEventHandler("onPlayerJoined", (event, client) => {
	if (typeof gta != "undefined") {
		sendClientBlockedScripts(client);
	}

	triggerNetworkEvent("v.admin.token", client, scriptConfig.serverToken);
});

// ----------------------------------------------------------------------------

addCommandHandler("kick", (command, params, client) => {
	if(params == "") {
		messageClient(`Usage: /kick <name/id>`, client, COLOUR_YELLOW);
		return false;
	}

	let targetClient = getClientFromParams(params);

	if (targetClient == null) {
		messageAdmins(`${client.name} tried to kick ${params} but failed because no player is connected with that name.`);
		return false;
	}

	if (getPlayerAdminLevel(client) < getLevelForCommand(command)) {
		messageAdmins(`${client.name} tried to kick ${targetClient.name} but failed because they aren't high enough level.`);
		return false;
	}

	if (targetClient.index == client.index) {
		messageAdmins(`${client.name} tried to kick ${targetClient.name} but failed because they tried to kick themselves.`);
		return false;
	}

	messageAdmins(`${targetClient.name} has been kicked!`);
	targetClient.disconnect();
});

// ----------------------------------------------------------------------------

addCommandHandler("scripts", (command, params, client) => {
	if (typeof gta == "undefined") {
		messageClient(`This command is only available on GTA Connected`, client, errorMessageColour);
		return false;
	}

	if(params == "") {
		messageClient(`Usage: /scripts <name/id>`, client, COLOUR_YELLOW);
		return false;
	}

	let targetClient = getClientFromParams(params);

	if (targetClient == null) {
		messageAdmins(`${client.name} tried to running scripts for '${params}' but failed because no player is connected with that name/ID.`);
		return false;
	}

	if (getPlayerAdminLevel(client) < getLevelForCommand(command)) {
		messageAdmins(`${client.name} tried to get running scripts for ${targetClient.name} but failed because they aren't high enough level.`);
		return false;
	}

	pendingScriptRequests.set(targetClient.index, client);
	requestGameScripts(targetClient);
});

// ----------------------------------------------------------------------------

addCommandHandler("ban", (command, params, client) => {
	if(params == "") {
		messageClient(`Usage: /ban <name/id> <reason>`, client, COLOUR_YELLOW);
		return false;
	}

	// names may contain spaces: try the longest exact name match first
	let splitParams = params.trim().split(" ");
	let nameWords = 1;
	for (let i = splitParams.length; i > 0; i--) {
		let candidate = splitParams.slice(0, i).join(" ").toLowerCase();
		if (getClients().some((c) => c.name.toLowerCase() == candidate)) {
			nameWords = i;
			break;
		}
	}
	let reasonParams = splitParams.slice(nameWords).join(" ");
	let targetClient = getClientFromParams(splitParams.slice(0, nameWords).join(" "));

	if (targetClient == null) {
		messageAdmins(`${client.name} tried to ban '${params}' but failed because no player is connected with that name/ID.`);
		return false;
	}

	if (getPlayerAdminLevel(client) < getLevelForCommand(command)) {
		messageAdmins(`${client.name} tried to ban ${targetClient.name} but failed because they aren't high enough level.`);
		return false;
	}

	if (targetClient.index == client.index) {
		messageAdmins(`${client.name} tried to ban themselves.`);
		return false;
	}

	scriptConfig.bans.push({ name: targetClient.name, ip: targetClient.ip, admin: client.name, reason: reasonParams, timeStamp: new Date().toLocaleDateString('en-GB') });
	saveConfig();
	messageAdmins(`${targetClient.name}[${targetClient.index}] (IP: ${targetClient.ip}) has been banned by ${client.name}!`);
	server.banIP(targetClient.ip, 0);
	targetClient.disconnect();
});

// ----------------------------------------------------------------------------

addCommandHandler("unban", (command, params, client) => {
	if(params == "") {
		messageClient(`Usage: /unban <name/id>`, client, COLOUR_YELLOW);
		return false;
	}

	if (getPlayerAdminLevel(client) < getLevelForCommand(command)) {
		messageAdmins(`${client.name} tried to unban '${params}' but failed because they aren't high enough level.`);
		return false;
	}

	let search = params.trim().toLowerCase();
	let matches = (ban) => ban.ip == search || ban.name.toLowerCase().indexOf(search) != -1;
	let removedBans = scriptConfig.bans.filter(matches);
	scriptConfig.bans = scriptConfig.bans.filter((ban) => !matches(ban));
	removedBans.forEach((ban) => server.unbanIP(ban.ip));

	saveConfig();
	if (removedBans.length == 1) {
		messageAdmins(`${removedBans[0].name} (IP: ${removedBans[0].ip}) has been unbanned by ${client.name}!`);
	} else {
		messageAdmins(`${removedBans.length} bans matching '${params}' removed by ${client.name}!`);
	}
});

// ----------------------------------------------------------------------------

addCommandHandler("a", (command, params, client) => {
	if(params == "") {
		messageClient(`Usage: /a <message>`, client, COLOUR_YELLOW);
		return false;
	}

	if (getPlayerAdminLevel(client) >= getLevelForCommand(command)) {
		messageAdmins(`${client.name}: ${params}`);
	}
});

// ----------------------------------------------------------------------------

addCommandHandler("announce", (command, params, client) => {
	if(params == "") {
		messageClient(`Usage: /announce <message>`, client, COLOUR_YELLOW);
		return false;
	}

	if (getPlayerAdminLevel(client) < getLevelForCommand(command)) {
		messageAdmins(`${client.name} tried to use announce but failed because they aren't high enough level.`);
		return false;
	}

	messageAnnounce(params);
});

// ----------------------------------------------------------------------------

addCommandHandler("blockscript", (command, params, client) => {
	if (typeof gta == "undefined") {
		messageClient(`This command is only available on GTA Connected`, client, errorMessageColour);
		return false;
	}

	if(params == "") {
		messageClient(`Usage: /blockscript <script name>`, client, COLOUR_YELLOW);
		return false;
	}

	if (getPlayerAdminLevel(client) < getLevelForCommand(command)) {
		messageAdmins(`${client.name} tried to block game script '${params}' but failed because they aren't high enough level.`);
		return false;
	}

	addBlockedScript(params);
});

// ----------------------------------------------------------------------------

addCommandHandler("makeadmin", (command, params, client) => {
	if(params == "") {
		messageClient(`Usage: /makeadmin <id/name> <level>`, client, COLOUR_YELLOW);
		return false;
	}

	let splitParams = params.split(" ");

	if(splitParams.length < 2) {
		messageClient(`Usage: /makeadmin <name/id> <level>`, client, COLOUR_YELLOW);
		messageClient(`Use level 0 to remove admin. Command levels can be customized in config.json.`, client, COLOUR_AQUA);
		return false;
	}

	let targetClient = getClientFromParams(splitParams.slice(0, -1).join(" "));
	let level = Number(splitParams.slice(-1)[0]);

	if (targetClient == null) {
		messageAdmins(`${client.name} tried to change admin status for '${params}' but failed because no player is connected with that name/ID.`);
		return false;
	}

	if (getPlayerAdminLevel(client) < getLevelForCommand(command)) {
		messageAdmins(`${client.name} tried to change admin status for ${targetClient.name} but failed because they don't have the required level (${scriptConfig.commandLevels[command.toLowerCase()]}).`);
		return false;
	}

	if (!Number.isInteger(level) || level < 0) {
		messageClient(`Level must be a whole number (0 = remove admin).`, client, COLOUR_YELLOW);
		return false;
	}

	if (level > getPlayerAdminLevel(client)) {
		messageAdmins(`${client.name} tried to change admin status for ${targetClient.name} but failed because they tried to set a higher level (${level}) than their own (${getPlayerAdminLevel(client)}).`);
		return false;
	}

	let entry = findAdminByName(targetClient.name);

	if (level > 0) {
		if (entry) {
			entry.level = level;
			entry.addedBy = client.name;
			entry.ip = targetClient.ip;
			messageAdmins(`${client.name} changed ${targetClient.name}'s admin level to ${level}!`);
		} else {
			entry = { ip: targetClient.ip, name: targetClient.name, level: level, token: generateRandomString(128), addedBy: client.name };
			scriptConfig.admins.push(entry);
			messageAdmins(`${client.name} made ${targetClient.name} a level ${level} admin!`);
		}
		targetClient.setData("v.admin", level, true);
		targetClient.administrator = level >= scriptConfig.levelToUseBuiltInCommands;
		triggerNetworkEvent("v.admin.token.save", targetClient, entry.token, scriptConfig.serverToken);
	} else {
		scriptConfig.admins = scriptConfig.admins.filter((admin) => admin !== entry);
		targetClient.removeData("v.admin");
		targetClient.administrator = false;
		messageAdmins(`${client.name} removed ${targetClient.name} from admin!`);
	}

	saveConfig();

});

// ----------------------------------------------------------------------------

addCommandHandler("trainers", (command, params, client) => {
	if (server.game != V_GAME_GTA_IV) {
		messageClient(`This command is only available on GTA IV`, client, errorMessageColour);
		return false;
	}

	if(params == "") {
		messageClient(`Usage: /trainers <id/name>`, client, COLOUR_YELLOW);
		return false;
	}

	let targetClient = getClientFromParams(params);

	if (targetClient == null) {
		messageAdmins(`${client.name} tried to change trainer state for '${params}' but failed because no player is connected with that name/ID.`);
		return false;
	}

	if (getPlayerAdminLevel(client) < getLevelForCommand(command)) {
		messageAdmins(`${client.name} tried to change trainer state for ${targetClient.name} but failed because they don't have the required level (${scriptConfig.commandLevels[command.toLowerCase()]}).`);
		return false;
	}

	targetClient.trainers = !targetClient.trainers;
	messageAdmins(`${client.name} ${(targetClient.trainers) ? "enabled" : "disabled"} trainers for ${targetClient.name}`);

	if (targetClient.trainers == true) {
		let token = generateRandomString(128);
		if (isAdminName(targetClient.name)) {
			token = getTokenFromName(targetClient.name);
		}

		scriptConfig.trainers.push({ ip: targetClient.ip, name: targetClient.name, token: token, addedBy: client.name });
		triggerNetworkEvent("v.admin.token.save", targetClient, token, scriptConfig.serverToken);
	} else {
		scriptConfig.trainers = scriptConfig.trainers.filter(trainers => trainers.ip != targetClient.ip);
	}

	saveConfig();
});

// ----------------------------------------------------------------------------

addCommandHandler("ip", (command, params, client) => {
	if(params == "") {
		messageClient(`Usage: /ip <id/name>`, client, COLOUR_YELLOW);
		return false;
	}

	let targetClient = getClientFromParams(params);

	if (getPlayerAdminLevel(client) < getLevelForCommand(command)) {
		messageAdmins(`${client.name} tried to get IP address for '${params}' but failed because they aren't high enough admin.`);
		return false;
	}

	if (targetClient == null) {
		messageAdmins(`${client.name} tried to get IP address for '${params}' but failed because no player is connected with that name/ID.`);
		return false;
	}

	messageAdmin(`${targetClient.name}'s IP is ${targetClient.ip}`, client, COLOUR_YELLOW);
});

// ----------------------------------------------------------------------------

addCommandHandler("geoip", (command, params, client) => {
	if(params == "") {
		messageClient(`Usage: /geoip <id/name>`, client, COLOUR_YELLOW);
		return false;
	}

	let targetClient = getClientFromParams(params);

	if (getPlayerAdminLevel(client) < getLevelForCommand(command)) {
		messageAdmins(`${client.name} tried to get GeoIP (location) information for '${params}' but failed because they aren't high enough admin.`);
		return false;
	}

	if (targetClient == null) {
		messageAdmins(`${client.name} tried to get GeoIP (location) information for '${params}' but failed because no player is connected with that name/ID.`);
		return false;
	}

	if (isPrivateIP(targetClient.ip)) {
		messageAdmins(`${client.name} tried to get GeoIP (location) information for ${targetClient.name} but failed because the IP address is a localhost or LAN IP`);
		return false;
	}

	let countryName = "Unknown";
	let subDivisionName = "Unknown";
	let cityName = "Unknown";

	try {
		countryName = module.geoip.getCountryName(scriptConfig.geoip.countryFile, targetClient);
		subDivisionName = module.geoip.getSubdivisionName(scriptConfig.geoip.subDivisionFile, targetClient);
		cityName = module.geoip.getCityName(scriptConfig.geoip.cityFile, targetClient);

		messageAdmin(`${targetClient.name}'s location is ${cityName}, ${subDivisionName}, ${countryName}`, client, COLOUR_YELLOW);
	} catch (err) {
		messageAdmin(`There was an error getting the geoip information for ${targetClient.name}`, client, errorMessageColour);
	}
});

// ----------------------------------------------------------------------------

addCommandHandler("reloadadmins", (command, params, client) => {
	if (getPlayerAdminLevel(client) >= getLevelForCommand(command)) {
		loadConfig();
		applyAdminPermissions();
	}
});

// ----------------------------------------------------------------------------

addCommandHandler("reloadbans", (command, params, client) => {
	if (getPlayerAdminLevel(client) >= getLevelForCommand(command)) {
		removeBansFromServer(); // before reload, so bans deleted from the file get lifted
		loadConfig();
		applyBansToServer();
	}
});

// ----------------------------------------------------------------------------

function messageAdmins(messageText) {
	getClients().forEach((client) => {
		if (getPlayerAdminLevel(client) > 0) {
			messageClient(`[ADMIN] [#FFFFFF]${messageText}`, client, COLOUR_ORANGE);
		}
	});

	console.warn(`[ADMIN] [#FFFFFF]${messageText}`);
}

// ----------------------------------------------------------------------------

function messageAnnounce(messageText) {
	triggerNetworkEvent("smallGameMessage", null, messageText, COLOUR_ORANGE, 5000);
}

// ----------------------------------------------------------------------------

function messageAdmin(messageText, client, colour) {
	if (client.console) {
		console.warn(`[ADMIN] ${messageText}`);
	} else {
		messageClient(`[ADMIN] [#FFFFFF]${messageText}`, client, colour);
		triggerNetworkEvent("receiveConsoleMessage", client, `[ADMIN] ${messageText}`);
	}
}

// ----------------------------------------------------------------------------

function getClientFromParams(params) {
	params = String(params).trim();
	if (params == "") {
		return null;
	}

	let clients = getClients();

	// Exact ID first, so "1" doesn't partial-match a name containing "1"
	if (/^\d+$/.test(params)) {
		let byId = clients.find((client) => client.index == Number(params));
		if (byId) {
			return byId;
		}
	}

	let lowerParams = params.toLowerCase();
	let exact = clients.find((client) => client.name.toLowerCase() == lowerParams);
	if (exact) {
		return exact;
	}
	// accept a partial match only if it is unambiguous
	let partial = clients.filter((client) => client.ip == params || client.name.toLowerCase().indexOf(lowerParams) != -1);
	return partial.length == 1 ? partial[0] : null;
}

// ----------------------------------------------------------------------------

function saveConfig() {
	if (scriptConfig == null) {
		return false;
	}

	let configText = JSON.stringify(scriptConfig, null, '\t');
	if (!configText) {
		logInfo(`Config file could not be stringified`);
		return false;
	}

	logInfo(`Config file stringified successfully`);
	saveTextFile(configFileName, configText);
	logInfo(`Config file saved successfully`);
}

// ----------------------------------------------------------------------------

function logInfo(messageText) {
	console.log(logMessagePrefix.trim() + " " + messageText);
}

// ----------------------------------------------------------------------------

function logWarn(messageText) {
	console.warn(logMessagePrefix.trim() + " " + messageText);
}

// ----------------------------------------------------------------------------

function logError(messageText) {
	console.error(logMessagePrefix.trim() + " " + messageText);
}

// ----------------------------------------------------------------------------

let errorMessageColour = toColour(237, 67, 55, 255);

// ----------------------------------------------------------------------------

function loadConfig() {
	let configFile = loadTextFile(configFileName);
	let parsed = null;

	if (configFile != null && configFile != "") {
		try {
			parsed = JSON.parse(configFile.replace(/^\uFEFF/, ""));
		} catch (err) {
			logError(`config.json is invalid: ${err.message}`);
		}

		if (parsed == null) {
			saveTextFile("config.corrupted.json", configFile);
			logWarn("A copy was saved as config.corrupted.json");
			if (scriptConfig != null) {
				return; // on reload, keep the running configuration
			}
		}
	}

	scriptConfig = parsed || {};
	fixMissingConfigStuff(parsed != null);
}

// ----------------------------------------------------------------------------

function isAdminIP(ip) {
	return scriptConfig.admins.some((admin) => admin.ip === ip);
}

// ----------------------------------------------------------------------------

function isAdminName(name) {
	return scriptConfig.admins.some((admin) => admin.name.toLowerCase().trim() === name.toLowerCase().trim());
}

// ----------------------------------------------------------------------------

function isAdminToken(token) {
	return scriptConfig.admins.some((admin) => admin.token.toLowerCase().trim() === token.toLowerCase().trim());
}

// ----------------------------------------------------------------------------

function applyBansToServer() {
	removeBansFromServer();
	scriptConfig.bans.forEach((ban) => {
		server.banIP(ban.ip, 0);
	});
}

// ----------------------------------------------------------------------------

function removeBansFromServer() {
	scriptConfig.bans.forEach((ban) => {
		server.unbanIP(ban.ip);
	});
}

// ----------------------------------------------------------------------------

function applyAdminPermissions() {
	getClients().forEach((client) => {
		client.setData("v.admin", 0, true); // Reset admin level
		client.administrator = false;

		if (typeof client.trainers != "undefined") {
			client.trainers = areTrainersEnabledForEverybody();
		}
	});

	triggerNetworkEvent("v.admin.token", null, scriptConfig.serverToken);
}

// ----------------------------------------------------------------------------

function requestGameScripts(targetClient) {
	triggerNetworkEvent("requestGameScripts", targetClient);
}

// ----------------------------------------------------------------------------

addNetworkHandler("receiveGameScripts", function (fromClient, gameScripts) {
	let requester = pendingScriptRequests.get(fromClient.index);
	if (!requester || !Array.isArray(gameScripts)) {
		return false; // unsolicited or malformed reply
	}
	pendingScriptRequests.delete(fromClient.index);

	if (requester.console) {
		console.log(`${fromClient.name}'s game scripts: ${gameScripts.join(", ")}`);
	} else {
		messageClient(`${fromClient.name}'s game scripts: [#FFFF00]${gameScripts.join("[#CCCC00], [#FFFF00]")}`, requester, COLOUR_AQUA);
	}
});

// ----------------------------------------------------------------------------

function addBlockedScript(scriptName) {
	let list = scriptConfig.blockedScripts[server.game] || (scriptConfig.blockedScripts[server.game] = []);
	if (!list.includes(scriptName)) {
		list.push(scriptName);
		saveConfig();
	}
	sendClientBlockedScripts(null);
}

// ----------------------------------------------------------------------------

function sendClientBlockedScripts(client) {
	triggerNetworkEvent("receiveBlockedScripts", client, scriptConfig.blockedScripts[server.game] || []);
}

// ----------------------------------------------------------------------------

function fixMissingConfigStuff(checkOldConfig = true) {
	let oldConfig = "";

	if(checkOldConfig) {
		oldConfig = JSON.stringify(scriptConfig, null, '\t');
	}

	if (typeof scriptConfig.serverToken == "undefined") {
		scriptConfig.serverToken = generateRandomString(32);
	}

	// fill in missing levels, otherwise anyone could use the command
	scriptConfig.commandLevels = Object.assign({
		"kick": 1, "scripts": 1, "ban": 1, "unban": 1, "a": 1, "announce": 1, "blockscript": 1,
		"makeadmin": 2, "trainers": 1, "ip": 1, "geoip": 1, "reloadadmins": 1, "reloadbans": 1
	}, scriptConfig.commandLevels);

	if (!Array.isArray(scriptConfig.autoAdminNetworks)) {
		scriptConfig.autoAdminNetworks = ["127.", "10.", "192.168."];
	}

	if (typeof scriptConfig.geoip == "undefined") {
		scriptConfig.geoip = {
			countryFile: "geoip/GeoLite2-Country.mmdb",
			subDivisionFile: "geoip/GeoLite2-City.mmdb",
			cityFile: "geoip/GeoLite2-City.mmdb"
		};
	}

	if (typeof scriptConfig.blockedScripts == "undefined") {
		scriptConfig.blockedScripts = Array.from({ length: 10 }, () => []);
	}

	if (typeof scriptConfig.admins == "undefined") {
		scriptConfig.admins = [];
	}

	if (typeof scriptConfig.bans == "undefined") {
		scriptConfig.bans = [];
	}

	if (typeof scriptConfig.trainers == "undefined") {
		scriptConfig.trainers = [];
	}

	scriptConfig.admins = scriptConfig.admins.filter((admin) => {
		if (typeof admin.token == "undefined") {
			logWarn(`Removed admin '${admin.name}' because it was missing a token.`);
			return false;
		}

		if (typeof admin.level == "undefined") {
			logWarn(`Setting admin '${admin.name}' level to 1 because it was missing a level.`);
			admin.level = 1;
		}
		return true;
	});

	if (typeof scriptConfig.levelToUseBuiltInCommands == "undefined") {
		// Set default to the highest in existing command levels
		scriptConfig.levelToUseBuiltInCommands = Math.max(...Object.values(scriptConfig.commandLevels));
	}

	let newConfig = JSON.stringify(scriptConfig, null, '\t');
	if ((oldConfig != newConfig) || !checkOldConfig) {
		console.log("[V.ADMIN] Fixed missing config stuff");
		saveConfig();
	}
}

// ----------------------------------------------------------------------------

function generateRandomString(length, characters = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789") {
	var result = '';
	var charactersLength = characters.length;
	for (var i = 0; i < length; i++) {
		result += characters.charAt(Math.floor(Math.random() * charactersLength));
	}
	return result;
}

// ----------------------------------------------------------------------------

function findAdminByName(name) {
	let wanted = name.toLowerCase().trim();
	return scriptConfig.admins.find((admin) => admin.name.toLowerCase().trim() === wanted);
}

function getTokenFromName(name) {
	const matchedAdmin = findAdminByName(name);
	return matchedAdmin ? matchedAdmin.token : null;
}

// ----------------------------------------------------------------------------

function getTokenFromIP(ip) {
	const matchedAdmin = scriptConfig.admins.find((admin) => admin.ip == ip);
	return matchedAdmin ? matchedAdmin.token : false;
}

// ----------------------------------------------------------------------------

addNetworkHandler("v.admin.token", function (fromClient, token) {
	let tokenValid = false;

	if (typeof fromClient.trainers != "undefined") {
		const matchedTrainers = scriptConfig.trainers.find((t) => t.token === token);
		fromClient.trainers = matchedTrainers ? true : areTrainersEnabledForEverybody();
	}

	if(isLanIP(fromClient.ip)) {
		messageAdmins(`${fromClient.name} is connecting from a trusted address and has full admin permissions!`);
		fromClient.setData("v.admin", 9999999, true);
		fromClient.administrator = true;
		return true;
	}

	const matchedAdmin = scriptConfig.admins.find((admin) => admin.token === token);

	if (isAdminName(fromClient.name)) {
		if (getTokenFromName(fromClient.name) !== token) {
			messageAdmins(`${fromClient.name} was kicked from the server because they have an admin's name but invalid token.`);
			messageAdmins(`Either it's somebody trying to impersonate an admin, or it's a legit admin using a new/different computer.`);
			fromClient.disconnect();
			return false;
		}
	}

	if (matchedAdmin) {
		fromClient.setData("v.admin", matchedAdmin.level, true);
		if(matchedAdmin.level >= scriptConfig.levelToUseBuiltInCommands) {
			fromClient.administrator = true;
		}

		tokenValid = true;
	} else {
		fromClient.setData("v.admin", 0, true);
	}

	if (tokenValid) {
		messageAdmins(`${fromClient.name} passed the token check and was given admin permissions!`);

		if (matchedAdmin.ip != fromClient.ip) {
			logWarn(`Admin ${fromClient.name} has a different IP address (${fromClient.ip}) than the one in config.json (${matchedAdmin.ip}). Updating config ...`);
			matchedAdmin.ip = fromClient.ip; // Update the IP address in the config
			saveConfig();
		}
	}
});

// ----------------------------------------------------------------------------

function areTrainersEnabledForEverybody() {
	if (server.getCVar("trainers") == null) {
		return false;
	} else {
		return !!Number(server.getCVar("trainers")) == true;
	}
}

// ----------------------------------------------------------------------------

function getLevelForCommand(command) {
	if (typeof scriptConfig.commandLevels[command.toLowerCase()] == "undefined") {
		logWarn(`Command level for '${command}' is not defined in config.json`);
		return 0;
	}

	return scriptConfig.commandLevels[command.toLowerCase()];
}

// ----------------------------------------------------------------------------

function getPlayerAdminLevel(client) {
	if (client.console == true) {
		return 99999999;
	}

	if (client.getData("v.admin") == null) {
		return 0;
	}

	return client.getData("v.admin");
}

// ----------------------------------------------------------------------------

function isPrivateIP(ip) {
	return /^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip);
}

// who gets full admin automatically (config: autoAdminNetworks)
function isLanIP(ip) {
	return scriptConfig.autoAdminNetworks.some((prefix) => ip.startsWith(prefix));
}

// ----------------------------------------------------------------------------
