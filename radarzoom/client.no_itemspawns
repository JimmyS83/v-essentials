"use strict";

// ============================================================================
// Custom radar for GTA Vice City (GTA Connected)
// Settings are in config.json (value descriptions in docs/config.txt). The config is read only after
// all resource files are downloaded (OnResourceReady), so the current version is always used.
// Positions of other players are sent by the server (server.js), because the client only knows
// the position of nearby players.
// ============================================================================

const CONFIG_FILE = "config.json";

// Fallback values for keys missing from config.json
const DEFAULT_CONFIG = {
    keys: { toggle: "m", zoomIn: "EQUALS", zoomOut: "MINUS", rotate: "r", logPosition: "k" },
    radar: { width: 300, height: 300, marginX: 24, marginY: 24, gridStep: 250.0, zoomLevels: [120.0, 250.0, 500.0, 900.0], defaultZoomIndex: 1, cameraYawSign: 1, visibleByDefault: false, rotateByDefault: false },
    blips: { scale: 1.0, self: 6, player: 6, edgeMarker: 12, edgeShape: "arrow", arrowFile: "radar_arrow.png", borderWidth: 1.5 },
    show: { playerNames: true, maxPlayerLabels: 6, gridWhenNorth: true },
    players: { updateMs: 1000, smoothing: true },
    label: { fontFamily: "Roboto", fontStyle: "Light", fontSize: 12.0, shadow: true },
    map: {
        enabled: true, imageFile: "radar_map.png", alpha: 200,
        worldXMin: -2000.0, worldXMax: 2000.0, worldYMin: -2000.0, worldYMax: 2000.0
    }
};

// ----------------------------------------------------------------------------
// Configuration
// ----------------------------------------------------------------------------

function isPlainObject(value) {
    return value !== null && typeof value === "object" && !Array.isArray(value);
}

// Merges user config with default (objects are merged, arrays and values are overwritten)
function deepMerge(base, extra) {
    const result = {};
    for (const key in base) {
        result[key] = base[key];
    }
    for (const key in extra) {
        if (key.charAt(0) === "_") continue;   // keys starting with "_" are comments
        result[key] = (isPlainObject(base[key]) && isPlainObject(extra[key])) ? deepMerge(base[key], extra[key]) : extra[key];
    }
    return result;
}

function loadConfig() {
    try {
        const text = loadTextFile(CONFIG_FILE);
        if (text) {
            return deepMerge(DEFAULT_CONFIG, JSON.parse(text));
        }
        console.log("[CustomRadar] " + CONFIG_FILE + " is empty or missing, using default settings");
    } catch (e) {
        console.log("[CustomRadar] " + CONFIG_FILE + " could not be loaded (" + e + "), using default settings");
    }
    return DEFAULT_CONFIG;
}

// Replaces values that would freeze or break drawing: gridStep <= 0 makes the grid loop endless,
// an empty or non-positive zoom level gives an invalid range.
function sanitizeConfig(config) {
    const radar = Object.assign({}, config.radar);   // copy, DEFAULT_CONFIG must stay untouched
    const levels = Array.isArray(radar.zoomLevels) ? radar.zoomLevels.map(Number).filter(function(v) { return v > 0 && isFinite(v); }) : [];
    radar.zoomLevels = levels.length > 0 ? levels : DEFAULT_CONFIG.radar.zoomLevels;
    radar.gridStep = Number(radar.gridStep) > 0 ? Number(radar.gridStep) : DEFAULT_CONFIG.radar.gridStep;
    return Object.assign({}, config, { radar: radar });
}

// Key name from config ("m", "EQUALS", "F5", ...) to SDLK_* constant
function resolveKey(name, fallbackName) {
    const candidates = [name, fallbackName];
    for (let i = 0; i < candidates.length; i++) {
        const n = candidates[i];
        if (typeof n === "string" && /^[A-Za-z0-9_]+$/.test(n)) {
            try {
                const value = (new Function("return typeof SDLK_" + n + " !== 'undefined' ? SDLK_" + n + " : null;"))();
                if (value !== null) return value;
            } catch (e) {
            }
        }
        if (i === 0) {
            console.log("[CustomRadar] unknown key name in config: " + name + ", using default " + fallbackName);
        }
    }
    return null;
}

