"use strict";

// ----------------------------------------------------------------------------
// Settings (described in docs/config.txt)

let welcomeMessageColour = toColour(144, 255, 96, 255);
let geoipDatabaseFile = "geoip-country.mmdb";

// ----------------------------------------------------------------------------

// Indexed by the disconnect type passed to OnPlayerQuit
let disconnectReasons = [
	"Lost Connection",
	"Disconnected",
	"Unsupported Client",
	"Wrong Game",
	"Incorrect Password",
	"Unsupported Executable",
	"Disconnected",
	"Banned",
	"Failed",
	"Invalid Name",
	"Crashed"
];

// ----------------------------------------------------------------------------

// Indexed by server.game
let gameAnnounceColour = [
	COLOUR_BLACK,
	COLOUR_SILVER,
	COLOUR_AQUA,
	COLOUR_ORANGE,
	COLOUR_ORANGE,
	COLOUR_SILVER,
	COLOUR_SILVER,
	COLOUR_BLACK,
	COLOUR_BLACK,
	COLOUR_BLACK,
	COLOUR_RED,
	COLOUR_RED,
	COLOUR_RED,
	COLOUR_RED,
];

// ----------------------------------------------------------------------------

addEventHandler("OnPlayerJoined", function (event, client) {
	client.setData("connectTime", Date.now());
	messageClient(`Welcome to ${server.name}!`, client, welcomeMessageColour);
	messageClient(`Use /help for commands and info`, client, COLOUR_YELLOW);

	let messageText = `👋 [#0099FF]${getSafeName(client)} [#FFFFFF]has joined the game`;
	let countryName = getCountryName(client.ip);
	if (countryName != null) {
		messageText += ` from ${countryName}`;
	}

	message(messageText, getAnnounceColour());
});

// ----------------------------------------------------------------------------

addEventHandler("OnPlayerQuit", function (event, client, reason) {
	let reasonText = disconnectReasons[reason] || "Unknown";
	message(`👋 [#0099FF]${getSafeName(client)} [#FFFFFF]left the game [#999999](${reasonText})`, getAnnounceColour());
});

// ----------------------------------------------------------------------------

// Removes chat colour codes from the player name, so it cannot recolour or fake messages
function getSafeName(client) {
	let name = String(client.name);
	let previousName;
	// Repeat, because removing one code can join the surrounding characters into a new one
	do {
		previousName = name;
		name = name.replace(/\[#[0-9A-Fa-f]{6}\]/g, "");
	} while (name != previousName);
	return name;
}

// ----------------------------------------------------------------------------

// Returns null if the GeoIP module is not loaded or the country cannot be resolved
function getCountryName(ip) {
	if (typeof module.geoip == "undefined") {
		return null;
	}

	try {
		let countryName = module.geoip.getCountryName(geoipDatabaseFile, ip);
		return (countryName && countryName != "Unknown") ? countryName : null;
	} catch (error) {
		// A GeoIP failure must not suppress the join message
		console.log(`[v-joinquit] GeoIP lookup failed: ${error}`);
		return null;
	}
}

// ----------------------------------------------------------------------------

function getAnnounceColour() {
	let colour = gameAnnounceColour[server.game];
	return (typeof colour != "undefined") ? colour : COLOUR_SILVER;
}

// ----------------------------------------------------------------------------
