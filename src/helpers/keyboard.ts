/** Convert a browser KeyboardEvent.code to a robotjs key name. */
export function robotKeyFromCode(code: string): string | null {
    if (/^Key[A-Z]$/.test(code)) return code.slice(3).toLowerCase();
    if (/^Digit[0-9]$/.test(code)) return code.slice(5);
    if (/^F(?:[1-9]|1[0-2])$/.test(code)) return code.toLowerCase();

    const named: Record<string, string> = {
        Space: 'space',
        Enter: 'enter',
        Tab: 'tab',
        Backspace: 'backspace',
        Delete: 'delete',
        Escape: 'escape',
        ArrowUp: 'up',
        ArrowDown: 'down',
        ArrowLeft: 'left',
        ArrowRight: 'right',
        Home: 'home',
        End: 'end',
        PageUp: 'pageup',
        PageDown: 'pagedown',
        Insert: 'insert',
        Numpad0: 'numpad_0',
        Numpad1: 'numpad_1',
        Numpad2: 'numpad_2',
        Numpad3: 'numpad_3',
        Numpad4: 'numpad_4',
        Numpad5: 'numpad_5',
        Numpad6: 'numpad_6',
        Numpad7: 'numpad_7',
        Numpad8: 'numpad_8',
        Numpad9: 'numpad_9',
    };
    return named[code] ?? null;
}

export function shortcutModifiers(event: {
    ctrlKey: boolean;
    altKey: boolean;
    shiftKey: boolean;
    metaKey: boolean;
}): string[] {
    const modifiers: string[] = [];
    if (event.ctrlKey) modifiers.push('control');
    if (event.altKey) modifiers.push('alt');
    if (event.shiftKey) modifiers.push('shift');
    if (event.metaKey) modifiers.push('command');
    return modifiers;
}

export function shortcutFromKeyboardEvent(event: {
    code: string;
    ctrlKey: boolean;
    altKey: boolean;
    shiftKey: boolean;
    metaKey: boolean;
}): string | null {
    const key = robotKeyFromCode(event.code);
    if (!key) return null;
    return [...shortcutModifiers(event), key].join('+');
}

export function isValidShortcut(shortcut: string): boolean {
    const parts = shortcut.split('+').map(part => part.trim()).filter(Boolean);
    if (parts.length === 0) return false;
    const modifiers = new Set(['control', 'alt', 'shift', 'command', 'right_alt', 'right_control', 'right_shift']);
    const keys = parts.filter(part => !modifiers.has(part));
    return keys.length === 1;
}