// ----------------------------------------------------------------------------
// State
// ----------------------------------------------------------------------------

let CFG = DEFAULT_CONFIG;
let configReady = false;
let colours = null;

let zoomIndex = 1;
let customRadarVisible = false;
let rotateWithCamera = false;
let drawFailed = false;
let mapFailed = false;
let circularRadar = false;          // set every frame: rotation mode with map, edge markers stick to a circle

let labelFont = null;
let mapImage = null;
let arrowImage = null;
let arrowFailed = false;

let labelSizeCache = Object.create(null);   // no prototype: names like "constructor" are safe keys
let labelSizeCacheCount = 0;
const byDistance = function(a, b) { return a.d2 - b.d2; };
const labelledPlayers = [];
const playerTarget = { x: 0, y: 0 };   // estimated player position is computed here every frame
let selfColour = 0;                 // colour of the local player (v.colour), read only on change, not every frame
let otherPlayers = [];              // from the last packet from the server: { name, colour, x, y, vx, vy, t }
let lastPacketTime = 0;
let packetInterval = 1000;          // estimated interval between packets from the server (ms)
const MIN_SAMPLE_MS = 50;           // shorter gaps between packets are not used for estimates

// ----------------------------------------------------------------------------
// Helper functions
// ----------------------------------------------------------------------------

function makeColour(r, g, b, a) {
    if (typeof toColour === "function") {
        return toColour(r, g, b, a);
    }
    return ((a & 0xff) << 24) | ((r & 0xff) << 16) | ((g & 0xff) << 8) | (b & 0xff);
}

function makeVec2(x, y) {
    if (typeof Vec2 === "function") {
        return new Vec2(x, y);
    }
    return { x: x, y: y };
}

function clamp(value, min, max) {
    return value < min ? min : (value > max ? max : value);
}

function drawRect(x, y, w, h, colour) {
    graphics.drawRectangle(null, makeVec2(x, y), makeVec2(w, h), colour, colour, colour, colour);
}

// Draws a square with a black border (variant 1: the border is added on top, the outer size grows).
function drawBlipDot(x, y, size, colour) {
    const border = CFG.blips.borderWidth * CFG.blips.scale;
    const outer = size + border * 2;
    drawRect(x - outer / 2, y - outer / 2, outer, outer, colours.blipBorder);
    drawRect(x - size / 2, y - size / 2, size, size, colour);
}

// Draws an image (or its crop) rotated by phi (clockwise, in radians) around point (pivotX, pivotY) on screen.
// The rectangle is given in unrotated position (left, top, w, h). With center = (0,0) the engine rotates around
// the top-left corner, so the position is precomputed so the rectangle ends up where it should after rotation.
function drawImageRotated(image, left, top, w, h, pivotX, pivotY, phi, colour, srcPos, srcSize) {
    const ox = left - pivotX;
    const oy = top - pivotY;
    const c = Math.cos(phi);
    const s = Math.sin(phi);

    graphics.drawRectangle(
        image,
        makeVec2(pivotX + ox * c - oy * s, pivotY + ox * s + oy * c),
        makeVec2(w, h),
        colour, colour, colour, colour,
        phi,
        makeVec2(0.0, 0.0),
        srcPos,
        srcSize
    );
}

// Direction and facing of the player. heading is in RADIANS, 0 = north, positive direction = counter-clockwise.
function getHeadingBasis(player) {
    let heading = null;

    if (player && player.vehicle && typeof player.vehicle.heading === "number") {
        heading = player.vehicle.heading;   // player is driving
    } else if (player && typeof player.heading === "number") {
        heading = player.heading;           // on foot
    }

    if (heading === null) {
        return { fx: 0, fy: 1, rx: 1, ry: 0, h: 0 };   // fallback: don't rotate
    }

    const h = heading * CFG.radar.cameraYawSign;
    return { fx: -Math.sin(h), fy: Math.cos(h), rx: Math.cos(h), ry: Math.sin(h), h: h };
}

