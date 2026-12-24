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

// Configuration (see docs/config.txt)
const titleFontFile = "pricedown.ttf";
const titleFontSize = 22.0;
const textFontName = "Roboto";
const textFontStyle = "Light";
const textFontSize = 18.0;
const listWidthRatio = 5 / 9; // List width as a fraction of the screen width
const rowHeight = 20; // px
const headerHeight = 90; // px reserved above the first row (title, player count, column names)
const bottomMargin = 20; // px kept free below the list
const underlineExtraWidth = 50; // px the header line extends past the list
const pausedOffset = 50; // px between the list and the "PAUSED" label
const scoreboardKey = SDLK_TAB; // GTA games
const scoreboardKeyMafia = SDLK_F5; // Mafia games
let updateGTAIVInfoInterval = 2500; // ms between checks for a changed episode or gamemode (GTA IV only). Only sent when it changed

// ----------------------------------------------------------------------------

// State
let titleFont = null;
let subTitleFont = null;
let listFont = null;
let updateGTAIVInfo = null;
let lastGTAIVEpisode = null;
let lastGTAIVGamemode = null;
let listWidth = Math.round(game.width * listWidthRatio); // Calculated once when the script loads

// ----------------------------------------------------------------------------

bindEventHandler("OnResourceReady", thisResource, function (event, resource) {
	let fontStream = openFile(titleFontFile, false);
	if (fontStream != null) {
		titleFont = lucasFont.createFont(fontStream, titleFontSize);
		fontStream.close();
	}
	// Fall back to the default font so a missing title font does not hide the whole scoreboard
	if (titleFont == null) {
		titleFont = lucasFont.createDefaultFont(titleFontSize, textFontName, textFontStyle);
	}
	subTitleFont = lucasFont.createDefaultFont(textFontSize, textFontName, textFontStyle);
	listFont = lucasFont.createDefaultFont(textFontSize, textFontName, textFontStyle);

	// Only GTA IV shows the episode and gamemode on the scoreboard
	if (game.game == V_GAME_GTA_IV) {
		if (updateGTAIVInfo == null) {
			updateGTAIVInfo = setInterval(function () {
				if (!isConnected || (game.ivEpisode === lastGTAIVEpisode && game.ivGamemode === lastGTAIVGamemode)) {
					return;
				}

				lastGTAIVEpisode = game.ivEpisode;
				lastGTAIVGamemode = game.ivGamemode;
				triggerNetworkEvent("v.ivinfo.", lastGTAIVEpisode, lastGTAIVGamemode);
			}, updateGTAIVInfoInterval);
		}
	}
});

// ----------------------------------------------------------------------------

addEventHandler("OnDrawnHUD", function (event) {
	let key = (game.game < V_GAME_MAFIA_ONE) ? scoreboardKey : scoreboardKeyMafia;
	if (!isKeyDown(key) || titleFont == null || subTitleFont == null || listFont == null) {
		return;
	}

	drawScoreboard();
});

// ----------------------------------------------------------------------------

