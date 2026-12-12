const { spawn } = require('node:child_process');
const { screen } = require('electron');

let helperProc = null;

const MAC_JXA_SCRIPT = `
ObjC.import('Foundation');
ObjC.import('CoreGraphics');

function postMouse(type, x, y, btn) {
  var pt = $.CGPointMake(x, y);
  var ev = $.CGEventCreateMouseEvent(null, type, pt, btn);
  if (ev) {
    $.CGEventPost($.kCGHIDEventTap, ev);
  }
}

function mapKeyCode(code, key) {
  var c = String(code || '');
  var map = {
    'KeyA': 0, 'KeyS': 1, 'KeyD': 2, 'KeyF': 3, 'KeyH': 4, 'KeyG': 5, 'KeyZ': 6, 'KeyX': 7,
    'KeyC': 8, 'KeyV': 9, 'KeyB': 11, 'KeyQ': 12, 'KeyW': 13, 'KeyE': 14, 'KeyR': 15,
    'KeyY': 16, 'KeyT': 17, 'Digit1': 18, 'Digit2': 19, 'Digit3': 20, 'Digit4': 21,
    'Digit6': 22, 'Digit5': 23, 'Equal': 24, 'Digit9': 25, 'Digit7': 26, 'Minus': 27,
    'Digit8': 28, 'Digit0': 29, 'BracketRight': 30, 'KeyO': 31, 'KeyU': 32, 'BracketLeft': 33,
    'KeyI': 34, 'KeyP': 35, 'Enter': 36, 'KeyL': 37, 'KeyJ': 38, 'Quote': 39, 'KeyK': 40,
    'Semicolon': 41, 'Backslash': 42, 'Comma': 43, 'Slash': 44, 'KeyN': 45, 'KeyM': 46,
    'Period': 47, 'Tab': 48, 'Space': 49, 'Backquote': 50, 'Backspace': 51, 'Escape': 53,
    'Delete': 117, 'ArrowLeft': 123, 'ArrowRight': 124, 'ArrowDown': 125, 'ArrowUp': 126,
    'Home': 115, 'End': 119, 'PageUp': 116, 'PageDown': 121
  };
  if (map.hasOwnProperty(c)) return map[c];
  return -1;
}

function handleCommand(cmd) {
  var t = cmd.type;
  if (t === 'mouse_move') {
    postMouse($.kCGEventMouseMoved, cmd.x, cmd.y, 0);
  } else if (t === 'mouse_down') {
    var b = cmd.button === 'right' ? 1 : (cmd.button === 'middle' ? 2 : 0);
    var et = b === 1 ? $.kCGEventRightMouseDown : (b === 2 ? $.kCGEventOtherMouseDown : $.kCGEventLeftMouseDown);
    postMouse(et, cmd.x, cmd.y, b);
  } else if (t === 'mouse_up') {
    var b2 = cmd.button === 'right' ? 1 : (cmd.button === 'middle' ? 2 : 0);
    var et2 = b2 === 1 ? $.kCGEventRightMouseUp : (b2 === 2 ? $.kCGEventOtherMouseUp : $.kCGEventLeftMouseUp);
    postMouse(et2, cmd.x, cmd.y, b2);
  } else if (t === 'wheel') {
    var dy = Math.max(-20, Math.min(20, Math.round(-(cmd.deltaY || 0) / 10)));
    var dx = Math.max(-20, Math.min(20, Math.round(-(cmd.deltaX || 0) / 10)));
    var ev = $.CGEventCreateScrollWheelEvent(null, 0, 2, dy, dx);
    if (ev) $.CGEventPost($.kCGHIDEventTap, ev);
  } else if (t === 'key_down' || t === 'key_up') {
    var kc = mapKeyCode(cmd.code, cmd.key);
    if (kc >= 0) {
      var kev = $.CGEventCreateKeyboardEvent(null, kc, t === 'key_down');
      if (kev) {
        var flags = 0;
        var m = cmd.modifiers || {};
        if (m.shift) flags |= $.kCGEventFlagMaskShift;
        if (m.ctrl) flags |= $.kCGEventFlagMaskControl;
        if (m.alt) flags |= $.kCGEventFlagMaskAlternate;
        if (m.meta) flags |= $.kCGEventFlagMaskCommand;
        if (flags) $.CGEventSetFlags(kev, flags);
        $.CGEventPost($.kCGHIDEventTap, kev);
      }
    }
  }
}

var stdin = $.NSFileHandle.fileHandleWithStandardInput;
var buf = '';
while (true) {
  var data = stdin.availableData;
  if (!data || data.length === 0) break;
  var str = $.NSString.alloc.initWithDataEncoding(data, $.NSUTF8StringEncoding).js;
  buf += str;
  var idx;
  while ((idx = buf.indexOf('\\n')) >= 0) {
    var line = buf.slice(0, idx).trim();
    buf = buf.slice(idx + 1);
    if (!line) continue;
    try { handleCommand(JSON.parse(line)); } catch (e) {}
  }
}
`;