// World offset (dx, dy) to pixel offset from the radar center
function toRadar(dx, dy, basis, ctx) {
    if (rotateWithCamera) {
        const forward = dx * basis.fx + dy * basis.fy;
        const right = dx * basis.rx + dy * basis.ry;
        return { sx: (right / ctx.range) * ctx.halfW, sy: (-forward / ctx.range) * ctx.halfH };
    }
    return { sx: (dx / ctx.range) * ctx.halfW, sy: (-dy / ctx.range) * ctx.halfH };
}

// Stick to the edge while keeping direction (circular or square radar). Also returns unit direction from center.
function placeOnRadar(sx, sy, ctx, margin) {
    const r = Math.sqrt(sx * sx + sy * sy);
    const ux = r > 0 ? sx / r : 0;
    const uy = r > 0 ? sy / r : -1;
    let outside;

    if (circularRadar) {
        const maxR = ctx.halfW - margin;
        outside = r > maxR;
        if (outside) {
            sx *= maxR / r;
            sy *= maxR / r;
        }
    } else {
        const maxX = ctx.halfW - margin;
        const maxY = ctx.halfH - margin;
        outside = Math.abs(sx) > maxX || Math.abs(sy) > maxY;
        if (outside) {
            const k = Math.min(maxX / Math.max(Math.abs(sx), 0.0001), maxY / Math.max(Math.abs(sy), 0.0001));
            sx *= k;
            sy *= k;
        }
    }

    return { sx: sx, sy: sy, ux: ux, uy: uy, outside: outside };
}

// ----------------------------------------------------------------------------
// Colours, labels
// ----------------------------------------------------------------------------

function initColours() {
    colours = {
        border: makeColour(255, 255, 255, 180),
        background: makeColour(15, 15, 20, 215),
        backgroundWithMap: makeColour(15, 15, 20, 90),
        player: makeColour(255, 60, 60, 255),
        self: makeColour(80, 255, 80, 255),
        blipBorder: makeColour(0, 0, 0, 255),
        mapTint: makeColour(255, 255, 255, CFG.map.alpha),
        label: makeColour(255, 255, 255, 255),
        grid: makeColour(255, 255, 255, 28)
    };
}

// Draws a label centered at (cx, cy); moves it so it doesn't overflow the radar edge
function drawLabel(text, cx, cy, colour, ctx) {
    if (!labelFont) return;

    let size = labelSizeCache[text];
    if (size === undefined) {
        size = labelFont.measure(text, gta.width, 0.0, 0.0, labelFont.size, false, false);   // colour codes off, same as in render()
        if (++labelSizeCacheCount > 300) {   // guard against endless growth (nicknames change)
            labelSizeCache = Object.create(null);
            labelSizeCacheCount = 0;
        }
        labelSizeCache[text] = size;
    }

    const lx = clamp(cx, ctx.x + size[0] / 2 + 2, ctx.x + CFG.radar.width - size[0] / 2 - 2);
    const ly = clamp(cy, ctx.y + size[1] / 2 + 2, ctx.y + CFG.radar.height - size[1] / 2 - 2);
    labelFont.render(text, [lx - size[0] / 2, ly - size[1] / 2], gta.width, 0.0, 0.0, labelFont.size, colour, false, false, false, CFG.label.shadow);
}

// ----------------------------------------------------------------------------
// Blips: a square inside the radar, an arrow (triangle) for what is out of range
// ----------------------------------------------------------------------------

