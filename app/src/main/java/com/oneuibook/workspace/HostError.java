package com.oneuibook.workspace;

/** An error whose message is written for the user. The page decides by the code, never by the words. */
final class HostError extends Exception {
    final String code;
    HostError(String code, String message) { super(message); this.code = code; }
}
