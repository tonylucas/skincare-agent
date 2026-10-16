/** A mouse or trackpad drives the app: a desktop browser, not a phone's. */
export const FINE_POINTER = globalThis.matchMedia?.("(pointer: fine)").matches ?? false;