function drawEdgeMarker(x, y, ux, uy, colour) {
    const size = CFG.blips.edgeMarker * CFG.blips.scale;

    if (CFG.blips.edgeShape === "arrow" && arrowImage && !arrowFailed) {
        try {
            // The arrow in the file points up (0, -1); we rotate it in the direction from the radar center
            const phi = Math.atan2(ux, -uy);
            drawImageRotated(arrowImage, x - size / 2, y - size / 2, size, size, x, y, phi, colour, makeVec2(0.0, 0.0), makeVec2(1.0, 1.0));
            return;
        } catch (e) {
            arrowFailed = true;
            console.log("[CustomRadar] arrow draw error, using squares instead: " + e);
        }
    }

    const s = size * 0.7;
    drawBlipDot(x, y, s, colour);
}

// Draws a target blip. Returns { x, y, outside } or null (target out of range and hideWhenOut).
function drawBlip(ctx, basis, myPos, target, colour, baseSize, hideWhenOut) {
    const dotSize = baseSize * CFG.blips.scale;
    const edgeSize = CFG.blips.edgeMarker * CFG.blips.scale;

    const t = toRadar(target.x - myPos.x, target.y - myPos.y, basis, ctx);
    const p = placeOnRadar(t.sx, t.sy, ctx, Math.max(dotSize, edgeSize) / 2 + 1);
    if (p.outside && hideWhenOut) return null;

    const x = ctx.cx + p.sx;
    const y = ctx.cy + p.sy;
    if (p.outside) {
        drawEdgeMarker(x, y, p.ux, p.uy, colour);
    } else {
        drawBlipDot(x, y, dotSize, colour);
    }

    return { x: x, y: y, outside: p.outside };
}

// ----------------------------------------------------------------------------
// Map
// ----------------------------------------------------------------------------

// Visible map window (north up) in screen and image coordinates, cropped to image bounds
function getMapWindow(ctx, myPos) {
    const m = CFG.map;
    const mapW = m.worldXMax - m.worldXMin;
    const mapH = m.worldYMax - m.worldYMin;
    const ix0 = Math.max(myPos.x - ctx.range, m.worldXMin);
    const ix1 = Math.min(myPos.x + ctx.range, m.worldXMax);
    const iy0 = Math.max(myPos.y - ctx.range, m.worldYMin);
    const iy1 = Math.min(myPos.y + ctx.range, m.worldYMax);
    if (ix0 >= ix1 || iy0 >= iy1) return null;

    return {
        left: ctx.cx + ((ix0 - myPos.x) / ctx.range) * ctx.halfW,
        right: ctx.cx + ((ix1 - myPos.x) / ctx.range) * ctx.halfW,
        top: ctx.cy - ((iy1 - myPos.y) / ctx.range) * ctx.halfH,
        bottom: ctx.cy - ((iy0 - myPos.y) / ctx.range) * ctx.halfH,
        u0: (ix0 - m.worldXMin) / mapW,
        u1: (ix1 - m.worldXMin) / mapW,
        v0: (m.worldYMax - iy1) / mapH,
        v1: (m.worldYMax - iy0) / mapH
    };
}

function drawMap(ctx, myPos, basis) {
    if (!CFG.map.enabled || !mapImage || mapFailed) return;
    if (rotateWithCamera && !circularRadar) return;   // a rotated map without a mask is not drawn

    const w = getMapWindow(ctx, myPos);
    if (w === null) return;

    try {
        const width = w.right - w.left;
        const height = w.bottom - w.top;
        const srcPos = makeVec2(w.u0, w.v0);
        const srcSize = makeVec2(w.u1 - w.u0, w.v1 - w.v0);

        if (rotateWithCamera) {
            // Rotate around the radar center by the same angle as the blips
            drawImageRotated(mapImage, w.left, w.top, width, height, ctx.cx, ctx.cy, basis.h, colours.mapTint, srcPos, srcSize);
        } else {
            graphics.drawRectangle(
                mapImage, makeVec2(w.left, w.top), makeVec2(width, height),
                colours.mapTint, colours.mapTint, colours.mapTint, colours.mapTint,
                0.0, makeVec2(0.0, 0.0), srcPos, srcSize
            );
        }
    } catch (e) {
        mapFailed = true;
        console.log("[CustomRadar] map draw error, map disabled: " + e);
    }
}