function drawScoreboard() {
	let clients = getClients();
	let isIV = (game.game == V_GAME_GTA_IV);
	let listColumns = isIV ? ["ID", "Name", "Ping", "Kills", "Deaths", "Episode", "Gamemode"] : ["ID", "Name", "Ping", "Kills", "Deaths"];

	let listLeft = Math.round((game.width - listWidth) / 2);
	let columnWidth = Math.round(listWidth / listColumns.length);

	// Centre the list vertically, but never push the title above the top of the screen
	let start = Math.max(headerHeight, Math.round(game.height / 2) - (Math.floor(clients.length / 2) * rowHeight));
	let maxRows = Math.max(1, Math.floor((game.height - start - bottomMargin) / rowHeight));

	// If not everybody fits, the last row shows the number of hidden players
	let rows = clients;
	let hiddenCount = 0;
	if (clients.length > maxRows) {
		rows = clients.slice(0, Math.max(1, maxRows - 1));
		hiddenCount = clients.length - rows.length;

		// The local player is always visible
		if (!rows.some((client) => client.index == localClient.index)) {
			rows[rows.length - 1] = localClient;
		}
	}

	titleFont.render("PLAYERS", [game.width / 2, start - 85], 0, 0.5, 0.0, titleFont.size, COLOUR_WHITE, false, false, false, true);
	subTitleFont.render(`${clients.length} connected`, [game.width / 2, start - 55], 0, 0.5, 0.0, subTitleFont.size, COLOUR_WHITE, false, false, false, true);

	graphics.drawRectangle(null, [listLeft, start - 5], [listWidth + underlineExtraWidth, 1], COLOUR_WHITE);

	for (let i = 0; i < listColumns.length; i++) {
		drawCell(listColumns[i], listLeft + (columnWidth * i), start - 30, columnWidth, COLOUR_WHITE);
	}

	for (let i = 0; i < rows.length; i++) {
		drawPlayerRow(rows[i], listLeft, start + (i * rowHeight), listWidth, columnWidth, isIV);
	}

	if (hiddenCount > 0) {
		drawCell(`+${hiddenCount} more`, listLeft + columnWidth, start + (rows.length * rowHeight), columnWidth, COLOUR_WHITE);
	}
}

// ----------------------------------------------------------------------------

function drawPlayerRow(client, listLeft, top, listWidth, columnWidth, isIV) {
	let colour = client.getData("v.colour");
	if (colour == null) {
		colour = COLOUR_WHITE;
	}

	let name = client.getData("v.name");
	if (name == null) {
		name = client.name;
	}

	// Ping is not known until the first update from the server arrives
	let ping = client.getData("v.ping");

	// Provided by kill-death-counter, "-" if that resource is not running
	let kills = client.getData("v.kills");
	let deaths = client.getData("v.deaths");

	let columns = [String(client.index), String(name), (ping == null) ? "-" : String(ping), (kills == null) ? "-" : String(kills), (deaths == null) ? "-" : String(deaths)];

	if (isIV) {
		// Not set until the player's client has reported it
		let info = client.getData("v.ivinfo");
		columns.push((info != null && ivEpisodes[info[0]]) || "Unknown");
		columns.push((info != null && ivGamemodes[info[1]]) || "Unknown");
	}

	for (let i = 0; i < columns.length; i++) {
		drawCell(columns[i], listLeft + (columnWidth * i), top, columnWidth, colour);
	}

	if (client.getData("v.afk") == true) {
		drawCell("PAUSED", listLeft + listWidth + pausedOffset, top, columnWidth, colour);
	}
}

// ----------------------------------------------------------------------------

function drawCell(text, left, top, width, colour) {
	// Flags: wordWrap, colourCodes, ignoreColourCodes, shadow
	listFont.render(text, [left, top], width, 0.5, 1.0, listFont.size, colour, false, false, false, true);
}

// ----------------------------------------------------------------------------

let ivEpisodes = [
	"IV",
	"TLAD",
	"TBoGT",
]

// ----------------------------------------------------------------------------

let ivGamemodes = [
	"Deathmatch",
	"Team Deathmatch",
	"Mafiya Work",
	"Team Mafiya Work",
	"Team Car Jack City",
	"Car Jack City",
	"Race",
	"GTA Race",
	"Party Mode",
	"Invalid (9)",
	"Cops n' Crooks",
	"Invalid (11)",
	"Turf War",
	"Deal Breaker",
	"Hangman's NOOSE",
	"Bomb da Base II",
	"Freemode",
	"Chopper v Chopper",
	"Witness Protection",
	"Club Business",
	"Races",
	"Team Deathmatch",
	"Own the City",
	"Lone Wolf Biker",
	"Deathmatch",
	"Instant Play",
	"Deathmatch",
	"Team Deathmatch",
	"Races",
	"GTA Races",
	"Custom (Sandbox)",
];

// ----------------------------------------------------------------------------