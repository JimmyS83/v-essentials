"use strict";

// ----------------------------------------------------------------------------
// Radar (server): sends player positions to clients with the radar ON.
// The client only knows the position of nearby players (they are "streamed"), the server knows everyone's position.
// The send interval is in config.json (players.updateMs).
// ----------------------------------------------------------------------------

const CONFIG_FILE = "config.json";
const DEFAULT_UPDATE_MS = 1000;
const MIN_UPDATE_MS = 100;

let broadcastTimer = null;
let viewers = Object.create(null);   // client name -> true if the radar is on

function loadUpdateInterval() {
    try {
        const text = loadTextFile(CONFIG_FILE);
        if (text) {
            const config = JSON.parse(text);
            const ms = Number(config.players && config.players.updateMs);
            if (ms > 0) {
                return Math.max(MIN_UPDATE_MS, ms);
            }
        }
    } catch (e) {
        console.log("[" + thisResource.name + "] " + CONFIG_FILE + " could not be read (" + e + "), using " + DEFAULT_UPDATE_MS + " ms");
    }
    return DEFAULT_UPDATE_MS;
}

// JSON array [name, player colour, x, y] for each player with a character; coordinates rounded to whole units (enough for radar)
function buildPayload(clients) {
    const list = [];
    for (let i = 0; i < clients.length; i++) {
        const client = clients[i];
        const ped = client.player;
        if (!ped || !ped.position) continue;

        list.push([
            client.name,
            Number(client.getData("v.colour")) || 0,
            Math.round(ped.position.x),
            Math.round(ped.position.y)
        ]);
    }
    return JSON.stringify(list);
}

function broadcastPlayers() {
    const clients = getClients();

    // Cleanup: players who disconnected must not stay in the list (otherwise a new player with the same name would inherit it)
    const connected = Object.create(null);   // no prototype: any player name is a safe key
    for (let i = 0; i < clients.length; i++) {
        connected[clients[i].name] = true;
    }
    for (const name in viewers) {
        if (!connected[name]) {
            delete viewers[name];
        }
    }

    let payload = null;
    for (let i = 0; i < clients.length; i++) {
        if (!viewers[clients[i].name]) continue;

        if (payload === null) {
            payload = buildPayload(clients);   // built at most once per tick and only when there is someone to send to
        }
        triggerNetworkEvent("radar.players", clients[i], payload);
    }
}

// Client reports that the radar was turned on / off
addNetworkHandler("radar.visible", function(client, visible) {
    if (visible) {
        viewers[client.name] = true;
        // First data right away so the player doesn't have to wait for the next tick
        triggerNetworkEvent("radar.players", client, buildPayload(getClients()));
    } else {
        delete viewers[client.name];
    }
});

bindEventHandler("OnResourceStart", thisResource, function(event, resource) {
    const interval = loadUpdateInterval();
    console.log("[" + thisResource.name + "] sending player positions to radar users every " + interval + " ms");
    broadcastTimer = setInterval(broadcastPlayers, interval);
});

bindEventHandler("OnResourceStop", thisResource, function(event, resource) {
    if (broadcastTimer !== null) {
        clearInterval(broadcastTimer);
        broadcastTimer = null;
    }
    viewers = Object.create(null);
});