
'use strict';

// use fixed size canvas for examples
canvasFixedSize = vec2(960, 540);

// fix bleeding from neighboring pixels
tileDefaultBleed = .5;

// allow improved canvas scaling for smoother graphics
canvasPixelated = false;

// disable watermark
debugWatermark = false;

// disable showing the engine version in console
showEngineVersion = false;

// these functions can be overridden for each example
function gameInit() {}
function gameUpdate() {}
function gameUpdatePost() {}
function gameRender() {}
function gameRenderPost() {}

// check if WebGL can be enabled
function glCanEnable() { return glCanBeEnabled; }

