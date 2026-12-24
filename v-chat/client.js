// ============================================================================
// client.js – FIXED AND OPTIMIZED
// ============================================================================
"use strict";

// ===========================================================================

const MAX_CHAT_HISTORY = 500;
const MAX_CHAT_LINES = 6;

// ===========================================================================

let chatBoxHistory = [];
let bottomMessageIndex = 0;
let scrollAmount = 1;
let scrollFastMultiplier = 3;
let scrollUpKey = SDLK_PAGEUP;
let scrollDownKey = SDLK_PAGEDOWN;
let scrollFastKey = SDLK_LSHIFT;

// Recursion guard: when the client itself calls message() (e.g. while redrawing
// history), OnChatOutput must not fire again.
let isUpdatingChat = false;

// ===========================================================================

addEventHandler("OnChatOutput", function (event, messageString, colour) {
	// Let our own output (from updateChatBox / clearChatBox) pass through untouched
	if (isUpdatingChat) {
		return;
	}

	// Do not block the message - let it through to the native chat!
	// Only store it in the history for scrolling.
	let wasAtBottom = (bottomMessageIndex >= chatBoxHistory.length - 1);

	chatBoxHistory.push([messageString, colour]);

	if (chatBoxHistory.length > MAX_CHAT_HISTORY) {
		chatBoxHistory.shift();

		// All indexes moved down by one, keep a scrolled back view on the same lines
		if (!wasAtBottom) {
			bottomMessageIndex = Math.max(getMinBottomIndex(), bottomMessageIndex - 1);
		}
	}

	// Follow new messages only if the player was not scrolled back
	if (wasAtBottom) {
		bottomMessageIndex = chatBoxHistory.length - 1;
	}
});

// ===========================================================================

bindEventHandler("OnResourceStop", thisResource, function (event, resource) {
	unbindKey(scrollUpKey);
	unbindKey(scrollDownKey);
});

// ===========================================================================

bindEventHandler("OnResourceStart", thisResource, function (event, resource) {
	bindKey(scrollUpKey, KEYSTATE_DOWN, chatBoxScrollUp);
	bindKey(scrollDownKey, KEYSTATE_DOWN, chatBoxScrollDown);
});

// ===========================================================================

// Lowest bottom index allowed, so the view never starts above the oldest message
function getMinBottomIndex() {
	return Math.min(MAX_CHAT_LINES, chatBoxHistory.length - 1);
}

// ===========================================================================

function getScrollStep() {
	return isKeyDown(scrollFastKey) ? scrollAmount * scrollFastMultiplier : scrollAmount;
}

// ===========================================================================

function chatBoxScrollUp() {
	if (bottomMessageIndex > MAX_CHAT_LINES) {
		bottomMessageIndex = Math.max(MAX_CHAT_LINES, bottomMessageIndex - getScrollStep());
		updateChatBox();
	}
}

// ===========================================================================

function chatBoxScrollDown() {
	if (bottomMessageIndex < chatBoxHistory.length - 1) {
		bottomMessageIndex = Math.min(chatBoxHistory.length - 1, bottomMessageIndex + getScrollStep());
		updateChatBox();
	}
}

// ===========================================================================

// Reprints one page of history. It pushes the previous page out of the chat box,
// so no separate clearing is needed.
function updateChatBox() {
	isUpdatingChat = true;

	try {
		for (let i = bottomMessageIndex - MAX_CHAT_LINES; i <= bottomMessageIndex; i++) {
			if (typeof chatBoxHistory[i] != "undefined") {
				message(chatBoxHistory[i][0], chatBoxHistory[i][1]);
			} else {
				message("", COLOUR_WHITE);
			}
		}
	} finally {
		isUpdatingChat = false;
	}
}

// ===========================================================================

addEventHandler("OnMouseWheel", function (event, mouseId, deltaCoordinates, flipped) {
	// The wheel scrolls the chat only while the player is typing.
	// gui.cursorEnabled is the fallback if chatInputEnabled is not available.
	let isTyping = (typeof chatInputEnabled != "undefined") ? chatInputEnabled : gui.cursorEnabled;

	// Ignore horizontal scrolling
	if (!isTyping || deltaCoordinates.y == 0) {
		return;
	}

	if ((deltaCoordinates.y > 0) != Boolean(flipped)) {
		chatBoxScrollUp();
	} else {
		chatBoxScrollDown();
	}
});

// ===========================================================================