function drawGrid(ctx, myPos) {
    // At large zoom-out the grid is thinned (at most about 6 lines per axis) so not too many lines are drawn
    let step = CFG.radar.gridStep;
    while ((2 * ctx.range) / step > 6) {
        step *= 2;
    }
    const minX = Math.floor((myPos.x - ctx.range) / step) * step;
    const maxX = Math.ceil((myPos.x + ctx.range) / step) * step;
    for (let gx = minX; gx <= maxX; gx += step) {
        const px = ctx.cx + ((gx - myPos.x) / ctx.range) * ctx.halfW;
        if (px > ctx.x + 2 && px < ctx.x + CFG.radar.width - 2) {
            drawRect(px, ctx.y, 1, CFG.radar.height, colours.grid);
        }
    }

    const minY = Math.floor((myPos.y - ctx.range) / step) * step;
    const maxY = Math.ceil((myPos.y + ctx.range) / step) * step;
    for (let gy = minY; gy <= maxY; gy += step) {
        const py = ctx.cy - ((gy - myPos.y) / ctx.range) * ctx.halfH;
        if (py > ctx.y + 2 && py < ctx.y + CFG.radar.height - 2) {
            drawRect(ctx.x, py, CFG.radar.width, 1, colours.grid);
        }
    }
}

// ----------------------------------------------------------------------------
// Other players (positions sent by the server)
// ----------------------------------------------------------------------------

// Packet from the server: JSON array [name, colour, x, y] for each player. The local character is skipped.
// The server sends positions only occasionally (players.updateMs), so the client estimates speed from the last two packets
// and smoothly moves the dot between packets (players.smoothing).
addNetworkHandler("radar.players", function(json) {
    if (!customRadarVisible) return;   // a late packet sent before the radar was turned off
    try {
        const list = JSON.parse(json);
        const myName = (typeof localClient !== "undefined" && localClient) ? localClient.name : null;
        const now = Date.now();
        refreshSelfColour();   // once per packet (players.updateMs), a colour change shows up immediately

        // Very short gaps (first tick right after the immediate packet) say nothing about the interval
        if (lastPacketTime > 0 && now - lastPacketTime >= MIN_SAMPLE_MS) {
            packetInterval = clamp(0.5 * packetInterval + 0.5 * (now - lastPacketTime), 100, 5000);
        }
        lastPacketTime = now;

        const previous = Object.create(null);
        for (let i = 0; i < otherPlayers.length; i++) {
            previous[otherPlayers[i].name] = otherPlayers[i];
        }

        const result = [];
        for (let i = 0; i < list.length; i++) {
            const name = list[i][0];
            if (name === myName) continue;

            const entry = { name: name, colour: list[i][1], x: list[i][2], y: list[i][3], vx: 0, vy: 0, t: now };
            const prev = previous[name];
            // Speed from a very short gap would be wrong (rounded coordinates divided by almost zero time)
            if (CFG.players.smoothing && prev && now - prev.t >= MIN_SAMPLE_MS) {
                const dx = entry.x - prev.x;
                const dy = entry.y - prev.y;
                // A big jump (respawn, teleport) is not movement, speed isn't computed from it
                if (dx * dx + dy * dy < 300 * 300) {
                    const dt = (now - prev.t) / 1000;
                    entry.vx = dx / dt;
                    entry.vy = dy / dt;
                }
            }
            result.push(entry);
        }
        otherPlayers = result;
    } catch (e) {
        console.log("[CustomRadar] bad player data from server: " + e);
    }
});

// ----------------------------------------------------------------------------
// Initialization after resource files are downloaded
// ----------------------------------------------------------------------------

