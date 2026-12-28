"use strict";

// ----------------------------------------------------------------------------

let outputColor = toColour(72, 144, 48, 255);
let errorMessageColour = toColour(237, 67, 55, 255);
let syntaxMessageColour = toColour(200, 200, 200, 255);

// ----------------------------------------------------------------------------

// /jce - execute a statement. It needs its own name: a second handler for an
// already registered command is ignored unless "replace" is true.
addCommandHandler("jce", function (command, params) {
    if (!params || params == "") {
        message("Syntax: /jce <code>", syntaxMessageColour);
        return false;
    }

    let returnVal = eval(params);
    message("JavaScript client code executed: " + params, outputColor);
});

// ----------------------------------------------------------------------------

// /jcr - evaluate an expression and show the result
addCommandHandler("jcr", function (command, params) {
    if (!params || params == "") {
        message("Syntax: /jcr <code>", syntaxMessageColour);
        return false;
    }

    let returnVal = eval("(" + params + ")")
    message("JavaScript client code executed: " + params, outputColor);
    message("Returns: " + returnVal, outputColor);
});

// ----------------------------------------------------------------------------