const WIN_PS_SCRIPT = `
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public class VybeInput {
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int X, int Y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint dwFlags, int dx, int dy, int dwData, UIntPtr dwExtraInfo);
  [DllImport("user32.dll")] public static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, UIntPtr dwExtraInfo);
}
"@
while ($null -ne ($line = [Console]::In.ReadLine())) {
  if ([string]::IsNullOrWhiteSpace($line)) { continue }
  try {
    $cmd = $line | ConvertFrom-Json
    switch ($cmd.type) {
      'mouse_move' { [VybeInput]::SetCursorPos([int]$cmd.x, [int]$cmd.y) | Out-Null }
      'mouse_down' {
        [VybeInput]::SetCursorPos([int]$cmd.x, [int]$cmd.y) | Out-Null
        $flag = if ($cmd.button -eq 'right') { 0x0008 } elseif ($cmd.button -eq 'middle') { 0x0020 } else { 0x0002 }
        [VybeInput]::mouse_event($flag, 0, 0, 0, [UIntPtr]::Zero)
      }
      'mouse_up' {
        [VybeInput]::SetCursorPos([int]$cmd.x, [int]$cmd.y) | Out-Null
        $flag = if ($cmd.button -eq 'right') { 0x0010 } elseif ($cmd.button -eq 'middle') { 0x0040 } else { 0x0004 }
        [VybeInput]::mouse_event($flag, 0, 0, 0, [UIntPtr]::Zero)
      }
      'wheel' {
        $dy = [int](-($cmd.deltaY))
        [VybeInput]::mouse_event(0x0800, 0, 0, $dy, [UIntPtr]::Zero)
      }
    }
  } catch {}
}
`;

function ensureHelper() {
  if (helperProc && !helperProc.killed) return helperProc;
  if (process.platform === 'darwin') {
    helperProc = spawn('osascript', ['-l', 'JavaScript', '-e', MAC_JXA_SCRIPT], {
      stdio: ['pipe', 'ignore', 'ignore'],
    });
  } else if (process.platform === 'win32') {
    helperProc = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', WIN_PS_SCRIPT], {
      stdio: ['pipe', 'ignore', 'ignore'],
      windowsHide: true,
    });
  } else {
    return null;
  }
  helperProc.on('exit', () => {
    helperProc = null;
  });
  return helperProc;
}

function toDisplayCoords(rawX, rawY) {
  const bounds = screen.getPrimaryDisplay().bounds;
  const xNorm = Number(rawX);
  const yNorm = Number(rawY);
  let x;
  let y;
  if (xNorm >= 0 && xNorm <= 1 && yNorm >= 0 && yNorm <= 1) {
    x = bounds.x + Math.round(xNorm * bounds.width);
    y = bounds.y + Math.round(yNorm * bounds.height);
  } else {
    x = Math.round(xNorm);
    y = Math.round(yNorm);
  }
  x = Math.max(bounds.x, Math.min(bounds.x + bounds.width - 1, x));
  y = Math.max(bounds.y, Math.min(bounds.y + bounds.height - 1, y));
  return { x, y };
}

function injectOsInput(ev) {
  const proc = ensureHelper();
  if (!proc || !proc.stdin || proc.stdin.destroyed) return false;
  const payload = { ...ev };
  if (payload.type === 'mouse_move' || payload.type === 'mouse_down' || payload.type === 'mouse_up') {
    const pt = toDisplayCoords(payload.x, payload.y);
    payload.x = pt.x;
    payload.y = pt.y;
  }
  try {
    proc.stdin.write(JSON.stringify(payload) + '\n');
    return true;
  } catch {
    return false;
  }
}

function stopInputInjector() {
  if (helperProc && !helperProc.killed) {
    try {
      helperProc.stdin?.end();
      helperProc.kill();
    } catch {
      // ignore
    }
  }
  helperProc = null;
}

module.exports = { injectOsInput, stopInputInjector };