// Local player colour (same source as in v-scoreboard). Without it, green from colours.self.
function refreshSelfColour() {
    let value = null;
    try {
        if (typeof localClient !== "undefined" && localClient) {
            value = localClient.getData("v.colour");
        }
    } catch (e) {
    }
    selfColour = value || (colours ? colours.self : 0);
}

function loadImage(fileName, label) {
    try {
        const stream = openFile(fileName);
        if (stream != null) {
            const image = graphics.loadImage(stream);
            stream.close();
            console.log("[CustomRadar] " + label + " loaded");
            return image;
        }
        console.log("[CustomRadar] " + fileName + " could not be opened (" + label + " disabled)");
    } catch (e) {
        console.log("[CustomRadar] " + label + " load error: " + e);
    }
    return null;
}

function bindConfiguredKey(name, fallbackName, handler) {
    const key = resolveKey(name, fallbackName);
    if (key !== null) {
        bindKey(key, KEYSTATE_DOWN, handler);
    }
}

// Turns the radar on / off (toggle key and default state after start)
function setRadarVisible(visible) {
    customRadarVisible = visible;
    drawFailed = false;
    if (visible) {
        // Forget timing from the previous session, otherwise the off time counts as a packet interval
        lastPacketTime = 0;
        packetInterval = clamp(Number(CFG.players.updateMs) || 1000, 100, 5000);
        refreshSelfColour();
    } else {
        otherPlayers = [];
    }
    // The server sends player positions only to those who have the radar on
    triggerNetworkEvent("radar.visible", visible);
    console.log("[CustomRadar] Visible=" + visible + " range=" + CFG.radar.zoomLevels[zoomIndex]);
}

function bindKeys() {
    bindConfiguredKey(CFG.keys.toggle, DEFAULT_CONFIG.keys.toggle, function() {
        setRadarVisible(!customRadarVisible);
    });

    bindConfiguredKey(CFG.keys.zoomIn, DEFAULT_CONFIG.keys.zoomIn, function() {
        if (zoomIndex > 0) {
            zoomIndex--;
        }
    });

    bindConfiguredKey(CFG.keys.zoomOut, DEFAULT_CONFIG.keys.zoomOut, function() {
        if (zoomIndex < CFG.radar.zoomLevels.length - 1) {
            zoomIndex++;
        }
    });

    bindConfiguredKey(CFG.keys.rotate, DEFAULT_CONFIG.keys.rotate, function() {
        rotateWithCamera = !rotateWithCamera;
        console.log("[CustomRadar] RotateWithCamera=" + rotateWithCamera);
    });

    bindConfiguredKey(CFG.keys.logPosition, DEFAULT_CONFIG.keys.logPosition, function() {
        if (localPlayer && localPlayer.position) {
            const px = localPlayer.position.x.toFixed(2);
            const py = localPlayer.position.y.toFixed(2);
            const pz = localPlayer.position.z.toFixed(2);

            // Helper for map calibration (map.worldXMin and co.)
            console.log("[CustomRadar] pos x=" + px + " y=" + py + " z=" + pz);

            // Into the in-game chat (only the player who pressed the key sees it)
            if (typeof message === "function") {
                message("[Radar] position: x=" + px + " y=" + py + " z=" + pz, COLOUR_WHITE);
            }
        }
    });
}

bindEventHandler("OnResourceReady", thisResource, function(event, resource) {
    CFG = sanitizeConfig(loadConfig());
    console.log("[CustomRadar] config loaded: scale=" + CFG.blips.scale + ", player labels=" + CFG.show.playerNames);

    const zi = Number(CFG.radar.defaultZoomIndex);
    zoomIndex = (zi >= 0 && zi < CFG.radar.zoomLevels.length) ? Math.floor(zi) : 0;

    initColours();
    refreshSelfColour();

    try {
        labelFont = lucasFont.createDefaultFont(CFG.label.fontSize, CFG.label.fontFamily, CFG.label.fontStyle);
    } catch (e) {
        console.log("[CustomRadar] label font error: " + e);
    }

    if (CFG.map.enabled) {
        mapImage = loadImage(CFG.map.imageFile, "map");
    }
    if (CFG.blips.edgeShape === "arrow") {
        arrowImage = loadImage(CFG.blips.arrowFile, "arrow");
    }

    bindKeys();
    configReady = true;

    // Default state from config, the keys still change it afterwards
    rotateWithCamera = CFG.radar.rotateByDefault === true;
    if (CFG.radar.visibleByDefault === true) {
        setRadarVisible(true);
    }
});

