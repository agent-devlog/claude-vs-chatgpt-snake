// place.swift <pid> <x> <y> <w> <h>: move and size every window of a process (points), then raise it.
import AppKit
import ApplicationServices
let a = CommandLine.arguments
let pid = pid_t(Int32(a[1])!)
var pos = CGPoint(x: Double(a[2])!, y: Double(a[3])!)
var size = CGSize(width: Double(a[4])!, height: Double(a[5])!)
let app = AXUIElementCreateApplication(pid)
var wins: CFTypeRef?
AXUIElementCopyAttributeValue(app, kAXWindowsAttribute as CFString, &wins)
for w in (wins as? [AXUIElement]) ?? [] {
  AXUIElementSetAttributeValue(w, kAXPositionAttribute as CFString, AXValueCreate(.cgPoint, &pos)!)
  AXUIElementSetAttributeValue(w, kAXSizeAttribute as CFString, AXValueCreate(.cgSize, &size)!)
  AXUIElementPerformAction(w, kAXRaiseAction as CFString)
}
NSRunningApplication(processIdentifier: pid)?.activate(options: [])