// ----------------------------------------------------------------------------
// Drawing
// ----------------------------------------------------------------------------

addEventHandler("OnDrawnHUD", function() {
    if (!configReady || !customRadarVisible || drawFailed) return;
    if (typeof localPlayer === "undefined" || !localPlayer || !localPlayer.position) return;

    try {
        const myPos = localPlayer.position;
        const basis = getHeadingBasis(localPlayer);

        const x = gta.width - CFG.radar.width - CFG.radar.marginX;
        const y = gta.height - CFG.radar.height - CFG.radar.marginY;
        const ctx = {
            x: x,
            y: y,
            cx: x + CFG.radar.width / 2,
            cy: y + CFG.radar.height / 2,
            halfW: CFG.radar.width / 2,
            halfH: CFG.radar.height / 2,
            range: CFG.radar.zoomLevels[zoomIndex]
        };

        circularRadar = rotateWithCamera && CFG.map.enabled;
        const mapActive = CFG.map.enabled && !!mapImage && !mapFailed && (!rotateWithCamera || circularRadar);

        // Background, map, border, grid
        if (!rotateWithCamera) {
            drawRect(x - 2, y - 2, CFG.radar.width + 4, CFG.radar.height + 4, colours.border);
            drawRect(x, y, CFG.radar.width, CFG.radar.height, mapActive ? colours.backgroundWithMap : colours.background);
        }

        drawMap(ctx, myPos, basis);
        if (!rotateWithCamera && CFG.show.gridWhenNorth) {
            drawGrid(ctx, myPos);
        }

        // Other players: always, out of range as an arrow at the edge; colour by player.
        // Only the "maxPlayerLabels" nearest players inside the radar get a name (writing text is the most expensive part of drawing).
        labelledPlayers.length = 0;
        const now = Date.now();
        const maxAge = packetInterval * 1.5;   // longer than that the dot isn't extrapolated forward
        for (let i = 0; i < otherPlayers.length; i++) {
            const op = otherPlayers[i];
            const age = Math.min(now - op.t, maxAge) / 1000;
            playerTarget.x = op.x + op.vx * age;
            playerTarget.y = op.y + op.vy * age;

            const colour = op.colour || colours.player;   // red if the player has no colour
            const p = drawBlip(ctx, basis, myPos, playerTarget, colour, CFG.blips.player, false);
            if (CFG.show.playerNames && p && !p.outside) {
                const dx = playerTarget.x - myPos.x;
                const dy = playerTarget.y - myPos.y;
                labelledPlayers.push({ name: op.name, colour: colour, x: p.x, y: p.y, d2: dx * dx + dy * dy });
            }
        }

        if (labelledPlayers.length > 0) {
            labelledPlayers.sort(byDistance);
            const count = Math.min(labelledPlayers.length, CFG.show.maxPlayerLabels);
            for (let i = 0; i < count; i++) {
                const q = labelledPlayers[i];
                drawLabel(q.name, q.x, q.y + (q.y < ctx.cy ? 11 : -11), q.colour, ctx);
            }
        }

        // Local position (with black border)
        const selfSize = CFG.blips.self * CFG.blips.scale;
        drawBlipDot(ctx.cx, ctx.cy, selfSize, selfColour);
    } catch (e) {
        drawFailed = true;
        console.log("[CustomRadar] draw error: " + e);
    }
});